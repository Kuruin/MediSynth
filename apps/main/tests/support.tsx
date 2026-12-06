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
  type PublicEmergencyCard,
  type Upload,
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

export function upload(overrides: Partial<Upload> = {}): Upload {
  return {
    id: crypto.randomUUID(),
    status: "queued",
    mime_type: "application/pdf",
    size_bytes: 1024,
    error: null,
    created_at: "2026-12-06T10:00:00+05:30",
    processed_at: null,
    ...overrides,
  };
}

type UploadRequest = { sha256: string; size_bytes: number; mime_type: string };

/**
 * The MediSynth API as the browser sees it: `GET /me`, `POST /onboarding`,
 * `GET /consents/current`, `POST /consents`, `GET /access-log` and
 * `/uploads`, answering only requests that carry the visitor's token.
 *
 * `accessLog` holds the pages `GET /access-log` serves: the first without a
 * cursor, then page `n` for the cursor `"page-n"`. `uploads` are the
 * Patient's existing Uploads, newest first; `duplicates` are SHA-256s
 * already uploaded.
 */
export function fakeApi(
  initial: Me,
  {
    consent: initialConsent = "accepted",
    card,
    publicCards = {},
    accessLog = [],
    uploads: initialUploads = [],
    duplicates = [],
  }: {
    consent?: ConsentState;
    card?: EmergencyCard;
    /** Public Emergency cards by QR token (`GET /public/emergency/{token}`). */
    publicCards?: Record<string, PublicEmergencyCard>;
    accessLog?: AccessLogItem[][];
    uploads?: Upload[];
    duplicates?: string[];
  } = {},
) {
  let me = initial;
  let consent = consentBody(initialConsent);
  const onboardings: unknown[] = [];
  const consents: unknown[] = [];
  const emergencyCard = fakeEmergencyCard(card ?? emptyCard());
  const publicCardRequests: string[] = [];
  const uploads = [...initialUploads];
  const uploadRequests: UploadRequest[] = [];
  const completed: string[] = [];
  const uploadRoutes = async (request: Request, pathname: string) => {
    if (request.method === "GET" && pathname === "/uploads")
      return Response.json(uploads);
    if (request.method === "POST" && pathname === "/uploads") {
      const body = (await request.json()) as UploadRequest;
      uploadRequests.push(body);
      if (duplicates.includes(body.sha256))
        return Response.json(
          {
            type: "https://medisynth.app/problems/duplicate-upload",
            title: "Conflict",
            status: 409,
            detail: "Already uploaded",
          },
          {
            status: 409,
            headers: { "content-type": "application/problem+json" },
          },
        );
      const created = upload({
        status: "awaiting_file",
        mime_type: body.mime_type as Upload["mime_type"],
        size_bytes: body.size_bytes,
      });
      uploads.unshift(created);
      const path = `${USER_ID}/${created.id}`;
      return Response.json(
        {
          upload: created,
          signed_upload: {
            bucket: "uploads",
            path,
            token: `signed-${created.id}`,
            signed_url: `http://storage.test/${path}?token=signed`,
          },
        },
        { status: 201 },
      );
    }
    const complete = pathname.match(/^\/uploads\/([^/]+)\/complete$/);
    if (request.method === "POST" && complete) {
      const found = uploads.find((u) => u.id === complete[1]);
      if (!found) return new Response(null, { status: 404 });
      completed.push(found.id);
      found.status = "queued";
      return Response.json(found);
    }
    return null;
  };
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
    if (request.method === "GET" && pathname.startsWith("/public/emergency/")) {
      const token = decodeURIComponent(pathname.split("/").pop()!);
      publicCardRequests.push(token);
      const found = publicCards[token];
      return found
        ? Response.json(found)
        : Response.json(
            { type: "https://medisynth.app/problems/emergency-card-not-found" },
            { status: 404 },
          );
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
    if (pathname.startsWith("/uploads")) {
      const answered = await uploadRoutes(request, pathname);
      if (answered) return answered;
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
    uploads,
    uploadRequests,
    completed,
    cardSaves: emergencyCard.saves,
    cardLog: emergencyCard.log,
    publicCardRequests,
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
    has_qr: false,
    qr_token: null,
  };
}

export const PHOTO_UPLOAD_URL =
  "http://storage.test/storage/v1/object/upload/sign/emergency-photos/me/photo?token=t";

/** The `/emergency-card` endpoints, with the API's rule for `missing`. */
function fakeEmergencyCard(initial: EmergencyCard) {
  let card = initial;
  const saves: EmergencyCardFields[] = [];
  const log: string[] = [];
  let tokens = 0;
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
      const issued = card.has_qr ? null : `qr-token-${++tokens}`;
      card = { ...card, active: true, has_qr: true };
      return Response.json({ ...card, qr_token: issued });
    }
    if (route === "POST /emergency-card/regenerate") {
      log.push("regenerate");
      if (!card.active)
        return Response.json(
          { type: "https://medisynth.app/problems/emergency-card-inactive" },
          { status: 409 },
        );
      card = { ...card, has_qr: true };
      return Response.json({ ...card, qr_token: `qr-token-${++tokens}` });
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
