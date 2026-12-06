# Cloud Run (Mumbai) for the API and worker, Vercel (Mumbai) for the web app

The API and the worker run as two Cloud Run services in `asia-south1`, built from one container image, with Secret Manager for secrets and keyless deploys from GitHub Actions. The web app runs on Vercel with functions pinned to `bom1` and holds no patient data (see [ADR 0003](0003-all-patient-data-through-the-api.md)). Railway, Render and Fly.io have no India region. If the extraction test picks Claude on Bedrock, the containers and the queue move to AWS Mumbai unchanged. Decided in [Hosting for web, API and workers](https://github.com/Kuruin/MediSynth/issues/10).

## Consequences

Before go-live: custom domains in `asia-south1` need a load balancer, and the web app must leave Vercel Hobby, which is non-commercial only.
