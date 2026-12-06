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
  type DoctorInvite,
  type DoctorRequest,
  type DoctorTimeline,
  type EmergencyCard,
  type EmergencyCardFieldName,
  type EmergencyCardFields,
  type GrantedPatient,
  type Me,
  type PatientGrant,
  type PendingAccessRequest,
  type ProcessingConsent,
  type PublicEmergencyCard,
  type FindingField,
  type SharedRecord,
  type ShareLink,
  type TimelineData,
  type TimelineFinding,
  type TimelineMedication,
  type TimelineReport,
  type TimelineTest,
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

export const ACTIVE_GRANT: PatientGrant = {
  id: "3e4f5a6b-7c8d-4e9f-8a0b-1c2d3e4f5a6b",
  doctor_id: "1d2c3b4a-5e6f-4a7b-8c9d-0e1f2a3b4c5d",
  granted_at: "2026-12-06T09:00:00+05:30",
  expires_at: "2027-01-05T09:00:00+05:30",
  source: "request",
  doctor: DOCTOR.doctor!,
};

/** What the fake API answers on the Access request and grant endpoints. */
export type AccessOptions = {
  requests?: PendingAccessRequest[];
  /** The Patient's active grants (`GET /grants`); `DELETE /grants/{id}` removes one. */
  grants?: PatientGrant[];
  patients?: GrantedPatient[];
  /** problem+json `type` (and status) to answer `POST /access-requests` with. */
  requestProblem?: { status: number; type: string };
  /** The Doctor's own requests (`GET /doctor/requests`). */
  myRequests?: DoctorRequest[];
};

export const OPEN_INVITE: DoctorInvite = {
  id: "3e4f5a6b-7c8d-4e9f-a0b1-c2d3e4f5a6b7",
  email: "meera.joshi@clinic.example",
  duration: "30d",
  created_at: "2026-12-06T09:00:00+05:30",
  expires_at: "2026-12-13T09:00:00+05:30",
};

/** What the fake API answers on the invite endpoints. */
export type InviteOptions = {
  /** The Patient's open invites (`GET /invites`). */
  open?: DoctorInvite[];
  /** problem+json `type` (and status) to answer `POST /invites/{token}/accept` with. */
  acceptProblem?: { status: number; type: string };
};

export const SHARE_LINK: ShareLink = {
  id: "8b9c0d1e-2f3a-4b5c-8d6e-7f8a9b0c1d2e",
  created_at: "2026-12-06T09:00:00+05:30",
  expires_at: "2026-12-07T09:00:00+05:30",
};

/** What the fake API answers on the Share link endpoints. */
export type ShareLinkOptions = {
  /** The Patient's working links (`GET /share-links`). */
  links?: ShareLink[];
  /** Public records by token (`GET /public/share/{token}`); others 404. */
  records?: Record<string, SharedRecord>;
};

const SHARE_HOURS: Record<string, number> = { "1h": 1, "24h": 24, "7d": 168 };

