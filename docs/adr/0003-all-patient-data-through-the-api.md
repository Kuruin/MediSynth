# All patient data goes through the API, which queries as the user

The Next.js app never reads patient data from Supabase directly. It talks to Supabase only for login and for uploading files with a signed URL. Every read and write of patient data goes through FastAPI, which checks access, writes the Access log, and runs each query as the signed-in user (`SET LOCAL ROLE authenticated` plus the verified JWT claims) so row-level security enforces the same rules a second time. The API's database role never has `BYPASSRLS`. Patient data is fetched by the browser straight from the API, so it never passes through Vercel server code, middleware or logs.

This matters because the consent model requires every Doctor view and every Share link open to be logged. With one door, logging can't be forgotten on a second code path. Decided in [Backend language](https://github.com/Kuruin/MediSynth/issues/7), [Consent and access model](https://github.com/Kuruin/MediSynth/issues/3) and [Hosting for web, API and workers](https://github.com/Kuruin/MediSynth/issues/10).

## Consequences

Public views without a signed-in user (a Share link, the Emergency card) can't run as a user. They go through `SECURITY DEFINER` SQL functions that check the token and return only what that token allows. These are the only functions the `anon` role may call.
