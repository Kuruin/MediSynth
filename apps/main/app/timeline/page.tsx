"use client";

import { AppShell } from "@/components/patient/app-shell";
import { TimelineScreen } from "@/components/patient/timeline";
import { api, supabase } from "@/lib/supabase";

export default function TimelinePage() {
  return (
    <AppShell>
      <TimelineScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
