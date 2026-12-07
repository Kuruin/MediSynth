"use client";

import { AuthFrame } from "@/components/form";
import { SignIn } from "@/components/auth/sign-in";
import { api, supabase } from "@/lib/supabase";

export default function SignInPage() {
  return (
    <AuthFrame>
      <SignIn auth={supabase.auth} api={api} />
    </AuthFrame>
  );
}
