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
| EvilCharts (MIT), shadcn registry `@evilcharts/echarts-line-chart` | Chosen by the maintainer (7 Dec 2026): use its ECharts components for every chart. Trend charts on the record views. One local change: an `extendOption` hook, for the shaded range, the marker shapes and the time axis. The Recharts version it replaced is removed | `apps/main/components/evilcharts/`, `components/record/trends.tsx` |
| `echarts` | The engine under EvilCharts' ECharts components | `apps/main/components/evilcharts/` |
| UI Stacks (MIT free tier), shadcn registry `@uistacks` | Chosen by the maintainer (7 Dec 2026). `copy-button` on the Share link, restyled onto `buttonVariants`; `approval-request` installed as the setup check. MCP server `uistacks` and skill `.claude/skills/uistacks/` | `apps/main/components/ui/copy-button.tsx`, `approval-request.tsx` |
| Kobra (free tier), shadcn registry `@kobra` | Chosen by the maintainer (7 Dec 2026). `input-otp`, the six code boxes on sign-in, and `navigation-menu`, the app's section tabs (8px corners, hover pill on `--subtle`). Its `tabs` is paid, so not used. Its shadcn colour names map to direction B tokens in `globals.css` | `apps/main/components/ui/input-otp.tsx`, `components/ui/navigation-menu.tsx`, `components/patient/app-shell.tsx` |
| `input-otp` | The engine under Kobra's code input | `apps/main/components/ui/input-otp.tsx` |
| `torph` (MIT) | Chosen by the maintainer (7 Dec 2026). Text that changes in place morphs: pending button labels, the copy button, upload status, the landing scenes. One wrapper sets the duration and curve | `apps/main/components/ui/morph.tsx` |
| `lucide-react` | Required by UI Stacks components; the app's own icons stay in `components/ui/icons.tsx` | `apps/main/package.json` |
| Aceternity UI, feature grid with illustrations | Named by the maintainer as the model for the Features bento. Not installed or copied: it needs a paid licence. Our own six scene cards follow its format | `apps/main/components/landing/feature-scenes.tsx` |
| bencho.dev, designbookmark.com/motion | Named by the maintainer as references. Not installed: their fitting items are Pro, and bencho's licence page didn't load | n/a |

## API libraries

| Resource | Used for | Where |
|---|---|---|
| `procrastinate` 3.12 (pinned) | Job queue in Postgres (ADR 0005) | `apps/api/src/medisynth/worker/`, migration `20261206140000` |
| `pikepdf` | Stripping PDF metadata before extraction | `apps/api/src/medisynth/extraction/` |
| Pillow | Stripping image EXIF before extraction | `apps/api/src/medisynth/extraction/` |
| `pyjwt` | Verifying Supabase JWTs against the project's signing keys | `apps/api/src/medisynth/api/jwt.py` |