function problem({ status, type }: { status: number; type: string }) {
  return Response.json(
    { type, status },
    { status, headers: { "content-type": "application/problem+json" } },
  );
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

export function testFinding(
  overrides: Partial<TimelineTest> = {},
): TimelineTest {
  return {
    kind: "test",
    id: crypto.randomUUID(),
    test_as_printed: "Haemoglobin",
    value_as_printed: "13.5",
    unit: "g/dL",
    range_as_printed: "12.0-15.5",
    flagged_on_report: false,
    abnormal_vs_range: false,
    abnormal: false,
    corrections: [],
    ...overrides,
  };
}

export function medicationFinding(
  overrides: Partial<TimelineMedication> = {},
): TimelineMedication {
  return {
    kind: "medication",
    id: crypto.randomUUID(),
    name_as_printed: "Tab. Metformin 500 mg",
    dose: "500 mg",
    frequency: "1-0-1",
    duration: "30 days",
    instructions: null,
    corrections: [],
    ...overrides,
  };
}

export function report(
  overrides: Partial<TimelineReport> = {},
): TimelineReport {
  return {
    id: crypto.randomUUID(),
    upload_id: crypto.randomUUID(),
    upload_mime_type: "application/pdf",
    report_type: "lab_report",
    report_date: "2026-02-10",
    pages: [1],
    findings: [],
    ...overrides,
  };
}

type UploadRequest = { sha256: string; size_bytes: number; mime_type: string };

/**
 * The MediSynth API as the browser sees it: `GET /me`, `POST /onboarding`,
 * `GET /consents/current`, `POST /consents`, `GET /access-log`, `/uploads`
 * and the Access request and grant endpoints, answering only requests that carry the
 * visitor's token.
 *
 * `accessLog` holds the pages `GET /access-log` serves: the first without a
 * cursor, then page `n` for the cursor `"page-n"`. `uploads` are the
 * Patient's existing Uploads, newest first; `duplicates` are SHA-256s
 * already uploaded. `retried` records the Uploads retried; `retryFails`
 * makes every retry fail. `deleted` records the Uploads deleted
 * (`DELETE /uploads/{id}` removes them from the list); `deleteFails` makes
 * every delete fail. `timeline` is what `GET /timeline` answers;
 * `fileUrlRequests` records the Uploads whose file URL was asked for;
 * `PATCH`/`DELETE /findings/{id}` change the served Timeline and are
 * recorded in `findingCalls`.
 * `meChanges` records `PATCH /me` bodies; `accountDeletions` counts accepted
 * `DELETE /me` calls (`deleteAccountFails` makes them fail).
 * `access` sets the Access request answers; `calls`
 * records each Access request call (method, path, body).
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
    retryFails = false,
    deleteFails = false,
    deleteAccountFails = false,
    timeline = { reports: [] },
    doctorRecords = {},
    access = {},
    invites = {},
    shareLinks = {},
  }: {
    consent?: ConsentState;
    card?: EmergencyCard;
    /** Public Emergency cards by QR token (`GET /public/emergency/{token}`). */
    publicCards?: Record<string, PublicEmergencyCard>;
    accessLog?: AccessLogItem[][];
    uploads?: Upload[];
    duplicates?: string[];
    retryFails?: boolean;
    deleteFails?: boolean;
    /** Makes `DELETE /me` fail. */
    deleteAccountFails?: boolean;
    timeline?: TimelineData;
    /** Granted Patients' records by Patient id (`GET /doctor/patients/{id}/timeline`);
     * any other id answers 403 `no-active-grant`. */
    doctorRecords?: Record<string, DoctorTimeline>;
    access?: AccessOptions;
    invites?: InviteOptions;
    shareLinks?: ShareLinkOptions;
  } = {},
) {
  let links = shareLinks.links ?? [];
  let issuedShareTokens = 0;
  const sharedRecordRequests: string[] = [];
  let me = initial;
  let consent = consentBody(initialConsent);
  let requests = access.requests ?? [];
  let grants = access.grants ?? [];
  let openInvites = invites.open ?? [];
  const onboardings: unknown[] = [];
  const consents: unknown[] = [];
  const calls: { method: string; path: string; body: unknown }[] = [];
  const emergencyCard = fakeEmergencyCard(card ?? emptyCard());
  const publicCardRequests: string[] = [];
  const uploads = [...initialUploads];
  const uploadRequests: UploadRequest[] = [];
  const completed: string[] = [];
  const retried: string[] = [];
  const deleted: string[] = [];
  const fileUrlRequests: string[] = [];
  let ownTimeline = timeline;
  const findingCalls: { method: string; id: string; body: unknown }[] = [];
  const findingRoutes = async (request: Request, pathname: string) => {
    const id = pathname.match(/^\/findings\/([^/]+)$/)?.[1];
    if (!id) return null;
    const found = ownTimeline.reports
      .flatMap((r) => r.findings)
      .find((f) => f.id === id);
    if (request.method === "DELETE") {
      findingCalls.push({ method: "DELETE", id, body: null });
      if (!found) return new Response(null, { status: 404 });
      ownTimeline = {
        reports: ownTimeline.reports.map((r) => ({
          ...r,
          findings: r.findings.filter((f) => f.id !== id),
        })),
      };
      return new Response(null, { status: 204 });
    }
    if (request.method !== "PATCH") return null;
    const body = (await request.json()) as Record<string, string>;
    findingCalls.push({ method: "PATCH", id, body });
    if (!found) return new Response(null, { status: 404 });
    const fields = Object.keys(body);
    const corrected = {
      ...found,
      corrections: [
        ...found.corrections.filter((c) => !fields.includes(c.field)),
        ...fields.map((field) => ({
          field: field as FindingField,
          original_value: (found as unknown as Record<string, string | null>)[
            field
          ]!,
          corrected_value: body[field]!,
          corrected_at: "2026-12-06T10:10:00+05:30",
        })),
      ],
    } as TimelineFinding;
    ownTimeline = {
      reports: ownTimeline.reports.map((r) => ({
        ...r,
        findings: r.findings.map((f) => (f.id === id ? corrected : f)),
      })),
    };
    return Response.json(corrected);
  };
  const doctorFileUrlRequests: string[] = [];
  const meChanges: unknown[] = [];
  let accountDeletions = 0;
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
    const fileUrl = pathname.match(/^\/uploads\/([^/]+)\/file-url$/);
    if (request.method === "GET" && fileUrl) {
      fileUrlRequests.push(fileUrl[1]!);
      const found = ownTimeline.reports.find((r) => r.upload_id === fileUrl[1]);
      if (!found) return new Response(null, { status: 404 });
      return Response.json({
        url: `http://storage.test/signed/${found.upload_id}`,
        mime_type: found.upload_mime_type,
        expires_in: 300,
      });
    }
    const retry = pathname.match(/^\/uploads\/([^/]+)\/retry$/);
    if (request.method === "POST" && retry) {
      if (retryFails) return new Response(null, { status: 503 });
      const found = uploads.find((u) => u.id === retry[1]);
      if (!found) return new Response(null, { status: 404 });
      if (found.status !== "failed") return new Response(null, { status: 409 });
      retried.push(found.id);
      found.status = "queued";
      found.error = null;
      return Response.json(found);
    }
    const one = pathname.match(/^\/uploads\/([^/]+)$/);
    if (request.method === "DELETE" && one) {
      if (deleteFails) return new Response(null, { status: 503 });
      const at = uploads.findIndex((u) => u.id === one[1]);
      if (at < 0) return new Response(null, { status: 404 });
      deleted.push(...uploads.splice(at, 1).map((u) => u.id));
      return new Response(null, { status: 202 });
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
    if (pathname.startsWith("/share-links")) {
      const text = await request.text();
      const body: unknown = text ? JSON.parse(text) : undefined;
      calls.push({ method: request.method, path: pathname, body });
      if (me.role !== "patient") return new Response(null, { status: 403 });
      if (request.method === "GET" && pathname === "/share-links")
        return Response.json(links);
      if (request.method === "POST" && pathname === "/share-links") {
        const duration = (body as { duration?: string }).duration ?? "24h";
        const now = Date.now();
        const created = {
          id: crypto.randomUUID(),
          created_at: new Date(now).toISOString(),
          expires_at: new Date(
            now + SHARE_HOURS[duration]! * 3_600_000,
          ).toISOString(),
        };
        links = [created, ...links];
        issuedShareTokens += 1;
        return Response.json(
          { ...created, token: `share-token-${issuedShareTokens}` },
          { status: 201 },
        );
      }
      const revoke = /^\/share-links\/([^/]+)$/.exec(pathname);
      if (request.method === "DELETE" && revoke) {
        if (!links.some((l) => l.id === revoke[1]))
          return new Response(null, { status: 404 });
        links = links.filter((l) => l.id !== revoke[1]);
        return new Response(null, { status: 204 });
      }
      return new Response(null, { status: 404 });
    }
    if (request.method === "GET" && pathname.startsWith("/public/share/")) {
      const token = decodeURIComponent(pathname.split("/").pop()!);
      sharedRecordRequests.push(token);
      const found = shareLinks.records?.[token];
      return found
        ? Response.json(found)
        : problem({
            status: 404,
            type: "https://medisynth.app/problems/share-link-not-found",
          });
    }
    if (pathname.startsWith("/invites")) {
      const text = await request.text();
      const body: unknown = text ? JSON.parse(text) : undefined;
      calls.push({ method: request.method, path: pathname, body });
      if (request.method === "GET" && pathname === "/invites")
        return Response.json(openInvites);
      if (request.method === "POST" && pathname === "/invites") {
        const { email, duration } = body as Partial<DoctorInvite>;
        const created: DoctorInvite = {
          ...OPEN_INVITE,
          id: crypto.randomUUID(),
          email: email ?? "",
          duration: duration ?? "30d",
        };
        openInvites = [created, ...openInvites];
        return Response.json(created, { status: 201 });
      }
      const revoke = /^\/invites\/([^/]+)$/.exec(pathname);
      if (request.method === "DELETE" && revoke) {
        if (!openInvites.some((i) => i.id === revoke[1]))
          return new Response(null, { status: 404 });
        openInvites = openInvites.filter((i) => i.id !== revoke[1]);
        return new Response(null, { status: 204 });
      }
      if (
        request.method === "POST" &&
        /^\/invites\/[^/]+\/accept$/.test(pathname)
      ) {
        if (me.role !== "doctor") return new Response(null, { status: 403 });
        if (invites.acceptProblem) return problem(invites.acceptProblem);
        return Response.json(GRANTED_PATIENT);
      }
      return new Response(null, { status: 404 });
    }
    const record =
      /^\/doctor\/patients\/([^/]+)\/(timeline|uploads\/([^/]+)\/file-url)$/.exec(
        pathname,
      );
    if (request.method === "GET" && record) {
      if (me.role !== "doctor") return new Response(null, { status: 403 });
      const [, patientId, , uploadId] = record;
      const granted = doctorRecords[patientId!];
      if (!granted)
        return problem({
          status: 403,
          type: "https://medisynth.app/problems/no-active-grant",
        });
      if (!uploadId) return Response.json(granted);
      doctorFileUrlRequests.push(`${patientId}/${uploadId}`);
      const found = granted.reports.find((r) => r.upload_id === uploadId);
      if (!found) return new Response(null, { status: 404 });
      return Response.json({
        url: `http://storage.test/doctor-signed/${uploadId}`,
        mime_type: found.upload_mime_type,
        expires_in: 300,
      });
    }
    if (request.method === "GET" && pathname === "/doctor/requests") {
      if (me.role !== "doctor") return new Response(null, { status: 403 });
      return Response.json(access.myRequests ?? []);
    }
    if (
      pathname.startsWith("/access-requests") ||
      pathname.startsWith("/grants") ||
      pathname === "/doctor/patients"
    ) {
      const text = await request.text();
      const body: unknown = text ? JSON.parse(text) : undefined;
      calls.push({ method: request.method, path: pathname, body });
      if (request.method === "GET" && pathname === "/doctor/patients")
        return Response.json(access.patients ?? []);
      if (request.method === "GET" && pathname === "/access-requests")
        return Response.json(requests);
      if (request.method === "GET" && pathname === "/grants")
        return Response.json(grants);
      const revoked = /^\/grants\/([^/]+)$/.exec(pathname);
      if (request.method === "DELETE" && revoked) {
        if (!grants.some((g) => g.id === revoked[1]))
          return new Response(null, { status: 404 });
        grants = grants.filter((g) => g.id !== revoked[1]);
        return new Response(null, { status: 204 });
      }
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
    const findingResponse = await findingRoutes(request, pathname);
    if (findingResponse) return findingResponse;
    if (request.method === "PATCH" && pathname === "/me") {
      const body = (await request.json()) as {
        preferred_language: NonNullable<Me["patient"]>["preferred_language"];
      };
      meChanges.push(body);
      if (!me.patient) return new Response(null, { status: 403 });
      me = { ...me, patient: { ...me.patient, ...body } };
      return Response.json(me);
    }
    if (request.method === "DELETE" && pathname === "/me") {
      if (me.role !== "patient") return new Response(null, { status: 403 });
      if (deleteAccountFails) return new Response(null, { status: 503 });
      accountDeletions += 1;
      return new Response(null, { status: 202 });
    }
    if (request.method === "GET" && pathname === "/timeline") {
      if (me.role !== "patient") return new Response(null, { status: 403 });
      return Response.json(ownTimeline);
    }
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
    retried,
    deleted,
    fileUrlRequests,
    findingCalls,
    doctorFileUrlRequests,
    cardSaves: emergencyCard.saves,
    cardLog: emergencyCard.log,
    publicCardRequests,
    sharedRecordRequests,
    calls,
    /** Bodies sent to `PATCH /me`. */
    meChanges,
    /** How many times `DELETE /me` was accepted. */
    get accountDeletions() {
      return accountDeletions;
    },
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
