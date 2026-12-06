"use client";

import { EmergencyCardScreen } from "@/components/patient/emergency-card";
import { api, supabase } from "@/lib/supabase";

export default function EmergencyCardPage() {
  return (
    <main className="flex min-h-dvh justify-center bg-surface-soft px-5 py-12">
      <EmergencyCardScreen auth={supabase.auth} api={api} />
    </main>
  );
}
