"""``access_requests`` and ``access_grants``. Every function runs in the caller's per-request
session, as the user, so RLS decides what each one can see and write. Each action writes its
Access log row in the same transaction."""

from typing import cast
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.db.access_log import write_access_log
from medisynth.domain.access import (
    GRANT_INTERVALS,
    AccessGrant,
    AccessRequest,
    GrantDuration,
    GrantedPatient,
    GrantSource,
    IncomingRequest,
    OutgoingRequest,
    PatientGrant,
    RequestStatus,
)
from medisynth.domain.access_log import AccessLogEntry, RequestOrigin
from medisynth.domain.people import DoctorDetails


class PatientNotFound(Exception):
    """No Patient has this Medical ID."""


class RequestAlreadyPending(Exception):
    """The Doctor already has a pending request to this Patient."""


class RecentlyDeclined(Exception):
    """The Patient declined this Doctor's request less than 24 hours ago."""


class AlreadyGranted(Exception):
    """The Doctor already holds an active Access grant from this Patient."""


class RequestNotPending(Exception):
    """No pending request with this id is addressed to the Patient (decided, expired or none)."""


class GrantNotActive(Exception):
    """No active Access grant with this id is the Patient's (revoked, expired or none)."""


async def expire_stale_requests(session: AsyncSession) -> None:
    """Mark the signed-in user's pending requests older than 7 days as expired."""
    await session.execute(text("select public.expire_stale_access_requests()"))


def _request(row: Row[tuple[UUID, str, object]]) -> AccessRequest:
    return AccessRequest(
        id=row.id, status=cast(RequestStatus, row.status), created_at=row.created_at
    )


async def request_access(
    session: AsyncSession, doctor_id: UUID, medical_id: str, origin: RequestOrigin
) -> AccessRequest:
    """A Doctor asks the Patient with ``medical_id`` for access, and logs ``request.create``.

    Raises ``PatientNotFound``, ``AlreadyGranted``, ``RequestAlreadyPending`` or
    ``RecentlyDeclined``.
    """
    patient_id = cast(
        UUID | None,
        await session.scalar(
            text("select public.patient_id_for_medical_id(:medical_id)"),
            {"medical_id": medical_id},
        ),
    )
    if patient_id is None:
        raise PatientNotFound
    if await session.scalar(
        text("select public.has_active_grant(:patient_id)"), {"patient_id": patient_id}
    ):
        raise AlreadyGranted
    await expire_stale_requests(session)
    declined = await session.scalar(
        text(
            "select exists (select 1 from public.access_requests"
            " where doctor_id = :doctor_id and patient_id = :patient_id"
            " and status = 'declined' and decided_at > now() - interval '24 hours')"
        ),
        {"doctor_id": doctor_id, "patient_id": patient_id},
    )
    if declined:
        raise RecentlyDeclined
    try:
        async with session.begin_nested():
            row = (
                await session.execute(
                    text(
                        "insert into public.access_requests (doctor_id, patient_id)"
                        " values (:doctor_id, :patient_id) returning id, status, created_at"
                    ),
                    {"doctor_id": doctor_id, "patient_id": patient_id},
                )
            ).one()
    except IntegrityError as e:
        if "access_requests_one_pending" in str(e.orig):
            raise RequestAlreadyPending from e
        raise
    request = _request(row)
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="doctor",
            actor_id=doctor_id,
            action="request.create",
            target_type="access_request",
            target_id=request.id,
            origin=origin,
        ),
    )
    return request


async def list_pending_requests(session: AsyncSession, patient_id: UUID) -> list[IncomingRequest]:
    """The Patient's pending Access requests, newest first, with each Doctor's details."""
    await expire_stale_requests(session)
    rows = await session.execute(
        text(
            "select r.id, r.status, r.created_at, d.full_name, d.specialization,"
            " d.registration_number, d.registration_council, d.registration_verified"
            " from public.access_requests r"
            " join public.doctors d on d.user_id = r.doctor_id"
            " where r.patient_id = :patient_id and r.status = 'pending'"
            " order by r.created_at desc"
        ),
        {"patient_id": patient_id},
    )
    return [
        IncomingRequest(
            request=_request(row),
            doctor=DoctorDetails(
                full_name=row.full_name,
                specialization=row.specialization,
                registration_number=row.registration_number,
                registration_council=row.registration_council,
            ),
            registration_verified=row.registration_verified,
        )
        for row in rows
    ]


async def _decide(
    session: AsyncSession, patient_id: UUID, request_id: UUID, status: RequestStatus
) -> tuple[AccessRequest, UUID]:
    await expire_stale_requests(session)
    row = (
        await session.execute(
            text(
                "update public.access_requests set status = :status, decided_at = now()"
                " where id = :id and patient_id = :patient_id and status = 'pending'"
                " returning id, status, created_at, doctor_id"
            ),
            {"status": status, "id": request_id, "patient_id": patient_id},
        )
    ).one_or_none()
    if row is None:
        raise RequestNotPending
    return _request(row), row.doctor_id


