"use client";

import { useQuery } from "@tanstack/react-query";
import { formatDateTime } from "@/components/patient/share-links";
import { Timeline } from "@/components/record/timeline";
import { type ApiClient, fetchSharedRecord } from "@/lib/api/client";

/*
 * The Share link view (spec #23 story 22): a Patient's whole record,
 * read-only, for anyone holding the link, without an account, until it
 * expires or is turned off. Mobile-first. The API logs each open in the
 * Patient's Access log.
 */

export function sharedRecordQueryKey(token: string) {
  return ["shared-record", token] as const;
}

const SEX_LABELS = { female: "Female", male: "Male", other: "Other" } as const;

export function SharedRecordScreen({
  api,
  token,
}: {
  api: ApiClient;
  token: string;
}) {
  const record = useQuery({
    queryKey: sharedRecordQueryKey(token),
    queryFn: () => fetchSharedRecord(api, token),
    // Each fetch is a logged open: don't refetch behind the reader's back.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  if (record.isPending) return <Notice>Loading the shared record…</Notice>;
  if (record.isError)
    return (
      <Notice>
        We couldn&apos;t load this record. Check the connection and try again.
      </Notice>
    );
  if (record.data === null)
    return (
      <Notice>
        This Share link has expired or was turned off. Ask the patient for a new
        one.
      </Notice>
    );

  const { patient, expires_at, timeline } = record.data;
  return (
    <article
      aria-label="Shared health record"
      className="flex w-full max-w-2xl flex-col gap-4"
    >
      <header className="flex flex-col gap-1 rounded-2xl border border-line bg-surface p-5">
        <p className="text-sm font-medium text-ink-muted">
          Shared health record, read-only
        </p>
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink">
          {patient.full_name}
        </h1>
        <p className="text-ink-body">
          {patient.age} years · {SEX_LABELS[patient.sex]}
        </p>
        <p className="mt-2 text-sm text-ink-body">
          This link works until {formatDateTime(expires_at)}. Opening it is
          recorded in the patient&apos;s Access log.
        </p>
      </header>
      <Timeline
        timeline={timeline}
        listLabel={`Reports of ${patient.full_name}`}
        emptyText="No reports yet."
      />
    </article>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="status"
      className="w-full max-w-xl rounded-2xl border border-line bg-surface p-6 text-xl text-ink"
    >
      {children}
    </p>
  );
}
