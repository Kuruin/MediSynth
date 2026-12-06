"""Processing consent (GLOSSARY; spec #23 §6.1): a Patient's agreement to one terms version."""

from dataclasses import dataclass
from datetime import datetime
from uuid import UUID


@dataclass(frozen=True)
class TermsVersion:
    version: str
    published_at: datetime
    text_url: str


@dataclass(frozen=True)
class Consent:
    id: UUID
    terms_version: str
    accepted_at: datetime


@dataclass(frozen=True)
class ConsentStatus:
    """The current terms and the user's consent to them (None until they accept)."""

    terms: TermsVersion
    consent: Consent | None
    previously_accepted_version: str | None = None
    """The latest earlier version the user accepted, when the current one is new to them."""

    @property
    def current(self) -> bool:
        return self.consent is not None
