"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useEffect, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { AppPage } from "@/components/patient/app-shell";
import { useConsentGate } from "@/components/patient/consent";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  IconAlert,
  IconCamera,
  IconCheckCircle,
  IconChevronRight,
  IconEmergency,
  IconEye,
  IconQr,
  IconReport,
  IconShare,
  IconSpinner,
  IconTimeline,
  IconTrash,
  IconUpload,
  IconUsers,
} from "@/components/ui/icons";
import { EmptyState, ErrorState, InlineError, Loading, Skeleton } from "@/components/ui/states";
import { StatusTag } from "@/components/ui/status-tag";
import { cn } from "@/lib/utils";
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
import { Morph } from "@/components/ui/morph";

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

/** Uploads listed at first, and added by each "Show more". */
const UPLOADS_PER_PAGE = 20;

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
  const queryClient = useQueryClient();
  const { session, me } = useRoleGuard(auth, api, "patient");
  const userId = session?.user.id;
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
  const [dragging, setDragging] = useState(false);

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
    onSuccess: () => setDone("Uploaded. We’ll process it shortly."),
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
      <AppPage title="Your reports">
        <ErrorState
          title="We couldn’t load your reports"
          action={
            <Button variant="secondary" onClick={() => window.location.reload()}>
              Try again
            </Button>
          }
        >
          Check your connection, then try again.
        </ErrorState>
      </AppPage>
    );
  }
  if (!session || !consented) {
    return (
      <AppPage title="Your reports">
        <Loading label="Loading your reports" className="flex flex-col gap-4">
          <Skeleton className="h-56 rounded-tile" />
          <Skeleton className="h-24 rounded-tile" />
        </Loading>
      </AppPage>
    );
  }
  return (
    <AppPage
      title="Your reports"
      description="Upload a lab report, prescription or discharge summary. We read it and add it to your Timeline."
    >
      <section aria-labelledby="upload-heading" className="flex flex-col gap-4">
        <h2 id="upload-heading" className="sr-only">
          Upload a report
        </h2>
        <div
          onDragOver={(e) => {
            if (send.isPending) return;
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            const file = e.dataTransfer.files?.[0];
            if (file && !send.isPending) send.mutate(file);
          }}
          data-dragging={dragging || undefined}
          className="flex flex-col items-start gap-6 rounded-tile border border-dashed border-border-input p-6 transition-colors duration-150 data-dragging:border-ink data-dragging:bg-subtle sm:p-8"
        >
          <div className="flex items-start gap-4">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-control bg-subtle text-ink">
              <IconUpload size={24} />
            </span>
            <div className="flex flex-col gap-1">
              <p className="text-heading text-ink">Add a report</p>
              <p className="text-body">
                Drop a file here, choose one, or take a photo. PDF, JPG or PNG,
                up to 20&nbsp;MB.
              </p>
            </div>
          </div>
          <div className="flex w-full flex-col gap-3 sm:w-auto sm:flex-row">
            <FilePicker
              label="Choose a file"
              accept={ACCEPTED.join(",")}
              disabled={send.isPending}
              onChange={onChoose}
              primary
              icon={<IconReport size={20} />}
            />
            <FilePicker
              label="Take a photo"
              accept="image/jpeg,image/png"
              capture="environment"
              disabled={send.isPending}
              onChange={onChoose}
              icon={<IconCamera size={20} />}
            />
          </div>
        </div>
        <div className="min-h-6">
          {/* One status region, always present, so each change in its text is announced. */}
          <p
            role="status"
            className={cn(
              "flex items-center gap-2",
              send.isPending ? "text-body" : "text-success",
            )}
          >
            {send.isPending ? (
              <>
                <IconSpinner size={20} className="motion-safe:animate-spin" />
                Uploading…
              </>
            ) : done ? (
              <>
                <IconCheckCircle size={20} />
                {done}
              </>
            ) : null}
          </p>
          <InlineError>{send.error ? errorMessage(send.error) : null}</InlineError>
        </div>
      </section>
      <UploadList
        uploads={uploads.data}
        retrying={retry.isPending ? retry.variables : null}
        onRetry={(uploadId) => retry.mutate(uploadId)}
        api={api}
        userId={userId}
      />
      <InlineError>
        {retry.error ? "We couldn’t retry that upload. Try again in a moment." : null}
      </InlineError>
      <Overview />
    </AppPage>
  );
}

