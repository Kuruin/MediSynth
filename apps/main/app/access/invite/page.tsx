"use client";

import { AppShell } from "@/components/patient/app-shell";
import { InviteDoctorScreen } from "@/components/patient/invite-doctor";
import { api, supabase } from "@/lib/supabase";

export default function InviteDoctorPage() {
  return (
    <AppShell>
      <InviteDoctorScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
