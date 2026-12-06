"""The public Emergency card path in the database (spec #23 §5, §6.4, §6.6; ADR 0003):
``anon`` reads a card only through ``get_emergency_card(token)``, which answers for an active
card's current token alone, and can call nothing else in ``public``."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import date
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.db.consent import accept_terms
from medisynth.db.emergency_card import activate_card, issue_token, save_card
from medisynth.db.people import onboard_patient
from medisynth.domain.access_log import RequestOrigin
from medisynth.domain.emergency_card import (
    AllergiesAnswer,
    Allergy,
    BloodGroupAnswer,
    ConditionsAnswer,
    ContactsAnswer,
    EmergencyCardFields,
    EmergencyContact,
    TextAnswer,
)
from medisynth.domain.people import PatientDetails
from tests.harness import Actor, Actors, Harness

DETAILS = PatientDetails(
    full_name="Meera Joshi", date_of_birth=date(1960, 1, 1), sex="female", preferred_language="mr"
)
FIELDS = EmergencyCardFields(
    allergies=AllergiesAnswer(
        state="value", value=[Allergy(substance="Sulfa drugs", reaction="Hives")]
    ),
    blood_thinners=TextAnswer(state="value", value="Warfarin 5 mg"),
    critical_conditions=ConditionsAnswer(state="none_known"),
    medications=TextAnswer(state="value", value="Metformin", visible=False),
    blood_group=BloodGroupAnswer(state="value", value="O+", visible=True),
    emergency_contacts=ContactsAnswer(
        state="value", value=[EmergencyContact(name="Anil Joshi", phone="+91 98200 00000")]
    ),
)


def _uid(actor: Actor) -> UUID:
    assert actor.user_id is not None
    return UUID(actor.user_id)


async def _consented(harness: Harness, actor: Actor) -> None:
    async with harness.session_as(actor) as session:
        await onboard_patient(session, _uid(actor), DETAILS)
        version = await session.scalar(text("select public.current_terms_version()"))
        assert isinstance(version, str)
        await accept_terms(session, _uid(actor), version, RequestOrigin())


@dataclass(frozen=True)
class Cards:
    active: Actor
    inactive: Actor


@pytest.fixture(scope="module")
async def cards(harness: Harness) -> AsyncGenerator[Cards]:
    active = await harness.create_user("public_card_active")
    inactive = await harness.create_user("public_card_inactive")
    try:
        for actor in (active, inactive):
            await _consented(harness, actor)
            async with harness.session_as(actor) as session:
                await save_card(session, _uid(actor), FIELDS, RequestOrigin())
        async with harness.session_as(active) as session:
            await activate_card(session, _uid(active), RequestOrigin())
        yield Cards(active, inactive)
    finally:
        await harness.delete_user(active)
        await harness.delete_user(inactive)


async def _issue(harness: Harness, actor: Actor) -> str | None:
    async with harness.session_as(actor) as session:
        return await issue_token(session)


async def _read_as_anon(harness: Harness, actors: Actors, token: str) -> list[dict[str, Any]]:
    async with harness.session_as(actors.anon) as session:
        rows = await session.execute(
            text("select * from public.get_emergency_card(:token, cast(:ip as inet), :ua)"),
            {"token": token, "ip": "203.0.113.7", "ua": "Scanner/1.0"},
        )
        return [dict(row._mapping) for row in rows]  # pyright: ignore[reportPrivateUsage]


async def _views(harness: Harness, actor: Actor) -> list[tuple[Any, ...]]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(
            text(
                "select actor_type, actor_id, target_type, target_id::text, host(ip), user_agent"
                " from public.access_log where action = 'emergency_card.view' order by at"
            )
        )
        return [tuple(row) for row in rows]


async def test_anon_reads_an_active_card_by_its_token_and_the_view_is_logged(
    harness: Harness, actors: Actors, cards: Cards
) -> None:
    token = await _issue(harness, cards.active)
    assert token is not None
    before = len(await _views(harness, cards.active))

    rows = await _read_as_anon(harness, actors, token)

    assert len(rows) == 1
    card = rows[0]
    assert card["full_name"] == "Meera Joshi"
    assert card["sex"] == "female"
    assert card["preferred_language"] == "mr"
    assert card["age"] >= 66
    assert "date_of_birth" not in card and "patient_id" not in card
    views = await _views(harness, cards.active)
    assert len(views) == before + 1
    assert views[-1] == (
        "emergency_public",
        None,
        "emergency_card",
        cards.active.user_id,
        "203.0.113.7",
        "Scanner/1.0",
    )


async def test_only_visible_answered_fields_leave_the_database(
    harness: Harness, actors: Actors, cards: Cards
) -> None:
    token = await _issue(harness, cards.active)
    assert token is not None

    fields = (await _read_as_anon(harness, actors, token))[0]["fields"]

    assert set(fields) == {
        "allergies",
        "blood_thinners",
        "critical_conditions",
        "blood_group",
        "emergency_contacts",
    }
    assert "Metformin" not in str(fields)  # hidden by the Patient
    assert fields["blood_thinners"]["value"] == "Warfarin 5 mg"


async def test_a_regenerated_token_returns_nothing(
    harness: Harness, actors: Actors, cards: Cards
) -> None:
    old = await _issue(harness, cards.active)
    new = await _issue(harness, cards.active)
    assert old is not None and new is not None and old != new
    before = len(await _views(harness, cards.active))

    assert await _read_as_anon(harness, actors, old) == []
    assert len(await _read_as_anon(harness, actors, new)) == 1
    assert len(await _views(harness, cards.active)) == before + 1  # a miss isn't logged


async def test_an_inactive_card_gets_no_token_and_returns_nothing(
    harness: Harness, actors: Actors, cards: Cards
) -> None:
    assert await _issue(harness, cards.inactive) is None
    # Even a token planted on an inactive card is refused.
    planted = "x" * 43
    await harness.admin_execute(
        "update public.emergency_cards set token_hash = sha256(convert_to(:t, 'UTF8'))"
        " where patient_id = :id",
        {"t": planted, "id": _uid(cards.inactive)},
    )

    assert await _read_as_anon(harness, actors, planted) == []


@pytest.mark.parametrize("token", ["", "short", "y" * 43, "z" * 4000])
async def test_an_unknown_token_returns_nothing(
    harness: Harness, actors: Actors, cards: Cards, token: str
) -> None:
    assert await _read_as_anon(harness, actors, token) == []


async def test_a_patient_cannot_read_their_card_through_the_public_function(
    harness: Harness, cards: Cards
) -> None:
    token = await _issue(harness, cards.active)
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(cards.active) as session:
            await session.execute(text("select * from public.get_emergency_card(:t)"), {"t": token})


async def test_anon_can_call_nothing_else(harness: Harness, actors: Actors) -> None:
    """Every schema of ours anon could reach: ``public`` (the Data API), ``procrastinate`` (the
    job queue) and ``storage`` (Supabase Storage, which runs anon requests as ``anon``)."""
    async with harness.session_as(actors.anon) as session:
        functions = await session.execute(
            text(
                "select n.nspname || '.' || p.proname from pg_proc p"
                " join pg_namespace n on n.oid = p.pronamespace"
                " where n.nspname in ('public', 'procrastinate')"
                " and has_function_privilege('anon', p.oid, 'execute')"
            )
        )
        relations = await session.execute(
            text(
                "select n.nspname || '.' || c.relname from pg_class c"
                " join pg_namespace n on n.oid = c.relnamespace"
                " where n.nspname in ('public', 'procrastinate')"
                " and (has_table_privilege('anon', c.oid,"
                "      'select, insert, update, delete, truncate, references, trigger')"
                "   or (c.relkind = 'S' and has_sequence_privilege('anon', c.oid, 'usage')))"
            )
        )
        # The public Emergency card and Share link views (#46): nothing else.
        assert set(functions.scalars().all()) == {
            "public.get_emergency_card",
            "public.get_shared_record",
        }
        assert relations.scalars().all() == []
        assert (
            await session.scalar(
                text("select has_schema_privilege('anon', 'procrastinate', 'usage')")
            )
            is False
        )

        # Storage: Supabase grants anon its tables and helper functions; RLS keeps them empty.
        # So no anon-callable SECURITY DEFINER function, RLS on every table anon may touch,
        # and no policy that applies to anon.
        storage_definers = await session.execute(
            text(
                "select p.proname from pg_proc p"
                " where p.pronamespace = 'storage'::regnamespace and p.prosecdef"
                " and has_function_privilege('anon', p.oid, 'execute')"
            )
        )
        storage_without_rls = await session.execute(
            text(
                "select c.relname from pg_class c"
                " where c.relnamespace = 'storage'::regnamespace and c.relkind in ('r', 'p')"
                " and not c.relrowsecurity"
                " and has_table_privilege('anon', c.oid, 'select, insert, update, delete')"
            )
        )
        storage_anon_policies = await session.execute(
            text(
                "select tablename || ': ' || policyname from pg_policies"
                " where schemaname = 'storage' and roles && array['anon', 'public']::name[]"
            )
        )
        assert storage_definers.scalars().all() == []
        assert storage_without_rls.scalars().all() == []
        assert storage_anon_policies.scalars().all() == []


async def test_anon_cannot_issue_a_token(harness: Harness, actors: Actors) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actors.anon) as session:
            await issue_token(session)
