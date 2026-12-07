# MediSynth API (`medisynth`)

One Python package, two entry points ([ADR 0001](../../docs/adr/0001-python-fastapi-backend.md)):
`medisynth.api:app` (FastAPI) and `medisynth.worker:main` (the worker, ADR 0005).

```
src/medisynth/
  api/         FastAPI app, routes, auth (JWT via JWKS), problem+json, dependencies
  db/          per-request session: every query runs as the user, RLS on (pyright strict)
  domain/      plain types and rules, no I/O (pyright strict)
  extraction/  Extractor interface (spec §8)
  worker/      background jobs
  settings.py  MEDISYNTH_* environment variables
tests/
  harness.py   act as Patient A, Patient B, a Doctor or anon against local Supabase
```

## Run

Needs Python 3.12 via [uv](https://docs.astral.sh/uv/) and a local Supabase stack
(see [`supabase/README.md`](../../supabase/README.md)). Copy `.env.example` to `.env` and fill
in the secret key from `npx supabase status`: the worker refuses to start without it.

```sh
uv sync
uv run uvicorn medisynth.api:app --reload    # http://127.0.0.1:8000/health
uv run ruff check . && uv run ruff format --check .
uv run pyright
uv run pytest                                 # needs `npx supabase start` for DB tests
uv run medisynth-worker                       # process waiting jobs, then exit (--watch: keep going)
```

After changing an endpoint, regenerate the web app's types with `scripts/api-types.sh` (repo
root) and commit them; CI runs `scripts/api-types.sh --check`.

The defaults in `settings.py` point at the default local stack. For another stack, set
`MEDISYNTH_DATABASE_URL` (as the `medisynth_api` role), `MEDISYNTH_SUPABASE_URL` and
`MEDISYNTH_SUPABASE_PUBLISHABLE_KEY` (sent as `apikey` to Storage; defaults to the local key).

## How a request reaches the database

`api/deps.py` verifies the bearer token against the project's JWKS (`api/jwt.py`), then
`db/session.py` opens one transaction, runs `set local role authenticated` and sets
`request.jwt.claims`, so `auth.uid()` works in RLS policies. The API connects as
`medisynth_api`, which has no `BYPASSRLS` and can only become `authenticated` or `anon`
([ADR 0003](../../docs/adr/0003-all-patient-data-through-the-api.md)). Errors are
problem+json (`api/problems.py`).

## Roles

One account is one Patient or one Doctor, chosen once at `POST /onboarding`. A router that
serves only one role opts in to its guard, which answers 403 (`wrong-role`) to everyone else,
including users who have not onboarded: `APIRouter(dependencies=PATIENTS_ONLY)` or
`DOCTORS_ONLY` (`api/deps.py`). RLS still decides which rows each user sees; the guard only
keeps each role off the other's endpoints.

## Uploads and Storage

`POST /uploads` commits the new `awaiting_file` Upload first (its own `db.as_user` transaction,
`AppDatabase`), then asks Storage for a signed upload URL **with the Patient's own token**
(`AccessToken`, `storage.py`). Storage checks its policies on `storage.objects` in its own
connection, which is why the Upload must be committed first: a Patient may only write the file
of their own Upload that is still awaiting it, at `{patient_id}/{upload_id}` in the private
`uploads` bucket (PDF, JPEG or PNG, at most 20 MiB, enforced by the bucket too).
`POST /uploads/{id}/complete` calls the SQL function `complete_upload`, the only way a user
moves an Upload (`awaiting_file` -> `queued`); users have no update grant on `uploads`.

## Processing (the worker)

Completing an Upload queues a `process_upload` job **in the same transaction**: `complete_upload`
(and `retry_upload`, behind `POST /uploads/{id}/retry`) call `public.queue_process_upload`, which
inserts into procrastinate's own tables (schema `procrastinate`, migration
`*_procrastinate_schema.sql`). The payload is `{"upload_id": ...}` only. The API never imports
procrastinate.

The worker (`worker/__init__.py`, `worker/processing.py`) connects as `medisynth_worker`, a
role with no `BYPASSRLS` whose grants and `to medisynth_worker` policies allow only processing:
read Uploads, set their status, replace Reports and Findings. A job sets `processing`, downloads
the file from Storage with the secret key, strips its metadata (`extraction/metadata.py`, ADR
0008), calls the `Extractor` (`extraction/`), then replaces the Upload's Reports and Findings
and sets `processed` in one transaction. On error the Upload gets a safe error code
(`file_missing`, `file_unreadable`, `extraction_failed`, `internal_error`, `storage_error`) and
goes back to `queued` while procrastinate retries (3 retries, 4 s / 16 s / 64 s), then `failed`.
Logs carry IDs, the code and the exception type only.

### Extractors

`MEDISYNTH_EXTRACTOR` picks the extractor (`extraction/factory.py`):

- `fixture` (default, offline): `FixtureExtractor` answers from the sample files and answer
  keys in [`fixtures/synthetic-reports/`](fixtures/synthetic-reports/README.md), matched by the
  SHA-256 of the uploaded file. Any other file becomes one `other` Report with no Findings.
- `gemini`: `GeminiExtractor` reads any PDF or photo with the Gemini API and writes Reports,
  Findings and a Patient summary in English, Hindi and Marathi. When Gemini can't be reached, a
  committed sample still gets its answer key (without a summary).

> **Fake reports only.** The `gemini` extractor uses a free Google AI Studio key. Google may
> use free-tier requests for training, and they are not processed in India. **Never let it
> receive a real patient's report**: upload only files from the synthetic corpus. The worker
> refuses to start without `MEDISYNTH_GEMINI_FAKE_REPORTS_ONLY=true`. See
> [ADR 0010](../../docs/adr/0010-free-gemini-key-for-fake-reports-only.md).

To switch to Gemini locally, add to `apps/api/.env` (key from aistudio.google.com, "Get API
key"), then restart the worker:

```sh
MEDISYNTH_EXTRACTOR=gemini
MEDISYNTH_GEMINI_API_KEY=<your key>
MEDISYNTH_GEMINI_FAKE_REPORTS_ONLY=true
# MEDISYNTH_GEMINI_MODEL=gemini-flash-lite-latest   (the default)
```

Score an extractor against the corpus's answer keys (one file every 6 s, for free-tier limits):

```sh
uv run python -m medisynth.extraction.scoring D:/MediSynth-corpus/synthetic --extractor gemini --out scores.json
```

Run it locally against the default stack with `uv run medisynth-worker` (drains the queue and
exits) or `--watch`. For another stack set `MEDISYNTH_WORKER_DATABASE_URL` (as
`medisynth_worker`), `MEDISYNTH_SUPABASE_URL` and `MEDISYNTH_SUPABASE_SECRET_KEY`.
