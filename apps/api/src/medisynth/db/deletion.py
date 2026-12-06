"""The worker's side of deletion jobs (spec #23 §8): write the Access log row first, then (after
the Storage object is gone) delete the rows. Runs as the worker role (``medisynth_worker``),
which may delete only Uploads their Patient asked to delete (status ``deleting``) and profiles
of accounts being deleted (``account_deletions``)."""

from typing import cast
from uuid import UUID

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def log_upload_deletion(session: AsyncSession, upload_id: UUID) -> str | None:
    """Log ``upload.delete`` (once, however often the job runs) and return the Upload's Storage
    path, or None if the Upload is not being deleted (already gone, or never asked)."""
    logged = cast(
        bool,
        await session.scalar(text("select public.log_upload_deletion(:id)"), {"id": upload_id}),
    )
    if not logged:
        return None
    return cast(
        str,
        await session.scalar(
            text("select storage_path from public.uploads where id = :id"), {"id": upload_id}
        ),
    )


async def log_account_deletion(session: AsyncSession, user_id: UUID) -> bool:
    """Make sure ``account.delete`` is logged (once). False if the account is not being
    deleted: already gone, or never asked."""
    return cast(
        bool,
        await session.scalar(text("select public.log_account_deletion(:id)"), {"id": user_id}),
    )


async def delete_account_rows(session: AsyncSession, user_id: UUID) -> None:
    """Delete what is left of an account being deleted (normally nothing: the request already
    deleted the profile, and everything keyed on it cascaded)."""
    await session.execute(text("delete from public.profiles where user_id = :id"), {"id": user_id})


async def delete_upload_rows(session: AsyncSession, upload_id: UUID) -> None:
    """Delete the Upload being deleted; its Reports and Findings cascade with it."""
    await session.execute(
        text("delete from public.uploads where id = :id and status = 'deleting'"),
        {"id": upload_id},
    )
