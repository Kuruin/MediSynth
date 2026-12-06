"""Writing and reading the Access log. Call ``write_access_log`` with the request's own
session, so the entry commits or rolls back with the action it records (spec #23 §7)."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.domain.access_log import MAX_USER_AGENT, AccessLogEntry, LoggedAccess, LogPosition


async def write_access_log(session: AsyncSession, entry: AccessLogEntry) -> None:
    user_agent = entry.origin.user_agent
    await session.execute(
        text(
            "insert into public.access_log (patient_id, actor_type, actor_id, action,"
            " target_type, target_id, ip, user_agent)"
            " values (:patient_id, :actor_type, :actor_id, :action, :target_type, :target_id,"
            " cast(:ip as inet), :user_agent)"
        ),
        {
            "patient_id": entry.patient_id,
            "actor_type": entry.actor_type,
            "actor_id": entry.actor_id,
            "action": entry.action,
            "target_type": entry.target_type,
            "target_id": entry.target_id,
            "ip": entry.origin.ip,
            "user_agent": user_agent[:MAX_USER_AGENT] if user_agent else None,
        },
    )


async def read_access_log(
    session: AsyncSession, patient_id: UUID, *, limit: int, after: LogPosition | None = None
) -> list[LoggedAccess]:
    """A page of the Patient's Access log, newest first, starting after ``after``.

    RLS shows a user only rows where they are the Patient; the ``patient_id`` filter says so
    explicitly too."""
    rows = await session.execute(
        text(
            "select id, at, actor_type, actor_id,"
            " case when actor_type = 'doctor'"
            "  then public.access_log_doctor_name(actor_id) end as actor_name,"
            " action, target_type, target_id from public.access_log"
            " where patient_id = :patient_id"
            " and (cast(:after_at as timestamptz) is null"
            "      or (at, id) < (cast(:after_at as timestamptz), cast(:after_id as uuid)))"
            " order by at desc, id desc"
            " limit :limit"
        ),
        {
            "patient_id": patient_id,
            "after_at": after.at if after else None,
            "after_id": after.id if after else None,
            "limit": limit,
        },
    )
    return [
        LoggedAccess(
            id=row.id,
            at=row.at,
            actor_type=row.actor_type,
            actor_id=row.actor_id,
            actor_name=row.actor_name,
            action=row.action,
            target_type=row.target_type,
            target_id=row.target_id,
        )
        for row in rows
    ]
