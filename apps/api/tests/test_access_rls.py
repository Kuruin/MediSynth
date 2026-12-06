"""RLS on ``access_requests`` and ``access_grants`` (spec #23 §6.3, §6.6), checked through the
API's own per-request session: a Doctor sees only their own requests and grants, a Patient sees
only requests to them, and only the Patient decides. Also the Doctor-facing rules that come with
them: which Doctors a Patient sees, which Patients a Doctor sees, and Doctor Access log rows."""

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
    patient_a: Actor
    patient_b: Actor
    medical_id_a: str


def _uid(actor: Actor) -> UUID:
    assert actor.user_id is not None
    return UUID(actor.user_id)


@pytest.fixture
async def people(harness: Harness) -> AsyncGenerator[People]:
    names = ("arls_doctor_a", "arls_doctor_b", "arls_patient_a", "arls_patient_b")
    actors = [await harness.create_user(n) for n in names]
    try:
        for doctor in actors[:2]:
            async with harness.session_as(doctor) as session:
                await onboard_doctor(session, _uid(doctor), DOCTOR)
        medical_ids: list[str] = []
        for patient in actors[2:]:
            async with harness.session_as(patient) as session:
                medical_ids.append(
                    (await onboard_patient(session, _uid(patient), PATIENT)).medical_id
                )
        yield People(*actors, medical_id_a=medical_ids[0])
    finally:
        for actor in actors:
            await harness.delete_user(actor)


async def _ask(session: AsyncSession, doctor: Actor, patient: Actor) -> UUID:
    return (
        await session.execute(
            text(
                "insert into public.access_requests (doctor_id, patient_id)"
                " values (:d, :p) returning id"
            ),
            {"d": _uid(doctor), "p": _uid(patient)},
        )
    ).scalar_one()


async def _requests_and_grants(harness: Harness, people: People) -> None:
    """Doctor A asked Patient A (pending) and holds a grant from Patient B."""
    async with harness.session_as(people.doctor_a) as session:
        await _ask(session, people.doctor_a, people.patient_a)
    await _grant(harness, people.patient_b, people.doctor_a)


async def _grant(harness: Harness, patient: Actor, doctor: Actor) -> UUID:
    async with harness.session_as(patient) as session:
        return (
            await session.execute(
                text(
                    "insert into public.access_grants (patient_id, doctor_id, source, expires_at)"
                    " values (:p, :d, 'request', now() + interval '30 days') returning id"
                ),
                {"p": _uid(patient), "d": _uid(doctor)},
            )
        ).scalar_one()


async def _visible(harness: Harness, actor: Actor, sql: str) -> set[tuple[str, ...]]:
    async with harness.session_as(actor) as session:
        return {tuple(row) for row in await session.execute(text(sql))}


REQUESTS = "select doctor_id::text, patient_id::text from public.access_requests"
GRANTS = "select doctor_id::text, patient_id::text from public.access_grants"


# Who sees which requests and grants


async def test_a_doctor_sees_only_their_own_requests_and_grants(
    harness: Harness, people: People
) -> None:
    await _requests_and_grants(harness, people)

    assert await _visible(harness, people.doctor_a, REQUESTS) == {
        (people.doctor_a.user_id, people.patient_a.user_id)
    }
    assert await _visible(harness, people.doctor_a, GRANTS) == {
        (people.doctor_a.user_id, people.patient_b.user_id)
    }
    assert await _visible(harness, people.doctor_b, REQUESTS) == set()
    assert await _visible(harness, people.doctor_b, GRANTS) == set()


async def test_a_patient_sees_only_requests_and_grants_to_them(
    harness: Harness, people: People
) -> None:
    await _requests_and_grants(harness, people)

    assert await _visible(harness, people.patient_a, REQUESTS) == {
        (people.doctor_a.user_id, people.patient_a.user_id)
    }
    assert await _visible(harness, people.patient_a, GRANTS) == set()
    assert await _visible(harness, people.patient_b, REQUESTS) == set()
    assert await _visible(harness, people.patient_b, GRANTS) == {
        (people.doctor_a.user_id, people.patient_b.user_id)
    }


@pytest.mark.parametrize("table", ["access_requests", "access_grants"])
async def test_anon_gets_nothing(
    harness: Harness, actors: Actors, people: People, table: str
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        await _visible(harness, actors.anon, f"select * from public.{table}")  # noqa: S608


# Who may ask and decide


async def test_a_doctor_cannot_ask_in_another_doctors_name(
    harness: Harness, people: People
) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.doctor_a) as session:
            await _ask(session, people.doctor_b, people.patient_a)


async def test_a_patient_cannot_ask_for_access(harness: Harness, people: People) -> None:
    with pytest.raises(DBAPIError, match="foreign key"):
        async with harness.session_as(people.patient_b) as session:
            await _ask(session, people.patient_b, people.patient_a)


