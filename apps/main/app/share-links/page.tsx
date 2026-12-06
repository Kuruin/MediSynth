"use client";

import { ShareLinksScreen } from "@/components/patient/share-links";
import { api, supabase } from "@/lib/supabase";

export default function ShareLinksPage() {
  return (
    <main className="flex min-h-dvh justify-center bg-surface-soft px-4 py-8 sm:px-5 sm:py-12">
      <ShareLinksScreen auth={supabase.auth} api={api} />
    </main>
  );
}
