import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import type { ReactNode } from "react";
import { vi } from "vitest";
import type { EmailAuth } from "@/components/auth/sign-in";
import {
  type AccessLogItem,
  type AccessLogPage,
  createApiClient,
  type GrantedPatient,
  type Me,
  type PendingAccessRequest,
  type ProcessingConsent,
} from "@/lib/api/client";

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

export const CURRENT_TERMS = "2026-12-06";
export const NEW_TERMS = "2027-01-15";

/** The Patient's Processing consent: accepted, never given, or given to older terms. */
export type ConsentState = "accepted" | "none" | "outdated";

function consentBody(state: ConsentState): ProcessingConsent {
  const version = state === "outdated" ? NEW_TERMS : CURRENT_TERMS;
  return {
    terms: {
      version,
      published_at: `${version}T00:00:00+05:30`,
      text_url: "/terms",
    },
    accepted_at: state === "accepted" ? "2026-12-06T10:00:00+05:30" : null,
    previously_accepted_version: state === "outdated" ? CURRENT_TERMS : null,
  };
}

export const PENDING_REQUEST: PendingAccessRequest = {
  id: "0b8e6f0e-3c1a-4c9e-9a51-2f4d5e6a7b80",
  status: "pending",
  created_at: "2026-12-06T09:00:00+05:30",
  expires_at: "2026-12-13T09:00:00+05:30",
  doctor: DOCTOR.doctor!,
};

export const GRANTED_PATIENT: GrantedPatient = {
  patient_id: "9c3d1e2f-5a6b-4c7d-8e9f-0a1b2c3d4e5f",
  medical_id: "MS-7K3Q-92XD",
  full_name: "Asha Patil",
  expires_at: "2027-01-05T09:00:00+05:30",
};

/** What the fake API answers on the Access request and grant endpoints. */
export type AccessOptions = {
  requests?: PendingAccessRequest[];
  patients?: GrantedPatient[];
  /** problem+json `type` (and status) to answer `POST /access-requests` with. */
  requestProblem?: { status: number; type: string };
};

/**
 * The MediSynth API as the browser sees it: `GET /me`, `POST /onboarding`,
 * `GET /consents/current`, `POST /consents`, `GET /access-log` and the Access
 * request endpoints, answering only requests that carry the visitor's token.
 *
 * `accessLog` holds the pages `GET /access-log` serves: the first without a
 * cursor, then page `n` for the cursor `"page-n"`. `calls` records each
 * Access request call (method, path, body).
 */
export function fakeApi(
  initial: Me,
  {
    consent: initialConsent = "accepted",
    accessLog = [],
    access = {},
  }: {
    consent?: ConsentState;
    accessLog?: AccessLogItem[][];
    access?: AccessOptions;
  } = {},
) {
  let me = initial;
  let consent = consentBody(initialConsent);
  let requests = access.requests ?? [];
  const onboardings: unknown[] = [];
  const consents: unknown[] = [];
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetch = async (request: Request) => {
    if (request.headers.get("authorization") !== `Bearer ${TOKEN}`) {
      return new Response(null, { status: 401 });
    }
    const { pathname, searchParams } = new URL(request.url);
    if (request.method === "GET" && pathname === "/access-log") {
      if (me.role !== "patient") return new Response(null, { status: 403 });
      const cursor = searchParams.get("cursor");
      const n = cursor ? Number(cursor.replace("page-", "")) : 0;
      const page: AccessLogPage = {
        entries: accessLog[n] ?? [],
        next_cursor: n + 1 < accessLog.length ? `page-${n + 1}` : null,
      };
      return Response.json(page);
    }
    if (
      pathname.startsWith("/access-requests") ||
      pathname === "/doctor/patients"
    ) {
      const text = await request.text();
      const body: unknown = text ? JSON.parse(text) : undefined;
      calls.push({ method: request.method, path: pathname, body });
      if (request.method === "GET" && pathname === "/doctor/patients")
        return Response.json(access.patients ?? []);
      if (request.method === "GET" && pathname === "/access-requests")
        return Response.json(requests);
      if (request.method === "POST" && pathname === "/access-requests") {
        const problem = access.requestProblem;
        if (problem)
          return Response.json(
            { type: problem.type, status: problem.status },
            {
              status: problem.status,
              headers: { "content-type": "application/problem+json" },
            },
          );
        return Response.json(
          {
            id: "5d0c3b9a-1e2f-4a3b-8c4d-5e6f7a8b9c0d",
            status: "pending",
            created_at: "2026-12-06T10:00:00+05:30",
            expires_at: "2026-12-13T10:00:00+05:30",
          },
          { status: 201 },
        );
      }
      const decided = /^\/access-requests\/([^/]+)\/(approve|decline)$/.exec(
        pathname,
      );
      if (request.method === "POST" && decided) {
        const [, id, action] = decided;
        const found = requests.find((r) => r.id === id);
        if (!found) return new Response(null, { status: 404 });
        requests = requests.filter((r) => r.id !== id);
        if (action === "decline")
          return Response.json({ ...found, status: "declined" });
        return Response.json({
          id: "7a6b5c4d-3e2f-4a1b-9c8d-7e6f5a4b3c2d",
          doctor_id: "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
          granted_at: "2026-12-06T10:00:00+05:30",
          expires_at: "2027-01-05T10:00:00+05:30",
        });
      }
      return new Response(null, { status: 404 });
    }
    if (request.method === "GET" && pathname === "/me")
      return Response.json(me);
    if (request.method === "POST" && pathname === "/onboarding") {
      const body = (await request.json()) as { role: string };
      onboardings.push(body);
      if (me.onboarded) return new Response(null, { status: 409 });
      me = body.role === "doctor" ? DOCTOR : PATIENT;
      return Response.json(me, { status: 201 });
    }
    if (request.method === "GET" && pathname === "/consents/current")
      return Response.json(consent);
    if (request.method === "POST" && pathname === "/consents") {
      const body = await request.json();
      consents.push(body);
      if (body.terms_version !== consent.terms.version)
        return new Response(null, { status: 409 });
      consent = {
        ...consent,
        accepted_at: "2026-12-06T10:05:00+05:30",
        previously_accepted_version: null,
      };
      return Response.json(consent, { status: 201 });
    }
    return new Response(null, { status: 404 });
  };
  const api = createApiClient({
    baseUrl: "http://api.test",
    fetch,
    getAccessToken: async () => TOKEN,
  });
  return { api, onboardings, consents, calls };
}

export function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}