const PLACES = [
  {
    href: "/timeline",
    title: "Your Timeline",
    body: "Every report by date, with trends for tests you’ve had more than once.",
    Icon: IconTimeline,
    wide: true,
  },
  {
    href: "/share-links",
    title: "Share your record",
    body: "A link or QR code for a doctor, that expires on its own.",
    Icon: IconShare,
  },
  {
    href: "/emergency-card",
    title: "Emergency card",
    body: "Blood group, allergies and contacts for first responders.",
    Icon: IconEmergency,
  },
  {
    href: "/medical-id",
    title: "Your Medical ID",
    body: "The code a doctor uses to ask for access.",
    Icon: IconQr,
  },
  {
    href: "/access",
    title: "Doctors asking for access",
    body: "Say yes or no, and see who has access now.",
    Icon: IconUsers,
  },
  {
    href: "/access-log",
    title: "Who has seen your record",
    body: "Every time a doctor or Share link opened it.",
    Icon: IconEye,
  },
];

/** The bento overview: every other place in the app, one tap away. */
function Overview() {
  return (
    <section aria-labelledby="overview-heading" className="flex flex-col gap-4">
      <h2 id="overview-heading" className="text-heading text-ink">
        Your record
      </h2>
      <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {PLACES.map(({ href, title, body, Icon, wide }) => (
          <li key={href} className={wide ? "sm:col-span-2 lg:col-span-1 lg:row-span-2" : undefined}>
            <Link
              href={href}
              className="group flex h-full flex-col gap-3 rounded-tile border border-border p-5 transition-[border-color,scale] duration-150 ease-smooth hover:border-border-strong motion-safe:active:scale-[0.99]"
            >
              <span className="flex items-center justify-between gap-3">
                <Icon size={24} className="text-ink" />
                <IconChevronRight size={20} className="text-muted transition-transform duration-150 group-hover:translate-x-0.5 rtl:-scale-x-100" />
              </span>
              <span className="text-body-lg font-semibold text-ink">{title}</span>
              <span className="text-body">{body}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

function errorMessage(error: Error): string {
  if (error instanceof Refused) return error.message;
  if (error instanceof ApiError && error.status === 409) {
    return "Already uploaded: this exact file is in your reports.";
  }
  return "The upload didn’t go through. Check your connection and try again.";
}

function FilePicker({
  label,
  accept,
  capture,
  disabled,
  onChange,
  primary = false,
  icon,
}: {
  label: string;
  accept: string;
  capture?: "environment";
  disabled: boolean;
  onChange: (event: ChangeEvent<HTMLInputElement>) => void;
  primary?: boolean;
  icon?: ReactNode;
}) {
  return (
    <label
      className={cn(
        buttonVariants({ variant: primary ? "primary" : "secondary", size: "lg" }),
        "cursor-pointer ps-5 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink has-disabled:cursor-not-allowed has-disabled:opacity-60",
      )}
    >
      {icon}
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
  // Years of reports can mean hundreds of rows: show the newest first, the rest on request.
  const [shown, setShown] = useState(UPLOADS_PER_PAGE);
  if (!uploads) {
    return (
      <Loading label="Loading your uploads" className="flex flex-col gap-3">
        <Skeleton className="h-16" />
        <Skeleton className="h-16" />
      </Loading>
    );
  }
  if (uploads.length === 0) {
    return (
      <EmptyState title="No reports yet" illustration={<EmptyReportsDrawing />}>
        Your uploads will appear here, with where each one is: uploaded,
        processing or processed.
      </EmptyState>
    );
  }
  return (
    <section className="flex flex-col gap-4">
      <h2 id="your-uploads" className="text-heading text-ink">
        Your uploads
      </h2>
      <ul
        aria-labelledby="your-uploads"
        className="flex flex-col divide-y divide-border border-y border-border"
      >
        {uploads.slice(0, shown).map((u) => (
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
      {uploads.length > shown ? (
        <Button
          variant="secondary"
          className="self-start"
          onClick={() => setShown((n) => n + UPLOADS_PER_PAGE)}
        >
          {`Show ${Math.min(UPLOADS_PER_PAGE, uploads.length - shown)} more`}
        </Button>
      ) : null}
    </section>
  );
}

/** Upload status in words, with an icon: never colour alone. */
function UploadStatusTag({ status }: { status: UploadStatus }) {
  // One tag whose words morph as the status changes (Processing → Processed).
  const label = <Morph>{STATUS_LABEL[status]}</Morph>;
  switch (status) {
    case "processed":
      return <StatusTag tone="normal">{label}</StatusTag>;
    case "failed":
      return <StatusTag tone="above" icon={<IconAlert size={16} />}>{label}</StatusTag>;
    case "processing":
    case "deleting":
      return (
        <StatusTag
          tone="neutral"
          icon={<IconSpinner size={16} className="motion-safe:animate-spin" />}
        >
          {label}
        </StatusTag>
      );
    case "awaiting_file":
      return <StatusTag tone="flagged">{label}</StatusTag>;
    default:
      return (
        <StatusTag tone="info" icon={<IconUpload size={16} />}>
          {label}
        </StatusTag>
      );
  }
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
  // Focus follows the confirmation: onto "Keep it" when it opens (the safe
  // choice), back onto Delete when it closes, never lost to the page.
  const deleteButton = useRef<HTMLButtonElement>(null);
  const keepButton = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);
  useEffect(() => {
    if (confirming) keepButton.current?.focus();
    else if (wasConfirming.current) deleteButton.current?.focus();
    wasConfirming.current = confirming;
  }, [confirming]);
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
    <li className="flex flex-col gap-4 py-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <span className="flex min-w-0 items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-subtle text-muted">
            {u.mime_type === "application/pdf" ? (
              <IconReport size={20} />
            ) : (
              <IconCamera size={20} />
            )}
          </span>
          <span className="flex flex-col">
            <span className="text-base font-medium text-ink">
              {TYPE_LABEL[u.mime_type]}
            </span>
            <span className="text-label font-normal text-muted tabular-nums">
              {new Date(u.created_at).toLocaleString("en-IN", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </span>
          </span>
        </span>
        <span className="flex flex-wrap items-center justify-end gap-3">
          <span data-status={u.status} className="contents">
            <UploadStatusTag status={u.status} />
          </span>
          {u.status === "failed" ? (
            <Button
              size="sm"
              disabled={retrying !== null}
              loading={retrying === u.id}
              onClick={() => onRetry(u.id)}
            >
              <Morph>{retrying === u.id ? "Retrying…" : "Try again"}</Morph>
            </Button>
          ) : null}
          {confirming ? null : (
            <Button
              ref={deleteButton}
              size="sm"
              variant="ghost"
              onClick={() => setConfirming(true)}
            >
              <IconTrash size={20} />
              Delete
            </Button>
          )}
        </span>
      </div>
      {confirming ? (
        <div className="flex flex-col gap-4 rounded-tile bg-subtle p-4 sm:p-6">
          <p className="text-ink">
            This permanently deletes the file and everything read from it. It
            can’t be undone.
          </p>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Button
              variant="destructive"
              loading={remove.isPending}
              onClick={() => remove.mutate()}
            >
              <Morph>{remove.isPending ? "Deleting…" : "Delete upload"}</Morph>
            </Button>
            <Button
              ref={keepButton}
              variant="secondary"
              disabled={remove.isPending}
              onClick={() => setConfirming(false)}
            >
              Keep it
            </Button>
          </div>
          <InlineError>
            {remove.isError
              ? "We couldn’t delete that upload. Try again in a moment."
              : null}
          </InlineError>
        </div>
      ) : null}
    </li>
  );
}

/** Empty state drawing: one continuous ink line and one subtle offset shape. */
function EmptyReportsDrawing() {
  return (
    <svg aria-hidden="true" width="96" height="72" viewBox="0 0 96 72" fill="none">
      <rect x="40" y="18" width="44" height="50" rx="6" className="fill-canvas" />
      <path
        d="M22 60V12a4 4 0 0 1 4-4h26l12 12v40a4 4 0 0 1-4 4H26a4 4 0 0 1-4-4Zm30-52v12h12M30 32h22M30 40h26M30 48h14"
        className="stroke-ink"
        strokeWidth="1.75"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
