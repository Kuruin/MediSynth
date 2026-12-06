"""``emergency_cards`` and its photo object. Every function runs in the caller's per-request
session, as the Patient, so RLS decides what each one can see and write."""

from dataclasses import dataclass, replace
from datetime import date, datetime
from typing import cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.db.access_log import write_access_log
from medisynth.domain.access_log import AccessLogEntry, RequestOrigin
from medisynth.domain.emergency_card import EmergencyCardFields, FieldName, age_on
from medisynth.domain.people import Language, Sex

PHOTO_BUCKET = "emergency-photos"


def photo_path(patient_id: UUID) -> str:
    """Where the Patient's card photo lives in ``PHOTO_BUCKET``: their own prefix."""
    return f"{patient_id}/photo"


class CardIncomplete(Exception):
    """An active card must have every required field answered."""

    def __init__(self, missing: list[FieldName]) -> None:
        super().__init__("required fields not answered")
        self.missing = missing


@dataclass(frozen=True)
class Identity:
    """From the Patient's profile, never typed on the card."""

    full_name: str
    age: int
    sex: Sex


@dataclass(frozen=True)
class EmergencyCard:
    patient_id: UUID
    identity: Identity
    fields: EmergencyCardFields
    active: bool = False
    updated_at: datetime | None = None
    """None until the first save."""
    has_photo: bool = False
    has_qr: bool = False
    """The card has a QR token (only its hash is stored)."""
    qr_token: str | None = None
    """Set only on the card returned by the call that issued the token."""


class CardInactive(Exception):
    """Only an active card has a QR."""


async def get_card(session: AsyncSession, patient_id: UUID) -> EmergencyCard:
    """The Patient's card; an empty, inactive one if they never saved it."""
    row = (
        await session.execute(
            text(
                "select p.full_name, p.date_of_birth, p.sex, c.active, c.fields, c.updated_at,"
                " public.emergency_card_has_token() as has_qr,"
                " exists (select 1 from storage.objects o"
                "   where o.bucket_id = :bucket and o.name = :photo) as has_photo"
                " from public.patients p"
                " left join public.emergency_cards c on c.patient_id = p.user_id"
                " where p.user_id = :patient_id"
            ),
            {"patient_id": patient_id, "bucket": PHOTO_BUCKET, "photo": photo_path(patient_id)},
        )
    ).one()
    born = cast(date, row.date_of_birth)
    return EmergencyCard(
        patient_id=patient_id,
        identity=Identity(
            full_name=cast(str, row.full_name),
            age=age_on(born, date.today()),
            sex=cast(Sex, row.sex),
        ),
        fields=EmergencyCardFields.model_validate(row.fields or {}),
        active=bool(row.active),
        updated_at=cast(datetime | None, row.updated_at),
        has_photo=bool(row.has_photo),
        has_qr=bool(row.has_qr),
    )


async def _store(
    session: AsyncSession, patient_id: UUID, fields: EmergencyCardFields, active: bool
) -> None:
    await session.execute(
        text(
            "insert into public.emergency_cards (patient_id, fields, active, updated_at)"
            " values (:patient_id, cast(:fields as jsonb), :active, now())"
            " on conflict (patient_id) do update"
            " set fields = excluded.fields, active = excluded.active, updated_at = now()"
        ),
        {"patient_id": patient_id, "fields": fields.model_dump_json(), "active": active},
    )


async def log_card_update(session: AsyncSession, patient_id: UUID, origin: RequestOrigin) -> None:
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="patient",
            actor_id=patient_id,
            action="emergency_card.update",
            target_type="emergency_card",
            target_id=patient_id,
            origin=origin,
        ),
    )


async def save_card(
    session: AsyncSession, patient_id: UUID, fields: EmergencyCardFields, origin: RequestOrigin
) -> EmergencyCard:
    """Replace the card's fields and log ``emergency_card.update``.

    An active card stays active, so it can't lose a required answer: raises ``CardIncomplete``.
    """
    card = await get_card(session, patient_id)
    if card.active and not fields.complete:
        raise CardIncomplete(fields.missing())
    await _store(session, patient_id, fields, card.active)
    await log_card_update(session, patient_id, origin)
    return await get_card(session, patient_id)


async def issue_token(session: AsyncSession) -> str | None:
    """Give the signed-in Patient's active card a new QR token, replacing any old one.

    Returns the token (only its hash is stored, so this is the one chance to show it), or
    None if the card is not active."""
    token = await session.scalar(text("select public.issue_emergency_card_token()"))
    return cast(str | None, token)


async def activate_card(
    session: AsyncSession, patient_id: UUID, origin: RequestOrigin
) -> EmergencyCard:
    """Make the card active once every required field is answered (else ``CardIncomplete``),
    and issue its QR token if it has none (returned in ``qr_token``).

    Logs ``emergency_card.update``; activating an active card changes and logs nothing.
    """
    card = await get_card(session, patient_id)
    if card.active:
        return card
    if not card.fields.complete:
        raise CardIncomplete(card.fields.missing())
    await _store(session, patient_id, card.fields, True)
    token = None if card.has_qr else await issue_token(session)
    await log_card_update(session, patient_id, origin)
    return replace(await get_card(session, patient_id), qr_token=token)


async def regenerate_qr(
    session: AsyncSession, patient_id: UUID, origin: RequestOrigin
) -> EmergencyCard:
    """Issue a new QR token for the active card (the old one stops working at once) and log
    ``emergency_card.regenerate``. Raises ``CardInactive`` for an inactive card."""
    token = await issue_token(session)
    if token is None:
        raise CardInactive()
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="patient",
            actor_id=patient_id,
            action="emergency_card.regenerate",
            target_type="emergency_card",
            target_id=patient_id,
            origin=origin,
        ),
    )
    return replace(await get_card(session, patient_id), qr_token=token)


@dataclass(frozen=True)
class PublicCard:
    """What ``get_emergency_card(token)`` returns: only what a first responder may see."""

    identity: Identity
    preferred_language: Language
    fields: EmergencyCardFields
    """Required fields, plus optional fields that are answered and visible; the rest are left
    unanswered."""
    updated_at: datetime
    photo_path: str | None
    """The photo object in ``PHOTO_BUCKET``, only if the Patient shows it."""


async def read_public_card(
    session: AsyncSession, token: str, origin: RequestOrigin
) -> PublicCard | None:
    """The active card this QR token opens, or None. Runs as ``anon``; the database function
    logs ``emergency_card.view`` (actor ``emergency_public``) in this transaction."""
    row = (
        await session.execute(
            text(
                "select * from public.get_emergency_card("
                "cast(:token as text), cast(:ip as inet), cast(:user_agent as text))"
            ),
            {"token": token, "ip": origin.ip, "user_agent": origin.user_agent},
        )
    ).one_or_none()
    if row is None:
        return None
    return PublicCard(
        identity=Identity(
            full_name=cast(str, row.full_name), age=cast(int, row.age), sex=cast(Sex, row.sex)
        ),
        preferred_language=cast(Language, row.preferred_language),
        fields=EmergencyCardFields.model_validate(row.fields),
        updated_at=cast(datetime, row.updated_at),
        photo_path=cast(str | None, row.photo_object),
    )
