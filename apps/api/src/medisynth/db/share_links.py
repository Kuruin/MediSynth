"""``share_links``. The Patient's calls run in their per-request session, as the user, so RLS
decides what each can see and change; a link is made by ``public.create_share_link`` (a
SECURITY DEFINER function that makes the token, so no client chooses its own). Each Patient
action writes its Access log row in the same transaction. The holder's view runs as ``anon``
through ``public.get_shared_record``, which logs ``share_link.open`` itself."""

import json
from datetime import date, datetime
from typing import Any, cast
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.db.access_log import write_access_log
from medisynth.db.timeline import in_field_order
from medisynth.domain.access_log import AccessLogEntry, Action, RequestOrigin
from medisynth.domain.extraction import ReportType
from medisynth.domain.people import Sex
from medisynth.domain.share_links import (
    CreatedShareLink,
    SharedRecord,
    ShareDuration,
    ShareLink,
)
from medisynth.domain.timeline import (
    Correction,
    FindingField,
    Timeline,
    TimelineFinding,
    TimelineMedication,
    TimelineReport,
    TimelineTest,
)
from medisynth.domain.uploads import MimeType


class ShareLinkNotActive(Exception):
    """No open (unexpired, unrevoked) link with this id belongs to the Patient."""


def _link(row: Row[tuple[object, ...]]) -> ShareLink:
    return ShareLink(
        id=cast(UUID, row.id),
        created_at=cast(datetime, row.created_at),
        expires_at=cast(datetime, row.expires_at),
    )


async def _log(
    session: AsyncSession, patient_id: UUID, action: Action, link_id: UUID, origin: RequestOrigin
) -> None:
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="patient",
            actor_id=patient_id,
            action=action,
            target_type="share_link",
            target_id=link_id,
            origin=origin,
        ),
    )


async def create_share_link(
    session: AsyncSession, patient_id: UUID, duration: ShareDuration, origin: RequestOrigin
) -> CreatedShareLink:
    """Make a link that works for ``duration``, logged as ``share_link.create``."""
    row = (
        await session.execute(
            text("select * from public.create_share_link(cast(:duration as text))"),
            {"duration": duration},
        )
    ).one()
    created = CreatedShareLink(link=_link(row), token=cast(str, row.token))
    await _log(session, patient_id, "share_link.create", created.link.id, origin)
    return created


async def list_active_share_links(session: AsyncSession, patient_id: UUID) -> list[ShareLink]:
    """The Patient's links that still open the record, newest first."""
    rows = await session.execute(
        text(
            "select id, created_at, expires_at from public.share_links"
            " where patient_id = :patient_id and revoked_at is null and expires_at > now()"
            " order by created_at desc, id"
        ),
        {"patient_id": patient_id},
    )
    return [_link(row) for row in rows]


async def revoke_share_link(
    session: AsyncSession, patient_id: UUID, link_id: UUID, origin: RequestOrigin
) -> None:
    """Stop an open link working, logged as ``share_link.revoke``. Raises
    ``ShareLinkNotActive``."""
    revoked = await session.scalar(
        text(
            "update public.share_links set revoked_at = now()"
            " where id = :id and patient_id = :patient_id"
            " and revoked_at is null and expires_at > now()"
            " returning id"
        ),
        {"id": link_id, "patient_id": patient_id},
    )
    if revoked is None:
        raise ShareLinkNotActive
    await _log(session, patient_id, "share_link.revoke", link_id, origin)


def _opt_str(value: Any) -> str | None:
    return None if value is None else str(value)


def _opt_bool(value: Any) -> bool | None:
    return None if value is None else bool(value)


def _corrections(f: dict[str, Any]) -> tuple[Correction, ...]:
    return in_field_order(
        Correction(
            field=cast(FindingField, c["field"]),
            original_value=_opt_str(c["original_value"]),
            corrected_value=str(c["corrected_value"]),
            corrected_at=datetime.fromisoformat(str(c["corrected_at"])),
        )
        for c in cast(list[dict[str, Any]], f.get("corrections") or [])
    )


def _finding(f: dict[str, Any]) -> TimelineFinding:
    if f["kind"] == "test":
        return TimelineTest(
            id=UUID(f["id"]),
            test_as_printed=str(f["test_as_printed"]),
            value_as_printed=str(f["value_as_printed"]),
            unit=_opt_str(f["unit"]),
            range_as_printed=_opt_str(f["range_as_printed"]),
            flagged_on_report=_opt_bool(f["flagged_on_report"]),
            abnormal_vs_range=_opt_bool(f["abnormal_vs_range"]),
            catalogue_test=_opt_str(f["catalogue_test"]),
            corrections=_corrections(f),
        )
    return TimelineMedication(
        id=UUID(f["id"]),
        name_as_printed=str(f["name_as_printed"]),
        dose=_opt_str(f["dose"]),
        frequency=_opt_str(f["frequency"]),
        duration=_opt_str(f["duration"]),
        instructions=_opt_str(f["instructions"]),
        corrections=_corrections(f),
    )


def _report(r: dict[str, Any]) -> TimelineReport:
    findings = cast(list[dict[str, Any]], r["findings"])
    pages = cast(list[int], r["pages"])
    return TimelineReport(
        id=UUID(r["id"]),
        upload_id=UUID(r["upload_id"]),
        upload_mime_type=cast(MimeType, r["upload_mime_type"]),
        report_type=cast(ReportType, r["report_type"]),
        report_date=None if r["report_date"] is None else date.fromisoformat(r["report_date"]),
        pages=tuple(pages),
        findings=tuple(_finding(f) for f in findings),
    )


async def read_shared_record(
    session: AsyncSession, token: str, origin: RequestOrigin
) -> SharedRecord | None:
    """The record this Share link token opens, or None (wrong, expired or revoked). Runs as
    ``anon``; the database function logs ``share_link.open`` in this transaction."""
    row = (
        await session.execute(
            text(
                "select * from public.get_shared_record("
                "cast(:token as text), cast(:ip as inet), cast(:user_agent as text))"
            ),
            {"token": token, "ip": origin.ip, "user_agent": origin.user_agent},
        )
    ).one_or_none()
    if row is None:
        return None
    reports: Any = row.reports
    if isinstance(reports, str):
        reports = json.loads(reports)
    return SharedRecord(
        full_name=cast(str, row.full_name),
        age=cast(int, row.age),
        sex=cast(Sex, row.sex),
        expires_at=cast(datetime, row.expires_at),
        timeline=Timeline(reports=tuple(_report(r) for r in cast(list[dict[str, Any]], reports))),
    )
