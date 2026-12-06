# A Postgres job queue (procrastinate), with Supabase waking the worker

Background jobs (processing an Upload, reminders, WhatsApp messages) use procrastinate, which stores jobs in the same Supabase Postgres. A job is created in the same transaction as the Upload, so none can be lost, queued data stays in India, and there is no extra service. The worker runs on Cloud Run and scales to zero, so it is woken from the database: a `pg_net` HTTP request when a job is queued, plus a once-a-minute `pg_cron` ping as a safety net. The worker processes every waiting job, then exits. Decided in [Job queue](https://github.com/Kuruin/MediSynth/issues/9).

## Considered Options

- ARQ + Redis (the original plan): maintenance-only, doesn't retry ordinary exceptions, and its polling exceeds Upstash's free tier.
- Celery or Dramatiq: each needs a broker plus a scheduler.
- Cloud Tasks: works, but loses the same-transaction enqueue and ties the queue to Google Cloud.
- An always-on worker: about $30–50 a month.
