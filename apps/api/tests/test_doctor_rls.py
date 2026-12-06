"""RLS on ``doctors`` (spec #23 §6.6, story 5), checked through the API's own per-request
session: a Doctor reads and edits only their own row, can never mark their registration
verified, and sees no Patient data without an Access grant."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.db.people import onboard_doctor, onboard_patient
from medisynth.domain.people import DoctorDetails, PatientDetails
from tests.harness import Actor, Actors, Harness

DOCTOR = DoctorDetails(
    full_name="Dr Meera Joshi",
    specialization="General medicine",
    registration_number="MMC-2011-04521",
    registration_council="Maharashtra Medical Council",
)
PATIENT = PatientDetails(
    full_name="Ravi Kulkarni", date_of_birth=date(1979, 11, 2), sex="male", preferred_language="hi"
)


@dataclass(frozen=True)
class People:
    doctor_a: Actor
    doctor_b: Actor
    patient: Actor


def _uid(actor: Actor) -> UUID:
    assert actor.user_id is not None
    return UUID(actor.user_id)


@pytest.fixture(scope="module")
async def people(harness: Harness) -> AsyncGenerator[People]:
    actors = [await harness.create_user(n) for n in ("rls_doctor_a", "rls_doctor_b", "rls_pt")]
    try:
        for doctor in actors[:2]:
            async with harness.session_as(doctor) as session:
                await onboard_doctor(session, _uid(doctor), DOCTOR)
        async with harness.session_as(actors[2]) as session:
            await onboard_patient(session, _uid(actors[2]), PATIENT)
        yield People(*actors)
    finally:
        for actor in actors:
            await harness.delete_user(actor)


@pytest.fixture
async def newcomer(harness: Harness) -> AsyncGenerator[Actor]:
    actor = await harness.create_user("newcomer")
    yield actor
    await harness.delete_user(actor)


async def _insert_doctor_row(session: AsyncSession, user_id: UUID) -> None:
    await session.execute(
        text(
            "insert into public.doctors (user_id, full_name, specialization,"
            " registration_number, registration_council) values (:id, 'X', 'Y', 'Z', 'W')"
        ),
        {"id": user_id},
    )


async def _visible(harness: Harness, actor: Actor, table: str) -> set[str]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(text(f"select user_id::text from public.{table}"))  # noqa: S608
        return set(rows.scalars().all())


async def test_a_doctor_sees_only_their_own_doctor_row(harness: Harness, people: People) -> None:
    assert await _visible(harness, people.doctor_a, "doctors") == {people.doctor_a.user_id}
    assert await _visible(harness, people.doctor_b, "doctors") == {people.doctor_b.user_id}


async def test_a_patient_sees_no_doctor_rows(harness: Harness, people: People) -> None:
    assert await _visible(harness, people.patient, "doctors") == set()


async def test_anon_gets_no_doctor_rows(harness: Harness, actors: Actors, people: People) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        await _visible(harness, actors.anon, "doctors")


@pytest.mark.parametrize("table", ["patients", "profiles"])
async def test_a_doctor_with_no_access_grant_sees_no_patient_data(
    harness: Harness, people: People, table: str
) -> None:
    visible = await _visible(harness, people.doctor_a, table)

    assert people.patient.user_id not in visible
    assert visible <= {people.doctor_a.user_id}


async def test_a_doctor_can_update_their_own_registration_details(
    harness: Harness, people: People
) -> None:
    async with harness.session_as(people.doctor_a) as session:
        await session.execute(text("update public.doctors set specialization = 'Cardiology'"))
        changed = await session.scalar(text("select specialization from public.doctors"))
        await session.rollback()
    assert changed == "Cardiology"


async def test_a_doctor_cannot_change_another_doctors_row(harness: Harness, people: People) -> None:
    async with harness.session_as(people.doctor_a) as session:
        changed = await session.execute(
            text(
                "update public.doctors set full_name = 'Taken over' where user_id = :b"
                " returning user_id"
            ),
            {"b": _uid(people.doctor_b)},
        )
        assert changed.all() == []

    async with harness.session_as(people.doctor_b) as session:
        name = await session.scalar(text("select full_name from public.doctors"))
    assert name == DOCTOR.full_name


async def test_a_doctor_cannot_mark_their_registration_verified(
    harness: Harness, people: People
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(people.doctor_a) as session:
            await session.execute(text("update public.doctors set registration_verified = true"))


async def test_a_new_doctor_cannot_insert_a_verified_registration(
    harness: Harness, newcomer: Actor
) -> None:
    await harness.admin_execute(
        "insert into public.profiles (user_id, role) values (:id, 'doctor')",
        {"id": newcomer.user_id},
    )
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(newcomer) as session:
            await session.execute(
                text(
                    "insert into public.doctors (user_id, full_name, specialization,"
                    " registration_number, registration_council, registration_verified)"
                    " values (:id, 'X', 'Y', 'Z', 'W', true)"
                ),
                {"id": _uid(newcomer)},
            )


async def test_a_patient_cannot_become_a_doctor(harness: Harness, people: People) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.patient) as session:
            await _insert_doctor_row(session, _uid(people.patient))


async def test_a_user_cannot_create_a_doctor_row_for_someone_else(
    harness: Harness, people: People, newcomer: Actor
) -> None:
    await harness.admin_execute(
        "insert into public.profiles (user_id, role) values (:id, 'doctor')",
        {"id": newcomer.user_id},
    )
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.doctor_a) as session:
            await _insert_doctor_row(session, _uid(newcomer))
