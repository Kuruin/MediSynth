"""Access requests and Access grants (spec #23 stories 15, 16 and 19).

Doctor: ``POST /access-requests`` (by Medical ID), ``GET /doctor/patients``.
Patient: ``GET /access-requests``, ``POST /access-requests/{id}/approve`` and ``/decline``;
``GET /grants`` and ``DELETE /grants/{id}`` (ticket #44).
"""

from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, status
from pydantic import AfterValidator, BaseModel

from medisynth.api.deps import (
    DOCTORS_ONLY,
    PATIENTS_ONLY,
    ConsentedPatient,
    CurrentUser,
    Origin,
    UserSession,
)
from medisynth.api.me import DoctorProfile
from medisynth.api.problems import Problem
from medisynth.db.access import (
    AlreadyGranted,
    GrantNotActive,
    PatientNotFound,
    RecentlyDeclined,
    RequestAlreadyPending,
    RequestNotPending,
    approve_request,
    decline_request,
    list_active_grants,
    list_granted_patients,
    list_outgoing_requests,
    list_pending_requests,
    request_access,
    revoke_grant,
)
from medisynth.domain.access import (
    DEFAULT_DURATION,
    AccessRequest,
    GrantDuration,
    GrantSource,
    IncomingRequest,
    RequestStatus,
)
from medisynth.domain.medical_id import is_medical_id

doctor_router = APIRouter(tags=["access"], dependencies=DOCTORS_ONLY)
patient_router = APIRouter(tags=["access"], dependencies=PATIENTS_ONLY)

_PROBLEMS = "https://medisynth.app/problems"


def _medical_id(value: str) -> str:
    # Typed IDs may carry stray spaces or lower case; a scanned QR holds the ID exactly.
    normalised = value.strip().upper()
    if not is_medical_id(normalised):
        raise ValueError("not a Medical ID (expected MS-XXXX-XXXX)")
    return normalised


class AccessRequestCreate(BaseModel):
    medical_id: Annotated[str, AfterValidator(_medical_id)]
    """The Patient's Medical ID, typed or read from their QR code."""


class AccessRequestOut(BaseModel):
    id: UUID
    status: RequestStatus
    created_at: datetime
    expires_at: datetime
    """When the request expires if the Patient has not decided."""


class PendingAccessRequest(AccessRequestOut):
    doctor: DoctorProfile
    """Who is asking, as they declared it; `registration_verified` is false until checked."""


class Approval(BaseModel):
    duration: GrantDuration = DEFAULT_DURATION
    """7 days, 30 days (the default), 6 months or 1 year."""


class AccessGrantOut(BaseModel):
    id: UUID
    doctor_id: UUID
    granted_at: datetime
    expires_at: datetime


class PatientGrantOut(AccessGrantOut):
    doctor: DoctorProfile
    """Who holds the grant, as they declared it; `registration_verified` is false until checked."""
    source: GrantSource


class DoctorRequestOut(AccessRequestOut):
    medical_id: str
    """The Patient's Medical ID, as the Doctor asked it."""
    decided_at: datetime | None
    """When the Patient approved or declined; null while pending, expired or cancelled."""


class GrantedPatientOut(BaseModel):
    patient_id: UUID
    medical_id: str
    full_name: str
    expires_at: datetime
    """When the Doctor's access ends unless the Patient grants it again."""


def _out(r: AccessRequest) -> AccessRequestOut:
    return AccessRequestOut(
        id=r.id, status=r.status, created_at=r.created_at, expires_at=r.expires_at
    )


def _pending(r: IncomingRequest) -> PendingAccessRequest:
    return PendingAccessRequest(
        **_out(r.request).model_dump(),
        doctor=DoctorProfile(
            full_name=r.doctor.full_name,
            specialization=r.doctor.specialization,
            registration_number=r.doctor.registration_number,
            registration_council=r.doctor.registration_council,
            registration_verified=r.registration_verified,
        ),
    )


# Doctor


