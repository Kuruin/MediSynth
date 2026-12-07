"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { AppPage } from "@/components/patient/app-shell";
import { Button as UiButton } from "@/components/ui/button";
import { IconCamera, IconCheckCircle } from "@/components/ui/icons";
import { InlineError, Loading, Skeleton } from "@/components/ui/states";
import {
  asMedicalId,
  browserCamera,
  type Camera,
} from "@/components/doctor/qr-camera";
import {
  ApiProblem,
  PROBLEM_BASE,
  type ApiClient,
  type DoctorRequest,
  fetchMyRequests,
  requestAccess,
} from "@/lib/api/client";
import { formatDate } from "@/lib/dates";
import { Morph } from "@/components/ui/morph";

const MESSAGES: Record<string, string> = {
  [`${PROBLEM_BASE}/patient-not-found`]:
    "No Patient has this Medical ID. Check it with the Patient.",
  [`${PROBLEM_BASE}/request-pending`]:
    "You already asked this Patient. They haven't decided yet.",
  [`${PROBLEM_BASE}/already-granted`]:
    "This Patient has already granted you access.",
  [`${PROBLEM_BASE}/recently-declined`]:
    "This Patient declined your request. You can ask again after 24 hours.",
};

const noChanges = () => () => {};

function errorMessage(error: unknown): string {
  if (error instanceof ApiProblem && error.type && MESSAGES[error.type]) {
    return MESSAGES[error.type]!;
  }
  return "We couldn't send the request. Try again in a moment.";
}

/**
 * A Doctor asks a Patient for access: type the Medical ID, or scan the
 * Patient's QR code with the phone's camera.
 */
export function RequestAccessScreen({
  auth,
  api,
  camera = browserCamera,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
  camera?: Camera;
}) {
  const { session, me } = useRoleGuard(auth, api, "doctor");
  const [medicalId, setMedicalId] = useState("");
  const [scanning, setScanning] = useState(false);
  // Known only in the browser: false while prerendering, so hydration matches.
  const canScan = useSyncExternalStore(
    noChanges,
    () => camera.supported(),
    () => false,
  );
  const [invalid, setInvalid] = useState(false);
  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: (id: string) => requestAccess(api, id),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ["doctor-requests"] }),
  });

  const title = "Request access";
  if (!session || me.data?.role !== "doctor") {
    return (
      <AppPage title={title}>
        <Loading label="Loading">
          <Skeleton className="h-48 rounded-tile" />
        </Loading>
      </AppPage>
    );
  }

  if (send.isSuccess) {
    return (
      <AppPage title={title}>
        <div role="status" className="flex flex-col items-start gap-4 rounded-tile bg-success-bg p-5 sm:p-6">
          <p className="flex items-center gap-2 text-heading text-success">
            <IconCheckCircle size={24} />
            Waiting for the Patient
          </p>
          <p className="max-w-reading text-ink">
            Request sent to {send.variables}. The Patient sees your name and
            registration and decides whether to grant access. It expires in 7
            days if they don’t answer.
          </p>
          <UiButton onClick={() => reset()}>Ask another Patient</UiButton>
        </div>
      </AppPage>
    );
  }

  function reset() {
    send.reset();
    setMedicalId("");
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const id = asMedicalId(medicalId);
    setInvalid(id === null);
    if (id) send.mutate(id);
  }

  const errorText = invalid
    ? "A Medical ID looks like MS-7K3Q-92XD."
    : send.isError
      ? errorMessage(send.error)
      : null;

  return (
    <AppPage
      title={title}
      description="Ask the Patient for their Medical ID, or scan the QR code on their phone. They choose whether to let you see their records."
    >
      <form
        onSubmit={submit}
        noValidate
        className="flex max-w-lg flex-col gap-6 rounded-tile border border-border p-5 sm:p-6"
      >
        {scanning && (
          <Scanner
            camera={camera}
            onCode={(id) => {
              setMedicalId(id);
              setInvalid(false);
              setScanning(false);
            }}
            onCancel={() => setScanning(false)}
          />
        )}
        <div className="flex flex-col gap-2">
          <label htmlFor="medical-id" className="text-label text-ink">
            Medical ID
          </label>
          <input
            id="medical-id"
            className="min-h-10 w-full rounded-control border border-border-input bg-canvas pointer-coarse:min-h-11 px-4 text-base tracking-wide text-ink uppercase tabular-nums placeholder:text-muted hover:border-ink focus-visible:border-ink aria-invalid:border-danger"
            value={medicalId}
            onChange={(e) => setMedicalId(e.target.value)}
            placeholder="MS-XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
            aria-invalid={errorText ? true : undefined}
            aria-describedby={errorText ? "medical-id-error" : "medical-id-help"}
          />
          {errorText ? (
            <InlineError id="medical-id-error">{errorText}</InlineError>
          ) : (
            <p id="medical-id-help" className="text-label font-normal text-muted">
              It’s on the Patient’s Medical ID screen, like MS-7K3Q-92XD.
            </p>
          )}
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <UiButton type="submit" size="lg" loading={send.isPending}>
            <Morph>{send.isPending ? "Sending…" : "Send request"}</Morph>
          </UiButton>
          {canScan && !scanning && (
            <UiButton variant="secondary" size="lg" onClick={() => setScanning(true)}>
              <IconCamera size={20} />
              Scan QR code
            </UiButton>
          )}
        </div>
      </form>
      <MyRequests api={api} userId={session.user.id} />
    </AppPage>
  );
}

const REQUEST_STATUS: Record<DoctorRequest["status"], string> = {
  pending: "Waiting for the Patient",
  approved: "Approved",
  declined: "Declined",
  expired: "Expired (no answer in 7 days)",
  cancelled: "Cancelled",
};

/** The Doctor's earlier requests and what became of each. */
function MyRequests({ api, userId }: { api: ApiClient; userId: string }) {
  const requests = useQuery({
    queryKey: ["doctor-requests", userId],
    queryFn: () => fetchMyRequests(api),
  });
  if (!requests.data || requests.data.length === 0) return null;
  return (
    <section className="flex flex-col gap-4">
      <h2 className="text-heading text-ink">
        Your requests
      </h2>
      <ul
        aria-label="Your requests"
        className="flex flex-col divide-y divide-border border-y border-border"
      >
        {requests.data.map((r) => (
          <li key={r.id} className="flex flex-col gap-1 py-4">
            <span className="font-semibold text-ink tabular-nums">{r.medical_id}</span>
            <span className="text-label font-normal text-muted">
              {REQUEST_STATUS[r.status]} · asked {formatDate(r.created_at)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Scanner({
  camera,
  onCode,
  onCancel,
}: {
  camera: Camera;
  onCode: (medicalId: string) => void;
  onCancel: () => void;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const found = useRef(onCode);
  useEffect(() => {
    found.current = onCode;
  }, [onCode]);

  useEffect(() => {
    if (!video.current) return;
    let done = false;
    const stop = camera.open(video.current, (code) => {
      const id = asMedicalId(code);
      if (!id || done) return;
      done = true;
      stop();
      found.current(id);
    });
    return () => {
      done = true;
      stop();
    };
  }, [camera]);

  return (
    <div className="flex flex-col gap-3">
      <video
        ref={video}
        className="aspect-square w-full rounded-tile bg-ink object-cover"
        muted
        playsInline
        aria-label="Camera: point it at the Patient's Medical ID QR code"
      />
      <UiButton variant="secondary" onClick={onCancel}>
        Stop scanning
      </UiButton>
    </div>
  );
}
