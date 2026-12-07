"use client";

import { AppShell } from "@/components/patient/app-shell";
import { ShareLinksScreen } from "@/components/patient/share-links";
import { api, supabase } from "@/lib/supabase";

export default function ShareLinksPage() {
  return (
    <AppShell>
      <ShareLinksScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
