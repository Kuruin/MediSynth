"use client";

import type { Session } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import type { EmailAuth } from "@/components/auth/sign-in";
import { fetchMe, type ApiClient, type Me } from "@/lib/api/client";

/**
 * Where a signed-in user belongs: their role's home, or onboarding if they
 * have no role yet. A Doctor never lands on the Patient screens.
 */
export function homeFor(me: Pick<Me, "role">): string {
  switch (me.role) {
    case "patient":
      return "/medical-id";
    case "doctor":
      return "/doctor";
    default:
      return "/onboarding";
  }
}

/** The browser's Supabase session: undefined until supabase-js reports it. */
export function useAuthSession(
  auth: Pick<EmailAuth, "onAuthStateChange">,
): Session | null | undefined {
  const [session, setSession] = useState<Session | null | undefined>();
  useEffect(() => {
    const { data } = auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [auth]);
  return session;
}

export function meQueryKey(userId: string | undefined) {
  return ["me", userId] as const;
}

/** `GET /me` for the signed-in user (role, onboarding state, Medical ID). */
export function useMe(api: ApiClient, userId: string | undefined) {
  return useQuery({
    queryKey: meQueryKey(userId),
    queryFn: () => fetchMe(api),
    enabled: userId !== undefined,
  });
}
