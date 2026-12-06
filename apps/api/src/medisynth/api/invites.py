"""Doctor invites (spec #23 story 17; ticket #45).

Patient: ``POST /invites`` (email + duration; emails the Doctor a link), ``GET /invites`` (open
ones), ``DELETE /invites/{id}`` (revoke). Doctor: ``POST /invites/{token}/accept``.
"""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Path, Request, Response, status
from pydantic import AfterValidator, BaseModel, Field

from medisynth.api.access import GrantedPatientOut
from medisynth.api.deps import (
    DOCTORS_ONLY,
    PATIENTS_ONLY,
    ConsentedPatient,
    CurrentUser,
    Mailer,
    Origin,
    UserSession,
)
from medisynth.api.problems import Problem
from medisynth.db.invites import (
    InviteNotOpen,
    InviteRefusal,
    InviteRefused,
    accept_invite,
    create_invite,
    list_open_invites,
    revoke_invite,
)
from medisynth.domain.access import DEFAULT_DURATION, GrantDuration
from medisynth.domain.invites import DoctorInvite, invite_email, invite_link, new_invite_token
from medisynth.email import EmailNotSent

patient_router = APIRouter(tags=["invites"], dependencies=PATIENTS_ONLY)
doctor_router = APIRouter(tags=["invites"], dependencies=DOCTORS_ONLY)

_PROBLEMS = "https://medisynth.app/problems"


def _email(value: str) -> str:
    normalised = value.strip().lower()
    local, at, domain = normalised.partition("@")
    if not at or not local or "." not in domain or any(c.isspace() for c in normalised):
        raise ValueError("not an email address")
    return normalised


class InviteCreate(BaseModel):
    email: Annotated[str, Field(max_length=254), AfterValidator(_email)]
    """The Doctor's email address. They must sign in with it to accept."""
    duration: GrantDuration = DEFAULT_DURATION
    """How long the Doctor's access lasts once they accept: 7 days, 30 days (default), 6 months
    or 1 year."""


class InviteOut(BaseModel):
    id: UUID
    email: str
    duration: GrantDuration
    created_at: datetime
    expires_at: datetime
    """After this the link no longer works (7 days after sending)."""


def _out(invite: DoctorInvite) -> InviteOut:
    return InviteOut(
        id=invite.id,
        email=invite.email,
        duration=invite.duration,
        created_at=invite.created_at,
        expires_at=invite.expires_at,
    )


# Patient


@patient_router.post(
    "/invites",
    status_code=status.HTTP_201_CREATED,
    responses={502: {"description": "The invite email could not be sent; nothing was saved"}},
)
async def create_doctor_invite(
    body: InviteCreate,
    request: Request,
    patient: ConsentedPatient,
    session: UserSession,
    origin: Origin,
    mailer: Mailer,
) -> InviteOut:
    token = new_invite_token()
    invite = await create_invite(session, patient.user_id, body.email, body.duration, token, origin)
    link = invite_link(request.app.state.web_url, token)
    try:
        await mailer.send(invite_email(body.email, link, body.duration))
    except EmailNotSent as e:
        # Raising rolls the invite back: no invite exists that its Doctor never heard about.
        raise Problem(
            502,
            type=f"{_PROBLEMS}/email-not-sent",
            detail="We couldn't send the invite email. Try again in a moment",
        ) from e
    return _out(invite)


@patient_router.get("/invites")
async def list_doctor_invites(patient: CurrentUser, session: UserSession) -> list[InviteOut]:
    """The Patient's invites that can still be accepted, newest first. Not consent-gated, like
    ``GET /grants``: a Patient can always see and withdraw access they gave."""
    return [_out(i) for i in await list_open_invites(session, patient.user_id)]


@patient_router.delete(
    "/invites/{invite_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={404: {"description": "No open invite with this id"}},
)
async def revoke_doctor_invite(
    invite_id: UUID, patient: CurrentUser, session: UserSession
) -> Response:
    try:
        await revoke_invite(session, patient.user_id, invite_id)
    except InviteNotOpen as e:
        raise Problem(
            404,
            type=f"{_PROBLEMS}/invite-not-open",
            detail="This invite was already accepted, revoked or has expired",
        ) from e
    return Response(status_code=status.HTTP_204_NO_CONTENT)


# Doctor

_REFUSED: dict[InviteRefusal, tuple[int, str, str]] = {
    "invite_not_found": (404, "invite-not-found", "This invite link is not valid"),
    "invite_wrong_email": (
        403,
        "invite-wrong-email",
        "This invite was sent to a different email address. Sign in with that address",
    ),
    "invite_revoked": (410, "invite-revoked", "The patient withdrew this invite"),
    "invite_accepted": (410, "invite-accepted", "This invite has already been accepted"),
    "invite_expired": (410, "invite-expired", "This invite has expired. Ask for a new one"),
}


@doctor_router.post(
    "/invites/{token}/accept",
    responses={
        403: {"description": "Sent to another email address"},
        404: {"description": "No invite has this token"},
        410: {"description": "Revoked, already accepted or expired"},
    },
)
async def accept_doctor_invite(
    token: Annotated[str, Path(max_length=100)],
    user: CurrentUser,
    session: UserSession,
    origin: Origin,
) -> GrantedPatientOut:
    try:
        patient = await accept_invite(session, user.user_id, token, origin)
    except InviteRefused as e:
        code, kind, detail = _REFUSED[e.reason]
        raise Problem(code, type=f"{_PROBLEMS}/{kind}", detail=detail) from e
    return GrantedPatientOut(
        patient_id=patient.patient_id,
        medical_id=patient.medical_id,
        full_name=patient.full_name,
        expires_at=patient.expires_at,
    )
