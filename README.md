<a id="readme-top"></a>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="https://shieldcn.dev/header/surface.svg?title=MediSynth&subtitle=Unified+Multimodal+Medical+Report+Analysis+and+Timeline+Generation+Engine&logo=ri:HeartPulseFill&logoColor=10b981&theme=emerald&font=space-grotesk&align=left&overlay=0.6&radius=20&image=https%3A%2F%2Fimages.unsplash.com%2Fphoto-1530210124550-912dc1381cb8%3Fq%3D80%26w%3D1170%26auto%3Dformat%26fit%3Dcrop&mode=dark" />
    <img alt="MediSynth banner" src="https://shieldcn.dev/header/surface.svg?title=MediSynth&subtitle=Unified+Multimodal+Medical+Report+Analysis+and+Timeline+Generation+Engine&logo=ri:HeartPulseFill&logoColor=10b981&theme=emerald&font=space-grotesk&align=left&overlay=0.6&radius=20&image=https%3A%2F%2Fimages.unsplash.com%2Fphoto-1530210124550-912dc1381cb8%3Fq%3D80%26w%3D1170%26auto%3Dformat%26fit%3Dcrop&mode=light" width="100%" />
  </picture>
</p>

<p align="center">
  <strong>One secure, AI-organized medical history for every patient — readable by patients, useful to doctors.</strong>
</p>

<p align="center">
  <a href="https://github.com/Kuruin/MediSynth/graphs/contributors"><img alt="Contributors" src="https://www.shieldcn.dev/github/contributors/Kuruin/MediSynth.svg?theme=emerald&size=sm&valueColor=cdd6e4&labelTextColor=e2e7ef&color=258a4d" /></a>
  <a href="https://github.com/Kuruin/MediSynth/stargazers"><picture><source media="(prefers-color-scheme: dark)" srcset="https://www.shieldcn.dev/github/stars/Kuruin/MediSynth.svg?variant=secondary&amp;size=sm&amp;mode=dark"><img alt="GitHub stars" src="https://www.shieldcn.dev/github/stars/Kuruin/MediSynth.svg?variant=secondary&amp;size=sm&amp;mode=light"></picture></a>
  <a href="https://github.com/Kuruin/MediSynth/issues"><picture><source media="(prefers-color-scheme: dark)" srcset="https://www.shieldcn.dev/github/open-issues/Kuruin/MediSynth.svg?variant=secondary&amp;size=sm&amp;mode=dark"><img alt="Open issues" src="https://www.shieldcn.dev/github/open-issues/Kuruin/MediSynth.svg?variant=secondary&amp;size=sm&amp;mode=light"></picture></a>
  <img alt="Status: in development" src="https://img.shields.io/badge/status-in%20development-f59e0b" />
</p>

<p align="center">
  <a href="#getting-started">Getting started</a>
  ·
  <a href="#features">Features</a>
  ·
  <a href="#architecture">Architecture</a>
  ·
  <a href="https://github.com/Kuruin/MediSynth/issues/new?labels=bug">Report a bug</a>
  ·
  <a href="https://github.com/Kuruin/MediSynth/issues/new?labels=enhancement">Request a feature</a>
</p>

