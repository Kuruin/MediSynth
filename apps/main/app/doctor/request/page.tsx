"use client";

import { RequestAccessScreen } from "@/components/doctor/request-access";
import { api, supabase } from "@/lib/supabase";

export default function RequestAccessPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <RequestAccessScreen auth={supabase.auth} api={api} />
    </main>
  );
}
