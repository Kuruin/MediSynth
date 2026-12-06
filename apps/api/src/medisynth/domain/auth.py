from dataclasses import dataclass
from typing import Any
from uuid import UUID


@dataclass(frozen=True)
class UserClaims:
    """Claims of a verified Supabase access token for a signed-in user.

    ``raw`` is the full verified claim set; it is what Postgres sees as ``request.jwt.claims``,
    so ``auth.uid()`` and ``auth.jwt()`` work inside RLS policies.
    """

    user_id: UUID
    raw: dict[str, Any]
