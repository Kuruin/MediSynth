"""Share links (spec #23 stories 21-22, §7; ticket #46).

Patient: ``POST /share-links`` (duration; returns the token once), ``GET /share-links`` (the
ones still working), ``DELETE /share-links/{id}`` (revoke). Public: ``GET /public/share/{token}``
runs as ``anon``, which may only call the SECURITY DEFINER function ``get_shared_record``
(ADR 0003); that function checks the token, returns the record and logs ``share_link.open``.
"""

from datetime import datetime
from uuid import UUID

from fastapi import APIRouter, Response, status
from pydantic import BaseModel

from medisynth.api.deps import (
    PATIENTS_ONLY,
    AnonSession,
    ConsentedPatient,
    CurrentUser,
    Origin,
    UserSession,
)
from medisynth.api.problems import Problem
from medisynth.api.timeline import TimelineOut, timeline_out
from medisynth.db.share_links import (
    ShareLinkNotActive,
    create_share_link,
    list_active_share_links,
    read_shared_record,
    revoke_share_link,
)
from medisynth.domain.people import Sex
from medisynth.domain.share_links import DEFAULT_SHARE_DURATION, ShareDuration, ShareLink

patient_router = APIRouter(tags=["share links"], dependencies=PATIENTS_ONLY)
public_router = APIRouter(tags=["public"])

_PROBLEMS = "https://medisynth.app/problems"


class ShareLinkCreate(BaseModel):
    duration: ShareDuration = DEFAULT_SHARE_DURATION
    """How long the link works: 1 hour, 24 hours (default) or 7 days."""


class ShareLinkOut(BaseModel):
    id: UUID
    created_at: datetime
    expires_at: datetime


class CreatedShareLinkOut(ShareLinkOut):
    token: str
    """Shown only in this response: only its hash is stored. The web app puts it in the URL
    fragment (``/share#<token>``) so web hosts never log it."""


class SharedPatient(BaseModel):
    """Whose record it is: no date of birth, Medical ID or user ID."""

    full_name: str
    age: int
    sex: Sex


class SharedRecordOut(BaseModel):
    patient: SharedPatient
    expires_at: datetime
    """When the link stops working."""
    timeline: TimelineOut


def _out(link: ShareLink) -> ShareLinkOut:
    return ShareLinkOut(id=link.id, created_at=link.created_at, expires_at=link.expires_at)


@patient_router.post("/share-links", status_code=status.HTTP_201_CREATED)
async def create_link(
    body: ShareLinkCreate, patient: ConsentedPatient, session: UserSession, origin: Origin
) -> CreatedShareLinkOut:
    """A new Share link to the Patient's whole record. Logged as ``share_link.create``."""
    created = await create_share_link(session, patient.user_id, body.duration, origin)
    link = created.link
    return CreatedShareLinkOut(
        id=link.id, created_at=link.created_at, expires_at=link.expires_at, token=created.token
    )


@patient_router.get("/share-links")
async def list_links(patient: CurrentUser, session: UserSession) -> list[ShareLinkOut]:
    """The Patient's links that still work, newest first. Not consent-gated, like
    ``GET /grants``: a Patient can always see and withdraw access they gave."""
    return [_out(link) for link in await list_active_share_links(session, patient.user_id)]


@patient_router.delete(
    "/share-links/{link_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={404: {"description": "No working link with this id"}},
)
async def revoke_link(
    link_id: UUID, patient: CurrentUser, session: UserSession, origin: Origin
) -> Response:
    """Stop the link working at once. Logged as ``share_link.revoke``."""
    try:
        await revoke_share_link(session, patient.user_id, link_id, origin)
    except ShareLinkNotActive as e:
        raise Problem(
            404,
            type=f"{_PROBLEMS}/share-link-not-active",
            detail="This Share link was already revoked or has expired",
        ) from e
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@public_router.get(
    "/public/share/{token}",
    responses={404: {"description": "No working Share link has this token"}},
)
async def read_shared(token: str, session: AnonSession, origin: Origin) -> SharedRecordOut:
    """The Patient's record, read-only, for anyone holding the link."""
    record = await read_shared_record(session, token, origin)
    if record is None:
        # The same answer for a wrong, expired or revoked link.
        raise Problem(
            404,
            type=f"{_PROBLEMS}/share-link-not-found",
            detail="This Share link has expired or was turned off",
        )
    return SharedRecordOut(
        patient=SharedPatient(full_name=record.full_name, age=record.age, sex=record.sex),
        expires_at=record.expires_at,
        timeline=timeline_out(record.timeline),
    )
