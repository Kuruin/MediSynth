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
  type EmergencyCard,
  type EmergencyCardFieldName,
  type EmergencyCardFields,
  type Me,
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

/**
 * The MediSynth API as the browser sees it: `GET /me`, `POST /onboarding`,
 * `GET /consents/current`, `POST /consents` and `GET /access-log`, answering
 * only requests that carry the visitor's token.
 *
 * `accessLog` holds the pages `GET /access-log` serves: the first without a
 * cursor, then page `n` for the cursor `"page-n"`.
 */
export function fakeApi(
  initial: Me,
  {
    consent: initialConsent = "accepted",
    card,
    accessLog = [],
  }: {
    consent?: ConsentState;
    card?: EmergencyCard;
    accessLog?: AccessLogItem[][];
  } = {},
) {
  let me = initial;
  let consent = consentBody(initialConsent);
  const onboardings: unknown[] = [];
  const consents: unknown[] = [];
  const emergencyCard = fakeEmergencyCard(card ?? emptyCard());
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
    if (request.method === "GET" && pathname === "/me")
      return Response.json(me);
    if (request.method === "POST" && pathname === "/onboarding") {
      const body = (await request.json()) as { role: string };
      onboardings.push(body);
      if (me.onboarded) return new Response(null, { status: 409 });
      me = body.role === "doctor" ? DOCTOR : PATIENT;
      return Response.json(me, { status: 201 });
    }
    const cardResponse = await emergencyCard.handle(request, pathname);
    if (cardResponse) return cardResponse;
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
  return {
    api,
    onboardings,
    consents,
    cardSaves: emergencyCard.saves,
    cardLog: emergencyCard.log,
  };
}

const REQUIRED: EmergencyCardFieldName[] = [
  "allergies",
  "blood_thinners",
  "critical_conditions",
  "emergency_contacts",
];

const unanswered = (visible = true) => ({ state: null, value: null, visible });

export function emptyFields(): EmergencyCardFields {
  return {
    photo_visible: false,
    allergies: unanswered(),
    blood_thinners: unanswered(),
    critical_conditions: unanswered(),
    medications: unanswered(),
    implanted_devices: unanswered(),
    blood_group: unanswered(),
    emergency_contacts: unanswered(),
    languages: unanswered(),
  };
}

export function emptyCard(): EmergencyCard {
  return {
    active: false,
    updated_at: null,
    identity: { full_name: "Asha Patil", age: 42, sex: "female" },
    has_photo: false,
    photo_url: null,
    fields: emptyFields(),
    missing: [...REQUIRED],
  };
}

export const PHOTO_UPLOAD_URL =
  "http://storage.test/storage/v1/object/upload/sign/emergency-photos/me/photo?token=t";

/** The `/emergency-card` endpoints, with the API's rule for `missing`. */
function fakeEmergencyCard(initial: EmergencyCard) {
  let card = initial;
  const saves: EmergencyCardFields[] = [];
  const log: string[] = [];
  const missingOf = (fields: EmergencyCardFields) =>
    REQUIRED.filter((name) => fields[name].state == null);
  const handle = async (
    request: Request,
    pathname: string,
  ): Promise<Response | undefined> => {
    const route = `${request.method} ${pathname}`;
    if (route === "GET /emergency-card") return Response.json(card);
    if (route === "PUT /emergency-card") {
      const fields = (await request.json()) as EmergencyCardFields;
      saves.push(fields);
      log.push("save");
      card = {
        ...card,
        fields,
        missing: missingOf(fields),
        updated_at: "2026-12-06T12:00:00+05:30",
      };
      return Response.json(card);
    }
    if (route === "POST /emergency-card/activate") {
      log.push("activate");
      const missing = missingOf(card.fields);
      if (missing.length > 0)
        return Response.json(
          {
            type: "https://medisynth.app/problems/emergency-card-incomplete",
            missing,
          },
          {
            status: 409,
            headers: { "content-type": "application/problem+json" },
          },
        );
      card = { ...card, active: true };
      return Response.json(card);
    }
    if (route === "POST /emergency-card/photo") {
      log.push("photo");
      card = {
        ...card,
        has_photo: true,
        photo_url: "http://storage.test/photo",
      };
      return Response.json({ upload_url: PHOTO_UPLOAD_URL });
    }
    return undefined;
  };
  return { handle, saves, log };
}

export function renderWithQuery(ui: ReactNode) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>,
  );
}
