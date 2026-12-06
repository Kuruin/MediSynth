"use client";

import { createClient } from "@supabase/supabase-js";
import { createApiClient, type SignedUpload } from "@/lib/api/client";
import { config } from "@/lib/config";

/*
 * Supabase in the browser is for login, plus sending an Upload's file to
 * Storage with a signed upload URL the API issued (ADR 0003, spec #23 §5).
 * Nothing else reads or writes patient data here. PKCE: the magic link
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

/** Send an Upload's file to Storage with the API's signed upload URL. */
export async function sendFile(
  signed: SignedUpload,
  file: File,
): Promise<void> {
  const { error } = await supabase.storage
    .from(signed.bucket)
    .uploadToSignedUrl(signed.path, signed.token, file, {
      contentType: file.type,
    });
  if (error) throw error;
}

/** The API client for the signed-in browser session. */
export const api = createApiClient({
  baseUrl: config.apiUrl,
  getAccessToken: async () =>
    (await supabase.auth.getSession()).data.session?.access_token,
});
