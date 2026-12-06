"""FastAPI dependencies for authentication and the per-request database session.

An endpoint that reads or writes patient data takes ``UserSession``::

    @router.get("/things")
    async def list_things(session: UserSession) -> list[Thing]:
        rows = await session.execute(select(...))  # runs as the user; RLS applies

The transaction commits when the endpoint returns and rolls back if it raises.
Public endpoints take ``AnonSession`` instead.

An endpoint that touches a Patient's records also takes ``ConsentedPatient``: it refuses
anyone who is not a Patient with Processing consent to the current terms version (403)::

    @router.get("/uploads")
    async def list_uploads(patient: ConsentedPatient, session: UserSession) -> list[Upload]:
        ...

Write the endpoint's Access log row with ``write_access_log(session, ...)`` (same transaction),
passing ``origin: Origin`` for the request's IP and user agent.
"""

from collections.abc import AsyncIterator
from ipaddress import ip_address
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.api.jwt import InvalidToken, JwksVerifier
from medisynth.api.problems import Problem
from medisynth.db.consent import has_current_consent
from medisynth.db.people import get_account
from medisynth.db.session import Database
from medisynth.domain.access_log import RequestOrigin
from medisynth.domain.auth import UserClaims

_bearer = HTTPBearer(auto_error=False)


def _unauthorized() -> Problem:
    return Problem(
        401, detail="A valid access token is required", headers={"WWW-Authenticate": "Bearer"}
    )


async def current_user(
    request: Request,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> UserClaims:
    if credentials is None:
        raise _unauthorized()
    verifier: JwksVerifier = request.app.state.verifier
    try:
        return await verifier.verify(credentials.credentials)
    except InvalidToken as e:
        raise _unauthorized() from e


CurrentUser = Annotated[UserClaims, Depends(current_user)]


async def _user_session(request: Request, user: CurrentUser) -> AsyncIterator[AsyncSession]:
    db: Database = request.app.state.db
    async with db.as_user(user) as session:
        yield session


async def _anon_session(request: Request) -> AsyncIterator[AsyncSession]:
    db: Database = request.app.state.db
    async with db.as_anon() as session:
        yield session


UserSession = Annotated[AsyncSession, Depends(_user_session)]
AnonSession = Annotated[AsyncSession, Depends(_anon_session)]


PATIENTS_ONLY = "https://medisynth.app/problems/patients-only"
CONSENT_REQUIRED = "https://medisynth.app/problems/consent-required"


def patients_only() -> Problem:
    return Problem(403, type=PATIENTS_ONLY, detail="Only a Patient can do this")


async def _consented_patient(user: CurrentUser, session: UserSession) -> UserClaims:
    if await has_current_consent(session):
        return user
    if (await get_account(session, user.user_id)).role != "patient":
        raise patients_only()
    raise Problem(
        403,
        type=CONSENT_REQUIRED,
        detail="Accept the current terms before continuing",
    )


ConsentedPatient = Annotated[UserClaims, Depends(_consented_patient)]
"""A Patient with Processing consent to the current terms version (else 403)."""


def _ip(request: Request) -> str | None:
    host = request.client.host if request.client else None
    try:
        return str(ip_address(host)) if host else None
    except ValueError:
        return None


def _request_origin(request: Request) -> RequestOrigin:
    return RequestOrigin(
        ip=_ip(request),
        user_agent=request.headers.get("user-agent"),
    )


Origin = Annotated[RequestOrigin, Depends(_request_origin)]
"""The request's IP and user agent, for Access log entries."""
