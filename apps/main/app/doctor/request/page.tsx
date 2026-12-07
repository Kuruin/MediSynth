"use client";

import { AppShell } from "@/components/patient/app-shell";
import { RequestAccessScreen } from "@/components/doctor/request-access";
import { api, supabase } from "@/lib/supabase";

export default function RequestAccessPage() {
  return (
    <AppShell variant="doctor">
      <RequestAccessScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
