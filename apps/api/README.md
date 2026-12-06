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
(see [`supabase/README.md`](../../supabase/README.md)).

```sh
uv sync
uv run uvicorn medisynth.api:app --reload    # http://127.0.0.1:8000/health
uv run ruff check . && uv run ruff format --check .
uv run pyright
uv run pytest                                 # needs `npx supabase start` for DB tests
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