async def approve_request(
    session: AsyncSession,
    patient_id: UUID,
    request_id: UUID,
    duration: GrantDuration,
    origin: RequestOrigin,
) -> AccessGrant:
    """Approve a pending request: create an Access grant for ``duration`` and log
    ``request.approve``. Raises ``RequestNotPending``."""
    request, doctor_id = await _decide(session, patient_id, request_id, "approved")
    row = (
        await session.execute(
            text(
                "insert into public.access_grants (patient_id, doctor_id, source, expires_at)"
                " values (:patient_id, :doctor_id, 'request',"
                " now() + cast(cast(:interval as text) as interval))"
                " returning id, granted_at, expires_at"
            ),
            {
                "patient_id": patient_id,
                "doctor_id": doctor_id,
                "interval": GRANT_INTERVALS[duration],
            },
        )
    ).one()
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="patient",
            actor_id=patient_id,
            action="request.approve",
            target_type="access_request",
            target_id=request.id,
            origin=origin,
        ),
    )
    return AccessGrant(
        id=row.id,
        patient_id=patient_id,
        doctor_id=doctor_id,
        granted_at=row.granted_at,
        expires_at=row.expires_at,
    )


async def decline_request(
    session: AsyncSession, patient_id: UUID, request_id: UUID, origin: RequestOrigin
) -> AccessRequest:
    """Decline a pending request and log ``request.decline``. Raises ``RequestNotPending``."""
    request, _ = await _decide(session, patient_id, request_id, "declined")
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="patient",
            actor_id=patient_id,
            action="request.decline",
            target_type="access_request",
            target_id=request.id,
            origin=origin,
        ),
    )
    return request


async def list_outgoing_requests(session: AsyncSession) -> list[OutgoingRequest]:
    """The signed-in Doctor's Access requests, newest first (stale pending ones expired)."""
    await expire_stale_requests(session)
    rows = await session.execute(
        text(
            "select id, status, created_at, decided_at, medical_id from public.my_access_requests()"
        )
    )
    return [
        OutgoingRequest(request=_request(row), medical_id=row.medical_id, decided_at=row.decided_at)
        for row in rows
    ]


async def list_granted_patients(
    session: AsyncSession, doctor_id: UUID, *, patient_id: UUID | None = None
) -> list[GrantedPatient]:
    """The Patients who granted the Doctor access that is still active, soonest expiry first
    (only ``patient_id``, if given)."""
    rows = await session.execute(
        text(
            # A Doctor reads Patients only through ``my_granted_patients()`` (name and
            # Medical ID, spec §6.6), never the ``patients`` table.
            "select p.patient_id, p.medical_id, p.full_name, max(g.expires_at) as expires_at"
            " from public.access_grants g"
            " join public.my_granted_patients() p on p.patient_id = g.patient_id"
            " where g.doctor_id = :doctor_id and g.revoked_at is null and g.expires_at > now()"
            " and (cast(:patient_id as uuid) is null or g.patient_id = :patient_id)"
            " group by p.patient_id, p.medical_id, p.full_name"
            " order by expires_at, p.full_name"
        ),
        {"doctor_id": doctor_id, "patient_id": patient_id},
    )
    return [
        GrantedPatient(
            patient_id=row.patient_id,
            medical_id=row.medical_id,
            full_name=row.full_name,
            expires_at=row.expires_at,
        )
        for row in rows
    ]


async def get_granted_patient(
    session: AsyncSession, doctor_id: UUID, patient_id: UUID
) -> GrantedPatient | None:
    """The Patient, if they granted the Doctor access that is still active, else ``None``."""
    found = await list_granted_patients(session, doctor_id, patient_id=patient_id)
    return found[0] if found else None


async def list_active_grants(session: AsyncSession, patient_id: UUID) -> list[PatientGrant]:
    """The Patient's active Access grants, soonest expiry first, with each Doctor's details."""
    rows = await session.execute(
        text(
            "select g.id, g.doctor_id, g.source, g.granted_at, g.expires_at,"
            " d.full_name, d.specialization, d.registration_number, d.registration_council,"
            " d.registration_verified"
            " from public.access_grants g"
            " join public.doctors d on d.user_id = g.doctor_id"
            " where g.patient_id = :patient_id and g.revoked_at is null and g.expires_at > now()"
            " order by g.expires_at, g.granted_at"
        ),
        {"patient_id": patient_id},
    )
    return [
        PatientGrant(
            grant=AccessGrant(
                id=row.id,
                patient_id=patient_id,
                doctor_id=row.doctor_id,
                granted_at=row.granted_at,
                expires_at=row.expires_at,
            ),
            source=cast(GrantSource, row.source),
            doctor=DoctorDetails(
                full_name=row.full_name,
                specialization=row.specialization,
                registration_number=row.registration_number,
                registration_council=row.registration_council,
            ),
            registration_verified=row.registration_verified,
        )
        for row in rows
    ]


async def revoke_grant(
    session: AsyncSession, patient_id: UUID, grant_id: UUID, origin: RequestOrigin
) -> None:
    """Revoke one of the Patient's active grants now and log ``grant.revoke``. The Doctor's
    next request already runs without it. Raises ``GrantNotActive``."""
    revoked = await session.scalar(
        text(
            "update public.access_grants set revoked_at = now()"
            " where id = :id and patient_id = :patient_id"
            " and revoked_at is null and expires_at > now()"
            " returning id"
        ),
        {"id": grant_id, "patient_id": patient_id},
    )
    if revoked is None:
        raise GrantNotActive
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="patient",
            actor_id=patient_id,
            action="grant.revoke",
            target_type="access_grant",
            target_id=grant_id,
            origin=origin,
        ),
    )
