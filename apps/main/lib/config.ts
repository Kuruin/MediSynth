/*
 * Public browser configuration. Each value is read with a literal
 * `process.env.NEXT_PUBLIC_*` so Next.js inlines it at build time. The
 * defaults point at the default local Supabase stack and a local API
 * (`uv run uvicorn medisynth.api:app`); see apps/main/.env.example.
 */

export const config = {
  supabaseUrl: process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://127.0.0.1:54321",
  // The local stack's publishable key: public by design, safe in the bundle.
  supabasePublishableKey:
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
    "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH",
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000",
};
