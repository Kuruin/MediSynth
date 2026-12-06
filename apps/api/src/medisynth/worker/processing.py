"""Processing one Upload (spec #23 §8): the body of the ``process_upload`` job.

``queued`` -> ``processing`` -> download the file -> strip its metadata (ADR 0008) -> extract
-> replace the Upload's Reports and Findings and set ``processed``, in one transaction.

On error the Upload gets a safe error code (never patient content, never the exception text)
and goes back to ``queued`` while the job will retry, or to ``failed`` after the last attempt.
"""

import hashlib
import logging
from dataclasses import dataclass
from uuid import UUID

from medisynth.db.processing import record_failure, save_extraction, start_processing
from medisynth.db.session import Database
from medisynth.domain.uploads import UPLOADS_BUCKET
from medisynth.extraction import ExtractionInput, Extractor, UnreadableFile, strip_metadata
from medisynth.storage import Storage, StorageRefused

logger = logging.getLogger(__name__)

ErrorCode = str
"""A short snake_case code stored in ``uploads.error`` (the column checks its shape)."""


class ProcessingFailed(Exception):
    """Processing failed with a safe error code. Raised so the queue retries the job."""

    def __init__(self, code: ErrorCode, *, permanent: bool = False) -> None:
        super().__init__(code)
        self.code = code
        self.permanent = permanent
        """Retrying can't help (e.g. the stored file isn't the declared one): fail now."""


@dataclass
class Processor:
    db: Database
    """As the worker role (``medisynth_worker``)."""
    storage: Storage
    storage_key: str
    """The project's secret key, for reading Upload files from Storage."""
    extractor: Extractor

    async def process(self, upload_id: UUID, *, final_attempt: bool = True) -> None:
        """Process the Upload. Raises ``ProcessingFailed`` after recording the error code."""
        async with self.db.as_worker() as session:
            upload = await start_processing(session, upload_id)
        if upload is None:
            logger.info("process_upload: nothing to process", extra={"upload_id": str(upload_id)})
            return
        try:
            content = await self._download(upload.storage_path)
            if hashlib.sha256(content).hexdigest() != upload.sha256:
                # Not the file the Patient declared (the browser computed ``sha256``).
                raise ProcessingFailed("hash_mismatch", permanent=True)
            try:
                stripped = strip_metadata(content, upload.mime_type)
            except UnreadableFile as e:
                raise ProcessingFailed("file_unreadable") from e
            try:
                result = await self.extractor.extract(
                    ExtractionInput(
                        content=stripped, mime_type=upload.mime_type, sha256=upload.sha256
                    )
                )
            except Exception as e:
                raise ProcessingFailed("extraction_failed") from e
            async with self.db.as_worker() as session:
                await save_extraction(session, upload, result)
        except Exception as e:
            code = e.code if isinstance(e, ProcessingFailed) else "internal_error"
            final = final_attempt or (isinstance(e, ProcessingFailed) and e.permanent)
            cause = e.__cause__ if isinstance(e, ProcessingFailed) and e.__cause__ else e
            # IDs, the code and the exception's type only: its message may quote the file.
            logger.warning(
                "process_upload failed",
                extra={
                    "upload_id": str(upload_id),
                    "error": code,
                    "exception": type(cause).__name__,
                    "final": final,
                },
            )
            async with self.db.as_worker() as session:
                await record_failure(session, upload_id, code, will_retry=not final)
            # A fresh exception without the cause: the queue logs what the job raises.
            raise ProcessingFailed(code, permanent=final) from None

    async def _download(self, path: str) -> bytes:
        try:
            return await self.storage.download(UPLOADS_BUCKET, path, self.storage_key)
        except StorageRefused as e:
            raise ProcessingFailed(
                "file_missing" if e.status in (400, 404) else "storage_error"
            ) from e
