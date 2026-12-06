import createClient, { type Middleware } from "openapi-fetch";
import type { components, paths } from "./schema";

/*
 * The browser's typed client for the MediSynth API. Patient data is fetched
 * from the browser straight to the API (ADR 0003): use this only from client
 * components (with TanStack Query), never from Next.js server code.
 *
 * Types come from ./schema.ts, generated from the API by scripts/api-types.sh.
 */

export type ApiClient = ReturnType<typeof createClient<paths>>;
export type Me = components["schemas"]["Me"];
export type PatientOnboarding = components["schemas"]["PatientOnboarding"];
export type DoctorOnboarding = components["schemas"]["DoctorOnboarding"];

export function createApiClient(options: {
  baseUrl: string;
  /** The signed-in user's Supabase access token, if any. */
  getAccessToken: () => Promise<string | undefined>;
  fetch?: (request: Request) => Promise<Response>;
}): ApiClient {
  const client = createClient<paths>({
    baseUrl: options.baseUrl,
    fetch: options.fetch,
  });
  const bearer: Middleware = {
    async onRequest({ request }) {
      const token = await options.getAccessToken();
      if (token) request.headers.set("Authorization", `Bearer ${token}`);
      return request;
    },
  };
  client.use(bearer);
  return client;
}

/** Thrown for a non-2xx API response; `status` is the HTTP status. */
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`API request failed with ${status}`);
  }
}

export async function fetchMe(api: ApiClient): Promise<Me> {
  const { data, response } = await api.GET("/me");
  if (!data) throw new ApiError(response.status);
  return data;
}

/**
 * Become a Patient or a Doctor (`POST /onboarding`); returns the onboarded
 * user. 409 if already set up.
 */
export async function onboard(
  api: ApiClient,
  body: PatientOnboarding | DoctorOnboarding,
): Promise<Me> {
  const { data, response } = await api.POST("/onboarding", { body });
  if (!data) throw new ApiError(response.status);
  return data;
}

export type Language = components["schemas"]["Settings"]["preferred_language"];

/** Change the Patient's preferred language (`PATCH /me`); returns the updated user. */
export async function changeLanguage(
  api: ApiClient,
  language: Language,
): Promise<Me> {
  const { data, response } = await api.PATCH("/me", {
    body: { preferred_language: language },
  });
  if (!data) throw new ApiError(response.status);
  return data;
}

/**
 * Permanently delete the Patient's account (`DELETE /me`). Access ends at
 * once; the API deletes everything but the Access log in the background.
 */
export async function deleteAccount(api: ApiClient): Promise<void> {
  const { response } = await api.DELETE("/me");
  if (!response.ok) throw new ApiError(response.status);
}

export type ProcessingConsent = components["schemas"]["ProcessingConsent"];

/** The current terms version and whether the user has accepted it. */
export async function fetchConsent(api: ApiClient): Promise<ProcessingConsent> {
  const { data, response } = await api.GET("/consents/current");
  if (!data) throw new ApiError(response.status);
  return data;
}

/** Accept a terms version (`POST /consents`). 409 if it is no longer current. */
export async function acceptTerms(
  api: ApiClient,
  termsVersion: string,
): Promise<ProcessingConsent> {
  const { data, response } = await api.POST("/consents", {
    body: { terms_version: termsVersion },
  });
  if (!data) throw new ApiError(response.status);
  return data;
}

export type PendingAccessRequest =
  components["schemas"]["PendingAccessRequest"];
export type AccessRequest = components["schemas"]["AccessRequestOut"];
export type AccessGrant = components["schemas"]["AccessGrantOut"];
export type GrantDuration = NonNullable<
  components["schemas"]["Approval"]["duration"]
>;
export type GrantedPatient = components["schemas"]["GrantedPatientOut"];
export type PatientGrant = components["schemas"]["PatientGrantOut"];

