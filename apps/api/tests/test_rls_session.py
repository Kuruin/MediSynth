"""The per-request session enforces RLS, and the connecting role cannot get around it.

These run against a throwaway probe table (owner-only policy), not an app table, so they test
the session mechanism itself. App tables get their own RLS tests in their tickets.
"""

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from tests.harness import Actor, Actors, Harness, ProbeTable


async def owners_seen_by(harness: Harness, actor: Actor, probe: ProbeTable) -> set[str]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(text(f"select owner::text from {probe.name}"))  # noqa: S608
        return set(rows.scalars().all())


async def test_each_patient_sees_only_their_own_rows(
    harness: Harness, actors: Actors, probe: ProbeTable
) -> None:
    assert await owners_seen_by(harness, actors.patient_a, probe) == {actors.patient_a.user_id}
    assert await owners_seen_by(harness, actors.patient_b, probe) == {actors.patient_b.user_id}


async def test_a_doctor_sees_no_patient_rows(
    harness: Harness, actors: Actors, probe: ProbeTable
) -> None:
    assert await owners_seen_by(harness, actors.doctor, probe) == set()


async def test_anon_sees_nothing(harness: Harness, actors: Actors, probe: ProbeTable) -> None:
    assert await owners_seen_by(harness, actors.anon, probe) == set()


async def test_a_user_session_can_only_write_its_own_rows(
    harness: Harness, actors: Actors, probe: ProbeTable
) -> None:
    with pytest.raises(DBAPIError, match="row-level security"):
        async with harness.session_as(actors.patient_a) as session:
            await session.execute(
                text(f"insert into {probe.name} (owner) values (cast(:owner as uuid))"),  # noqa: S608
                {"owner": actors.patient_b.user_id},
            )


async def test_connecting_role_has_no_bypassrls(harness: Harness) -> None:
    async with harness.api_db.engine.connect() as conn:
        bypass = await conn.scalar(
            text("select rolbypassrls from pg_roles where rolname = current_user")
        )
    assert bypass is False


async def test_connecting_role_reads_nothing_without_a_user(
    harness: Harness, probe: ProbeTable
) -> None:
    async with harness.api_db.engine.connect() as conn:
        with pytest.raises(DBAPIError, match="permission denied"):
            await conn.execute(text(f"select * from {probe.name}"))  # noqa: S608


@pytest.mark.parametrize("role", ["service_role", "postgres", "supabase_admin"])
async def test_connecting_role_cannot_become_a_privileged_role(harness: Harness, role: str) -> None:
    async with harness.api_db.engine.connect() as conn:
        with pytest.raises(DBAPIError, match="permission denied"):
            await conn.execute(text(f"set role {role}"))


async def test_a_database_error_never_quotes_the_bound_values(harness: Harness) -> None:
    # A failed statement ends up in logs (tracebacks); its parameters may be patient data.
    with pytest.raises(DBAPIError) as failed:
        async with harness.api_db.as_worker() as session:
            await session.execute(text("select cast(:v as text), 1 / 0"), {"v": "Haemoglobin 9.1"})

    assert "division by zero" in str(failed.value)
    assert "Haemoglobin" not in str(failed.value)
