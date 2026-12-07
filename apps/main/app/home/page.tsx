"use client";

import { AppShell } from "@/components/patient/app-shell";
import { PatientHome } from "@/components/patient/home";
import { api, sendFile, supabase } from "@/lib/supabase";

export default function HomePage() {
  return (
    <AppShell>
      <PatientHome auth={supabase.auth} api={api} sendFile={sendFile} />
    </AppShell>
  );
}
