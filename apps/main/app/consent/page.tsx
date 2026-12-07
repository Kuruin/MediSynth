"use client";

import { ConsentScreen } from "@/components/patient/consent";
import { api, supabase } from "@/lib/supabase";

export default function ConsentPage() {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <ConsentScreen auth={supabase.auth} api={api} />
    </main>
  );
}
