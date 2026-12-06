"""``terms_versions`` and ``processing_consents``. Every function runs in the caller's
per-request session, as the user, so RLS decides what each one can see and write."""

from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.db.access_log import write_access_log
from medisynth.domain.access_log import AccessLogEntry, RequestOrigin
from medisynth.domain.consent import Consent, ConsentStatus, TermsVersion


class TermsChanged(Exception):
    """The version being accepted is not the current terms version."""


async def get_consent_status(session: AsyncSession, user_id: UUID) -> ConsentStatus:
    """The current terms version and the user's consent to it, if any."""
    terms = (
        await session.execute(
            text(
                "select version, published_at, text_url from public.terms_versions"
                " where version = public.current_terms_version()"
            )
        )
    ).one()
    consent = (
        await session.execute(
            text(
                "select id, terms_version, accepted_at from public.processing_consents"
                " where patient_id = :user_id and terms_version = :version"
                " and withdrawn_at is null"
                " order by accepted_at desc limit 1"
            ),
            {"user_id": user_id, "version": terms.version},
        )
    ).one_or_none()
    previous = None
    if consent is None:
        previous = await session.scalar(
            text(
                "select c.terms_version from public.processing_consents c"
                " join public.terms_versions t on t.version = c.terms_version"
                " where c.patient_id = :user_id and c.terms_version <> :version"
                " order by t.published_at desc limit 1"
            ),
            {"user_id": user_id, "version": terms.version},
        )
    return ConsentStatus(
        previously_accepted_version=previous,
        terms=TermsVersion(
            version=terms.version, published_at=terms.published_at, text_url=terms.text_url
        ),
        consent=None
        if consent is None
        else Consent(
            id=consent.id, terms_version=consent.terms_version, accepted_at=consent.accepted_at
        ),
    )


async def has_current_consent(session: AsyncSession) -> bool:
    """Whether the signed-in user is a Patient with consent to the current terms version."""
    return bool(await session.scalar(text("select public.has_current_consent()")))


async def accept_terms(
    session: AsyncSession, user_id: UUID, version: str, origin: RequestOrigin
) -> tuple[ConsentStatus, bool]:
    """Record the Patient's acceptance of ``version`` and log ``consent.accept``.

    Returns the new status and whether a consent was recorded (False if the Patient had
    already accepted this version). Raises ``TermsChanged`` if ``version`` is not current.
    """
    status = await get_consent_status(session, user_id)
    if status.terms.version != version:
        raise TermsChanged
    if status.current:
        return status, False
    consent_id: UUID = (
        await session.execute(
            text(
                "insert into public.processing_consents (patient_id, terms_version)"
                " values (:user_id, :version) returning id"
            ),
            {"user_id": user_id, "version": version},
        )
    ).scalar_one()
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=user_id,
            actor_type="patient",
            actor_id=user_id,
            action="consent.accept",
            target_type="processing_consent",
            target_id=consent_id,
            origin=origin,
        ),
    )
    return await get_consent_status(session, user_id), True
