"use client";

import { AppShell } from "@/components/patient/app-shell";
import { AccessRequestsScreen } from "@/components/patient/access-requests";
import { api, supabase } from "@/lib/supabase";

export default function AccessRequestsPage() {
  return (
    <AppShell>
      <AccessRequestsScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
