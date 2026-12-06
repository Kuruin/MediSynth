"use client";

import { TimelineScreen } from "@/components/patient/timeline";
import { api, supabase } from "@/lib/supabase";

export default function TimelinePage() {
  return (
    <main className="flex min-h-dvh justify-center bg-surface-soft px-4 py-8 sm:px-5 sm:py-12">
      <TimelineScreen auth={supabase.auth} api={api} />
    </main>
  );
}
