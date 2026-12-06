"""``/emergency-card``: the Patient's Emergency card editor (spec #23 story 23, §6.4).

The public view and the QR token are #48 (``GET /public/emergency/{token}``,
``POST /emergency-card/regenerate``).
"""

from datetime import datetime
from typing import Any

from fastapi import APIRouter
from pydantic import BaseModel

from medisynth.api.deps import PATIENTS_ONLY, ConsentedPatient, Origin, UserSession
from medisynth.api.problems import Problem
from medisynth.db.emergency_card import (
    CardIncomplete,
    EmergencyCard,
    activate_card,
    get_card,
    save_card,
)
from medisynth.domain.emergency_card import EmergencyCardFields, FieldName
from medisynth.domain.people import Sex

router = APIRouter(tags=["emergency-card"], dependencies=PATIENTS_ONLY)

CARD_INCOMPLETE = "https://medisynth.app/problems/emergency-card-incomplete"


class CardIdentity(BaseModel):
    full_name: str
    age: int
    sex: Sex


class EmergencyCardView(BaseModel):
    active: bool
    """Only an active card can be shown publicly."""
    updated_at: datetime | None
    """The card's "last updated" date; None until the first save."""
    identity: CardIdentity
    """From the Patient's profile: always on the card."""
    has_photo: bool
    fields: EmergencyCardFields
    missing: list[FieldName]
    """Required fields not answered yet, in display order: activation waits for these."""


def _view(card: EmergencyCard) -> EmergencyCardView:
    return EmergencyCardView(
        active=card.active,
        updated_at=card.updated_at,
        identity=CardIdentity(
            full_name=card.identity.full_name, age=card.identity.age, sex=card.identity.sex
        ),
        has_photo=card.has_photo,
        fields=card.fields,
        missing=card.fields.missing(),
    )


def _incomplete(e: CardIncomplete) -> Problem:
    return Problem(
        409,
        type=CARD_INCOMPLETE,
        detail="Answer every required field first",
        missing=e.missing,
    )


_INCOMPLETE_RESPONSE: dict[int | str, dict[str, Any]] = {
    409: {"description": "Required fields are unanswered (listed in `missing`)"}
}


@router.get("/emergency-card")
async def read_emergency_card(patient: ConsentedPatient, session: UserSession) -> EmergencyCardView:
    return _view(await get_card(session, patient.user_id))


@router.put("/emergency-card", responses=_INCOMPLETE_RESPONSE)
async def save_emergency_card(
    body: EmergencyCardFields, patient: ConsentedPatient, session: UserSession, origin: Origin
) -> EmergencyCardView:
    try:
        return _view(await save_card(session, patient.user_id, body, origin))
    except CardIncomplete as e:
        raise _incomplete(e) from e


@router.post("/emergency-card/activate", responses=_INCOMPLETE_RESPONSE)
async def activate_emergency_card(
    patient: ConsentedPatient, session: UserSession, origin: Origin
) -> EmergencyCardView:
    try:
        return _view(await activate_card(session, patient.user_id, origin))
    except CardIncomplete as e:
        raise _incomplete(e) from e
