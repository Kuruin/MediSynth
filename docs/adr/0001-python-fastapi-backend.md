# Python and FastAPI for the backend, separate from Next.js

The backend is a Python (FastAPI, async) service in `apps/api`, separate from the Next.js web app, even though the team is stronger in TypeScript. Python keeps every extraction option open: pdfplumber, PaddleOCR and Presidio have no good TypeScript equivalents, so a TypeScript backend could be overturned by the extraction test. One Python package has two entry points, the HTTP API and the background worker, and is deployed twice. Decided in [Backend language](https://github.com/Kuruin/MediSynth/issues/7).

## Considered Options

- TypeScript only (Next.js route handlers or Hono): one language, but locks out Python-only extraction tools.
- A TypeScript API with a Python worker: two languages _and_ two services.
