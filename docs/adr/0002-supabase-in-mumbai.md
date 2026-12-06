# Supabase in Mumbai for the database, auth and storage

The database (Postgres + pgvector), login and file storage are on Supabase in `ap-south-1`. It is the only free option where all three stay in India in one product, and its row-level security can be enforced for queries that come from our own backend. Decided in [Database, auth and storage: Supabase vs alternatives](https://github.com/Kuruin/MediSynth/issues/8).

## Considered Options

- Neon, Clerk and Cloudflare R2: no India region.
- Firebase: auth can't be pinned to a region, server SDKs bypass the security rules, and storage needs the paid plan.
- AWS RDS + Cognito + S3 in Mumbai: viable, kept as the fallback, but more for the team to build.

## Consequences

- Supabase's own platform logs are stored in the EU, so patient data must never appear in logged values.
- Free projects pause after a week idle; the worker's once-a-minute wake ping also keeps the project awake.
