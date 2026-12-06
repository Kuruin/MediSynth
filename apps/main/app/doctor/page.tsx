"use client";

import { DoctorHome } from "@/components/doctor/doctor-home";
import { api, supabase } from "@/lib/supabase";

export default function DoctorPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <DoctorHome auth={supabase.auth} api={api} />
    </main>
  );
}
