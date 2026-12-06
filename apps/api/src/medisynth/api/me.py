"""``/me`` and ``/onboarding``: the signed-in user, their role, and becoming a Patient."""

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import AfterValidator, BaseModel, StringConstraints

from medisynth.api.deps import CurrentUser, UserSession
from medisynth.api.problems import Problem
from medisynth.db.people import AlreadyOnboarded, get_account, onboard_patient
from medisynth.domain.auth import UserClaims
from medisynth.domain.people import (
    EARLIEST_DATE_OF_BIRTH,
    Account,
    Language,
    PatientDetails,
    Role,
    Sex,
)

router = APIRouter(tags=["me"])


class PatientProfile(BaseModel):
    medical_id: str
    full_name: str
    date_of_birth: date
    sex: Sex
    preferred_language: Language


class Me(BaseModel):
    user_id: UUID
    email: str | None
    role: Role | None
    """None until the user finishes onboarding; then fixed for good."""
    onboarded: bool
    patient: PatientProfile | None
    """The Patient's own profile and Medical ID; None for anyone else."""


def _plausible_birth_date(value: date) -> date:
    # The message never repeats the value: it is patient data (spec §10).
    if not EARLIEST_DATE_OF_BIRTH <= value <= date.today():
        raise ValueError("date of birth must be a past date after 1900")
    return value


class PatientOnboarding(BaseModel):
    role: Literal["patient"]
    full_name: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
    ]
    date_of_birth: Annotated[date, AfterValidator(_plausible_birth_date)]
    sex: Sex
    preferred_language: Language


def _me(user: UserClaims, account: Account) -> Me:
    email = user.raw.get("email")
    patient = account.patient
    return Me(
        user_id=user.user_id,
        email=email if isinstance(email, str) and email else None,
        role=account.role,
        onboarded=account.onboarded,
        patient=None
        if patient is None
        else PatientProfile(
            medical_id=patient.medical_id,
            full_name=patient.details.full_name,
            date_of_birth=patient.details.date_of_birth,
            sex=patient.details.sex,
            preferred_language=patient.details.preferred_language,
        ),
    )


@router.get("/me")
async def get_me(user: CurrentUser, session: UserSession) -> Me:
    return _me(user, await get_account(session, user.user_id))


@router.post(
    "/onboarding",
    status_code=status.HTTP_201_CREATED,
    responses={409: {"description": "Already onboarded: the role is chosen only once"}},
)
async def onboard(body: PatientOnboarding, user: CurrentUser, session: UserSession) -> Me:
    details = PatientDetails(
        full_name=body.full_name,
        date_of_birth=body.date_of_birth,
        sex=body.sex,
        preferred_language=body.preferred_language,
    )
    try:
        await onboard_patient(session, user.user_id, details)
    except AlreadyOnboarded as e:
        raise Problem(
            409,
            type="https://medisynth.app/problems/already-onboarded",
            detail="This account has already been set up",
        ) from e
    return _me(user, await get_account(session, user.user_id))
