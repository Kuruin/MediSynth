"""The Share link in the database (spec #23 stories 21-22, §5, §6.3, §6.6; ADR 0003): ``anon``
reads a Patient's record only through ``get_shared_record(token)``, which answers for a link
that is neither expired nor revoked, and logs each open."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from datetime import date
from typing import Any
from uuid import UUID

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DBAPIError

from medisynth.db.consent import accept_terms
from medisynth.db.people import onboard_patient
from medisynth.db.share_links import create_share_link, revoke_share_link
from medisynth.domain.access_log import RequestOrigin
from medisynth.domain.people import PatientDetails
from medisynth.domain.share_links import ShareDuration
from tests.harness import Actor, Actors, Harness

DETAILS = PatientDetails(
    full_name="Sunita Rao", date_of_birth=date(1970, 3, 1), sex="female", preferred_language="en"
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


async def _record(harness: Harness, actor: Actor) -> None:
    """One processed Upload: a lab report with a test (and a deleted one) and an undated
    prescription."""
    pid = _uid(actor)
    upload = await harness.admin_scalar(
        "insert into public.uploads (patient_id, sha256, mime_type, size_bytes, status)"
        " values (:p, repeat('a', 64), 'application/pdf', 100, 'processed') returning id",
        {"p": pid},
    )
    lab = await harness.admin_scalar(
        "insert into public.reports (upload_id, patient_id, position, report_type, report_date,"
        " pages) values (:u, :p, 0, 'lab_report', '2026-01-15', '{1}') returning id",
        {"u": upload, "p": pid},
    )
    rx = await harness.admin_scalar(
        "insert into public.reports (upload_id, patient_id, position, report_type, pages)"
        " values (:u, :p, 1, 'prescription', '{2}') returning id",
        {"u": upload, "p": pid},
    )
    await harness.admin_execute(
        "insert into public.findings (report_id, patient_id, position, kind, test_as_printed,"
        " value_as_printed, unit, range_as_printed, flagged_on_report, abnormal_vs_range,"
        " deleted_at) values"
        " (:r, :p, 0, 'test', 'Haemoglobin', '10.1', 'g/dL', '12-15', true, true, null),"
        " (:r, :p, 1, 'test', 'Deleted test', '1', null, null, null, null, now())",
        {"r": lab, "p": pid},
    )
    await harness.admin_execute(
        "insert into public.findings (report_id, patient_id, position, kind, name_as_printed,"
        " dose, frequency) values (:r, :p, 0, 'medication', 'Metformin', '500 mg', 'BD')",
        {"r": rx, "p": pid},
    )


@dataclass(frozen=True)
class Sharer:
    actor: Actor


@pytest.fixture(scope="module")
async def sharer(harness: Harness) -> AsyncGenerator[Sharer]:
    actor = await harness.create_user("share_link_patient")
    try:
        await _consented(harness, actor)
        await _record(harness, actor)
        yield Sharer(actor)
    finally:
        await harness.delete_user(actor)


async def _create(
    harness: Harness, actor: Actor, duration: ShareDuration = "24h"
) -> tuple[UUID, str]:
    async with harness.session_as(actor) as session:
        created = await create_share_link(session, _uid(actor), duration, RequestOrigin())
        return created.link.id, created.token


async def _open_as_anon(harness: Harness, actors: Actors, token: str) -> list[dict[str, Any]]:
    async with harness.session_as(actors.anon) as session:
        rows = await session.execute(
            text("select * from public.get_shared_record(:token, cast(:ip as inet), :ua)"),
            {"token": token, "ip": "198.51.100.4", "ua": "Phone/2.0"},
        )
        return [dict(row._mapping) for row in rows]  # pyright: ignore[reportPrivateUsage]


async def _opens(harness: Harness, actor: Actor) -> list[tuple[Any, ...]]:
    async with harness.session_as(actor) as session:
        rows = await session.execute(
            text(
                "select actor_type, actor_id::text, target_type, target_id::text, host(ip),"
                " user_agent from public.access_log where action = 'share_link.open' order by at"
            )
        )
        return [tuple(row) for row in rows]


async def test_anon_opens_the_record_with_the_token_and_the_open_is_logged(
    harness: Harness, actors: Actors, sharer: Sharer
) -> None:
    link_id, token = await _create(harness, sharer.actor)
    before = len(await _opens(harness, sharer.actor))

    rows = await _open_as_anon(harness, actors, token)

    assert len(rows) == 1
    record = rows[0]
    assert record["full_name"] == "Sunita Rao"
    assert record["sex"] == "female"
    assert record["age"] >= 56
    assert "date_of_birth" not in record and "patient_id" not in record
    assert "medical_id" not in str(record)
    reports = record["reports"]
    assert [(r["report_type"], r["report_date"]) for r in reports] == [
        ("lab_report", "2026-01-15"),
        ("prescription", None),
    ]
    assert [f["test_as_printed"] for f in reports[0]["findings"]] == ["Haemoglobin"]
    assert reports[1]["findings"][0]["name_as_printed"] == "Metformin"
    opens = await _opens(harness, sharer.actor)
    assert len(opens) == before + 1
    assert opens[-1] == (
        "share_link",
        str(link_id),
        "record",
        sharer.actor.user_id,
        "198.51.100.4",
        "Phone/2.0",
    )


async def test_an_upload_being_deleted_is_left_out(
    harness: Harness, actors: Actors, sharer: Sharer
) -> None:
    _, token = await _create(harness, sharer.actor)
    sql = "update public.uploads set status = :s where patient_id = :p"
    await harness.admin_execute(sql, {"s": "deleting", "p": _uid(sharer.actor)})
    try:
        rows = await _open_as_anon(harness, actors, token)
    finally:
        await harness.admin_execute(sql, {"s": "processed", "p": _uid(sharer.actor)})

    assert rows[0]["reports"] == []


async def test_an_expired_link_returns_nothing(
    harness: Harness, actors: Actors, sharer: Sharer
) -> None:
    link_id, token = await _create(harness, sharer.actor, "1h")
    await harness.admin_execute(
        "update public.share_links set created_at = now() - interval '2 hours',"
        " expires_at = now() - interval '1 second' where id = :id",
        {"id": link_id},
    )
    before = len(await _opens(harness, sharer.actor))

    assert await _open_as_anon(harness, actors, token) == []
    assert len(await _opens(harness, sharer.actor)) == before  # a miss isn't logged


async def test_a_revoked_link_returns_nothing(
    harness: Harness, actors: Actors, sharer: Sharer
) -> None:
    link_id, token = await _create(harness, sharer.actor)
    async with harness.session_as(sharer.actor) as session:
        await revoke_share_link(session, _uid(sharer.actor), link_id, RequestOrigin())

    assert await _open_as_anon(harness, actors, token) == []


@pytest.mark.parametrize("token", ["", "short", "q" * 43, "z" * 4000])
async def test_an_unknown_token_returns_nothing(
    harness: Harness, actors: Actors, sharer: Sharer, token: str
) -> None:
    assert await _open_as_anon(harness, actors, token) == []


async def test_a_revoked_link_cannot_be_restored_or_extended(
    harness: Harness, sharer: Sharer
) -> None:
    link_id, _ = await _create(harness, sharer.actor)
    async with harness.session_as(sharer.actor) as session:
        await revoke_share_link(session, _uid(sharer.actor), link_id, RequestOrigin())
    async with harness.session_as(sharer.actor) as session:
        restored = await session.scalar(
            text("update public.share_links set revoked_at = null where id = :id returning id"),
            {"id": link_id},
        )
        assert restored is None
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(sharer.actor) as session:
            await session.execute(
                text("update public.share_links set expires_at = now() + interval '1 year'")
            )


async def test_another_patient_cannot_see_or_revoke_the_link(
    harness: Harness, actors: Actors, sharer: Sharer
) -> None:
    link_id, token = await _create(harness, sharer.actor)
    async with harness.session_as(actors.patient_b) as session:
        seen = await session.execute(text("select id from public.share_links"))
        assert seen.all() == []
        revoked = await session.scalar(
            text("update public.share_links set revoked_at = now() where id = :id returning id"),
            {"id": link_id},
        )
        assert revoked is None
    assert len(await _open_as_anon(harness, actors, token)) == 1


async def test_nobody_reads_the_token_hash_or_inserts_a_link(
    harness: Harness, sharer: Sharer
) -> None:
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(sharer.actor) as session:
            await session.execute(text("select token_hash from public.share_links"))
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(sharer.actor) as session:
            await session.execute(
                text(
                    "insert into public.share_links (patient_id, token_hash, expires_at)"
                    " values (:p, sha256('chosen'), now() + interval '1 year')"
                ),
                {"p": _uid(sharer.actor)},
            )


async def test_only_a_consented_patient_can_create_a_link(harness: Harness, actors: Actors) -> None:
    # patient_b has no Patient profile; anon may not call the function at all.
    with pytest.raises(DBAPIError, match="share_link_not_allowed"):
        await _create(harness, actors.patient_b)
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(actors.anon) as session:
            await session.execute(text("select * from public.create_share_link('24h')"))


async def test_a_patient_cannot_open_a_link_through_the_public_function(
    harness: Harness, sharer: Sharer
) -> None:
    _, token = await _create(harness, sharer.actor)
    with pytest.raises(DBAPIError, match="permission denied"):
        async with harness.session_as(sharer.actor) as session:
            await session.execute(text("select * from public.get_shared_record(:t)"), {"t": token})
