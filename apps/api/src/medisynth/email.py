"""Sending transactional email (ADR 0007) behind one small interface.

The API depends only on ``EmailSender``. Locally it is ``MailpitSender``, which hands each message
to the Supabase stack's Mailpit (its HTTP send API), where tests and developers read it. Amazon
SES or Resend drop in as another ``EmailSender`` chosen in ``create_app``.

Emails never carry record content (spec #23 §6.6): links and generic wording only.
"""

from typing import Protocol

import httpx

from medisynth.domain.email import EmailMessage

__all__ = ["EmailMessage", "EmailNotSent", "EmailSender", "MailpitSender"]


class EmailNotSent(Exception):
    """The provider refused or could not be reached."""


class EmailSender(Protocol):
    async def send(self, message: EmailMessage) -> None:
        """Hand ``message`` to the provider. Raises ``EmailNotSent`` on failure."""
        ...

    async def close(self) -> None: ...


class MailpitSender:
    """Local development and tests: deliver into Mailpit through ``POST /api/v1/send``."""

    def __init__(self, mailpit_url: str, sender: str) -> None:
        self._sender = sender
        self._http = httpx.AsyncClient(base_url=mailpit_url, timeout=10.0)

    async def send(self, message: EmailMessage) -> None:
        try:
            response = await self._http.post(
                "/api/v1/send",
                json={
                    "From": {"Email": self._sender, "Name": "MediSynth"},
                    "To": [{"Email": message.to}],
                    "Subject": message.subject,
                    "Text": message.text,
                    "HTML": message.html,
                },
            )
        except httpx.HTTPError as e:
            raise EmailNotSent(str(e)) from e
        if response.is_error:
            raise EmailNotSent(f"Mailpit answered {response.status_code}")

    async def close(self) -> None:
        await self._http.aclose()