/** Every problem+json `type` the API sends is `${PROBLEM_BASE}/<kind>`. */
export const PROBLEM_BASE = "https://medisynth.app/problems";

/**
 * A non-2xx API answer with its problem+json `type` (e.g.
 * `${PROBLEM_BASE}/request-pending`), when it has one.
 */
export class ApiProblem extends ApiError {
  constructor(
    status: number,
    readonly type: string | undefined,
  ) {
    super(status);
  }
}

function problemType(error: unknown): string | undefined {
  if (error && typeof error === "object" && "type" in error) {
    const { type } = error as { type: unknown };
    if (typeof type === "string") return type;
  }
  return undefined;
}

/** A Doctor asks the Patient with this Medical ID for access. */
export async function requestAccess(
  api: ApiClient,
  medicalId: string,
): Promise<AccessRequest> {
  const { data, error, response } = await api.POST("/access-requests", {
    body: { medical_id: medicalId },
  });
  if (!data) throw new ApiProblem(response.status, problemType(error));
  return data;
}

/** The Patient's pending Access requests, newest first. */
export async function fetchAccessRequests(
  api: ApiClient,
): Promise<PendingAccessRequest[]> {
  const { data, response } = await api.GET("/access-requests");
  if (!data) throw new ApiError(response.status);
  return data;
}

/** Approve a pending request for `duration`, creating an Access grant. */
export async function approveAccessRequest(
  api: ApiClient,
  requestId: string,
  duration: GrantDuration,
): Promise<AccessGrant> {
  const { data, response } = await api.POST(
    "/access-requests/{request_id}/approve",
    { params: { path: { request_id: requestId } }, body: { duration } },
  );
  if (!data) throw new ApiError(response.status);
  return data;
}

/** Decline a pending request. */
export async function declineAccessRequest(
  api: ApiClient,
  requestId: string,
): Promise<AccessRequest> {
  const { data, response } = await api.POST(
    "/access-requests/{request_id}/decline",
    { params: { path: { request_id: requestId } } },
  );
  if (!data) throw new ApiError(response.status);
  return data;
}

/** The Patient's active Access grants, soonest expiry first. */
export async function fetchGrants(api: ApiClient): Promise<PatientGrant[]> {
  const { data, response } = await api.GET("/grants");
  if (!data) throw new ApiError(response.status);
  return data;
}

/** Revoke an Access grant: the Doctor loses access on their next request. */
export async function revokeGrant(
  api: ApiClient,
  grantId: string,
): Promise<void> {
  const { response } = await api.DELETE("/grants/{grant_id}", {
    params: { path: { grant_id: grantId } },
  });
  if (!response.ok) throw new ApiError(response.status);
}

/** The Patients who granted the Doctor access that is still active. */
export async function fetchMyPatients(
  api: ApiClient,
): Promise<GrantedPatient[]> {
  const { data, response } = await api.GET("/doctor/patients");
  if (!data) throw new ApiError(response.status);
  return data;
}

export type DoctorInvite = components["schemas"]["InviteOut"];

/** Invite a Doctor by email (`POST /invites`); the API emails them a link. */
export async function inviteDoctor(
  api: ApiClient,
  email: string,
  duration: GrantDuration,
): Promise<DoctorInvite> {
  const { data, error, response } = await api.POST("/invites", {
    body: { email, duration },
  });
  if (!data) throw new ApiProblem(response.status, problemType(error));
  return data;
}

/** The Patient's invites that can still be accepted, newest first. */
export async function fetchInvites(api: ApiClient): Promise<DoctorInvite[]> {
  const { data, response } = await api.GET("/invites");
  if (!data) throw new ApiError(response.status);
  return data;
}

/** Withdraw an open invite; its link stops working. */
export async function revokeInvite(
  api: ApiClient,
  inviteId: string,
): Promise<void> {
  const { response } = await api.DELETE("/invites/{invite_id}", {
    params: { path: { invite_id: inviteId } },
  });
  if (!response.ok) throw new ApiError(response.status);
}

