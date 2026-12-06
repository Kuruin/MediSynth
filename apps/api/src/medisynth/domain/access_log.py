"""The Access log (spec #23 §6.5): who did what to which part of a Patient's record, and when.

Entries hold IDs and action names only, never record content. The table is append-only.
"""

import binascii
from base64 import urlsafe_b64decode, urlsafe_b64encode
from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from uuid import UUID

ActorType = Literal["patient", "doctor", "share_link", "emergency_public", "system"]

Action = Literal[
    "upload.create",
    "upload.delete",
    "file.view",
    "record.view",
    "finding.correct",
    "finding.delete",
    "request.create",
    "request.approve",
    "request.decline",
    "invite.create",
    "invite.accept",
    "grant.revoke",
    "share_link.create",
    "share_link.open",
    "share_link.revoke",
    "emergency_card.update",
    "emergency_card.view",
    "emergency_card.regenerate",
    "consent.accept",
    "account.delete",
]

TargetType = Literal[
    "processing_consent",
    "upload",
    "report",
    "finding",
    "record",
    "access_request",
    "doctor_invite",
    "access_grant",
    "share_link",
    "emergency_card",
    "account",
]

MAX_USER_AGENT = 512


@dataclass(frozen=True)
class RequestOrigin:
    """Where a request came from, as recorded with each Access log entry."""

    ip: str | None = None
    user_agent: str | None = None


@dataclass(frozen=True)
class AccessLogEntry:
    patient_id: UUID
    """The Patient whose record the action concerns."""
    actor_type: ActorType
    actor_id: UUID | None
    action: Action
    target_type: TargetType | None = None
    target_id: UUID | None = None
    origin: RequestOrigin = RequestOrigin()


@dataclass(frozen=True)
class LoggedAccess:
    """One Access log row as its Patient reads it (no IP or user agent)."""

    id: UUID
    at: datetime
    actor_type: ActorType
    actor_id: UUID | None
    actor_name: str | None
    """The Doctor's name for a Doctor actor; None for every other actor."""
    action: Action
    target_type: TargetType | None
    target_id: UUID | None


@dataclass(frozen=True)
class LogPosition:
    """Where a page of the Access log ended: the last row's time and ID (rows sort by both)."""

    at: datetime
    id: UUID

    def cursor(self) -> str:
        raw = f"{self.at.isoformat()}|{self.id}".encode()
        return urlsafe_b64encode(raw).decode().rstrip("=")

    @classmethod
    def from_cursor(cls, cursor: str) -> "LogPosition":
        """Raises ``ValueError`` for anything ``cursor()`` did not produce."""
        try:
            raw = urlsafe_b64decode(cursor + "=" * (-len(cursor) % 4)).decode()
            at, id_ = raw.split("|")
            parsed = datetime.fromisoformat(at)
        except (binascii.Error, UnicodeDecodeError) as e:
            raise ValueError("not an Access log cursor") from e
        if parsed.tzinfo is None:
            raise ValueError("not an Access log cursor")
        return cls(at=parsed, id=UUID(id_))
