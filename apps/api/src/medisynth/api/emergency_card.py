"""``/emergency-card``: the Patient's Emergency card editor (spec #23 story 23, §6.4).

The QR (story 24): activating the card issues its token, ``POST /emergency-card/regenerate``
replaces it. Only a hash is stored, so the token is in ``qr_token`` of that one response only.
The public view is ``api/emergency_public.py``.
"""

from datetime import datetime
from typing import Any

from fastapi import APIRouter, status
from pydantic import BaseModel

from medisynth.api.deps import (
    PATIENTS_ONLY,
    AccessToken,
    ConsentedPatient,
    Origin,
    StorageClient,
    UserSession,
)
from medisynth.api.problems import Problem
from medisynth.db.emergency_card import (
    PHOTO_BUCKET,
    CardInactive,
    CardIncomplete,
    EmergencyCard,
    activate_card,
    get_card,
    log_card_update,
    photo_path,
    regenerate_qr,
    save_card,
)
from medisynth.domain.emergency_card import EmergencyCardFields, FieldName
from medisynth.domain.people import Sex
from medisynth.storage import Storage, StorageRefused

router = APIRouter(tags=["emergency-card"], dependencies=PATIENTS_ONLY)

CARD_INCOMPLETE = "https://medisynth.app/problems/emergency-card-incomplete"
CARD_INACTIVE = "https://medisynth.app/problems/emergency-card-inactive"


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
    photo_url: str | None
    """A signed URL for the photo, valid for 5 minutes; None without a photo."""
    fields: EmergencyCardFields
    missing: list[FieldName]
    """Required fields not answered yet, in display order: activation waits for these."""
    has_qr: bool
    """The card has a QR token. Only its hash is stored: the token itself is never re-sent."""
    qr_token: str | None
    """The new QR token, only in the response that issued it (the first activation or a
    regenerate); the QR encodes the public card URL with it. None everywhere else."""


class PhotoUpload(BaseModel):
    upload_url: str
    """PUT the image here (JPEG, PNG or WebP, max 5 MB, with its Content-Type). It replaces
    any earlier photo."""


async def _view(card: EmergencyCard, storage: Storage, token: str) -> EmergencyCardView:
    photo_url = None
    if card.has_photo:
        photo_url = await storage.sign_download(PHOTO_BUCKET, photo_path(card.patient_id), token)
    return EmergencyCardView(
        active=card.active,
        updated_at=card.updated_at,
        identity=CardIdentity(
            full_name=card.identity.full_name, age=card.identity.age, sex=card.identity.sex
        ),
        has_photo=card.has_photo,
        photo_url=photo_url,
        fields=card.fields,
        missing=card.fields.missing(),
        has_qr=card.has_qr,
        qr_token=card.qr_token,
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
async def read_emergency_card(
    patient: ConsentedPatient, session: UserSession, storage: StorageClient, token: AccessToken
) -> EmergencyCardView:
    return await _view(await get_card(session, patient.user_id), storage, token)


@router.put("/emergency-card", responses=_INCOMPLETE_RESPONSE)
async def save_emergency_card(
    body: EmergencyCardFields,
    patient: ConsentedPatient,
    session: UserSession,
    origin: Origin,
    storage: StorageClient,
    token: AccessToken,
) -> EmergencyCardView:
    try:
        card = await save_card(session, patient.user_id, body, origin)
    except CardIncomplete as e:
        raise _incomplete(e) from e
    return await _view(card, storage, token)


@router.post("/emergency-card/activate", responses=_INCOMPLETE_RESPONSE)
async def activate_emergency_card(
    patient: ConsentedPatient,
    session: UserSession,
    origin: Origin,
    storage: StorageClient,
    token: AccessToken,
) -> EmergencyCardView:
    try:
        card = await activate_card(session, patient.user_id, origin)
    except CardIncomplete as e:
        raise _incomplete(e) from e
    return await _view(card, storage, token)


@router.post(
    "/emergency-card/regenerate",
    responses={409: {"description": "The card is not active, so it has no QR"}},
)
async def regenerate_emergency_qr(
    patient: ConsentedPatient,
    session: UserSession,
    origin: Origin,
    storage: StorageClient,
    token: AccessToken,
) -> EmergencyCardView:
    """A new QR token (in ``qr_token``); the old QR stops working at once. Logged as
    ``emergency_card.regenerate``."""
    try:
        card = await regenerate_qr(session, patient.user_id, origin)
    except CardInactive as e:
        raise Problem(409, type=CARD_INACTIVE, detail="Activate the card first") from e
    return await _view(card, storage, token)


@router.post("/emergency-card/photo")
async def start_photo_upload(
    patient: ConsentedPatient,
    session: UserSession,
    origin: Origin,
    storage: StorageClient,
    token: AccessToken,
) -> PhotoUpload:
    """A signed URL to upload the card photo to the Patient's own prefix in a private bucket.

    Logged as ``emergency_card.update`` when issued.
    """
    path = photo_path(patient.user_id)
    try:
        url = (await storage.sign_upload(PHOTO_BUCKET, path, token, upsert=True)).signed_url
    except StorageRefused as e:
        raise Problem(502, detail="File storage is unavailable, try again") from e
    await log_card_update(session, patient.user_id, origin)
    return PhotoUpload(upload_url=url)


@router.delete("/emergency-card/photo", status_code=status.HTTP_204_NO_CONTENT)
async def remove_photo(
    patient: ConsentedPatient,
    session: UserSession,
    origin: Origin,
    storage: StorageClient,
    token: AccessToken,
) -> None:
    try:
        await storage.remove(PHOTO_BUCKET, photo_path(patient.user_id), token)
    except StorageRefused as e:
        raise Problem(502, detail="File storage is unavailable, try again") from e
    await log_card_update(session, patient.user_id, origin)