/**
 * A Doctor accepts the invite with this token: returns the Patient they can
 * now see. `ApiProblem` types: invite-expired, -revoked, -accepted,
 * -wrong-email, -not-found.
 */
export async function acceptInvite(
  api: ApiClient,
  token: string,
): Promise<GrantedPatient> {
  const { data, error, response } = await api.POST("/invites/{token}/accept", {
    params: { path: { token } },
  });
  if (!data) throw new ApiProblem(response.status, problemType(error));
  return data;
}

export type EmergencyCard = components["schemas"]["EmergencyCardView"];
export type EmergencyCardFields = components["schemas"]["EmergencyCardFields"];
export type EmergencyCardFieldName = EmergencyCard["missing"][number];

/** 409 from saving or activating: these required fields are still unanswered. */
export class CardIncompleteError extends ApiError {
  constructor(readonly missing: EmergencyCardFieldName[]) {
    super(409);
  }
}

async function cardOrThrow(result: {
  data?: EmergencyCard;
  error?: unknown;
  response: Response;
}): Promise<EmergencyCard> {
  if (result.data) return result.data;
  const missing = (result.error as { missing?: EmergencyCardFieldName[] })
    ?.missing;
  if (result.response.status === 409 && missing)
    throw new CardIncompleteError(missing);
  throw new ApiError(result.response.status);
}

/** The Patient's Emergency card (an empty, inactive one before the first save). */
export async function fetchEmergencyCard(
  api: ApiClient,
): Promise<EmergencyCard> {
  return cardOrThrow(await api.GET("/emergency-card"));
}

/** Save every field of the card (`PUT /emergency-card`). */
export async function saveEmergencyCard(
  api: ApiClient,
  fields: EmergencyCardFields,
): Promise<EmergencyCard> {
  return cardOrThrow(await api.PUT("/emergency-card", { body: fields }));
}

/** Activate the card; `CardIncompleteError` until every required field is answered. */
export async function activateEmergencyCard(
  api: ApiClient,
): Promise<EmergencyCard> {
  return cardOrThrow(await api.POST("/emergency-card/activate"));
}

/**
 * A new QR token for the active card (in `qr_token`); the old QR stops
 * working. Throws `ApiError` 409 if the card isn't active.
 */
export async function regenerateEmergencyQr(
  api: ApiClient,
): Promise<EmergencyCard> {
  return cardOrThrow(await api.POST("/emergency-card/regenerate"));
}

export type PublicEmergencyCard = components["schemas"]["PublicEmergencyCard"];

/**
 * The card a QR token opens, without signing in; null if the token is wrong,
 * replaced, or its card inactive (404).
 */
export async function fetchPublicEmergencyCard(
  api: ApiClient,
  token: string,
): Promise<PublicEmergencyCard | null> {
  const { data, response } = await api.GET("/public/emergency/{token}", {
    params: { path: { token } },
  });
  if (data) return data;
  if (response.status === 404) return null;
  throw new ApiError(response.status);
}

/** A signed URL to PUT the card photo to (replacing any earlier one). */
export async function startPhotoUpload(api: ApiClient): Promise<string> {
  const { data, response } = await api.POST("/emergency-card/photo");
  if (!data) throw new ApiError(response.status);
  return data.upload_url;
}

export async function removeEmergencyPhoto(api: ApiClient): Promise<void> {
  const { response } = await api.DELETE("/emergency-card/photo");
  if (!response.ok) throw new ApiError(response.status);
}

export type Upload = components["schemas"]["UploadOut"];
export type UploadStatus = Upload["status"];
export type UploadMimeType = Upload["mime_type"];
export type SignedUpload = components["schemas"]["SignedUploadOut"];

