"use client";

import { SignIn } from "@/components/auth/sign-in";
import { api, supabase } from "@/lib/supabase";

export default function SignInPage() {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <SignIn auth={supabase.auth} api={api} />
    </main>
  );
}
