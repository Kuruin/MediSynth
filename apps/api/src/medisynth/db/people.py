"""``profiles`` and ``patients``. Every function runs in the caller's per-request session, as the
user, so RLS decides what each one can see and write."""

from collections.abc import Callable
from typing import cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.domain.medical_id import new_medical_id
from medisynth.domain.people import Account, Patient, PatientDetails, Role

_MEDICAL_ID_ATTEMPTS = 5


class AlreadyOnboarded(Exception):
    """The user already has a profile; the role is chosen only once."""


async def get_account(session: AsyncSession, user_id: UUID) -> Account:
    row = (
        await session.execute(
            text(
                "select pr.role, pa.medical_id, pa.full_name, pa.date_of_birth, pa.sex,"
                " pa.preferred_language"
                " from public.profiles pr"
                " left join public.patients pa on pa.user_id = pr.user_id"
                " where pr.user_id = :user_id"
            ),
            {"user_id": user_id},
        )
    ).one_or_none()
    if row is None:
        return Account(role=None)
    patient = None
    if row.medical_id is not None:
        patient = Patient(
            medical_id=row.medical_id,
            details=PatientDetails(
                full_name=row.full_name,
                date_of_birth=row.date_of_birth,
                sex=row.sex,
                preferred_language=row.preferred_language,
            ),
        )
    return Account(role=cast(Role, row.role), patient=patient)


async def onboard_patient(
    session: AsyncSession,
    user_id: UUID,
    details: PatientDetails,
    *,
    medical_ids: Callable[[], str] = new_medical_id,
) -> Patient:
    """Create the user's Patient profile and Medical ID. Raises ``AlreadyOnboarded``."""
    try:
        async with session.begin_nested():
            await session.execute(
                text("insert into public.profiles (user_id, role) values (:user_id, 'patient')"),
                {"user_id": user_id},
            )
    except IntegrityError as e:
        raise AlreadyOnboarded from e

    for attempt in range(_MEDICAL_ID_ATTEMPTS):
        medical_id = medical_ids()
        try:
            async with session.begin_nested():
                await session.execute(
                    text(
                        "insert into public.patients"
                        " (user_id, medical_id, full_name, date_of_birth, sex, preferred_language)"
                        " values (:user_id, :medical_id, :full_name, :date_of_birth, :sex,"
                        " :preferred_language)"
                    ),
                    {
                        "user_id": user_id,
                        "medical_id": medical_id,
                        "full_name": details.full_name,
                        "date_of_birth": details.date_of_birth,
                        "sex": details.sex,
                        "preferred_language": details.preferred_language,
                    },
                )
        except IntegrityError as e:
            # Only a Medical ID collision is worth another try.
            if "patients_medical_id_key" not in str(e.orig) or attempt == _MEDICAL_ID_ATTEMPTS - 1:
                raise
            continue
        return Patient(medical_id=medical_id, details=details)
    raise AssertionError("unreachable")
