"""Share links (GLOSSARY; spec #23 stories 21-22, §6.3).

A Patient makes a link that lets anyone holding it view the Patient's whole record, read-only,
without an account, until it expires or is revoked. The token is 32 random bytes, base64url;
only its hash is stored, so the token is shown once, when the link is made.
"""

from dataclasses import dataclass
from datetime import datetime
from typing import Literal
from uuid import UUID

from medisynth.domain.people import Sex
from medisynth.domain.timeline import Timeline

ShareDuration = Literal["1h", "24h", "7d"]
DEFAULT_SHARE_DURATION: ShareDuration = "24h"


@dataclass(frozen=True)
class ShareLink:
    id: UUID
    created_at: datetime
    expires_at: datetime


@dataclass(frozen=True)
class CreatedShareLink:
    link: ShareLink
    token: str
    """Shown once: only its hash is stored."""


@dataclass(frozen=True)
class SharedRecord:
    """What a Share link holder sees: whose record it is (no date of birth or IDs) and the
    Timeline."""

    full_name: str
    age: int
    sex: Sex
    expires_at: datetime
    timeline: Timeline
