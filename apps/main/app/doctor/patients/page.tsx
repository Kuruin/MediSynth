"use client";

import { AppShell } from "@/components/patient/app-shell";
import { MyPatientsScreen } from "@/components/doctor/my-patients";
import { api, supabase } from "@/lib/supabase";

export default function MyPatientsPage() {
  return (
    <AppShell variant="doctor">
      <MyPatientsScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
