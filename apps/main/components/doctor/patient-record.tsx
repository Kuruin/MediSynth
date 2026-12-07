"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import type { ReactNode } from "react";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { ErrorText } from "@/components/form";
import { openInNewTab, type OpenUrl } from "@/components/patient/timeline";
import { Timeline } from "@/components/record/timeline";
import { Button } from "@/components/ui/button";
import { IconChevronLeft, IconEye } from "@/components/ui/icons";
import { ErrorState, Loading, Skeleton } from "@/components/ui/states";
import {
  ApiProblem,
  PROBLEM_BASE,
  type ApiClient,
  fetchPatientFileUrl,
  fetchPatientTimeline,
} from "@/lib/api/client";
import { formatDate } from "@/lib/dates";

const NO_ACTIVE_GRANT = `${PROBLEM_BASE}/no-active-grant`;

/**
 * A granted Patient's record, read-only: who they are, when the Doctor's
 * access ends, and their Timeline with the original files. No edits and no
 * export; every view is logged in the Patient's Access log.
 */
export function PatientRecordScreen({
  auth,
  api,
  patientId,
  openUrl = openInNewTab,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
  patientId: string;
  openUrl?: OpenUrl;
}) {
  const { session, me } = useRoleGuard(auth, api, "doctor");
  const isDoctor = me.data?.role === "doctor";

  const record = useQuery({
    queryKey: ["doctor-record", session?.user.id, patientId],
    queryFn: () => fetchPatientTimeline(api, patientId),
    enabled: isDoctor,
    retry: (count, error) =>
      !(error instanceof ApiProblem && error.status === 403) && count < 2,
  });

  const open = useMutation({
    mutationFn: (uploadId: string) =>
      openUrl(
        async () => (await fetchPatientFileUrl(api, patientId, uploadId)).url,
      ),
  });

  let heading = "Patient record";
  let side: ReactNode = null;
  let body;
  if (
    record.error instanceof ApiProblem &&
    record.error.type === NO_ACTIVE_GRANT
  ) {
    body = (
      <ErrorState title="You don’t have access to this record">
        The Patient may have taken access back, or it has expired. Ask them to
        give you access again.
      </ErrorState>
    );
  } else if (record.isError || (session && me.isError)) {
    body = (
      <ErrorState
        title="We couldn’t load this record"
        action={
          <Button variant="secondary" onClick={() => record.refetch()}>
            Try again
          </Button>
        }
      >
        Check your connection, then try again.
      </ErrorState>
    );
  } else if (!record.data) {
    body = (
      <Loading label="Loading the record" className="flex flex-col gap-6">
        <Skeleton className="h-12 rounded-control" />
        <Skeleton className="h-96 rounded-tile" />
      </Loading>
    );
  } else {
    const { patient } = record.data;
    heading = patient.full_name;
    side = (
      <dl className="flex flex-col gap-4 rounded-tile bg-subtle p-6">
        <div className="flex flex-col gap-1">
          <dt className="text-label font-normal text-muted">Medical ID</dt>
          <dd className="text-body-lg font-semibold text-ink tabular-nums">{patient.medical_id}</dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-label font-normal text-muted">Your access</dt>
          <dd className="text-ink tabular-nums">Access until {formatDate(patient.expires_at)}</dd>
        </div>
        <div className="flex items-start gap-2 border-t border-border pt-4 text-label font-normal text-body">
          <IconEye size={20} className="mt-0.5 shrink-0 text-muted" />
          <span>Read-only. Each view is shown to the Patient.</span>
        </div>
      </dl>
    );
    body = (
      <>
        <Timeline
          timeline={record.data}
          listLabel={`${patient.full_name}'s reports`}
          emptyText="This Patient has no processed reports yet."
          onOpenFile={(r) => open.mutate(r.upload_id)}
          openingUploadId={open.isPending ? open.variables : null}
        />
        <ErrorText
          error={
            open.error
              ? "We couldn't open that file. Try again in a moment."
              : null
          }
        />
      </>
    );
  }

  return (
    <main id="main" className="mx-auto w-full max-w-app flex-1 px-4 pt-6 pb-16 sm:px-6 sm:pt-8">
      <Link
        href="/doctor/patients"
        className="-ms-1 inline-flex min-h-11 items-center gap-1 text-base font-medium text-ink"
      >
        <IconChevronLeft size={20} className="rtl:-scale-x-100" />
        Your Patients
      </Link>
      <h1 className="mt-4 text-title text-ink">{heading}</h1>
      {/* The split Doctor view: who and how long on the side, the record beside it. */}
      <div className="mt-8 grid items-start gap-8 lg:grid-cols-[minmax(0,17rem)_minmax(0,1fr)]">
        {side ? <aside className="lg:sticky lg:top-6">{side}</aside> : null}
        <div className={side ? undefined : "lg:col-span-2"}>{body}</div>
      </div>
    </main>
  );
}
