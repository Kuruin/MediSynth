"""``uploads``. Every function runs in the caller's per-request session, as the user, so RLS
decides which Uploads each one sees and whether the user may create one."""

from typing import Any, cast
from uuid import UUID

from sqlalchemy import Row, text
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from medisynth.db.access_log import write_access_log
from medisynth.domain.access_log import AccessLogEntry, RequestOrigin
from medisynth.domain.uploads import NewUpload, Upload, UploadStatus


class DuplicateUpload(Exception):
    """The Patient already has an Upload of this exact file (same SHA-256)."""

    def __init__(self, existing: Upload) -> None:
        super().__init__("duplicate upload")
        self.existing = existing


class FileMissing(Exception):
    """The Upload's file is not in Storage yet."""


class NotFailed(Exception):
    """Only a ``failed`` Upload can be retried."""


_COLUMNS = (
    "id, patient_id, storage_path, sha256, mime_type, size_bytes, source, status, error,"
    " created_at, processed_at"
)


def _upload(row: Row[Any]) -> Upload:
    return Upload(
        id=row.id,
        patient_id=row.patient_id,
        storage_path=row.storage_path,
        sha256=row.sha256,
        mime_type=row.mime_type,
        size_bytes=row.size_bytes,
        source=row.source,
        status=row.status,
        error=row.error,
        created_at=row.created_at,
        processed_at=row.processed_at,
    )


async def get_upload(session: AsyncSession, upload_id: UUID) -> Upload | None:
    """The user's Upload, unless it is being deleted."""
    row = (
        await session.execute(
            text(
                f"select {_COLUMNS} from public.uploads"  # noqa: S608
                " where id = :id and status <> 'deleting'"
            ),
            {"id": upload_id},
        )
    ).one_or_none()
    return None if row is None else _upload(row)


async def list_uploads(session: AsyncSession) -> list[Upload]:
    """The user's Uploads, newest first (RLS limits them to the user's own), except those
    being deleted."""
    rows = await session.execute(
        text(
            f"select {_COLUMNS} from public.uploads"  # noqa: S608
            " where status <> 'deleting' order by created_at desc, id"
        )
    )
    return [_upload(row) for row in rows]


async def _by_sha256(session: AsyncSession, sha256: str) -> Upload | None:
    row = (
        await session.execute(
            text(f"select {_COLUMNS} from public.uploads where sha256 = :sha256"),  # noqa: S608
            {"sha256": sha256},
        )
    ).one_or_none()
    return None if row is None else _upload(row)


async def create_upload(
    session: AsyncSession, patient_id: UUID, new: NewUpload, origin: RequestOrigin
) -> Upload:
    """Create an ``awaiting_file`` Upload and log ``upload.create``.

    Raises ``DuplicateUpload`` if the Patient already has an Upload with this SHA-256.
    """
    try:
        async with session.begin_nested():
            upload_id = cast(
                UUID,
                (
                    await session.execute(
                        text(
                            "insert into public.uploads (patient_id, sha256, mime_type, size_bytes)"
                            " values (:patient_id, :sha256, :mime_type, :size_bytes) returning id"
                        ),
                        {
                            "patient_id": patient_id,
                            "sha256": new.sha256,
                            "mime_type": new.mime_type,
                            "size_bytes": new.size_bytes,
                        },
                    )
                ).scalar_one(),
            )
    except IntegrityError as e:
        if "uploads_patient_sha256_key" not in str(e.orig):
            raise
        existing = await _by_sha256(session, new.sha256)
        if existing is None:  # pragma: no cover - the unique row is the user's own
            raise
        raise DuplicateUpload(existing) from e
    await write_access_log(
        session,
        AccessLogEntry(
            patient_id=patient_id,
            actor_type="patient",
            actor_id=patient_id,
            action="upload.create",
            target_type="upload",
            target_id=upload_id,
            origin=origin,
        ),
    )
    upload = await get_upload(session, upload_id)
    if upload is None:  # pragma: no cover - just inserted in this transaction
        raise RuntimeError("the new upload is not visible")
    return upload


async def retry_upload(session: AsyncSession, upload_id: UUID) -> Upload | None:
    """Queue a ``failed`` Upload again (a new ``process_upload`` job, same transaction).

    Returns None if the user has no such Upload; raises ``NotFailed`` if it has not failed.
    """
    requeued = cast(
        bool | None,
        await session.scalar(text("select public.retry_upload(:id)"), {"id": upload_id}),
    )
    if requeued is None:
        return None
    if not requeued:
        raise NotFailed
    return await get_upload(session, upload_id)


async def complete_upload(session: AsyncSession, upload_id: UUID) -> Upload | None:
    """Queue the Upload once its file is in Storage (``awaiting_file`` -> ``queued``).

    Returns None if the user has no such Upload; raises ``FileMissing`` if the file has not
    arrived. Completing an Upload that is already past ``awaiting_file`` changes nothing.
    """
    try:
        async with session.begin_nested():
            status = cast(
                UploadStatus | None,
                await session.scalar(text("select public.complete_upload(:id)"), {"id": upload_id}),
            )
    except DBAPIError as e:
        if "file_missing" in str(e.orig):
            raise FileMissing from e
        raise
    if status is None:
        return None
    return await get_upload(session, upload_id)


async def request_deletion(session: AsyncSession, upload_id: UUID) -> bool:
    """Mark the user's Upload ``deleting`` and queue its ``delete_upload`` job (same
    transaction). Returns False if the user has no such Upload. Asking twice is harmless."""
    requested = cast(
        bool | None,
        await session.scalar(text("select public.request_upload_deletion(:id)"), {"id": upload_id}),
    )
    return requested is not None
