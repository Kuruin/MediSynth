"use client";

import { AuthFrame } from "@/components/form";
import { useParams } from "next/navigation";
import { AcceptInviteScreen } from "@/components/doctor/accept-invite";
import { api, supabase } from "@/lib/supabase";

export default function AcceptInvitePage() {
  const { token } = useParams<{ token: string }>();
  return (
    <AuthFrame>
      <AcceptInviteScreen auth={supabase.auth} api={api} token={token} />
    </AuthFrame>
  );
}
