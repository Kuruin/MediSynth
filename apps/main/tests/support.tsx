import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";
import type { EmailAuth } from "@/components/auth/sign-in";
import { createApiClient, type Me } from "@/lib/api/client";

export const USER_ID = "6f1c2a7e-4d1b-4c55-9a8e-0b3a2f9d1e77";
export const EMAIL = "visitor@example.com";
export const TOKEN = "token-for-visitor";

export function session(): Session {
  return {
    access_token: TOKEN,
    refresh_token: "refresh",
    expires_in: 3600,
    token_type: "bearer",
    user: { id: USER_ID, email: EMAIL } as Session["user"],
  };
}

/** Supabase Auth with a stored session already present (or none). */
export function storedSessionAuth(signedIn: boolean): EmailAuth {
  return {
    signInWithOtp: vi.fn(),
    verifyOtp: vi.fn(),
    signOut: vi.fn(async () => ({ error: null })),
    onAuthStateChange: vi.fn(
      (cb: (event: AuthChangeEvent, s: Session | null) => void) => {
        queueMicrotask(() =>
          cb("INITIAL_SESSION", signedIn ? session() : null),
        );
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    ),
  } as unknown as EmailAuth;
}

export const NEW_USER: Me = {
  user_id: USER_ID,
  email: EMAIL,
  role: null,
  onboarded: false,
  patient: null,
  doctor: null,
};

export const PATIENT: Me = {
  user_id: USER_ID,
  email: EMAIL,
  role: "patient",
  onboarded: true,
  patient: {
    medical_id: "MS-7K3Q-92XD",
    full_name: "Asha Patil",
    date_of_birth: "1984-03-17",
    sex: "female",
    preferred_language: "mr",
  },
  doctor: null,
};

export const DOCTOR: Me = {
  user_id: USER_ID,
  email: EMAIL,
  role: "doctor",
  onboarded: true,
  patient: null,
  doctor: {
    full_name: "Dr Meera Joshi",
    specialization: "General medicine",
    registration_number: "MMC-2011-04521",
    registration_council: "Maharashtra Medical Council",
    registration_verified: false,
  },
};

/**
 * The MediSynth API as the browser sees it: `GET /me` and `POST /onboarding`,
 * answering only requests that carry the visitor's token.
 */
export function fakeApi(initial: Me) {
  let me = initial;
  const onboardings: unknown[] = [];
  const fetch = async (request: Request) => {
    if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) {
      return new Response(null, { status: 401 });
    }
    const { pathname } = new URL(request.url);
    if (request.method === "GET" && pathname === "/me")
      return Response.json(me);
    if (request.method === "POST" && pathname === "/onboarding") {
      const body = (await request.json()) as { role: string };
      onboardings.push(body);
      if (me.onboarded) return new Response(null, { status: 409 });
      me = body.role === "doctor" ? DOCTOR : PATIENT;
      return Response.json(me, { status: 201 });
    }
    return new Response(null, { status: 404 });
  };
  const api = createApiClient({
    baseUrl: "http://api.test",
    fetch,
    getAccessToken: async () => TOKEN,
  });
  return { api, onboardings };
}

export function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}
