"""``doctor_invites``. Runs in the caller's per-request session, as the user, so RLS decides what
each call can see and write; acceptance goes through ``public.accept_doctor_invite`` (a SECURITY
DEFINER function), because a Doctor can neither read invites nor insert grants directly. Each
action writes its Access log row in the same transaction."""

from typing import Literal, cast
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.db.access_log import write_access_log
from medisynth.domain.access import GrantDuration, GrantedPatient
from medisynth.domain.access_log import AccessLogEntry, RequestOrigin
from medisynth.domain.invites import DoctorInvite, hash_invite_token

InviteRefusal = Literal[
    "invite_not_found", "invite_wrong_email", "invite_revoked", "invite_accepted", "invite_expired"
]
_REFUSALS: tuple[InviteRefusal, ...] = (
    "invite_not_found",
    "invite_wrong_email",
    "invite_revoked",
    "invite_accepted",
    "invite_expired",
)


class InviteRefused(Exception):
    """The invite cannot be accepted (``reason`` says why)."""

    def __init__(self, reason: InviteRefusal) -> None:
        super().__init__(reason)
        self.reason: InviteRefusal = reason


class InviteNotOpen(Exception):
    """No open invite with this id belongs to the Patient (accepted, revoked or none)."""


_COLUMNS = "id, email, duration, created_at, expires_at"


def _invite(row: Row[tuple[object, ...]]) -> DoctorInvite:
    return DoctorInvite(
        id=row.id,
        email=row.email,
        duration=cast(GrantDuration, row.duration),
        created_at=row.created_at,
        expires_at=row.expires_at,
    )


async def create_invite(
    session: AsyncSession,
    patient_id: UUID,
    email: str,
    duration: GrantDuration,
    token: str,
    origin: RequestOrigin,
) -> DoctorInvite:
    """Store an invite to ``email`` (only the token's hash) and log ``invite.create``."""
    row = (
        await session.execute(
            text(
                "insert into public.doctor_invites (patient_id, email, token_hash, duration)"  # noqa: S608
                " values (:patient_id, :email, :token_hash, :duration)"
                f" returning {_COLUMNS}"
            ),
            {
                "patient_id": patient_id,
                "email": email,
                "token_hash": hash_invite_token(token),
                "duration": duration,
            },
        )
    ).one()
    invite = _invite(row)
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="patient",
            actor_id=patient_id,
            action="invite.create",
            target_type="doctor_invite",
            target_id=invite.id,
            origin=origin,
        ),
    )
    return invite


async def list_open_invites(session: AsyncSession, patient_id: UUID) -> list[DoctorInvite]:
    """The Patient's invites that can still be accepted, newest first."""
    rows = await session.execute(
        text(
            f"select {_COLUMNS} from public.doctor_invites"  # noqa: S608 - fixed column list
            " where patient_id = :patient_id and accepted_at is null and revoked_at is null"
            " and expires_at > now() order by created_at desc"
        ),
        {"patient_id": patient_id},
    )
    return [_invite(row) for row in rows]


async def revoke_invite(session: AsyncSession, patient_id: UUID, invite_id: UUID) -> None:
    """Revoke an open invite. Raises ``InviteNotOpen``."""
    revoked = await session.scalar(
        text(
            "update public.doctor_invites set revoked_at = now()"
            " where id = :id and patient_id = :patient_id"
            " and accepted_at is null and revoked_at is null and expires_at > now()"
            " returning id"
        ),
        {"id": invite_id, "patient_id": patient_id},
    )
    if revoked is None:
        raise InviteNotOpen


async def accept_invite(
    session: AsyncSession, doctor_id: UUID, token: str, origin: RequestOrigin
) -> GrantedPatient:
    """The signed-in Doctor accepts the invite: an Access grant (source ``invite``) for its
    duration, logged as ``invite.accept``. Returns the Patient as the Doctor's list shows them.
    Raises ``InviteRefused``."""
    try:
        async with session.begin_nested():
            grant_id = cast(
                UUID,
                await session.scalar(
                    text("select public.accept_doctor_invite(:token_hash)"),
                    {"token_hash": hash_invite_token(token)},
                ),
            )
    except DBAPIError as e:
        for reason in _REFUSALS:
            if reason in str(e.orig):
                raise InviteRefused(reason) from e
        raise
    row = (
        await session.execute(
            text(
                "select p.patient_id, p.medical_id, p.full_name, g.expires_at"
                " from public.access_grants g"
                " join public.my_granted_patients() p on p.patient_id = g.patient_id"
                " where g.id = :id"
            ),
            {"id": grant_id},
        )
    ).one()
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=row.patient_id,
            actor_type="doctor",
            actor_id=doctor_id,
            action="invite.accept",
            target_type="access_grant",
            target_id=grant_id,
            origin=origin,
        ),
    )
    return GrantedPatient(
        patient_id=row.patient_id,
        medical_id=row.medical_id,
        full_name=row.full_name,
        expires_at=row.expires_at,
    )
