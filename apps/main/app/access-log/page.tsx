"use client";

import { AppShell } from "@/components/patient/app-shell";
import { AccessLogScreen } from "@/components/patient/access-log";
import { api, supabase } from "@/lib/supabase";

export default function AccessLogPage() {
  return (
    <AppShell>
      <AccessLogScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
