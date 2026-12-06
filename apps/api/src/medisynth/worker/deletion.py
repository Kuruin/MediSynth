"""Deletion jobs (spec #23 §8): ``delete_upload`` (and later ``delete_account``).

Each one, in this order: writes its Access log row (committed, so it survives whatever comes
next), removes the Storage objects with the secret key, then deletes the rows, whose foreign
keys cascade to everything derived from them. Every step can be repeated, so a failed job is
simply retried from the start.
"""

import logging
from dataclasses import dataclass
from uuid import UUID

from medisynth.db.deletion import delete_upload_rows, log_upload_deletion
from medisynth.db.session import Database
from medisynth.domain.uploads import UPLOADS_BUCKET
from medisynth.storage import Storage, StorageRefused

logger = logging.getLogger(__name__)


class DeletionFailed(Exception):
    """A deletion step failed with a safe code. Raised so the queue retries the job."""

    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


@dataclass
class Deleter:
    db: Database
    """As the worker role (``medisynth_worker``)."""
    storage: Storage
    storage_key: str
    """The project's secret key, for removing objects from Storage."""

    async def delete_upload(self, upload_id: UUID) -> None:
        """Delete an Upload its Patient asked to delete: log, file, then rows."""
        async with self.db.as_worker() as session:
            path = await log_upload_deletion(session, upload_id)
        if path is None:
            logger.info("delete_upload: nothing to delete", extra={"upload_id": str(upload_id)})
            return
        try:
            await self.storage.remove(UPLOADS_BUCKET, path, self.storage_key)
        except StorageRefused as e:
            logger.warning(
                "delete_upload failed",
                extra={"upload_id": str(upload_id), "error": "storage_error", "status": e.status},
            )
            raise DeletionFailed("storage_error") from None
        async with self.db.as_worker() as session:
            await delete_upload_rows(session, upload_id)
