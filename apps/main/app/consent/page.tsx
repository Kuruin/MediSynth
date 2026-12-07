"use client";

import { AuthFrame } from "@/components/form";
import { ConsentScreen } from "@/components/patient/consent";
import { api, supabase } from "@/lib/supabase";

export default function ConsentPage() {
  return (
    <AuthFrame>
      <ConsentScreen auth={supabase.auth} api={api} />
    </AuthFrame>
  );
}
