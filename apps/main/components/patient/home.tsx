"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ChangeEvent } from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { Button, Card, ErrorText } from "@/components/form";
import { useConsentGate } from "@/components/patient/consent";
import {
  ApiError,
  completeUpload,
  deleteUpload,
  fetchUploads,
  retryUpload,
  startUpload,
  type ApiClient,
  type SignedUpload,
  type Upload,
  type UploadMimeType,
  type UploadStatus,
} from "@/lib/api/client";

/** Sends the file straight to Storage with the API's signed upload URL. */
export type SendFile = (signed: SignedUpload, file: File) => Promise<void>;

const ACCEPTED: readonly UploadMimeType[] = [
  "application/pdf",
  "image/jpeg",
  "image/png",
];
const MAX_BYTES = 20 * 1024 * 1024;

const STATUS_LABEL: Record<UploadStatus, string> = {
  awaiting_file: "Not finished",
  queued: "Uploaded",
  processing: "Processing",
  processed: "Processed",
  failed: "Failed",
  deleting: "Deleting",
};

const TYPE_LABEL: Record<UploadMimeType, string> = {
  "application/pdf": "PDF",
  "image/jpeg": "Photo (JPG)",
  "image/png": "Image (PNG)",
};

/** How often the list refreshes while an Upload is waiting or being processed. */
const PROCESSING_REFRESH_MS = 3000;

export function uploadsQueryKey(userId: string | undefined) {
  return ["uploads", userId] as const;
}

function inProgress(uploads: Upload[] | undefined): boolean {
  return (uploads ?? []).some(
    (u) => u.status === "queued" || u.status === "processing",
  );
}

/** Why a file can't be uploaded, or null if it can. */
export function refusal(file: File): string | null {
  if (!ACCEPTED.includes(file.type as UploadMimeType)) {
    return "Choose a PDF, JPG or PNG file.";
  }
  if (file.size > MAX_BYTES) return "Files can be at most 20 MB.";
  if (file.size === 0) return "This file is empty.";
  return null;
}

async function sha256Hex(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}

class Refused extends Error {}

/**
 * The Patient's home: upload a report (from a file or the camera) and see
 * every Upload with its status. A failed Upload can be retried; any Upload
 * can be deleted once the Patient confirms.
 */
export function PatientHome({
  auth,
  api,
  sendFile,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
  sendFile: SendFile;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useAuthSession(auth);
  const userId = session?.user.id;
  const me = useMe(api, userId);
  const consented = useConsentGate(api, userId, me.data?.role);
  const uploads = useQuery({
    queryKey: uploadsQueryKey(userId),
    queryFn: () => fetchUploads(api),
    enabled: consented,
    // Show status changes (processing, processed, failed) as the worker makes them.
    refetchInterval: (query) =>
      inProgress(query.state.data) ? PROCESSING_REFRESH_MS : false,
  });
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "patient") {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, router]);

  const send = useMutation({
    mutationFn: async (file: File) => {
      const refused = refusal(file);
      if (refused) throw new Refused(refused);
      const started = await startUpload(api, {
        sha256: await sha256Hex(file),
        size_bytes: file.size,
        mime_type: file.type as UploadMimeType,
      });
      await sendFile(started.signed_upload, file);
      return completeUpload(api, started.upload.id);
    },
    onMutate: () => setDone(null),
    onSuccess: () => setDone("Uploaded. We'll process it shortly."),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: uploadsQueryKey(userId) }),
  });

  const retry = useMutation({
    mutationFn: (uploadId: string) => retryUpload(api, uploadId),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: uploadsQueryKey(userId) }),
  });

  function onChoose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) send.mutate(file);
  }

  if (session && (me.isError || uploads.isError)) {
    return (
      <Card title="Your reports">
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load your reports. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!session || !consented) {
    return <Card title="Your reports">Loading…</Card>;
  }
  return (
    <Card title="Your reports">
      <p className="mt-2 text-ink-body">
        Upload a lab report, prescription or discharge summary: a PDF, or a
        photo up to 20 MB.
      </p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row">
        <FilePicker
          label="Take a photo"
          accept="image/jpeg,image/png"
          capture="environment"
          disabled={send.isPending}
          onChange={onChoose}
          primary
        />
        <FilePicker
          label="Choose a file"
          accept={ACCEPTED.join(",")}
          disabled={send.isPending}
          onChange={onChoose}
        />
      </div>
      <div className="mt-4 min-h-6">
        {send.isPending ? (
          <p role="status" className="text-sm text-ink-body">
            Uploading…
          </p>
        ) : null}
        {done ? (
          <p role="status" className="text-sm text-ink-body">
            {done}
          </p>
        ) : null}
        <ErrorText error={send.error ? errorMessage(send.error) : null} />
      </div>
      <UploadList
        uploads={uploads.data}
        retrying={retry.isPending ? retry.variables : null}
        onRetry={(uploadId) => retry.mutate(uploadId)}
        api={api}
        userId={userId}
      />
      <div className="mt-2">
        <ErrorText
          error={
            retry.error
              ? "We couldn't retry that upload. Try again in a moment."
              : null
          }
        />
      </div>
      <p className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <Link href="/timeline" className="font-medium text-ink underline">
          Your Timeline
        </Link>
        <Link href="/medical-id" className="font-medium text-ink underline">
          Your Medical ID
        </Link>
        <Link href="/access" className="font-medium text-ink underline">
          Doctors asking for access
        </Link>
        <Link href="/share-links" className="font-medium text-ink underline">
          Share your record
        </Link>
        <Link href="/settings" className="font-medium text-ink underline">
          Settings
        </Link>
      </p>
    </Card>
  );
}

