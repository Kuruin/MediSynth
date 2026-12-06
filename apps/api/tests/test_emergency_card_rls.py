"""RLS on ``emergency_cards`` (spec #23 §6.4, §6.6), through the API's own per-request
session: a Patient reads and writes only their own card, needs current Processing consent to
write it, and can't set the public token; a Doctor and ``anon`` see nothing."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.db.consent import accept_terms
from medisynth.db.emergency_card import save_card
from medisynth.db.people import onboard_patient
from medisynth.domain.access_log import RequestOrigin
from medisynth.domain.emergency_card import EmergencyCardFields, TextAnswer
from medisynth.domain.people import PatientDetails
from tests.harness import Actor, Actors, Harness

DETAILS = PatientDetails(
    full_name="Kavya Rao", date_of_birth=date(1995, 8, 2), sex="female", preferred_language="en"
)
FIELDS = EmergencyCardFields(blood_thinners=TextAnswer(state="none_known"))


@dataclass(frozen=True)
class Patients:
    a: Actor
    b: Actor
    unconsented: Actor


def _uid(actor: Actor) -> UUID:
    assert actor.user_id is not None
    return UUID(actor.user_id)


async def _onboard(harness: Harness, actor: Actor, *, consent: bool) -> None:
    async with harness.session_as(actor) as session:
        await onboard_patient(session, _uid(actor), DETAILS)
        if consent:
            version = await session.scalar(text("select public.current_terms_version()"))
            assert isinstance(version, str)
            await accept_terms(session, _uid(actor), version, RequestOrigin())


@pytest.fixture(scope="module")
async def patients(harness: Harness) -> AsyncGenerator[Patients]:
    a = await harness.create_user("card_rls_a")
    b = await harness.create_user("card_rls_b")
    unconsented = await harness.create_user("card_rls_unconsented")
    try:
        await _onboard(harness, a, consent=True)
        await _onboard(harness, b, consent=True)
        await _onboard(harness, unconsented, consent=False)
        for actor in (a, b):
            async with harness.session_as(actor) as session:
                await save_card(session, _uid(actor), FIELDS, RequestOrigin())
        yield Patients(a, b, unconsented)
    finally:
        for actor in (a, b, unconsented):
            await harness.delete_user(actor)


async def _visible_cards(harness: Harness, actor: Actor) -> set[str]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(text("select patient_id::text from public.emergency_cards"))
        return set(rows.scalars().all())


async def test_a_patient_reads_only_their_own_card(harness: Harness, patients: Patients) -> None:
    assert await _visible_cards(harness, patients.a) == {patients.a.user_id}
    assert await _visible_cards(harness, patients.b) == {patients.b.user_id}


async def test_a_doctor_and_anon_read_no_cards(
    harness: Harness, patients: Patients, actors: Actors
) -> None:
    assert await _visible_cards(harness, actors.doctor) == set()
    with pytest.raises(DBAPIError, match="permission denied"):
        await _visible_cards(harness, actors.anon)


async def test_a_patient_cannot_change_another_patients_card(
    harness: Harness, patients: Patients
) -> None:
    async with harness.session_as(patients.a) as session:
        changed = await session.execute(
            text(
                "update public.emergency_cards set active = true, fields = '{}'"
                " where patient_id = :b"
            ),
            {"b": patients.b.user_id},
        )
    assert changed.rowcount == 0  # pyright: ignore[reportAttributeAccessIssue]


async def test_a_patient_cannot_create_a_card_for_another_patient(
    harness: Harness, patients: Patients
) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(patients.a) as session:
            await session.execute(
                text("insert into public.emergency_cards (patient_id) values (:id)"),
                {"id": patients.unconsented.user_id},
            )


async def test_a_patient_without_consent_cannot_create_a_card(
    harness: Harness, patients: Patients
) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(patients.unconsented) as session:
            await session.execute(
                text("insert into public.emergency_cards (patient_id) values (:id)"),
                {"id": patients.unconsented.user_id},
            )


@pytest.mark.parametrize(
    "sql",
    [
        "update public.emergency_cards set token_hash = sha256('guess') where patient_id = :id",
        "select token_hash from public.emergency_cards where patient_id = :id",
        "delete from public.emergency_cards where patient_id = :id",
    ],
)
async def test_a_patient_cannot_touch_the_token_or_delete_the_card(
    harness: Harness, patients: Patients, sql: str
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a) as session:
            await session.execute(text(sql), {"id": patients.a.user_id})
