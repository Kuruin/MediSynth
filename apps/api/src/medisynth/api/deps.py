"""FastAPI dependencies for authentication and the per-request database session.

An endpoint that reads or writes patient data takes ``UserSession``::

    @router.get("/things")
    async def list_things(session: UserSession) -> list[Thing]:
        rows = await session.execute(select(...))  # runs as the user; RLS applies

The transaction commits when the endpoint returns and rolls back if it raises.
Public endpoints take ``AnonSession`` instead.
"""

from collections.abc import AsyncIterator
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.api.jwt import InvalidToken, JwksVerifier
from medisynth.api.problems import Problem
from medisynth.db.session import Database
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