/** The Patient's own Uploads with their status, newest first. */
export async function fetchUploads(api: ApiClient): Promise<Upload[]> {
  const { data, response } = await api.GET("/uploads");
  if (!data) throw new ApiError(response.status);
  return data;
}

/**
 * Start an Upload (`POST /uploads`): returns it with a signed URL for its
 * file. 409 if the same file (SHA-256) was uploaded before.
 */
export async function startUpload(
  api: ApiClient,
  body: { sha256: string; size_bytes: number; mime_type: UploadMimeType },
): Promise<{ upload: Upload; signed_upload: SignedUpload }> {
  const { data, response } = await api.POST("/uploads", { body });
  if (!data) throw new ApiError(response.status);
  return data;
}

/** Tell the API the file is in Storage (`POST /uploads/{id}/complete`). */
export async function completeUpload(
  api: ApiClient,
  uploadId: string,
): Promise<Upload> {
  const { data, response } = await api.POST("/uploads/{upload_id}/complete", {
    params: { path: { upload_id: uploadId } },
  });
  if (!data) throw new ApiError(response.status);
  return data;
}

/** Process a failed Upload again (`POST /uploads/{id}/retry`): it is queued. */
export async function retryUpload(
  api: ApiClient,
  uploadId: string,
): Promise<Upload> {
  const { data, response } = await api.POST("/uploads/{upload_id}/retry", {
    params: { path: { upload_id: uploadId } },
  });
  if (!data) throw new ApiError(response.status);
  return data;
}

/**
 * Permanently delete an Upload and everything read from it. The API hides
 * it at once and deletes it in the background.
 */
export async function deleteUpload(
  api: ApiClient,
  uploadId: string,
): Promise<void> {
  const { response } = await api.DELETE("/uploads/{upload_id}", {
    params: { path: { upload_id: uploadId } },
  });
  if (!response.ok) throw new ApiError(response.status);
}

export type AccessLogPage = components["schemas"]["AccessLogPage"];
export type AccessLogItem = components["schemas"]["AccessLogItem"];
export type AccessLogAction = AccessLogItem["action"];
export type AccessLogActorType = AccessLogItem["actor"]["type"];

/** One page of the Patient's own Access log, newest first (`GET /access-log`). */
export async function fetchAccessLog(
  api: ApiClient,
  cursor?: string,
): Promise<AccessLogPage> {
  const { data, response } = await api.GET("/access-log", {
    params: { query: cursor ? { cursor } : {} },
  });
  if (!data) throw new ApiError(response.status);
  return data;
}

export type TimelineData = components["schemas"]["TimelineOut"];
export type TimelineReport = components["schemas"]["ReportOut"];
export type TimelineFinding = TimelineReport["findings"][number];
export type TimelineTest = components["schemas"]["TestFindingOut"];
export type TimelineMedication = components["schemas"]["MedicationFindingOut"];
export type ReportType = TimelineReport["report_type"];
export type FileUrl = components["schemas"]["FileUrlOut"];

/** The Patient's own Timeline (`GET /timeline`, logged as a record view). */
export async function fetchTimeline(api: ApiClient): Promise<TimelineData> {
  const { data, response } = await api.GET("/timeline");
  if (!data) throw new ApiError(response.status);
  return data;
}

export type Correction = components["schemas"]["CorrectionOut"];
export type FindingField = Correction["field"];
export type FindingCorrection = components["schemas"]["FindingCorrection"];

/**
 * Correct a Finding (`PATCH /findings/{id}`, logged): one Correction per
 * field given, the printed value is kept. Returns the Finding as the
 * Timeline now shows it.
 */
export async function correctFinding(
  api: ApiClient,
  findingId: string,
  body: FindingCorrection,
): Promise<TimelineFinding> {
  const { data, response } = await api.PATCH("/findings/{finding_id}", {
    params: { path: { finding_id: findingId } },
    body,
  });
  if (!data) throw new ApiError(response.status);
  return data;
}

