"""Access requests and Access grants (spec #23 §6.3, stories 15, 16 and 19).

A Doctor asks to see a Patient's records; the Patient approves with a duration, which creates
an Access grant, or declines. A grant is active while it is neither revoked nor expired.
"""

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Literal
from uuid import UUID

from medisynth.domain.people import DoctorDetails

RequestStatus = Literal["pending", "approved", "declined", "expired", "cancelled"]

GrantSource = Literal["request", "invite"]
"""How the grant came about: an approved Access request or an accepted Doctor invite."""

GrantDuration = Literal["7d", "30d", "6mo", "1y"]
"""How long an approval lasts: 7 days, 30 days (the default), 6 months or 1 year."""

DEFAULT_DURATION: GrantDuration = "30d"

GRANT_INTERVALS: dict[GrantDuration, str] = {
    "7d": "7 days",
    "30d": "30 days",
    "6mo": "6 months",
    "1y": "1 year",
}
"""Each duration as a Postgres interval (months and years are calendar months and years)."""

PENDING_FOR = timedelta(days=7)
"""A pending request expires this long after it was made."""


@dataclass(frozen=True)
class AccessRequest:
    id: UUID
    status: RequestStatus
    created_at: datetime

    @property
    def expires_at(self) -> datetime:
        """When the request stops being pending if the Patient has not decided."""
        return self.created_at + PENDING_FOR


@dataclass(frozen=True)
class IncomingRequest:
    """An Access request as the Patient sees it: with the requesting Doctor's details."""

    request: AccessRequest
    doctor: DoctorDetails
    registration_verified: bool


@dataclass(frozen=True)
class OutgoingRequest:
    """An Access request as the Doctor sees it: the Medical ID they asked and the outcome."""

    request: AccessRequest
    medical_id: str
    decided_at: datetime | None


@dataclass(frozen=True)
class AccessGrant:
    id: UUID
    patient_id: UUID
    doctor_id: UUID
    granted_at: datetime
    expires_at: datetime


@dataclass(frozen=True)
class PatientGrant:
    """An active Access grant as the Patient sees it: with the Doctor's details."""

    grant: AccessGrant
    source: GrantSource
    doctor: DoctorDetails
    registration_verified: bool


@dataclass(frozen=True)
class GrantedPatient:
    """A Patient who granted the Doctor access, as the Doctor's list shows them."""

    patient_id: UUID
    medical_id: str
    full_name: str
    expires_at: datetime
    """When the latest active grant ends."""
