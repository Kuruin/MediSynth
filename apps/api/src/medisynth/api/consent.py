"""``/consents``: Processing consent to the current terms version (spec #23 stories 3 and 4)."""

from datetime import datetime

from fastapi import APIRouter, Response, status
from pydantic import BaseModel

from medisynth.api.deps import CurrentUser, Origin, UserSession, patients_only
from medisynth.api.problems import Problem
from medisynth.db.consent import TermsChanged, accept_terms, get_consent_status
from medisynth.db.people import get_account
from medisynth.domain.consent import ConsentStatus

router = APIRouter(tags=["consent"])


class Terms(BaseModel):
    version: str
    published_at: datetime
    text_url: str
    """Where the full text of this version is shown (a path in the web app)."""


class ProcessingConsent(BaseModel):
    terms: Terms
    """The current terms version."""
    accepted_at: datetime | None
    """When the user accepted the current version; None means they must accept it first."""
    previously_accepted_version: str | None
    """Set when the user accepted an earlier version but not this one: the terms changed."""


class ConsentAcceptance(BaseModel):
    terms_version: str
    """The version the Patient was shown and accepted."""


def _body(s: ConsentStatus) -> ProcessingConsent:
    return ProcessingConsent(
        terms=Terms(
            version=s.terms.version, published_at=s.terms.published_at, text_url=s.terms.text_url
        ),
        accepted_at=s.consent.accepted_at if s.consent else None,
        previously_accepted_version=s.previously_accepted_version,
    )


@router.get("/consents/current")
async def get_current_consent(user: CurrentUser, session: UserSession) -> ProcessingConsent:
    return _body(await get_consent_status(session, user.user_id))


@router.post(
    "/consents",
    status_code=status.HTTP_201_CREATED,
    responses={
        200: {"description": "Already accepted: nothing new recorded"},
        403: {"description": "Only a Patient gives Processing consent"},
        409: {"description": "The terms version changed: show the current one and ask again"},
    },
)
async def accept_current_terms(
    body: ConsentAcceptance,
    user: CurrentUser,
    session: UserSession,
    origin: Origin,
    response: Response,
) -> ProcessingConsent:
    if (await get_account(session, user.user_id)).role != "patient":
        raise patients_only()
    try:
        consent, created = await accept_terms(session, user.user_id, body.terms_version, origin)
    except TermsChanged as e:
        raise Problem(
            409,
            type="https://medisynth.app/problems/terms-changed",
            detail="The terms have changed: read and accept the current version",
        ) from e
    if not created:
        response.status_code = status.HTTP_200_OK
    return _body(consent)
