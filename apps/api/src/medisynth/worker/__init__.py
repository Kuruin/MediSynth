"""Background worker (spec #23 §8, ADR 0005). Entry point: ``medisynth.worker:main`` (console
script ``medisynth-worker``).

Jobs live in procrastinate's tables in the same Postgres (schema ``procrastinate``). They are
queued by SQL in the same transaction as the change that needs them (``complete_upload`` and
``retry_upload`` call ``public.queue_process_upload``; ``request_upload_deletion`` calls
``public.queue_delete_upload``; ``request_account_deletion`` calls
``public.queue_delete_account``), so the API never talks to procrastinate.

Run it locally (from ``apps/api``, against the stack in ``MEDISYNTH_WORKER_DATABASE_URL``)::

    uv run medisynth-worker           # process every waiting job, then exit
    uv run medisynth-worker --watch   # keep listening for new jobs (Ctrl+C to stop)

Waking a scaled-to-zero worker from Supabase (``POST /internal/wake``) is a separate ticket.
"""

import argparse
import asyncio
import logging
import sys
from contextlib import AsyncExitStack
from uuid import UUID

import procrastinate
from procrastinate.jobs import Job

from medisynth.auth_admin import AuthAdmin
from medisynth.db.session import Database, create_engine
from medisynth.extraction import Extractor, open_extractor
from medisynth.settings import WorkerSettings
from medisynth.storage import Storage
from medisynth.worker.deletion import Deleter
from medisynth.worker.processing import ProcessingFailed, Processor

PROCESS_UPLOAD = "process_upload"
DELETE_UPLOAD = "delete_upload"
DELETE_ACCOUNT = "delete_account"


class _Retry(procrastinate.RetryStrategy):
    """Procrastinate's strategy, except a permanent ``ProcessingFailed`` is never retried."""

    def get_retry_decision(
        self, *, exception: BaseException, job: Job
    ) -> procrastinate.RetryDecision | None:
        if isinstance(exception, ProcessingFailed) and exception.permanent:
            return None
        return super().get_retry_decision(exception=exception, job=job)


RETRY = _Retry(max_attempts=3, exponential_wait=4)
"""3 retries after the first attempt, waiting 4 s, 16 s, then 64 s.

``max_attempts`` counts retries: procrastinate retries while the job's previous ``attempts``
(0 on the first run) is below it, so a job runs at most 4 times (``attempts`` = 4 once failed).
"""


def build_app(processor: Processor, deleter: Deleter, conninfo: str) -> procrastinate.App:
    """The procrastinate app with its jobs, each bound to these workers' dependencies."""
    app = procrastinate.App(connector=procrastinate.PsycopgConnector(conninfo=conninfo))

    @app.task(name=PROCESS_UPLOAD, retry=RETRY, pass_context=True)
    async def process_upload(  # pyright: ignore[reportUnusedFunction]
        context: procrastinate.JobContext, upload_id: str
    ) -> None:
        last = RETRY.max_attempts is not None and context.job.attempts >= RETRY.max_attempts
        await processor.process(UUID(upload_id), final_attempt=last)

    @app.task(name=DELETE_UPLOAD, retry=RETRY)
    async def delete_upload(upload_id: str) -> None:  # pyright: ignore[reportUnusedFunction]
        await deleter.delete_upload(UUID(upload_id))

    @app.task(name=DELETE_ACCOUNT, retry=RETRY)
    async def delete_account(user_id: str) -> None:  # pyright: ignore[reportUnusedFunction]
        await deleter.delete_account(UUID(user_id))

    return app


async def run_worker(
    settings: WorkerSettings, *, extractor: Extractor | None = None, wait: bool = False
) -> None:
    """Process queued jobs: until the queue is empty, or (``wait``) until stopped.

    ``extractor`` overrides the one ``settings.extractor`` names (tests)."""
    async with AsyncExitStack() as stack:
        if extractor is None:
            extractor = await stack.enter_async_context(open_extractor(settings))
        db = Database(create_engine(settings.worker_database_url))
        storage = Storage(settings.supabase_url, settings.supabase_secret_key)
        processor = Processor(
            db=db,
            storage=storage,
            storage_key=settings.supabase_secret_key,
            extractor=extractor,
        )
        auth = AuthAdmin(settings.supabase_url, settings.supabase_secret_key)
        deleter = Deleter(
            db=db, storage=storage, storage_key=settings.supabase_secret_key, auth=auth
        )
        app = build_app(processor, deleter, settings.queue_conninfo)
        try:
            async with app.open_async():
                await app.run_worker_async(wait=wait, install_signal_handlers=wait)
        finally:
            await auth.close()
            await storage.close()
            await db.dispose()


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="medisynth-worker", description="Process MediSynth's queued background jobs."
    )
    parser.add_argument("--watch", action="store_true", help="keep running and listen for new jobs")
    args = parser.parse_args(argv)
    logging.basicConfig(level=logging.INFO)
    # psycopg's async connections can't use Windows' default (proactor) event loop.
    loop_factory = asyncio.SelectorEventLoop if sys.platform == "win32" else None
    # Required fields (the secret key) come from the environment or `.env`, not arguments.
    settings = WorkerSettings()  # pyright: ignore[reportCallIssue]
    asyncio.run(run_worker(settings, wait=args.watch), loop_factory=loop_factory)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
