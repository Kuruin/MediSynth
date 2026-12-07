# Adopted resources

Outside resources the team has chosen, and where each is used. Add a row when you adopt one (see `AGENTS.md`, "References"). Stack-level choices (FastAPI, Supabase, procrastinate, Cloud Run, Vercel) are recorded as ADRs in `docs/adr/`.

## Design

| Resource | Used for | Where |
|---|---|---|
| Manrope (Google Fonts) | Headings | `apps/main/app/layout.tsx`, ADR 0009 |
| Inter (Google Fonts) | Body text | `apps/main/app/layout.tsx`, ADR 0009 |
| Noto Sans Devanagari (Google Fonts) | Hindi and Marathi text | `apps/main/app/layout.tsx`, ADR 0009 |
| Project skills in `.claude/skills/` | Interim design guidance | `.claude/skills/README.md` |

## Web libraries

| Resource | Used for | Where |
|---|---|---|
| `qrcode.react` (ISC) | Medical ID, Share link and Emergency card QR codes | `apps/main/components/` |
| `@supabase/supabase-js` | Sign-in and signed file uploads only (ADR 0003, 0007) | `apps/main/lib/supabase.ts` |
| `@tanstack/react-query` | Fetching and caching API data | `apps/main/app/providers.tsx` |
| `openapi-fetch`, `openapi-typescript` | Typed API client generated from the API's OpenAPI schema | `apps/main/lib/api/`, `scripts/api-types.sh` |
| Vitest, jsdom, Testing Library | Web tests | `apps/main/vitest.config.ts` |
| EvilCharts (MIT), shadcn registry `@evilcharts/recharts-line-chart` | Chosen by the maintainer (7 Dec 2026). Trend charts on the record views; its shadcn colour names map to Direction D tokens in `globals.css` | `apps/main/components/evilcharts/`, `components/record/trends.tsx` |
| `recharts` | The engine under EvilCharts | `apps/main/components/evilcharts/` |

## API libraries

| Resource | Used for | Where |
|---|---|---|
| `procrastinate` 3.12 (pinned) | Job queue in Postgres (ADR 0005) | `apps/api/src/medisynth/worker/`, migration `20261206140000` |
| `pikepdf` | Stripping PDF metadata before extraction | `apps/api/src/medisynth/extraction/` |
| Pillow | Stripping image EXIF before extraction | `apps/api/src/medisynth/extraction/` |
| `pyjwt` | Verifying Supabase JWTs against the project's signing keys | `apps/api/src/medisynth/api/jwt.py` |
