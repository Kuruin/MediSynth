"""An email to send, as plain data (see ``medisynth.email`` for sending it)."""

from dataclasses import dataclass


@dataclass(frozen=True)
class EmailMessage:
    to: str
    subject: str
    text: str
    html: str
