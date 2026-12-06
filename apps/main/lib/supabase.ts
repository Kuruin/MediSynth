"use client";

import { createClient } from "@supabase/supabase-js";
import { createApiClient } from "@/lib/api/client";
import { config } from "@/lib/config";

/*
 * Supabase in the browser is for login only (ADR 0003). PKCE: the magic link
 * returns to the web app with a one-time `?code=`, which supabase-js
 * exchanges on page load (detectSessionInUrl) using the verifier it kept in
 * this browser. The emailed code works in any browser.
 */
export const supabase = createClient(
  config.supabaseUrl,
  config.supabasePublishableKey,
  {
    auth: {
      flowType: "pkce",
      detectSessionInUrl: true,
      persistSession: true,
      autoRefreshToken: true,
    },
  },
);

/** The API client for the signed-in browser session. */
export const api = createApiClient({
  baseUrl: config.apiUrl,
  getAccessToken: async () =>
    (await supabase.auth.getSession()).data.session?.access_token,
});
