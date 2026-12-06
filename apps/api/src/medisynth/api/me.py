"""``/me``: the signed-in user."""

from uuid import UUID

from fastapi import APIRouter
from pydantic import BaseModel

from medisynth.api.deps import CurrentUser

router = APIRouter(tags=["me"])


class Me(BaseModel):
    user_id: UUID
    email: str | None


@router.get("/me")
async def get_me(user: CurrentUser) -> Me:
    email = user.raw.get("email")
    return Me(user_id=user.user_id, email=email if isinstance(email, str) and email else None)
