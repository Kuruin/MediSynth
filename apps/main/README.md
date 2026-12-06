# MediSynth web app (`main`)

Next.js app. Run from the repo root:

```bash
npm run dev -w main          # http://localhost:3000 (use localhost, not 127.0.0.1, in dev)
npm run lint -w main
npm run check-types -w main
npm test -w main
```

On Windows PowerShell, `npm` and `npx` are blocked by the default script policy: run
`npm.cmd` and `npx.cmd` instead (same arguments).

Sign-in (`/sign-in`) needs the local Supabase stack (`npx supabase start`) and the API
(`cd apps/api && uv run uvicorn medisynth.api:app`). The sign-in emails land in the stack's
Mailpit (http://127.0.0.1:54324). Config is in `lib/config.ts`; override it with
`.env.local` (see `.env.example`).

## Account screens

`GET /me` decides where a signed-in user goes: `/sign-in` → `/onboarding` until they have a
role (chosen once), then a Patient → `/home` (Upload a report, their Uploads and statuses; links
to `/medical-id`, their Medical ID and a QR code that holds
just the ID) and a Doctor → `/doctor` (their registration, shown as not verified). `homeFor(me)`
in `components/auth/account.ts` picks the destination; every Patient screen sends anyone who is
not a Patient there, and Doctor screens do the same for non-Doctors. Each screen reads the
session with `useAuthSession` and `/me` with `useMe` and redirects with `router.replace`. Shared form pieces are in
`components/form.tsx`; component tests fake Auth and the API with `tests/support.tsx`.

## Calling the API

Patient data goes from the browser straight to the API, never through Next.js server code,
middleware or route handlers ([ADR 0003](../../docs/adr/0003-all-patient-data-through-the-api.md);
`tests/api-boundary.test.ts` enforces it).

- Screens that show API data are client components (`"use client"`) that use TanStack Query
  with the typed client from `lib/api/client.ts` (`api` in `lib/supabase.ts` adds the signed-in
  user's token). Example: `components/auth/sign-in.tsx`.
- Supabase in the browser is for login (and, later, signed-URL uploads) only.
- `lib/api/schema.ts` and `openapi.json` are generated from the API: after changing an
  endpoint, run `scripts/api-types.sh` from the repo root and commit the result. CI fails when
  they drift.
