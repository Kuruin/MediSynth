"""``/public/emergency/{token}``: the Emergency card a first responder sees after scanning its
QR (spec #23 story 25, §6.4). No sign-in: it runs as ``anon``, which may only call the
SECURITY DEFINER function ``get_emergency_card`` (ADR 0003). That function checks the token,
returns only what the card shows, and logs ``emergency_card.view``.
"""

from datetime import datetime

from fastapi import APIRouter
from pydantic import BaseModel

from medisynth.api.deps import AnonSession, Origin, StorageClient
from medisynth.api.emergency_card import CardIdentity
from medisynth.api.problems import Problem
from medisynth.db.emergency_card import PHOTO_BUCKET, read_public_card
from medisynth.domain.emergency_card import EmergencyCardFields
from medisynth.domain.people import Language
from medisynth.storage import StorageRefused

router = APIRouter(tags=["public"])

CARD_NOT_FOUND = "https://medisynth.app/problems/emergency-card-not-found"


class PublicEmergencyCard(BaseModel):
    identity: CardIdentity
    preferred_language: Language
    """Shown alongside English."""
    fields: EmergencyCardFields
    """Required fields, plus the optional fields the Patient answered and made visible; every
    other field comes back unanswered (``state`` null) and must not be shown."""
    updated_at: datetime
    photo_url: str | None
    """A signed URL for the photo, valid for 5 minutes; None unless the Patient shows one."""


@router.get(
    "/public/emergency/{token}",
    responses={404: {"description": "No active card has this QR token"}},
)
async def read_public_emergency_card(
    token: str, session: AnonSession, origin: Origin, storage: StorageClient
) -> PublicEmergencyCard:
    card = await read_public_card(session, token, origin)
    if card is None:
        # The same answer for a wrong, old (regenerated) or inactive card's token.
        raise Problem(404, type=CARD_NOT_FOUND, detail="This Emergency card QR is not valid")
    photo_url = None
    if card.photo_path is not None and storage.can_sign_as_service:
        try:
            photo_url = await storage.sign_service_download(PHOTO_BUCKET, card.photo_path)
        except StorageRefused:
            photo_url = None  # the card matters more than the photo
    return PublicEmergencyCard(
        identity=CardIdentity(
            full_name=card.identity.full_name, age=card.identity.age, sex=card.identity.sex
        ),
        preferred_language=card.preferred_language,
        fields=card.fields,
        updated_at=card.updated_at,
        photo_url=photo_url,
    )
