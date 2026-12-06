"""Doctor invites (spec #23 §6.3, story 17).

A Patient invites a Doctor by email with a duration. The email carries a link holding a random
token (32 bytes, base64url); only its SHA-256 is stored. The invite stays open for 7 days, until
the Doctor accepts it (which creates an Access grant for the duration) or the Patient revokes it.
"""

import hashlib
import secrets
from base64 import urlsafe_b64encode
from dataclasses import dataclass
from datetime import datetime, timedelta
from html import escape
from uuid import UUID

from medisynth.domain.access import GrantDuration
from medisynth.domain.email import EmailMessage

OPEN_FOR = timedelta(days=7)
"""An invite can be accepted for this long after it was sent."""

DURATION_LABELS: dict[GrantDuration, str] = {
    "7d": "7 days",
    "30d": "30 days",
    "6mo": "6 months",
    "1y": "1 year",
}


def new_invite_token() -> str:
    """A fresh invite token: 32 random bytes, base64url without padding (43 characters)."""
    return urlsafe_b64encode(secrets.token_bytes(32)).rstrip(b"=").decode()


def hash_invite_token(token: str) -> bytes:
    """What is stored and looked up: the SHA-256 of the token as sent."""
    return hashlib.sha256(token.encode()).digest()


@dataclass(frozen=True)
class DoctorInvite:
    id: UUID
    email: str
    duration: GrantDuration
    created_at: datetime
    expires_at: datetime


def invite_link(web_url: str, token: str) -> str:
    return f"{web_url}/invite/{token}"


def invite_email(to: str, link: str, duration: GrantDuration) -> EmailMessage:
    """The invite email. It names neither the Patient nor anything in their record: who invited
    the Doctor is shown only after they sign in and accept."""
    length = DURATION_LABELS[duration]
    subject = "You've been invited to view a patient's records on MediSynth"
    text = (
        "A patient has invited you to view their health records on MediSynth, read-only, "
        f"for {length}.\n\n"
        f"Accept the invite: {link}\n\n"
        "Sign in as a doctor with this email address to accept. The link works for 7 days.\n"
        "If you weren't expecting this, you can ignore this email.\n"
    )
    html = (
        "<p>A patient has invited you to view their health records on MediSynth, read-only, "
        f"for {escape(length)}.</p>"
        f'<p><a href="{escape(link)}">Accept the invite</a></p>'
        "<p>Sign in as a doctor with this email address to accept. "
        "The link works for 7 days.</p>"
        "<p>If you weren't expecting this, you can ignore this email.</p>"
    )
    return EmailMessage(to=to, subject=subject, text=text, html=html)
