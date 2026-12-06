"""Writing the Access log. Call ``write_access_log`` with the request's own session, so the
entry commits or rolls back with the action it records (spec #23 §7)."""

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.domain.access_log import MAX_USER_AGENT, AccessLogEntry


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
