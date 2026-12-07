"use client";

import { AccessLogScreen } from "@/components/patient/access-log";
import { api, supabase } from "@/lib/supabase";

export default function AccessLogPage() {
  return (
    <main id="main" className="flex min-h-dvh justify-center bg-surface-soft px-5 py-12">
      <AccessLogScreen auth={supabase.auth} api={api} />
    </main>
  );
}