> [!IMPORTANT]
> MediSynth is under active development. Only the marketing site (`apps/main`) is implemented today; every other feature below is planned. See the [roadmap](#roadmap) for current status.

<details>
<summary><strong>Table of contents</strong></summary>

- [About](#about)
  - [The problem](#the-problem)
  - [Our solution](#our-solution)
- [Features](#features)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Repository structure](#repository-structure)
- [Getting started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Installation](#installation)
  - [Available scripts](#available-scripts)
- [Security and privacy](#security-and-privacy)
- [Roadmap](#roadmap)
- [Contributing](#contributing)
- [Medical disclaimer](#medical-disclaimer)
- [License](#license)
- [Contact](#contact)

</details>

## About

MediSynth is an AI-powered healthcare platform that brings a patient's lifelong medical records into one place. Patients upload reports, prescriptions, and test results in any format; MediSynth reads them, extracts the clinical details, and builds a single chronological health history under a unique **Medical ID**. Doctors get permissioned, at-a-glance access to that history instead of a stack of paper.

### The problem

- **Fragmented records.** Reports are scattered across clinics, labs, and hospitals, often only on paper.
- **Lost history.** Patients misplace reports, which leads to repeated tests and incomplete histories.
- **Clinician overload.** Doctors spend consultation time piecing together old documents instead of treating the patient.
- **Language barriers.** Reports are written in clinical English that many patients cannot read.

### Our solution

When a document is uploaded, MediSynth:

1. **Extracts** text and values from PDFs, scans, and photos.
2. **Understands** the content — tests, results, reference ranges, medications, and diagnoses.
3. **Updates** the patient's unified record and timeline.
4. **Explains** the findings in plain language, in the patient's own language.
5. **Shares** a concise summary with doctors the patient has authorized.

## Features

| Area                                 | What it does                                                                                                                                                                        |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Medical report management**        | Upload PDFs, scans, and photos; extract text with OCR; detect report type; capture test names, values, units, and reference ranges; organize by date and category; flag duplicates. |
| **AI report analysis**               | Plain-language summaries for patients and structured summaries for doctors; highlights abnormal values and concerning changes against reference ranges.                             |
| **Health timeline**                  | Chronological medical history with trend tracking for lab parameters, comparison of current and past reports, and recurring-abnormality detection.                                  |
| **Medical chatbot**                  | Ask questions about your own reports in natural language, answered using retrieval over your records (RAG).                                                                         |
| **Multilingual support**             | Summaries and answers in English, Hindi, and Marathi first, with more Indian languages to follow.                                                                                   |
| **Audio summaries**                  | Text-to-speech for summaries, prescriptions, and reminders, for elderly, visually impaired, and low-literacy users.                                                                 |
| **Digital health card & QR sharing** | A Medical ID with a QR code for emergency information and time-limited, revocable report sharing.                                                                                   |
| **Consent-based doctor access**      | Patients grant and revoke access per doctor; every access is logged.                                                                                                                |
| **Clinical decision support**        | Doctor dashboard with patient summaries, disease progression, abnormal-lab detection, and medication-conflict alerts.                                                               |
| **Reminders & scheduling**           | Medication schedules extracted from prescriptions, follow-up and lab-test reminders, and appointment tracking.                                                                      |
| **WhatsApp integration**             | Send reports, receive summaries and QR codes, ask questions, and get reminders — all over WhatsApp, using the same backend as the web app.                                          |
| **Unified medical terminology**      | Maps equivalent terms across Allopathy, Ayurveda, Homeopathy, regional languages, and everyday words (e.g. _Raktachap_ = blood pressure = BP).                                      |
| **Doctor directory**                 | Verified doctor profiles with specialization, qualifications, experience, and reviews.                                                                                              |

## Tech stack

| Layer                 | Technology                                                                                                                                                                                                                       |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Frontend              | [Next.js](https://nextjs.org/) 16, [React](https://react.dev/) 19, [TypeScript](https://www.typescriptlang.org/), [Tailwind CSS](https://tailwindcss.com/) 4, [shadcn/ui](https://ui.shadcn.com/), [Motion](https://motion.dev/) |
| Data fetching & forms | [TanStack Query](https://tanstack.com/query), [React Hook Form](https://react-hook-form.com/), [Zod](https://zod.dev/)                                                                                                           |
| API types             | [openapi-typescript](https://openapi-ts.dev/), which generates frontend types from the FastAPI OpenAPI schema                                                                                                                    |
| Backend API           | Python, [FastAPI](https://fastapi.tiangolo.com/)                                                                                                                                                                                 |
| Background jobs       | [procrastinate](https://procrastinate.readthedocs.io/) job queue stored in Supabase Postgres; Supabase wakes the worker                                                                                                          |
| Database              | PostgreSQL with [pgvector](https://github.com/pgvector/pgvector), via [Supabase](https://supabase.com/) (Mumbai region)                                                                                                          |
| ORM & migrations      | Supabase CLI SQL migrations (schema and RLS); [SQLAlchemy](https://www.sqlalchemy.org/) 2 for queries                                                                                                                            |
| Auth & file storage   | Supabase Auth (email one-time code or magic link), Supabase Storage (private buckets); email via Amazon SES (Mumbai)                                                                                                             |
| Document extraction   | Vision LLM, with pdfplumber and OCR as candidates, chosen by an extraction test on sample reports                                                                                                                                |
| AI                    | LLM behind a provider-agnostic interface, India-region and no-training terms only; Gemini (Vertex AI), Claude (Amazon Bedrock) and Sarvam under evaluation                                                                       |
| Speech                | Sarvam (Bulbul), with Azure Speech (Central India) as fallback                                                                                                                                                                   |
| Messaging             | [WhatsApp Business Cloud API](https://developers.facebook.com/docs/whatsapp/cloud-api)                                                                                                                                           |
| Hosting               | [Vercel](https://vercel.com/) for the web app (`bom1`); API and worker on [Google Cloud Run](https://cloud.google.com/run) (`asia-south1`)                                                                                       |
| Testing & CI          | [pytest](https://pytest.org/), [ruff](https://docs.astral.sh/ruff/), [pyright](https://microsoft.github.io/pyright/), [Playwright](https://playwright.dev/), GitHub Actions                                                      |
| Monitoring            | [Sentry](https://sentry.io/)                                                                                                                                                                                                     |
| Monorepo tooling      | [Turborepo](https://turborepo.com/), npm workspaces, [uv](https://docs.astral.sh/uv/) for Python                                                                                                                                 |

## Architecture

```mermaid
flowchart LR
    P[Patient / Doctor] --> W[Next.js web app]
    P --> WA[WhatsApp]
    W --> API[FastAPI]
    WA --> API
    API --> DB[(Supabase<br/>Postgres + pgvector)]
    API --> S[(Supabase Storage)]
    API --> Q[Job queue in Postgres]
    Q --> WK[Worker]
    WK --> X[Extract: PDF / OCR / vision LLM]
    X --> A[Analyze & summarize]
    A --> T[Translate & speech]
    A --> E[Embed for search]
    WK --> DB
```

Uploads are stored first and processed asynchronously, so the user never waits on OCR or the LLM. The web app and WhatsApp share one backend, so both channels see the same authorized records.

## Repository structure

```text
.
├── apps/
│   └── main/                 # Next.js marketing site and (future) web app
│       ├── app/              # App Router pages, layout, global styles
│       ├── components/       # Page sections: navbar, hero, FAQ, footer
│       ├── lib/              # Shared utilities (cn helper)
│       └── public/assets/    # Logos and illustrations
├── packages/
│   ├── eslint-config/        # Shared ESLint configs
│   ├── typescript-config/    # Shared tsconfig presets
│   └── ui/                   # Shared React components (empty for now)
├── turbo.json                # Turborepo task pipeline
└── package.json              # Workspace root
```

A Python package (`apps/api`) with two entry points, the API and the background worker, and SQL migrations in `supabase/migrations/` will be added when backend work begins. Architecture decisions are recorded in [`docs/adr/`](docs/adr/).

## Getting started

### Prerequisites

- [Node.js](https://nodejs.org/) 22 or later
- npm 10 or later (10, 11 and 12 are tested; use the one that comes with your Node.js)

Once the backend lands you will also need Python 3.12+, [uv](https://docs.astral.sh/uv/), and a [Supabase](https://supabase.com/) project.

### Installation

1. Clone the repository.

   ```sh
   git clone https://github.com/Kuruin/MediSynth.git
   cd MediSynth
   ```

2. Install dependencies from the repository root.

   ```sh
   npm install
   ```

3. Start the development server.

   ```sh
   npm run dev
   ```

   The site runs at [http://localhost:3000](http://localhost:3000).

No environment variables are required yet. Backend configuration (Supabase keys, LLM provider keys, WhatsApp credentials) will be documented in an `.env.example` file when the API is added.

### Available scripts

Run these from the repository root; Turborepo runs them across every workspace.

| Command               | Description                                  |
| --------------------- | -------------------------------------------- |
| `npm run dev`         | Start all apps in development mode           |
| `npm run build`       | Build all apps for production                |
| `npm run lint`        | Lint all workspaces (fails on any warning)   |
| `npm run check-types` | Type-check all workspaces                    |
| `npm run format`      | Format TypeScript and Markdown with Prettier |

## Security and privacy

MediSynth handles sensitive health data, so these are design requirements rather than later additions:

- **Data residency** — data is stored and processed in India: Supabase `ap-south-1`, API and workers in Mumbai, and LLM calls through India-region cloud endpoints.
- **Two layers of access control** — all patient data flows through the API, which checks permissions on every request. Queries then run as the signed-in user's database role, so Postgres row-level security enforces the same rules again. The API never uses the database superuser for user requests.
- **Row-level security rules** — patients can read only their own records; doctors can read a patient's records only through an active, unexpired consent grant.
- **Audit logging** — every access to a patient record is recorded.
- **Private storage** — report files are never public; access uses short-lived signed URLs, and QR codes carry a revocable token, never patient data.
- **Minimal AI exposure** — only India-region LLM endpoints with no-training, zero-retention terms are used; file metadata is stripped and account identifiers never go into prompts. Reports keep the name, age and dates that extraction needs ([ADR 0008](docs/adr/0008-no-identifier-stripping-before-llm.md)).
- **Compliance** — built to meet India's Digital Personal Data Protection Act, 2023: explicit and recorded consent, purpose limitation, and the right to erasure.

Found a vulnerability? Please report it privately to the maintainers instead of opening a public issue.

## Roadmap

- [x] Monorepo setup (Turborepo, shared ESLint and TypeScript configs)
- [x] Marketing site: navbar, hero, FAQ, footer
- [ ] FastAPI service, Supabase project, and database schema
- [ ] CI pipeline (lint, type checks, tests) and Sentry
- [ ] Authentication with patient and doctor roles (email login)
- [ ] Report upload and storage
- [ ] Extraction pipeline (PDF, OCR, vision LLM)
- [ ] AI summaries and abnormal-value detection
- [ ] Multilingual summaries (English, Hindi, Marathi)
- [ ] Health timeline and trend charts
- [ ] Medical ID, QR sharing, and consent-based doctor access
- [ ] RAG-based medical chatbot
- [ ] WhatsApp integration
- [ ] Audio summaries and voice queries
- [ ] Reminders and scheduling
- [ ] Doctor dashboard and decision support
- [ ] Unified medical terminology mapping
- [ ] Doctor directory

## Contributing

Contributions are welcome. Please open an issue to discuss a significant change before starting work.

**Branches**

| Branch        | Purpose                                             |
| ------------- | --------------------------------------------------- |
| `main`        | Production. Only receives merges from `stage`.      |
| `stage`       | Development. All pull requests target this branch.  |
| `feat-<name>` | Short-lived feature branches, created from `stage`. |

**Workflow**

1. Create a branch from `stage`, for example `feat-report-upload`.
2. Make your changes and run `npm run lint` and `npm run check-types`.
3. Commit using [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:` …).
4. Open a pull request into `stage`. Include screenshots for any visual change.
5. A pull request is merged once checks pass and it has been approved.

New to open source? GitHub's guide to [creating a pull request](https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/proposing-changes-to-your-work-with-pull-requests/creating-a-pull-request) is a good place to start.

## Medical disclaimer

MediSynth helps patients and clinicians organize and understand medical information. It is **not** a diagnostic tool and does not replace professional medical advice, diagnosis, or treatment. Always consult a qualified healthcare provider about any medical condition.

## License

A license has not been chosen yet. Until one is added, all rights are reserved by the authors.

## Contact

Built by **Team MKSV**.

- Project: [github.com/Kuruin/MediSynth](https://github.com/Kuruin/MediSynth)
- Issues and feature requests: [GitHub Issues](https://github.com/Kuruin/MediSynth/issues)

<p align="right"><a href="#readme-top">Back to top ↑</a></p>
