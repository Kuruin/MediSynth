"use client";

import { AppShell } from "@/components/patient/app-shell";
import { SettingsScreen } from "@/components/patient/settings";
import { api, supabase } from "@/lib/supabase";

export default function SettingsPage() {
  return (
    <AppShell>
      <SettingsScreen auth={supabase.auth} api={api} />
    </AppShell>
  );
}