async def test_a_doctor_cannot_create_an_already_approved_request(
    harness: Harness, people: People
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(people.doctor_a) as session:
            await session.execute(
                text(
                    "insert into public.access_requests (doctor_id, patient_id, status)"
                    " values (:d, :p, 'approved')"
                ),
                {"d": _uid(people.doctor_a), "p": _uid(people.patient_a)},
            )


async def test_the_database_allows_one_pending_request_per_doctor_and_patient(
    harness: Harness, people: People
) -> None:
    with pytest.raises(DBAPIError, match="access_requests_one_pending"):
        async with harness.session_as(people.doctor_a) as session:
            await _ask(session, people.doctor_a, people.patient_a)
            await _ask(session, people.doctor_a, people.patient_a)


async def test_the_database_refuses_a_request_within_24_hours_of_a_decline(
    harness: Harness, people: People
) -> None:
    async with harness.session_as(people.doctor_a) as session:
        request_id = await _ask(session, people.doctor_a, people.patient_a)
    async with harness.session_as(people.patient_a) as session:
        await session.execute(
            text(
                "update public.access_requests set status = 'declined', decided_at = now()"
                " where id = :id"
            ),
            {"id": request_id},
        )

    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.doctor_a) as session:
            await _ask(session, people.doctor_a, people.patient_a)


async def test_a_doctor_cannot_approve_their_own_request(harness: Harness, people: People) -> None:
    async with harness.session_as(people.doctor_a) as session:
        request_id = await _ask(session, people.doctor_a, people.patient_a)

    async with harness.session_as(people.doctor_a) as session:
        changed = await session.execute(
            text(
                "update public.access_requests set status = 'approved', decided_at = now()"
                " where id = :id returning id"
            ),
            {"id": request_id},
        )
        assert changed.all() == []


async def test_a_patient_cannot_decide_another_patients_request(
    harness: Harness, people: People
) -> None:
    async with harness.session_as(people.doctor_a) as session:
        request_id = await _ask(session, people.doctor_a, people.patient_a)

    async with harness.session_as(people.patient_b) as session:
        changed = await session.execute(
            text(
                "update public.access_requests set status = 'declined', decided_at = now()"
                " where id = :id returning id"
            ),
            {"id": request_id},
        )
        assert changed.all() == []


@pytest.mark.parametrize("by", ["doctor", "other_patient"])
async def test_only_the_patient_can_grant_access_to_their_record(
    harness: Harness, people: People, by: str
) -> None:
    actor = people.doctor_a if by == "doctor" else people.patient_b
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(actor) as session:
            await session.execute(
                text(
                    "insert into public.access_grants (patient_id, doctor_id, source, expires_at)"
                    " values (:p, :d, 'request', now() + interval '7 days')"
                ),
                {"p": _uid(people.patient_a), "d": _uid(people.doctor_a)},
            )


# Revoking a grant (#44)

REVOKE = "update public.access_grants set revoked_at = now() where id = :id returning id"


async def _revoked_at(harness: Harness, patient: Actor) -> list[object]:
    async with harness.session_as(patient) as session:
        return list(
            (await session.execute(text("select revoked_at from public.access_grants"))).scalars()
        )


async def test_a_patient_revokes_their_own_grant(harness: Harness, people: People) -> None:
    grant_id = await _grant(harness, people.patient_a, people.doctor_a)

    async with harness.session_as(people.patient_a) as session:
        changed = (await session.execute(text(REVOKE), {"id": grant_id})).all()

    assert len(changed) == 1
    async with harness.session_as(people.doctor_a) as session:
        active = await session.scalar(
            text("select public.has_active_grant(:p)"), {"p": _uid(people.patient_a)}
        )
    assert active is False


@pytest.mark.parametrize("by", ["doctor", "other_patient"])
async def test_only_the_patient_can_revoke_their_grant(
    harness: Harness, people: People, by: str
) -> None:
    grant_id = await _grant(harness, people.patient_a, people.doctor_a)
    actor = people.doctor_a if by == "doctor" else people.patient_b

    async with harness.session_as(actor) as session:
        changed = (await session.execute(text(REVOKE), {"id": grant_id})).all()

    assert changed == []
    assert await _revoked_at(harness, people.patient_a) == [None]


@pytest.mark.parametrize("by", ["doctor", "patient"])
async def test_nobody_can_extend_a_grant(harness: Harness, people: People, by: str) -> None:
    await _grant(harness, people.patient_a, people.doctor_a)
    actor = people.doctor_a if by == "doctor" else people.patient_a
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actor) as session:
            await session.execute(
                text("update public.access_grants set expires_at = now() + interval '9 years'")
            )


async def test_a_revoked_grant_cannot_be_restored(harness: Harness, people: People) -> None:
    grant_id = await _grant(harness, people.patient_a, people.doctor_a)
    async with harness.session_as(people.patient_a) as session:
        await session.execute(text(REVOKE), {"id": grant_id})

    async with harness.session_as(people.patient_a) as session:
        changed = await session.execute(
            text("update public.access_grants set revoked_at = null where id = :id returning id"),
            {"id": grant_id},
        )
        assert changed.all() == []


