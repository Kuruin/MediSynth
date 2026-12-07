"use client";

import { AppShell } from "@/components/patient/app-shell";
import { MedicalIdScreen } from "@/components/patient/medical-id";
import { api, supabase } from "@/lib/supabase";

export default function MedicalIdPage() {
  return (
    <AppShell>
      <MedicalIdScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
