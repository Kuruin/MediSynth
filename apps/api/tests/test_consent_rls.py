"""RLS on ``terms_versions``, ``processing_consents`` and ``access_log`` (spec #23 §6.5, §6.6),
checked through the API's own per-request session. The Access log is append-only for every
role, the table owner included."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import date
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.db.consent import accept_terms
from medisynth.db.people import onboard_patient
from medisynth.domain.access_log import RequestOrigin
from medisynth.domain.people import PatientDetails
from tests.harness import Actor, Actors, Harness

DETAILS = PatientDetails(
    full_name="Meera Joshi", date_of_birth=date(1990, 5, 9), sex="female", preferred_language="en"
)


@dataclass(frozen=True)
class TwoPatients:
    a: Actor
    b: Actor


def _uid(actor: Actor) -> UUID:
    assert actor.user_id is not None
    return UUID(actor.user_id)


async def _onboard_and_consent(harness: Harness, actor: Actor) -> None:
    async with harness.session_as(actor) as session:
        await onboard_patient(session, _uid(actor), DETAILS)
        version = await session.scalar(text("select public.current_terms_version()"))
        assert isinstance(version, str)
        await accept_terms(session, _uid(actor), version, RequestOrigin("203.0.113.7", "rls"))


@pytest.fixture(scope="module")
async def patients(harness: Harness) -> AsyncGenerator[TwoPatients]:
    a = await harness.create_user("consent_rls_a")
    b = await harness.create_user("consent_rls_b")
    try:
        await _onboard_and_consent(harness, a)
        await _onboard_and_consent(harness, b)
        yield TwoPatients(a, b)
    finally:
        await harness.delete_user(a)
        await harness.delete_user(b)


async def _patient_ids(harness: Harness, actor: Actor, table: str) -> set[str]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(text(f"select patient_id::text from public.{table}"))  # noqa: S608
        return set(rows.scalars().all())


# Processing consents


async def test_a_patient_sees_only_their_own_consents(
    harness: Harness, patients: TwoPatients
) -> None:
    assert await _patient_ids(harness, patients.a, "processing_consents") == {patients.a.user_id}
    assert await _patient_ids(harness, patients.b, "processing_consents") == {patients.b.user_id}


async def test_a_patient_cannot_give_consent_for_someone_else(
    harness: Harness, patients: TwoPatients
) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(patients.a) as session:
            await session.execute(
                text(
                    "insert into public.processing_consents (patient_id, terms_version)"
                    " values (:b, public.current_terms_version())"
                ),
                {"b": _uid(patients.b)},
            )


async def test_consent_is_only_to_the_current_terms_version(
    harness: Harness, patients: TwoPatients
) -> None:
    await harness.admin_execute(
        "insert into public.terms_versions (version, published_at, text_url)"
        " values ('1999-01-01', '1999-01-01', '/terms') on conflict do nothing"
    )
    try:
        with pytest.raises(DBAPIError, match="row-level security"):
            async with harness.session_as(patients.a) as session:
                await session.execute(
                    text(
                        "insert into public.processing_consents (patient_id, terms_version)"
                        " values (:a, '1999-01-01')"
                    ),
                    {"a": _uid(patients.a)},
                )
    finally:
        await harness.admin_execute(
            "delete from public.terms_versions where version = '1999-01-01'"
        )


async def test_a_user_who_is_not_a_patient_cannot_give_consent(
    harness: Harness, actors: Actors
) -> None:
    with pytest.raises(DBAPIError, match="foreign key"):
        async with harness.session_as(actors.doctor) as session:
            await session.execute(
                text(
                    "insert into public.processing_consents (patient_id, terms_version)"
                    " values (:id, public.current_terms_version())"
                ),
                {"id": _uid(actors.doctor)},
            )


@pytest.mark.parametrize(
    "statement",
    [
        "update public.processing_consents set withdrawn_at = now()",
        "update public.processing_consents set accepted_at = now() - interval '1 year'",
        "delete from public.processing_consents",
    ],
)
async def test_consents_are_append_only(
    harness: Harness, patients: TwoPatients, statement: str
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a) as session:
            await session.execute(text(statement))


# Terms versions


async def test_any_signed_in_user_reads_the_terms(harness: Harness, actors: Actors) -> None:
    async with harness.session_as(actors.doctor) as session:
        current = await session.scalar(text("select public.current_terms_version()"))
        versions = (await session.execute(text("select version from public.terms_versions"))).all()
    assert current is not None
    assert versions


@pytest.mark.parametrize(
    "statement",
    [
        "insert into public.terms_versions (version, published_at, text_url)"
        " values ('2999-01-01', now(), '/x')",
        "update public.terms_versions set text_url = '/x'",
        "delete from public.terms_versions",
    ],
)
async def test_users_cannot_publish_or_change_terms(
    harness: Harness, patients: TwoPatients, statement: str
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(patients.a) as session:
            await session.execute(text(statement))


# Access log


async def test_a_patient_reads_only_their_own_access_log(
    harness: Harness, patients: TwoPatients
) -> None:
    assert await _patient_ids(harness, patients.a, "access_log") == {patients.a.user_id}
    assert await _patient_ids(harness, patients.b, "access_log") == {patients.b.user_id}


async def test_a_doctor_reads_no_access_log(
    harness: Harness, actors: Actors, patients: TwoPatients
) -> None:
    assert await _patient_ids(harness, actors.doctor, "access_log") == set()


@pytest.mark.parametrize("table", ["terms_versions", "processing_consents", "access_log"])
async def test_anon_gets_nothing(
    harness: Harness, actors: Actors, patients: TwoPatients, table: str
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actors.anon) as session:
            await session.execute(text(f"select * from public.{table}"))  # noqa: S608


@pytest.mark.parametrize(
    ("patient_id", "actor_type"),
    [("b", "patient"), ("a", "doctor"), ("a", "system"), ("a", "share_link")],
)
async def test_a_patient_cannot_forge_access_log_rows(
    harness: Harness, patients: TwoPatients, patient_id: str, actor_type: str
) -> None:
    target = patients.b if patient_id == "b" else patients.a
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(patients.a) as session:
            await session.execute(
                text(
                    "insert into public.access_log (patient_id, actor_type, actor_id, action)"
                    " values (:p, :t, :a, 'record.view')"
                ),
                {"p": _uid(target), "t": actor_type, "a": _uid(patients.a)},
            )


async def test_anon_cannot_write_the_access_log(
    harness: Harness, actors: Actors, patients: TwoPatients
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actors.anon) as session:
            await session.execute(
                text(
                    "insert into public.access_log (patient_id, actor_type, action)"
                    " values (:p, 'emergency_public', 'emergency_card.view')"
                ),
                {"p": _uid(patients.a)},
            )


UPDATE_OR_DELETE = [
    "update public.access_log set action = 'record.view'",
    "update public.access_log set at = now() - interval '1 year'",
    "delete from public.access_log",
]


@pytest.mark.parametrize("statement", UPDATE_OR_DELETE)
@pytest.mark.parametrize("who", ["patient", "anon"])
async def test_users_cannot_update_or_delete_the_access_log(
    harness: Harness, actors: Actors, patients: TwoPatients, statement: str, who: str
) -> None:
    actor = patients.a if who == "patient" else actors.anon
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actor) as session:
            await session.execute(text(statement))


@pytest.mark.parametrize("statement", [*UPDATE_OR_DELETE, "truncate public.access_log"])
@pytest.mark.parametrize("role", ["postgres", "service_role", "medisynth_api", "authenticated"])
async def test_no_database_role_can_update_or_delete_the_access_log(
    harness: Harness, patients: TwoPatients, statement: str, role: str
) -> None:
    """Even the table owner and the Supabase service role: a trigger refuses every change."""
    with pytest.raises(DBAPIError, match=r"append-only|permission denied"):
        async with harness.admin_engine.begin() as conn:
            await conn.execute(text(f"set local role {role}"))
            await conn.execute(text(statement))

    async with harness.session_as(patients.a) as session:
        actions = (await session.execute(text("select action from public.access_log"))).scalars()
        assert list(actions) == ["consent.accept"]


async def test_access_log_rows_hold_ids_and_action_names_only(harness: Harness) -> None:
    async with harness.admin_engine.connect() as conn:
        columns = (
            await conn.execute(
                text(
                    "select column_name, data_type from information_schema.columns"
                    " where table_schema = 'public' and table_name = 'access_log'"
                    " order by ordinal_position"
                )
            )
        ).all()
    assert [tuple(c) for c in columns] == [
        ("id", "uuid"),
        ("at", "timestamp with time zone"),
        ("patient_id", "uuid"),
        ("actor_type", "text"),
        ("actor_id", "uuid"),
        ("action", "text"),
        ("target_type", "text"),
        ("target_id", "uuid"),
        ("ip", "inet"),
        ("user_agent", "text"),
    ]


@pytest.mark.parametrize(
    ("column", "value"),
    [("action", "lab result: HbA1c 9.2%"), ("target_type", "Ravi's diabetes report")],
)
async def test_the_access_log_refuses_free_text(
    harness: Harness, patients: TwoPatients, column: str, value: str
) -> None:
    params = {"action": "record.view", "target_type": "record", column: value}
    with pytest.raises(DBAPIError, match=r"access_log_.*_check"):
        async with harness.session_as(patients.a) as session:
            await session.execute(
                text(
                    "insert into public.access_log"
                    " (patient_id, actor_type, actor_id, action, target_type)"
                    " values (:p, 'patient', :p, :action, :target_type)"
                ),
                {"p": _uid(patients.a), **params},
            )


async def test_the_access_log_outlives_the_account(harness: Harness) -> None:
    gone = await harness.create_user("consent_rls_deleted")
    await _onboard_and_consent(harness, gone)

    await harness.delete_user(gone)

    async with harness.admin_engine.connect() as conn:
        actions = await conn.execute(
            text("select action from public.access_log where patient_id = :id"),
            {"id": _uid(gone)},
        )
        consents = await conn.scalar(
            text("select count(*) from public.processing_consents where patient_id = :id"),
            {"id": _uid(gone)},
        )
    assert list(actions.scalars()) == ["consent.accept"]
    assert consents == 0
