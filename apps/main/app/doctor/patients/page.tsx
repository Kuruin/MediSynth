"use client";

import { MyPatientsScreen } from "@/components/doctor/my-patients";
import { api, supabase } from "@/lib/supabase";

export default function MyPatientsPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <MyPatientsScreen auth={supabase.auth} api={api} />
    </main>
  );
}
