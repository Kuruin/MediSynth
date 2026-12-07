# Backend conventions

The rules and gotchas behind the API, the database and the web app's data layer: what the code does not tell you by itself. Read with `apps/api/README.md`, `supabase/README.md`, `apps/main/README.md`, spec #23 and `docs/adr/`.

## Layout

- Secrets come from the environment only: `apps/api/.env` locally (git ignores it; see `.env.example`), Secret Manager hosted. `tests/test_settings.py` fails on any `sb_secret_` literal in `src/`; GitHub push protection refuses even the local stack's fixed key.
- `apps/api/src/medisynth/`: `api/` (routers, `deps.py`, `problems.py`), `db/` (raw SQL via `text()`, no ORM), `domain/` (pure types and rules, no I/O), `worker/`, `extraction/`, `storage.py`, `email.py`, `auth_admin.py`, `settings.py`. pyright is strict on `db/` and `domain/`.
- New router: a module under `api/`, included in `create_app` (`api/app.py`).

## Database and migrations

- SQL in `supabase/migrations/` is the only schema source (ADR 0004). Create with `npx supabase migration new <name>`; prove it with `npx supabase db reset`. `tests/test_migration_names.py` enforces unique, valid `YYYYMMDDHHMMSS_snake_case.sql` names.
- Every `public` table: `enable row level security`, `revoke all` from `anon, authenticated`, then explicit column grants and policies using `auth.uid()`. Supabase's default privileges grant new tables and functions widely, so revoke first.
- Every new function: `revoke all ... from public, anon` (and `authenticated` unless callers need it). `tests/test_emergency_public_rls.py::test_anon_can_call_nothing_else` allows anon exactly `get_emergency_card` and `get_shared_record`, across `public`, `procrastinate` and `storage`.
- Patient tables reference `patients(user_id)` or `profiles` (or a table that does) **on delete cascade**. Account deletion deletes the `profiles` row; `tests/test_delete_account.py::_leftovers` scans every uuid column in `public` and fails on any table that does not cascade.
- A new Storage bucket of patient files uses `{patient_id}/...` paths and goes in `worker/deletion.py::PATIENT_BUCKETS`.
- Tokens (Share link, Emergency card, invite) are made in SQL by a definer function (`gen_random_bytes(32)`, base64url) and stored only as `sha256` in a `token_hash bytea` column that Patients have no grant on.
- A policy may not query its own table: put that check in a `security definer` helper.
- `access_log` is append-only for every role (a trigger), so test runs leave rows behind for deleted users. A new `action` or `target_type` needs a migration that replaces its check constraint.
- asyncpg: cast text to interval with `cast(cast(:x as text) as interval)`; pass `datetime` objects, not ISO strings, for `timestamptz` params.

## Who can read what

- **Patient:** own rows through RLS (`patient_id = auth.uid()`).
- **Doctor:** record tables through `using (public.has_active_grant(patient_id))` select policies. Patient identity only through `public.my_granted_patients()` (patient_id, medical_id, full_name), never the `patients` table. No Storage policy for Doctors: their file URLs are signed by the API with the secret key after the grant check, so every view is logged.
- **anon:** only the SECURITY DEFINER functions `get_emergency_card` and `get_shared_record`. The public pattern: `security definer set search_path = ''`, look up `token_hash`, check validity, write the Access log row inside the function, return only the columns the viewer may see.
- Record reads skip Uploads with `status = 'deleting'` (`db/timeline.py::read_findings`, `db/uploads.py`).

## Endpoints

