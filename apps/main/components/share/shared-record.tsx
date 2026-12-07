"use client";

import { useQuery } from "@tanstack/react-query";
import { Timeline } from "@/components/record/timeline";
import { IconEye, IconLock } from "@/components/ui/icons";
import { type ApiClient, fetchSharedRecord } from "@/lib/api/client";
import { formatDateTime } from "@/lib/dates";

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
      className="mx-auto flex w-full max-w-app flex-col gap-8"
    >
      <header className="flex flex-col gap-4 border-b border-border pb-8">
        <p className="flex items-center gap-2 text-label text-muted">
          <IconEye size={20} />
          Shared health record, read-only
        </p>
        <div className="flex flex-col gap-1">
          <h1 className="text-title text-ink">{patient.full_name}</h1>
          <p className="text-body-lg tabular-nums">
            {patient.age} years · {SEX_LABELS[patient.sex]}
          </p>
        </div>
        <p className="flex items-start gap-2 text-label font-normal text-body">
          <IconLock size={20} className="mt-0.5 shrink-0 text-muted" />
          <span className="tabular-nums">
            This link works until {formatDateTime(expires_at)}. Opening it is
            recorded in the patient’s Access log.
          </span>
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
    <div className="mx-auto w-full max-w-reading rounded-tile bg-subtle p-6 text-body-lg text-ink sm:p-8">
      {children}
    </div>
  );
}
