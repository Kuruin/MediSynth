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
"""

from collections.abc import AsyncIterator, Awaitable, Callable
from typing import Annotated

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.api.jwt import InvalidToken, JwksVerifier
from medisynth.api.problems import Problem
from medisynth.db.people import get_role
from medisynth.db.session import Database
from medisynth.domain.auth import UserClaims
from medisynth.domain.people import Role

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


def _require(role: Role) -> Callable[[CurrentUser, UserSession], Awaitable[None]]:
    async def guard(user: CurrentUser, session: UserSession) -> None:
        if await get_role(session, user.user_id) != role:
            raise Problem(
                403,
                type="https://medisynth.app/problems/wrong-role",
                detail=f"Only a {role} account can do this",
            )

    return guard


PATIENTS_ONLY = [Depends(_require("patient"))]
DOCTORS_ONLY = [Depends(_require("doctor"))]
