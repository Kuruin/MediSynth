"use client";

import { AuthFrame } from "@/components/form";
import { Onboarding } from "@/components/onboarding/onboarding";
import { api, supabase } from "@/lib/supabase";

export default function OnboardingPage() {
  return (
    <AuthFrame>
      <Onboarding auth={supabase.auth} api={api} />
    </AuthFrame>
  );
}
