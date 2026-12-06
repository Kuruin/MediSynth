"""FastAPI dependencies for authentication and the per-request database session.

An endpoint that reads or writes patient data takes ``UserSession``::

    @router.get("/things")
    async def list_things(session: UserSession) -> list[Thing]:
        rows = await session.execute(select(...))  # runs as the user; RLS applies

The transaction commits when the endpoint returns and rolls back if it raises.
Public endpoints take ``AnonSession`` instead.

Every Patient-only or Doctor-only router opts in to its role guard, which answers 403
(``wrong-role``) to anyone else, including users who have not finished onboarding::

    router = APIRouter(dependencies=PATIENTS_ONLY)

An endpoint that touches a Patient's records also takes ``ConsentedPatient``: it refuses a
Patient without Processing consent to the current terms version (403 ``consent-required``),
and anyone who is not a Patient (403 ``wrong-role``)::

    @router.get("/uploads")
    async def list_uploads(patient: ConsentedPatient, session: UserSession) -> list[Upload]:
        ...

Write the endpoint's Access log row with ``write_access_log(session, ...)`` (same transaction),
passing ``origin: Origin`` for the request's IP and user agent.
"""

from collections.abc import AsyncIterator, Awaitable, Callable
from ipaddress import ip_address
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.api.jwt import InvalidToken, JwksVerifier
from medisynth.api.problems import Problem
from medisynth.db.consent import has_current_consent
from medisynth.db.people import get_role
from medisynth.db.session import Database
from medisynth.domain.access_log import RequestOrigin
from medisynth.domain.auth import UserClaims
from medisynth.domain.people import Role
from medisynth.email import EmailSender
from medisynth.storage import Storage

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


async def _access_token(
    _: CurrentUser,
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
) -> str:
    if credentials is None:  # CurrentUser already refuses this; kept for the type checker
        raise _unauthorized()
    return credentials.credentials


AccessToken = Annotated[str, Depends(_access_token)]
"""The verified bearer token itself, for calling Supabase (Storage) as the user."""


def _storage(request: Request) -> Storage:
    return request.app.state.storage


StorageClient = Annotated[Storage, Depends(_storage)]


def _mailer(request: Request) -> EmailSender:
    return request.app.state.mailer


Mailer = Annotated[EmailSender, Depends(_mailer)]
"""Sends transactional email (``medisynth.email``); never put record content in one."""


async def _user_session(request: Request, user: CurrentUser) -> AsyncIterator[AsyncSession]:
    db: Database = request.app.state.db
    async with db.as_user(user) as session:
        yield session


async def _anon_session(request: Request) -> AsyncIterator[AsyncSession]:
    db: Database = request.app.state.db
    async with db.as_anon() as session:
        yield session


UserSession = Annotated[AsyncSession, Depends(_user_session)]


def _database(request: Request) -> Database:
    return request.app.state.db


AppDatabase = Annotated[Database, Depends(_database)]
"""For an endpoint that must commit before it returns (e.g. before asking Storage, which
checks its policies in its own connection): ``async with db.as_user(user) as session``."""
AnonSession = Annotated[AsyncSession, Depends(_anon_session)]


def _wrong_role(role: Role) -> Problem:
    return Problem(
        403,
        type="https://medisynth.app/problems/wrong-role",
        detail=f"Only a {role} account can do this",
    )


def _require(role: Role) -> Callable[[CurrentUser, UserSession], Awaitable[None]]:
    async def guard(user: CurrentUser, session: UserSession) -> None:
        if await get_role(session, user.user_id) != role:
            raise _wrong_role(role)

    return guard


PATIENTS_ONLY = [Depends(_require("patient"))]
DOCTORS_ONLY = [Depends(_require("doctor"))]

CONSENT_REQUIRED = "https://medisynth.app/problems/consent-required"


async def _consented_patient(user: CurrentUser, session: UserSession) -> UserClaims:
    if await has_current_consent(session):
        return user
    if await get_role(session, user.user_id) != "patient":
        raise _wrong_role("patient")
    raise Problem(403, type=CONSENT_REQUIRED, detail="Accept the current terms before continuing")


ConsentedPatient = Annotated[UserClaims, Depends(_consented_patient)]
"""A Patient with Processing consent to the current terms version (else 403)."""


def _ip(request: Request) -> str | None:
    host = request.client.host if request.client else None
    try:
        return str(ip_address(host)) if host else None
    except ValueError:
        return None


def _request_origin(request: Request) -> RequestOrigin:
    return RequestOrigin(ip=_ip(request), user_agent=request.headers.get("user-agent"))


Origin = Annotated[RequestOrigin, Depends(_request_origin)]
"""The request's IP and user agent, for Access log entries."""
