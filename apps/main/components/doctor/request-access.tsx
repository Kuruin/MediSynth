"use client";

import { useMutation } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { DoctorLinks } from "@/components/doctor/links";
import { Button, Card, ErrorText, Field, inputClass } from "@/components/form";
import {
  asMedicalId,
  browserCamera,
  type Camera,
} from "@/components/doctor/qr-camera";
import { ApiProblem, requestAccess, type ApiClient } from "@/lib/api/client";

const PROBLEMS = "https://medisynth.app/problems";

const MESSAGES: Record<string, string> = {
  [`${PROBLEMS}/patient-not-found`]:
    "No Patient has this Medical ID. Check it with the Patient.",
  [`${PROBLEMS}/request-pending`]:
    "You already asked this Patient. They haven't decided yet.",
  [`${PROBLEMS}/already-granted`]:
    "This Patient has already granted you access.",
  [`${PROBLEMS}/recently-declined`]:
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
  const router = useRouter();
  const session = useAuthSession(auth);
  const me = useMe(api, session?.user.id);
  const [medicalId, setMedicalId] = useState("");
  const [scanning, setScanning] = useState(false);
  // Known only in the browser: false while prerendering, so hydration matches.
  const canScan = useSyncExternalStore(
    noChanges,
    () => camera.supported(),
    () => false,
  );
  const [invalid, setInvalid] = useState(false);
  const send = useMutation({
    mutationFn: (id: string) => requestAccess(api, id),
  });

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "doctor") {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, router]);

  const title = "Request access";
  if (!session || me.data?.role !== "doctor") {
    return <Card title={title}>Loading…</Card>;
  }

  if (send.isSuccess) {
    return (
      <Card title={title}>
        <p className="mt-4 text-ink-body">
          Request sent to {send.variables}. The Patient sees your name and
          registration and decides whether to grant access. It expires in 7 days
          if they don&apos;t answer.
        </p>
        <div className="mt-6 flex flex-col gap-3">
          <Button type="button" onClick={() => reset()}>
            Ask another Patient
          </Button>
          <DoctorLinks />
        </div>
      </Card>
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

  return (
    <Card title={title}>
      <p className="mt-2 text-ink-body">
        Ask the Patient for their Medical ID, or scan the QR code on their
        phone. They choose whether to let you see their records.
      </p>
      <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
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
        <Field label="Medical ID">
          <input
            className={`${inputClass} font-mono uppercase`}
            value={medicalId}
            onChange={(e) => setMedicalId(e.target.value)}
            placeholder="MS-XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            required
          />
        </Field>
        <ErrorText
          error={
            invalid
              ? "A Medical ID looks like MS-7K3Q-92XD."
              : send.isError
                ? errorMessage(send.error)
                : null
          }
        />
        <Button disabled={send.isPending}>
          {send.isPending ? "Sending…" : "Send request"}
        </Button>
        {canScan && !scanning && (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setScanning(true)}
          >
            Scan QR code
          </Button>
        )}
      </form>
      <div className="mt-6">
        <DoctorLinks />
      </div>
    </Card>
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
        className="aspect-square w-full rounded-xl bg-ink object-cover"
        muted
        playsInline
        aria-label="Camera: point it at the Patient's Medical ID QR code"
      />
      <Button type="button" variant="secondary" onClick={onCancel}>
        Stop scanning
      </Button>
    </div>
  );
}
