"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { formatDate } from "@/components/doctor/my-patients";
import { ErrorText } from "@/components/form";
import { openInNewTab, type OpenUrl } from "@/components/patient/timeline";
import { Timeline } from "@/components/record/timeline";
import {
  ApiProblem,
  PROBLEM_BASE,
  type ApiClient,
  fetchPatientFileUrl,
  fetchPatientTimeline,
} from "@/lib/api/client";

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
  const router = useRouter();
  const session = useAuthSession(auth);
  const me = useMe(api, session?.user.id);
  const isDoctor = me.data?.role === "doctor";

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "doctor") {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, router]);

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
  let body;
  if (
    record.error instanceof ApiProblem &&
    record.error.type === NO_ACTIVE_GRANT
  ) {
    body = (
      <p className="text-ink-body">
        You don&apos;t have access to this record. The Patient may have revoked
        it, or it has expired. Ask them to grant access again.
      </p>
    );
  } else if (record.isError || (session && me.isError)) {
    body = (
      <p className="text-ink-body">
        We couldn&apos;t load this record. Try again in a moment.
      </p>
    );
  } else if (!record.data) {
    body = <p className="text-ink-body">Loading…</p>;
  } else {
    const { patient } = record.data;
    heading = patient.full_name;
    body = (
      <>
        <p className="flex flex-col gap-1 text-sm text-ink-body">
          <span className="font-mono">{patient.medical_id}</span>
          <span>
            Read-only. Your access until {formatDate(patient.expires_at)}. Each
            view is shown to the Patient.
          </span>
        </p>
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
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink">
        {heading}
      </h1>
      {body}
      <p className="text-sm">
        <Link
          href="/doctor/patients"
          className="inline-flex min-h-11 items-center font-medium text-ink underline"
        >
          Back to your Patients
        </Link>
      </p>
    </div>
  );
}
