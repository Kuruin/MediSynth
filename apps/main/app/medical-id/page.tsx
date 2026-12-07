"use client";

import { MedicalIdScreen } from "@/components/patient/medical-id";
import { api, supabase } from "@/lib/supabase";

export default function MedicalIdPage() {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <MedicalIdScreen auth={supabase.auth} api={api} />
    </main>
  );
}
