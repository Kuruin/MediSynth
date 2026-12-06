"""Who can read the Access log (spec #23 §6.5, §6.6, story 26), checked through the API's own
per-request session: a Patient reads only their own rows, Doctors and ``anon`` read nothing,
and a Doctor's name is shown only to a Patient whose log names that Doctor."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.db.access_log import read_access_log
from medisynth.db.consent import accept_terms
from medisynth.db.people import onboard_doctor, onboard_patient
from medisynth.domain.access_log import RequestOrigin
from medisynth.domain.people import DoctorDetails, PatientDetails
from tests.harness import Actor, Actors, Harness

PATIENT = PatientDetails(
    full_name="Ravi Kulkarni", date_of_birth=date(1979, 2, 1), sex="male", preferred_language="hi"
)
DOCTOR = DoctorDetails(
    full_name="Dr Farah Siddiqui",
    specialization="Endocrinology",
    registration_number="DMC-2015-30219",
    registration_council="Delhi Medical Council",
)


@dataclass(frozen=True)
class People:
    a: Actor
    b: Actor
    doctor: Actor


def _uid(actor: Actor) -> UUID:
    assert actor.user_id is not None
    return UUID(actor.user_id)


async def _patient(harness: Harness, name: str) -> Actor:
    actor = await harness.create_user(name)
    async with harness.session_as(actor) as session:
        await onboard_patient(session, _uid(actor), PATIENT)
        version = await session.scalar(text("select public.current_terms_version()"))
        assert isinstance(version, str)
        await accept_terms(session, _uid(actor), version, RequestOrigin())
    return actor


@pytest.fixture(scope="module")
async def people(harness: Harness) -> AsyncGenerator[People]:
    a = await _patient(harness, "access_log_rls_a")
    b = await _patient(harness, "access_log_rls_b")
    doctor = await harness.create_user("access_log_rls_doctor")
    try:
        async with harness.session_as(doctor) as session:
            await onboard_doctor(session, _uid(doctor), DOCTOR)
        # The Doctor appears in A's log only.
        await harness.admin_execute(
            "insert into public.access_log (patient_id, actor_type, actor_id, action)"
            " values (:a, 'doctor', :d, 'request.create')",
            {"a": _uid(a), "d": _uid(doctor)},
        )
        yield People(a, b, doctor)
    finally:
        for actor in (a, b, doctor):
            await harness.delete_user(actor)


async def test_a_patient_reads_only_their_own_rows(harness: Harness, people: People) -> None:
    async with harness.session_as(people.b) as session:
        own = await read_access_log(session, _uid(people.b), limit=100)
        asked_for_a = await read_access_log(session, _uid(people.a), limit=100)

    assert [e.action for e in own] == ["consent.accept"]
    assert asked_for_a == []


async def test_a_doctor_reads_no_rows_even_where_they_are_the_actor(
    harness: Harness, people: People
) -> None:
    async with harness.session_as(people.doctor) as session:
        rows = (await session.execute(text("select id from public.access_log"))).all()
        patient_a = await read_access_log(session, _uid(people.a), limit=100)

    assert rows == []
    assert patient_a == []


async def test_anon_reads_nothing(harness: Harness, actors: Actors, people: People) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actors.anon) as session:
            await session.execute(text("select id from public.access_log"))


async def _doctor_name(harness: Harness, actor: Actor, doctor: Actor) -> str | None:
    async with harness.session_as(actor) as session:
        return await session.scalar(
            text("select public.access_log_doctor_name(:d)"), {"d": _uid(doctor)}
        )


async def test_a_patient_sees_the_name_of_a_doctor_in_their_log(
    harness: Harness, people: People
) -> None:
    assert await _doctor_name(harness, people.a, people.doctor) == "Dr Farah Siddiqui"


@pytest.mark.parametrize("who", ["b", "doctor"])
async def test_no_one_else_learns_a_doctors_name_from_the_log(
    harness: Harness, people: People, who: str
) -> None:
    """B's log does not name the Doctor, and a Doctor has no Access log of their own."""
    actor = people.b if who == "b" else people.doctor
    assert await _doctor_name(harness, actor, people.doctor) is None


async def test_anon_cannot_look_up_doctor_names(
    harness: Harness, actors: Actors, people: People
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        await _doctor_name(harness, actors.anon, people.doctor)
