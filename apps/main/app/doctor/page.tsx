"use client";

import { AppShell } from "@/components/patient/app-shell";
import { DoctorHome } from "@/components/doctor/doctor-home";
import { api, supabase } from "@/lib/supabase";

export default function DoctorPage() {
  return (
    <AppShell variant="doctor">
      <DoctorHome auth={supabase.auth} api={api} />
    </AppShell>
  );
}
