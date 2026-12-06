"""``/me`` and ``/onboarding``: the signed-in user, their role, and becoming a Patient or a
Doctor."""

from datetime import date
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from medisynth.api.deps import CurrentUser, Origin, UserSession, wrong_role
from medisynth.api.problems import Problem
from medisynth.db.people import (
    AlreadyOnboarded,
    get_account,
    onboard_doctor,
    onboard_patient,
    request_account_deletion,
    set_preferred_language,
)
from medisynth.domain.auth import UserClaims
from medisynth.domain.people import (
    EARLIEST_DATE_OF_BIRTH,
    Account,
    DoctorDetails,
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


class DoctorProfile(BaseModel):
    full_name: str
    specialization: str
    registration_number: str
    registration_council: str
    registration_verified: bool
    """False until MediSynth checks the registration; Patients see "registration not verified"."""


class Me(BaseModel):
    user_id: UUID
    email: str | None
    role: Role | None
    """None until the user finishes onboarding; then fixed for good."""
    onboarded: bool
    patient: PatientProfile | None
    """The Patient's own profile and Medical ID; None for anyone else."""
    doctor: DoctorProfile | None
    """The Doctor's own registration details; None for anyone else."""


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


_Text200 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
_Text50 = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=50)]


class DoctorOnboarding(BaseModel):
    # Forbid extra fields: a Doctor must not be able to send `registration_verified`.
    model_config = ConfigDict(extra="forbid")

    role: Literal["doctor"]
    full_name: _Text200
    specialization: _Text200
    registration_number: _Text50
    registration_council: _Text200


Onboarding = Annotated[PatientOnboarding | DoctorOnboarding, Field(discriminator="role")]


def _me(user: UserClaims, account: Account) -> Me:
    email = user.raw.get("email")
    patient = account.patient
    doctor = account.doctor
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
        doctor=None
        if doctor is None
        else DoctorProfile(
            full_name=doctor.details.full_name,
            specialization=doctor.details.specialization,
            registration_number=doctor.details.registration_number,
            registration_council=doctor.details.registration_council,
            registration_verified=doctor.registration_verified,
        ),
    )


@router.get("/me")
async def get_me(user: CurrentUser, session: UserSession) -> Me:
    return _me(user, await get_account(session, user.user_id))


class Settings(BaseModel):
    preferred_language: Language


@router.patch("/me", responses={403: {"description": "Not a Patient"}})
async def change_settings(body: Settings, user: CurrentUser, session: UserSession) -> Me:
    """Change the Patient's settings (their preferred language). Not consent-gated."""
    if not await set_preferred_language(session, user.user_id, body.preferred_language):
        raise wrong_role("patient")
    return _me(user, await get_account(session, user.user_id))


@router.delete(
    "/me",
    status_code=status.HTTP_202_ACCEPTED,
    responses={403: {"description": "Not a Patient account"}},
)
async def delete_account(user: CurrentUser, session: UserSession, origin: Origin) -> None:
    """Permanently delete the Patient's account. Every Access grant, invite, Share link and
    Emergency card token ends at once; a background job then removes the files and the
    sign-in. Everything is hard-deleted except the Access log. The web app asks first.

    Not consent-gated: withdrawing Processing consent means deleting the account. Asking again
    while the deletion runs is accepted and changes nothing.
    """
    if not await request_account_deletion(session, origin):
        raise wrong_role("patient")


@router.post(
    "/onboarding",
    status_code=status.HTTP_201_CREATED,
    responses={409: {"description": "Already onboarded: the role is chosen only once"}},
)
async def onboard(body: Onboarding, user: CurrentUser, session: UserSession) -> Me:
    try:
        if isinstance(body, PatientOnboarding):
            details = PatientDetails(
                full_name=body.full_name,
                date_of_birth=body.date_of_birth,
                sex=body.sex,
                preferred_language=body.preferred_language,
            )
            await onboard_patient(session, user.user_id, details)
        else:
            await onboard_doctor(
                session,
                user.user_id,
                DoctorDetails(
                    full_name=body.full_name,
                    specialization=body.specialization,
                    registration_number=body.registration_number,
                    registration_council=body.registration_council,
                ),
            )
    except AlreadyOnboarded as e:
        raise Problem(
            409,
            type="https://medisynth.app/problems/already-onboarded",
            detail="This account has already been set up",
        ) from e
    return _me(user, await get_account(session, user.user_id))