async def test_a_grant_cannot_be_revoked_with_a_future_date(
    harness: Harness, people: People
) -> None:
    grant_id = await _grant(harness, people.patient_a, people.doctor_a)
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.patient_a) as session:
            await session.execute(
                text(
                    "update public.access_grants set revoked_at = now() + interval '1 day'"
                    " where id = :id"
                ),
                {"id": grant_id},
            )


# Which Doctors a Patient sees, and which Patients a Doctor sees

DOCTORS = "select user_id::text from public.doctors"
GRANTED = "select patient_id::text from public.my_granted_patients()"
"""What a Doctor sees of Patients: only through this definer, only with an active grant."""


async def test_a_patient_sees_the_doctors_who_asked_them_and_no_others(
    harness: Harness, people: People
) -> None:
    await _requests_and_grants(harness, people)

    assert await _visible(harness, people.patient_a, DOCTORS) == {(people.doctor_a.user_id,)}
    assert await _visible(harness, people.patient_b, DOCTORS) == {(people.doctor_a.user_id,)}


async def test_a_doctor_sees_a_patient_only_with_an_active_grant(
    harness: Harness, people: People
) -> None:
    await _requests_and_grants(harness, people)

    assert await _visible(harness, people.doctor_a, GRANTED) == {(people.patient_b.user_id,)}
    assert await _visible(harness, people.doctor_b, GRANTED) == set()


async def test_a_granted_doctor_sees_only_the_patients_name_and_medical_id(
    harness: Harness, people: People
) -> None:
    await _grant(harness, people.patient_a, people.doctor_a)

    async with harness.session_as(people.doctor_a) as session:
        # No row of the table itself: date of birth, sex and language stay with the Patient.
        table = await session.execute(
            text("select date_of_birth, sex, preferred_language from public.patients")
        )
        assert table.all() == []
        granted = await session.execute(text("select * from public.my_granted_patients()"))
        assert list(granted.keys()) == ["patient_id", "medical_id", "full_name"]
        assert [tuple(map(str, row)) for row in granted] == [
            (people.patient_a.user_id, people.medical_id_a, "Ravi Kulkarni")
        ]


async def test_a_patient_sees_nobody_through_the_doctors_function(
    harness: Harness, people: People
) -> None:
    await _requests_and_grants(harness, people)

    assert await _visible(harness, people.patient_b, GRANTED) == set()


@pytest.mark.parametrize(
    "change",
    ["revoked_at = now()", "granted_at = now() - interval '2 days', expires_at = now()"],
    ids=["revoked", "expired"],
)
async def test_a_revoked_or_expired_grant_shows_the_doctor_nothing(
    harness: Harness, people: People, change: str
) -> None:
    grant_id = await _grant(harness, people.patient_a, people.doctor_a)
    await harness.admin_execute(
        f"update public.access_grants set {change} where id = :id",  # noqa: S608
        {"id": grant_id},
    )

    assert await _visible(harness, people.doctor_a, GRANTED) == set()
    async with harness.session_as(people.doctor_a) as session:
        active = await session.scalar(
            text("select public.has_active_grant(:p)"), {"p": _uid(people.patient_a)}
        )
    assert active is False


async def test_only_a_doctor_can_look_up_a_medical_id(harness: Harness, people: People) -> None:
    lookup = "select public.patient_id_for_medical_id(:m)::text"
    async with harness.session_as(people.doctor_b) as session:
        found = await session.scalar(text(lookup), {"m": people.medical_id_a})
    async with harness.session_as(people.patient_b) as session:
        hidden = await session.scalar(text(lookup), {"m": people.medical_id_a})

    assert found == people.patient_a.user_id
    assert hidden is None


async def test_anon_cannot_look_up_a_medical_id(
    harness: Harness, actors: Actors, people: People
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actors.anon) as session:
            await session.execute(
                text("select public.patient_id_for_medical_id(:m)"), {"m": people.medical_id_a}
            )


# Doctor rows in the Access log


async def _doctor_log_row(session: AsyncSession, doctor: Actor, patient: Actor) -> None:
    await session.execute(
        text(
            "insert into public.access_log (patient_id, actor_type, actor_id, action)"
            " values (:p, 'doctor', :d, 'request.create')"
        ),
        {"p": _uid(patient), "d": _uid(doctor)},
    )


async def test_a_doctor_logs_actions_about_a_patient_they_asked_or_were_granted(
    harness: Harness, people: People
) -> None:
    await _requests_and_grants(harness, people)

    async with harness.session_as(people.doctor_a) as session:
        await _doctor_log_row(session, people.doctor_a, people.patient_a)
        await _doctor_log_row(session, people.doctor_a, people.patient_b)
        await session.rollback()


@pytest.mark.parametrize("forgery", ["unrelated_patient", "other_doctor"])
async def test_a_doctor_cannot_forge_access_log_rows(
    harness: Harness, people: People, forgery: str
) -> None:
    await _requests_and_grants(harness, people)
    doctor = people.doctor_b if forgery == "unrelated_patient" else people.doctor_a
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.doctor_b) as session:
            await _doctor_log_row(session, doctor, people.patient_a)
