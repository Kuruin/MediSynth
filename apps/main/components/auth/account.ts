"use client";

import type { Session } from "@supabase/supabase-js";
import { useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { returnTo } from "@/components/auth/return-to";
import type { EmailAuth } from "@/components/auth/sign-in";
import { fetchMe, type ApiClient, type Me } from "@/lib/api/client";

/**
 * Where a signed-in user belongs: their role's home, or onboarding if they
 * have no role yet. A Doctor never lands on the Patient screens.
 */
export function homeFor(me: Pick<Me, "role">): string {
  switch (me.role) {
    case "patient":
      return "/home";
    case "doctor":
      return "/doctor";
    default:
      return "/onboarding";
  }
}

/**
 * Where to go right after signing in or onboarding: a remembered page (an
 * invite link) once the user has a role, else `homeFor`.
 */
export function nextStop(me: Pick<Me, "role">): string {
  return (me.role !== null && returnTo()) || homeFor(me);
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

/**
 * For a screen only `role` may use: sends a signed-out visitor to `/sign-in`
 * and anyone with another role (or none) to their own `homeFor`. Returns the
 * session (undefined while loading) and the `GET /me` query.
 */
export function useRoleGuard(
  auth: Pick<EmailAuth, "onAuthStateChange">,
  api: ApiClient,
  role: "patient" | "doctor",
) {
  const router = useRouter();
  const session = useAuthSession(auth);
  const me = useMe(api, session?.user.id);
  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== role) {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, role, router]);
  return { session, me };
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
