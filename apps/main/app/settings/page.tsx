"use client";

import { SettingsScreen } from "@/components/patient/settings";
import { api, supabase } from "@/lib/supabase";

export default function SettingsPage() {
  return (
    <main id="main" className="flex min-h-dvh items-start justify-center bg-surface-soft px-5 py-12 sm:items-center">
      <SettingsScreen auth={supabase.auth} api={api} />
    </main>
  );
}
