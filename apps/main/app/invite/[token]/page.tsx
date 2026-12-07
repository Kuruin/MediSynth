"use client";

import { useParams } from "next/navigation";
import { AcceptInviteScreen } from "@/components/doctor/accept-invite";
import { api, supabase } from "@/lib/supabase";

export default function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <AcceptInviteScreen auth={supabase.auth} api={api} token={token} />
    </main>
  );
}