function errorMessage(error: Error): string {
  if (error instanceof Refused) return error.message;
  if (error instanceof ApiError && error.status === 409) {
    return "Already uploaded: this exact file is in your reports.";
  }
  return "The upload didn't go through. Check your connection and try again.";
}

function FilePicker({
  label,
  accept,
  capture,
  disabled,
  onChange,
  primary = false,
}: {
  label: string;
  accept: string;
  capture?: "environment";
  disabled: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  primary?: boolean;
}) {
  const look = primary
    ? "bg-ink text-white hover:bg-ink/90"
    : "border border-line-strong bg-surface text-ink hover:bg-surface-soft";
  return (
    <label
      className={`flex min-h-12 flex-1 cursor-pointer items-center justify-center rounded-full px-6 text-base font-semibold transition-colors focus-within:ring-2 focus-within:ring-ink/30 has-[:disabled]:cursor-not-allowed has-[:disabled]:opacity-60 ${look}`}
    >
      {label}
      <input
        type="file"
        className="sr-only"
        accept={accept}
        capture={capture}
        disabled={disabled}
        onChange={onChange}
      />
    </label>
  );
}

function UploadList({
  uploads,
  retrying,
  onRetry,
  api,
  userId,
}: {
  uploads: Upload[] | undefined;
  retrying: string | null;
  onRetry: (uploadId: string) => void;
  api: ApiClient;
  userId: string | undefined;
}) {
  if (!uploads) return <p className="mt-6 text-ink-muted">Loading…</p>;
  if (uploads.length === 0) {
    return (
      <p className="mt-6 text-ink-muted">
        No reports yet. Your uploads will appear here.
      </p>
    );
  }
  return (
    <section className="mt-6">
      <h2 id="your-uploads" className="text-sm font-semibold text-ink">
        Your uploads
      </h2>
      <ul
        aria-labelledby="your-uploads"
        className="mt-2 divide-y divide-line border-y border-line"
      >
        {uploads.map((u) => (
          <UploadItem
            key={u.id}
            upload={u}
            retrying={retrying}
            onRetry={onRetry}
            api={api}
            userId={userId}
          />
        ))}
      </ul>
    </section>
  );
}

function UploadItem({
  upload: u,
  retrying,
  onRetry,
  api,
  userId,
}: {
  upload: Upload;
  retrying: string | null;
  onRetry: (uploadId: string) => void;
  api: ApiClient;
  userId: string | undefined;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteUpload(api, u.id),
    onSuccess: () =>
      queryClient.setQueryData<Upload[]>(uploadsQueryKey(userId), (old) =>
        old?.filter((other) => other.id !== u.id),
      ),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: uploadsQueryKey(userId) }),
  });

  return (
    <li className="py-3">
      <div className="flex items-center justify-between gap-3">
        <span className="text-ink">
          {TYPE_LABEL[u.mime_type]}
          <span className="block text-sm text-ink-muted">
            {new Date(u.created_at).toLocaleString("en-IN", {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </span>
        </span>
        <span className="flex flex-wrap items-center justify-end gap-2">
          <span
            data-status={u.status}
            className="rounded-full border border-line-strong px-3 py-1 text-sm font-medium text-ink"
          >
            {STATUS_LABEL[u.status]}
          </span>
          {u.status === "failed" ? (
            <button
              type="button"
              disabled={retrying !== null}
              onClick={() => onRetry(u.id)}
              className="min-h-11 rounded-full bg-ink px-4 text-sm font-semibold text-white transition-colors hover:bg-ink/90 disabled:opacity-60"
            >
              {retrying === u.id ? "Retrying…" : "Try again"}
            </button>
          ) : null}
          {confirming ? null : (
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="min-h-11 rounded-full border border-line-strong px-4 text-sm font-semibold text-ink transition-colors hover:bg-surface-soft"
            >
              Delete
            </button>
          )}
        </span>
      </div>
      {confirming ? (
        <div className="mt-3 rounded-xl border border-line p-4">
          <p className="text-ink-body">
            This permanently deletes the file and everything read from it. It
            can&apos;t be undone.
          </p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              {remove.isPending ? "Deleting…" : "Yes, delete"}
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={remove.isPending}
              onClick={() => setConfirming(false)}
            >
              Keep it
            </Button>
          </div>
          <div className="mt-2">
            <ErrorText
              error={
                remove.isError
                  ? "We couldn't delete that upload. Try again in a moment."
                  : null
              }
            />
          </div>
        </div>
      ) : null}
    </li>
  );
}
