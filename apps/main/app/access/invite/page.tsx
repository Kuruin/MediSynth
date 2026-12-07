"use client";

import { InviteDoctorScreen } from "@/components/patient/invite-doctor";
import { api, supabase } from "@/lib/supabase";

export default function InviteDoctorPage() {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <InviteDoctorScreen auth={supabase.auth} api={api} />
    </main>
  );
}
