"""``profiles``, ``patients`` and ``doctors``. Every function runs in the caller's per-request
session, as the user, so RLS decides what each one can see and write."""

from collections.abc import Callable
from typing import cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.domain.access_log import RequestOrigin
from medisynth.domain.medical_id import new_medical_id
from medisynth.domain.people import (
    Account,
    Doctor,
    DoctorDetails,
    Language,
    Patient,
    PatientDetails,
    Role,
)

_MEDICAL_ID_ATTEMPTS = 5


class AlreadyOnboarded(Exception):
    """The user already has a profile; the role is chosen only once."""


async def get_role(session: AsyncSession, user_id: UUID) -> Role | None:
    """The user's role, or None before onboarding."""
    role = await session.scalar(
        text("select role from public.profiles where user_id = :user_id"), {"user_id": user_id}
    )
    return cast(Role | None, role)


async def get_account(session: AsyncSession, user_id: UUID) -> Account:
    row = (
        await session.execute(
            text(
                "select pr.role, pa.medical_id, pa.full_name, pa.date_of_birth, pa.sex,"
                " pa.preferred_language, d.user_id is not null as is_doctor,"
                " d.full_name as doctor_full_name, d.specialization, d.registration_number,"
                " d.registration_council, d.registration_verified"
                " from public.profiles pr"
                " left join public.patients pa on pa.user_id = pr.user_id"
                " left join public.doctors d on d.user_id = pr.user_id"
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
    doctor = None
    if row.is_doctor:
        doctor = Doctor(
            details=DoctorDetails(
                full_name=row.doctor_full_name,
                specialization=row.specialization,
                registration_number=row.registration_number,
                registration_council=row.registration_council,
            ),
            registration_verified=row.registration_verified,
        )
    return Account(role=cast(Role, row.role), patient=patient, doctor=doctor)


async def set_preferred_language(session: AsyncSession, user_id: UUID, language: Language) -> bool:
    """Change the Patient's preferred language. False if the user is not a Patient."""
    changed = await session.scalar(
        text(
            "update public.patients set preferred_language = :language"
            " where user_id = :user_id returning user_id"
        ),
        {"user_id": user_id, "language": language},
    )
    return changed is not None


async def _create_profile(session: AsyncSession, user_id: UUID, role: Role) -> None:
    try:
        async with session.begin_nested():
            await session.execute(
                text("insert into public.profiles (user_id, role) values (:user_id, :role)"),
                {"user_id": user_id, "role": role},
            )
    except IntegrityError as e:
        raise AlreadyOnboarded from e


async def onboard_patient(
    session: AsyncSession,
    user_id: UUID,
    details: PatientDetails,
    *,
    medical_ids: Callable[[], str] = new_medical_id,
) -> Patient:
    """Create the user's Patient profile and Medical ID. Raises ``AlreadyOnboarded``."""
    await _create_profile(session, user_id, "patient")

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


async def onboard_doctor(session: AsyncSession, user_id: UUID, details: DoctorDetails) -> Doctor:
    """Create the user's Doctor profile, unverified. Raises ``AlreadyOnboarded``."""
    await _create_profile(session, user_id, "doctor")
    await session.execute(
        text(
            "insert into public.doctors"
            " (user_id, full_name, specialization, registration_number, registration_council)"
            " values (:user_id, :full_name, :specialization, :registration_number,"
            " :registration_council)"
        ),
        {
            "user_id": user_id,
            "full_name": details.full_name,
            "specialization": details.specialization,
            "registration_number": details.registration_number,
            "registration_council": details.registration_council,
        },
    )
    return Doctor(details=details)


async def request_account_deletion(session: AsyncSession, origin: RequestOrigin) -> bool:
    """Delete the signed-in Patient's account: log ``account.delete``, delete their profile
    (everything keyed on it cascades, so all access ends now) and queue ``delete_account`` for
    the Storage objects and the auth user, all in this transaction. Asking again is harmless.
    False if the user is not a Patient."""
    requested = await session.scalar(
        text(
            "select public.request_account_deletion(cast(:ip as inet), cast(:user_agent as text))"
        ),
        {"ip": origin.ip, "user_agent": origin.user_agent},
    )
    return requested is not None
