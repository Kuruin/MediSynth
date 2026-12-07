"use client";

import { AccessRequestsScreen } from "@/components/patient/access-requests";
import { api, supabase } from "@/lib/supabase";

export default function AccessRequestsPage() {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <AccessRequestsScreen auth={supabase.auth} api={api} />
    </main>
  );
}
