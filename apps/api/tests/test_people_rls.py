"""RLS on ``profiles`` and ``patients`` (spec #23 §6.6), checked through the API's own
per-request session, plus Medical ID uniqueness in the database."""

from collections.abc import AsyncGenerator, Iterator
from dataclasses import dataclass
from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.db.people import onboard_patient
from medisynth.domain.medical_id import new_medical_id
from medisynth.domain.people import PatientDetails
from tests.harness import Actor, Actors, Harness

DETAILS = PatientDetails(
    full_name="Ravi Kulkarni", date_of_birth=date(1979, 11, 2), sex="male", preferred_language="hi"
)


@dataclass(frozen=True)
class TwoPatients:
    a: Actor
    b: Actor
    a_medical_id: str
    b_medical_id: str


def _uid(actor: Actor) -> UUID:
    assert actor.user_id is not None
    return UUID(actor.user_id)


async def _onboard(harness: Harness, actor: Actor, ids: Iterator[str] | None = None) -> str:
    async with harness.session_as(actor) as session:
        if ids is None:
            patient = await onboard_patient(session, _uid(actor), DETAILS)
        else:
            patient = await onboard_patient(session, _uid(actor), DETAILS, medical_ids=ids.__next__)
    return patient.medical_id


@pytest.fixture(scope="module")
async def patients(harness: Harness) -> AsyncGenerator[TwoPatients]:
    a = await harness.create_user("rls_patient_a")
    b = await harness.create_user("rls_patient_b")
    try:
        yield TwoPatients(a, b, await _onboard(harness, a), await _onboard(harness, b))
    finally:
        await harness.delete_user(a)
        await harness.delete_user(b)


@pytest.fixture
async def newcomer(harness: Harness) -> AsyncGenerator[Actor]:
    actor = await harness.create_user("newcomer")
    yield actor
    await harness.delete_user(actor)


async def _visible(harness: Harness, actor: Actor, table: str) -> set[str]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(text(f"select user_id::text from public.{table}"))  # noqa: S608
        return set(rows.scalars().all())


@pytest.mark.parametrize("table", ["profiles", "patients"])
async def test_a_patient_sees_only_their_own_row(
    harness: Harness, patients: TwoPatients, table: str
) -> None:
    assert await _visible(harness, patients.a, table) == {patients.a.user_id}
    assert await _visible(harness, patients.b, table) == {patients.b.user_id}


@pytest.mark.parametrize("table", ["profiles", "patients"])
async def test_anon_gets_nothing(
    harness: Harness, actors: Actors, patients: TwoPatients, table: str
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        await _visible(harness, actors.anon, table)


async def test_a_patient_cannot_change_another_patients_profile(
    harness: Harness, patients: TwoPatients
) -> None:
    async with harness.session_as(patients.a) as session:
        changed = await session.execute(
            text(
                "update public.patients set full_name = 'Taken over' where user_id = :b"
                " returning user_id"
            ),
            {"b": _uid(patients.b)},
        )
        assert changed.all() == []

    async with harness.session_as(patients.b) as session:
        name = await session.scalar(text("select full_name from public.patients"))
    assert name == DETAILS.full_name


async def test_a_patient_cannot_create_a_patient_row_for_someone_else(
    harness: Harness, patients: TwoPatients, newcomer: Actor
) -> None:
    await harness.admin_execute(
        "insert into public.profiles (user_id, role) values (:id, 'patient')",
        {"id": newcomer.user_id},
    )
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(patients.a) as session:
            await session.execute(
                text(
                    "insert into public.patients (user_id, medical_id, full_name, date_of_birth,"
                    " sex, preferred_language) values (:id, :mid, 'X', '1990-01-01', 'male', 'en')"
                ),
                {"id": _uid(newcomer), "mid": new_medical_id()},
            )


async def test_the_role_never_changes(harness: Harness, patients: TwoPatients) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a) as session:
            await session.execute(text("update public.profiles set role = 'doctor'"))


async def test_the_medical_id_never_changes(harness: Harness, patients: TwoPatients) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a) as session:
            await session.execute(text("update public.patients set medical_id = 'MS-0000-0000'"))


async def test_a_doctor_cannot_become_a_patient(harness: Harness, newcomer: Actor) -> None:
    await harness.admin_execute(
        "insert into public.profiles (user_id, role) values (:id, 'doctor')",
        {"id": newcomer.user_id},
    )
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(newcomer) as session:
            await session.execute(
                text(
                    "insert into public.patients (user_id, medical_id, full_name, date_of_birth,"
                    " sex, preferred_language) values (:id, :mid, 'X', '1990-01-01', 'male', 'en')"
                ),
                {"id": _uid(newcomer), "mid": new_medical_id()},
            )


async def test_the_database_refuses_a_malformed_medical_id(
    harness: Harness, newcomer: Actor
) -> None:
    with pytest.raises(DBAPIError, match="patients_medical_id_check"):
        await _onboard(harness, newcomer, iter(["MS-7K3Q-92XI"]))


async def test_a_medical_id_collision_gets_a_fresh_id(
    harness: Harness, patients: TwoPatients, newcomer: Actor
) -> None:
    fresh = new_medical_id()

    medical_id = await _onboard(harness, newcomer, iter([patients.a_medical_id, fresh]))

    assert medical_id == fresh
    assert medical_id != patients.a_medical_id