@doctor_router.post(
    "/access-requests",
    status_code=status.HTTP_201_CREATED,
    responses={
        404: {"description": "No Patient has this Medical ID"},
        409: {"description": "Already pending, already granted, or declined in the last 24 hours"},
    },
)
async def create_access_request(
    body: AccessRequestCreate, user: CurrentUser, session: UserSession, origin: Origin
) -> AccessRequestOut:
    try:
        request = await request_access(session, user.user_id, body.medical_id, origin)
    except PatientNotFound as e:
        raise Problem(
            404, type=f"{_PROBLEMS}/patient-not-found", detail="No Patient has this Medical ID"
        ) from e
    except RequestAlreadyPending as e:
        raise Problem(
            409,
            type=f"{_PROBLEMS}/request-pending",
            detail="You already asked this Patient; they have not decided yet",
        ) from e
    except AlreadyGranted as e:
        raise Problem(
            409,
            type=f"{_PROBLEMS}/already-granted",
            detail="This Patient has already granted you access",
        ) from e
    except RecentlyDeclined as e:
        raise Problem(
            409,
            type=f"{_PROBLEMS}/recently-declined",
            detail="This Patient declined your request. You can ask again after 24 hours",
        ) from e
    return _out(request)


@doctor_router.get("/doctor/requests")
async def list_my_requests(user: CurrentUser, session: UserSession) -> list[DoctorRequestOut]:
    """The Doctor's own Access requests, newest first, with the Medical ID each was made to.

    Not Access-logged: it shows nothing of the Patient beyond the Medical ID the Doctor typed."""
    return [
        DoctorRequestOut(
            **_out(r.request).model_dump(), medical_id=r.medical_id, decided_at=r.decided_at
        )
        for r in await list_outgoing_requests(session)
    ]


@doctor_router.get("/doctor/patients")
async def list_my_patients(user: CurrentUser, session: UserSession) -> list[GrantedPatientOut]:
    return [
        GrantedPatientOut(
            patient_id=p.patient_id,
            medical_id=p.medical_id,
            full_name=p.full_name,
            expires_at=p.expires_at,
        )
        for p in await list_granted_patients(session, user.user_id)
    ]


# Patient


def _not_pending() -> Problem:
    return Problem(
        404,
        type=f"{_PROBLEMS}/request-not-pending",
        detail="This request is no longer waiting for your decision",
    )


@patient_router.get("/access-requests")
async def list_access_requests(
    patient: ConsentedPatient, session: UserSession
) -> list[PendingAccessRequest]:
    """The Patient's pending Access requests, newest first."""
    return [_pending(r) for r in await list_pending_requests(session, patient.user_id)]


@patient_router.post(
    "/access-requests/{request_id}/approve",
    responses={404: {"description": "No pending request with this id"}},
)
async def approve_access_request(
    request_id: UUID,
    patient: ConsentedPatient,
    session: UserSession,
    origin: Origin,
    body: Approval | None = None,
) -> AccessGrantOut:
    duration = (body or Approval()).duration
    try:
        grant = await approve_request(session, patient.user_id, request_id, duration, origin)
    except RequestNotPending as e:
        raise _not_pending() from e
    return AccessGrantOut(
        id=grant.id,
        doctor_id=grant.doctor_id,
        granted_at=grant.granted_at,
        expires_at=grant.expires_at,
    )


@patient_router.post(
    "/access-requests/{request_id}/decline",
    responses={404: {"description": "No pending request with this id"}},
)
async def decline_access_request(
    request_id: UUID, patient: ConsentedPatient, session: UserSession, origin: Origin
) -> AccessRequestOut:
    try:
        request = await decline_request(session, patient.user_id, request_id, origin)
    except RequestNotPending as e:
        raise _not_pending() from e
    return _out(request)


@patient_router.get("/grants")
async def list_grants(user: CurrentUser, session: UserSession) -> list[PatientGrantOut]:
    """The Patient's active Access grants, soonest expiry first.

    Not behind the consent gate: a Patient can always see and withdraw access.
    """
    return [
        PatientGrantOut(
            id=g.grant.id,
            doctor_id=g.grant.doctor_id,
            granted_at=g.grant.granted_at,
            expires_at=g.grant.expires_at,
            doctor=DoctorProfile(
                full_name=g.doctor.full_name,
                specialization=g.doctor.specialization,
                registration_number=g.doctor.registration_number,
                registration_council=g.doctor.registration_council,
                registration_verified=g.registration_verified,
            ),
            source=g.source,
        )
        for g in await list_active_grants(session, user.user_id)
    ]


@patient_router.delete(
    "/grants/{grant_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses={404: {"description": "No active grant with this id"}},
)
async def revoke_access_grant(
    grant_id: UUID, user: CurrentUser, session: UserSession, origin: Origin
) -> None:
    """Revoke an Access grant now: the Doctor loses access on their next request."""
    try:
        await revoke_grant(session, user.user_id, grant_id, origin)
    except GrantNotActive as e:
        raise Problem(
            404,
            type=f"{_PROBLEMS}/grant-not-active",
            detail="This access has already ended or been revoked",
        ) from e
