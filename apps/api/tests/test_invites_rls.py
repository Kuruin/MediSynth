"""RLS on ``doctor_invites`` (spec #23 §6.3, §6.6), checked through the API's own per-request
session: a Patient sees, creates (with consent) and revokes only their own invites; Doctors and
``anon`` see none; nobody reads a token hash; and accepting goes only through
``public.accept_doctor_invite``, for the invited Doctor."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.db.consent import accept_terms
from medisynth.db.people import onboard_doctor, onboard_patient
from medisynth.domain.access_log import RequestOrigin
from medisynth.domain.invites import hash_invite_token, new_invite_token
from medisynth.domain.people import DoctorDetails, PatientDetails
from tests.harness import ANON, Actor, Harness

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
    doctor: Actor
    other_doctor: Actor
    patient_a: Actor
    patient_b: Actor
    unconsented: Actor


def _uid(actor: Actor) -> UUID:
    assert actor.user_id is not None
    return UUID(actor.user_id)


@pytest.fixture
async def people(harness: Harness) -> AsyncGenerator[People]:
    names = ("irls_doctor", "irls_doctor_b", "irls_patient_a", "irls_patient_b", "irls_patient_c")
    actors = [await harness.create_user(n) for n in names]
    try:
        for doctor in actors[:2]:
            async with harness.session_as(doctor) as session:
                await onboard_doctor(session, _uid(doctor), DOCTOR)
        for i, patient in enumerate(actors[2:]):
            async with harness.session_as(patient) as session:
                await onboard_patient(session, _uid(patient), PATIENT)
                if i < 2:
                    version = await session.scalar(text("select public.current_terms_version()"))
                    assert isinstance(version, str)
                    await accept_terms(session, _uid(patient), version, RequestOrigin())
        yield People(*actors)
    finally:
        for actor in actors:
            await harness.delete_user(actor)


async def _insert(session: AsyncSession, patient_id: UUID, email: str | None, token: str) -> UUID:
    return (
        await session.execute(
            text(
                "insert into public.doctor_invites (patient_id, email, token_hash, duration)"
                " values (:p, :e, :h, '30d') returning id"
            ),
            {"p": patient_id, "e": email, "h": hash_invite_token(token)},
        )
    ).scalar_one()


async def _invite(harness: Harness, patient: Actor, doctor: Actor) -> tuple[UUID, str]:
    token = new_invite_token()
    async with harness.session_as(patient) as session:
        return await _insert(session, _uid(patient), doctor.email, token), token


async def _visible(harness: Harness, actor: Actor) -> set[str]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(text("select id::text from public.doctor_invites"))
        return set(rows.scalars().all())


async def _accept(harness: Harness, actor: Actor, token: str) -> UUID:
    async with harness.session_as(actor) as session:
        return (
            await session.execute(
                text("select public.accept_doctor_invite(:h)"), {"h": hash_invite_token(token)}
            )
        ).scalar_one()


# Reading


async def test_a_patient_sees_only_their_own_invites_and_doctors_see_none(
    harness: Harness, people: People
) -> None:
    invite_id, _ = await _invite(harness, people.patient_a, people.doctor)

    assert await _visible(harness, people.patient_a) == {str(invite_id)}
    assert await _visible(harness, people.patient_b) == set()
    assert await _visible(harness, people.doctor) == set()


async def test_anon_cannot_read_invites(harness: Harness, people: People) -> None:
    await _invite(harness, people.patient_a, people.doctor)

    with pytest.raises(DBAPIError, match="permission denied"):
        await _visible(harness, ANON)


async def test_nobody_reads_a_token_hash(harness: Harness, people: People) -> None:
    await _invite(harness, people.patient_a, people.doctor)

    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(people.patient_a) as session:
            await session.execute(text("select token_hash from public.doctor_invites"))


# Writing


async def test_a_patient_cannot_invite_for_someone_else(harness: Harness, people: People) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.patient_b) as session:
            await _insert(session, _uid(people.patient_a), people.doctor.email, new_invite_token())


async def test_inviting_needs_processing_consent(harness: Harness, people: People) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.unconsented) as session:
            await _insert(
                session, _uid(people.unconsented), people.doctor.email, new_invite_token()
            )


async def test_a_doctor_cannot_create_invites(harness: Harness, people: People) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.doctor) as session:
            await _insert(session, _uid(people.doctor), people.other_doctor.email, "t")


async def test_only_the_patient_revokes_and_only_open_invites(
    harness: Harness, people: People
) -> None:
    invite_id, token = await _invite(harness, people.patient_a, people.doctor)
    revoke = text("update public.doctor_invites set revoked_at = now() where id = :id")

    for other in (people.patient_b, people.doctor):
        async with harness.session_as(other) as session:
            assert (await session.execute(revoke, {"id": invite_id})).rowcount == 0  # type: ignore[attr-defined]

    await _accept(harness, people.doctor, token)
    async with harness.session_as(people.patient_a) as session:
        assert (await session.execute(revoke, {"id": invite_id})).rowcount == 0  # type: ignore[attr-defined]


async def test_the_patient_cannot_mark_an_invite_accepted(harness: Harness, people: People) -> None:
    invite_id, _ = await _invite(harness, people.patient_a, people.doctor)

    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(people.patient_a) as session:
            await session.execute(
                text("update public.doctor_invites set accepted_at = now() where id = :id"),
                {"id": invite_id},
            )


async def test_invites_cannot_be_deleted(harness: Harness, people: People) -> None:
    invite_id, _ = await _invite(harness, people.patient_a, people.doctor)

    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(people.patient_a) as session:
            await session.execute(
                text("delete from public.doctor_invites where id = :id"), {"id": invite_id}
            )


# Accepting


async def test_accepting_creates_an_invite_grant_the_doctor_and_patient_both_see(
    harness: Harness, people: People
) -> None:
    _, token = await _invite(harness, people.patient_a, people.doctor)

    grant_id = await _accept(harness, people.doctor, token)

    sql = text("select source, patient_id from public.access_grants where id = :id")
    for actor in (people.doctor, people.patient_a):
        async with harness.session_as(actor) as session:
            row = (await session.execute(sql, {"id": grant_id})).one()
            assert (row.source, row.patient_id) == ("invite", _uid(people.patient_a))
    async with harness.session_as(people.doctor) as session:
        assert await session.scalar(
            text("select public.has_active_grant(:p)"), {"p": _uid(people.patient_a)}
        )


async def test_only_the_invited_doctor_can_accept(harness: Harness, people: People) -> None:
    _, token = await _invite(harness, people.patient_a, people.doctor)

    with pytest.raises(DBAPIError, match="invite_wrong_email"):
        await _accept(harness, people.other_doctor, token)
    with pytest.raises(DBAPIError, match="invite_not_found"):
        await _accept(harness, people.patient_b, token)
    with pytest.raises(DBAPIError, match="permission denied"):
        await _accept(harness, ANON, token)


async def test_a_doctor_still_cannot_grant_themselves_access(
    harness: Harness, people: People
) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(people.doctor) as session:
            await session.execute(
                text(
                    "insert into public.access_grants (patient_id, doctor_id, source, expires_at)"
                    " values (:p, :d, 'invite', now() + interval '30 days')"
                ),
                {"p": _uid(people.patient_a), "d": _uid(people.doctor)},
            )
