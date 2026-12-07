"use client";

import { AppShell } from "@/components/patient/app-shell";
import { EmergencyCardScreen } from "@/components/patient/emergency-card";
import { api, supabase } from "@/lib/supabase";

export default function EmergencyCardPage() {
  return (
    <AppShell>
      <EmergencyCardScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
