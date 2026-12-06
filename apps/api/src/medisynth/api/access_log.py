"""``/access-log``: a Patient reads who did what to their record, and when (spec #23 story 26,
§6.5, §7 Audit). Reading the log is not itself logged: §6.5 has no action for it."""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel

from medisynth.api.deps import PATIENTS_ONLY, CurrentUser, UserSession
from medisynth.api.problems import Problem
from medisynth.db.access_log import read_access_log
from medisynth.domain.access_log import (
    Action,
    ActorType,
    LoggedAccess,
    LogPosition,
    TargetType,
)

router = APIRouter(tags=["access log"], dependencies=PATIENTS_ONLY)

DEFAULT_PAGE = 50
MAX_PAGE = 100


class AccessLogActor(BaseModel):
    type: ActorType
    id: UUID | None
    """The Patient's or Doctor's user ID, the Share link's ID, or None."""
    name: str | None
    """The Doctor's name for a Doctor actor (None if that Doctor has deleted their account)."""


class AccessLogItem(BaseModel):
    id: UUID
    at: datetime
    actor: AccessLogActor
    action: Action
    target_type: TargetType | None
    target_id: UUID | None


class AccessLogPage(BaseModel):
    entries: list[AccessLogItem]
    """Newest first."""
    next_cursor: str | None
    """Pass as ``cursor`` for the next (older) page; None on the last page."""


def _item(e: LoggedAccess) -> AccessLogItem:
    return AccessLogItem(
        id=e.id,
        at=e.at,
        actor=AccessLogActor(type=e.actor_type, id=e.actor_id, name=e.actor_name),
        action=e.action,
        target_type=e.target_type,
        target_id=e.target_id,
    )


def _position(cursor: str | None) -> LogPosition | None:
    if cursor is None:
        return None
    try:
        return LogPosition.from_cursor(cursor)
    except ValueError as e:
        raise Problem(
            400,
            type="https://medisynth.app/problems/invalid-cursor",
            detail="Start again from the first page",
        ) from e


@router.get("/access-log", responses={400: {"description": "The cursor is not valid"}})
async def get_access_log(
    user: CurrentUser,
    session: UserSession,
    limit: Annotated[int, Query(ge=1, le=MAX_PAGE)] = DEFAULT_PAGE,
    cursor: Annotated[str | None, Query(max_length=200)] = None,
) -> AccessLogPage:
    """The Patient's own Access log, newest first. Follow ``next_cursor`` for older entries."""
    # One extra row tells whether another page follows.
    rows = await read_access_log(session, user.user_id, limit=limit + 1, after=_position(cursor))
    page = rows[:limit]
    more = len(rows) > limit
    return AccessLogPage(
        entries=[_item(e) for e in page],
        next_cursor=LogPosition(at=page[-1].at, id=page[-1].id).cursor() if more else None,
    )