/** Delete a Finding from every view of the record (`DELETE /findings/{id}`, logged). */
export async function deleteFinding(
  api: ApiClient,
  findingId: string,
): Promise<void> {
  const { response } = await api.DELETE("/findings/{finding_id}", {
    params: { path: { finding_id: findingId } },
  });
  if (!response.ok) throw new ApiError(response.status);
}

/** A 5-minute signed URL for an Upload's original file (logged as a file view). */
export async function fetchFileUrl(
  api: ApiClient,
  uploadId: string,
): Promise<FileUrl> {
  const { data, response } = await api.GET("/uploads/{upload_id}/file-url", {
    params: { path: { upload_id: uploadId } },
  });
  if (!data) throw new ApiError(response.status);
  return data;
}

export type DoctorTimeline = components["schemas"]["DoctorTimelineOut"];

/**
 * A granted Patient's Timeline, read-only (logged as a record view). Throws
 * `ApiProblem` with type `.../no-active-grant` once access has ended.
 */
export async function fetchPatientTimeline(
  api: ApiClient,
  patientId: string,
): Promise<DoctorTimeline> {
  const { data, error, response } = await api.GET(
    "/doctor/patients/{patient_id}/timeline",
    { params: { path: { patient_id: patientId } } },
  );
  if (!data) throw new ApiProblem(response.status, problemType(error));
  return data;
}

/** A 5-minute URL for a granted Patient's original file (logged as a file view). */
export async function fetchPatientFileUrl(
  api: ApiClient,
  patientId: string,
  uploadId: string,
): Promise<FileUrl> {
  const { data, error, response } = await api.GET(
    "/doctor/patients/{patient_id}/uploads/{upload_id}/file-url",
    { params: { path: { patient_id: patientId, upload_id: uploadId } } },
  );
  if (!data) throw new ApiProblem(response.status, problemType(error));
  return data;
}

export type DoctorRequest = components["schemas"]["DoctorRequestOut"];

/** The Doctor's own Access requests, newest first. */
export async function fetchMyRequests(
  api: ApiClient,
): Promise<DoctorRequest[]> {
  const { data, response } = await api.GET("/doctor/requests");
  if (!data) throw new ApiError(response.status);
  return data;
}

export type ShareLink = components["schemas"]["ShareLinkOut"];
export type CreatedShareLink = components["schemas"]["CreatedShareLinkOut"];
export type ShareDuration = NonNullable<
  components["schemas"]["ShareLinkCreate"]["duration"]
>;
export type SharedRecord = components["schemas"]["SharedRecordOut"];

/** Make a Share link (logged). Its token is in this response only. */
export async function createShareLink(
  api: ApiClient,
  duration: ShareDuration,
): Promise<CreatedShareLink> {
  const { data, response } = await api.POST("/share-links", {
    body: { duration },
  });
  if (!data) throw new ApiError(response.status);
  return data;
}

/** The Patient's Share links that still work, newest first. */
export async function fetchShareLinks(api: ApiClient): Promise<ShareLink[]> {
  const { data, response } = await api.GET("/share-links");
  if (!data) throw new ApiError(response.status);
  return data;
}

/** Turn a Share link off at once (logged). */
export async function revokeShareLink(
  api: ApiClient,
  linkId: string,
): Promise<void> {
  const { response } = await api.DELETE("/share-links/{link_id}", {
    params: { path: { link_id: linkId } },
  });
  if (!response.ok) throw new ApiError(response.status);
}

/**
 * The record a Share link token opens, without signing in (each fetch is a
 * logged open); null if the link is wrong, expired or turned off (404).
 */
export async function fetchSharedRecord(
  api: ApiClient,
  token: string,
): Promise<SharedRecord | null> {
  const { data, response } = await api.GET("/public/share/{token}", {
    params: { path: { token } },
  });
  if (data) return data;
  if (response.status === 404) return null;
  throw new ApiError(response.status);
}