- Patient routers use `APIRouter(dependencies=PATIENTS_ONLY)`, Doctor routers `DOCTORS_ONLY` (`api/deps.py`). `tests/test_route_guards.py` fails on any route with neither, unless it is on that test's short exceptions list.
- Patient record endpoints take `patient: ConsentedPatient` (403 `consent-required`). Listing and withdrawing access (grants, invites, Share links), deleting, and account settings are deliberately not consent-gated.
- Errors: `raise Problem(status, type=f"{PROBLEM_BASE}/<slug>", detail=...)` (`api/problems.py`). Never put patient data in `detail`; validation errors never echo values.
- **Access log in the same transaction:** take `session: UserSession` and `origin: Origin`, then `await write_access_log(session, AccessLogEntry(...))` (`db/access_log.py`). Logged today: §6.5 actions, including `record.view` and `file.view`. Not logged, by decision: a Patient's reads of their own uploads, card, requests and grants, and `GET /doctor/patients`.
- When an endpoint writes a row that Storage then checks (signed upload URLs), commit first: use `db: AppDatabase` with `async with db.as_user(...)` instead of `UserSession`.
- After any endpoint change, run `bash scripts/api-types.sh` and commit `apps/main/lib/api/{openapi.json,schema.ts}`; CI runs `--check`.

## Jobs and the worker

- procrastinate 3.12 is pinned (`==3.12.*`) because its schema is copied into a migration in the `procrastinate` schema. The API never imports it: jobs are queued in SQL by an internal definer `queue_<task>()`, called in the same transaction by the definer that changes state. Payloads carry IDs only.
- The worker connects as `medisynth_worker` (no BYPASSRLS); a new job adds `to medisynth_worker` grants and policies for exactly what it touches.
- Retries: `RETRY = RetryStrategy(max_attempts=3, ...)` means one attempt plus 3 retries. Raise `ProcessingFailed(code, permanent=True)` to fail at once (for example `hash_mismatch`). Raise errors `from None` with a safe code so patient content never reaches logs.
- Deletion jobs (`worker/deletion.py`): (1) write the Access log row through an idempotent definer, (2) remove Storage objects with the secret key, (3) delete rows. Every step is repeatable.
- The worker re-hashes each downloaded file and fails the Upload with `hash_mismatch` if it differs from `uploads.sha256`.

## Tests

- Fixtures in `apps/api/tests/conftest.py` and `harness.py`: `harness`, `actors` (`patient_a`, `patient_b`, `doctor`, `anon`: fresh users with real tokens, no profile rows), `client`. Assert through `harness.session_as(actor)`, never the admin engine; use `harness.admin_execute` / `admin_scalar` for setup only.
- Don't onboard the shared `actors` (other tests expect no role): create fresh users with `harness.create_user` in your own fixture.
- Concurrent worktrees: if your branch adds migrations, run your own stack with `eval "$(scripts/supabase-slot.sh N)"` then `npx supabase start`, and run pytest in that same shell. Stop it with `npx supabase stop --no-backup`.
- Windows: psycopg needs the selector event loop; `conftest.py` handles it, so test IDs get a `[selector]` suffix there.

## Web data layer

- Patient data only from `"use client"` components through the typed `api` client (`lib/api/client.ts`, `unwrap()`, `ApiProblem`) and TanStack Query (ADR 0003). `tests/api-boundary.test.ts` fails on middleware, route handlers, server actions, or a non-client import of the clients.
- Screens guard with `useRoleGuard(auth, api, "patient" | "doctor")` and, for Patient record screens, `useConsentGate` (`components/auth/account.ts`, `components/patient/consent.tsx`).
- Shared pieces: `components/record/timeline.tsx` (read-only Timeline with the disclaimer; Patient actions via `findingActions`), `components/record/trends.tsx` with `lib/trends.ts` (trend charts per Catalogue test), `lib/findings.ts` (a Finding's shown value and flag words), `components/emergency/card.tsx`, `lib/dates.ts`.
- Tests use `fakeApi` and fixtures in `apps/main/tests/support.tsx`. No jest-dom: assert on `textContent`.
- Public token pages put the token in the URL fragment (`/share#<token>`, `/emergency#<token>`) so the web host never logs it.
- `next dev`: open `http://localhost:3000`, not 127.0.0.1. On Windows PowerShell use `npm.cmd` / `npx.cmd`.
