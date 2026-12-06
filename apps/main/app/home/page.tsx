"use client";

import { PatientHome } from "@/components/patient/home";
import { api, sendFile, supabase } from "@/lib/supabase";

export default function HomePage() {
  return (
    <main className="flex min-h-dvh items-start justify-center bg-surface-soft px-5 py-12 sm:items-center">
      <PatientHome auth={supabase.auth} api={api} sendFile={sendFile} />
    </main>
  );
}
