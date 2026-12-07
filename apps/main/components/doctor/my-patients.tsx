"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { AppPage } from "@/components/patient/app-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { IconChevronRight } from "@/components/ui/icons";
import { EmptyState, ErrorState, Loading, Skeleton } from "@/components/ui/states";
import { fetchMyPatients, type ApiClient } from "@/lib/api/client";
import { formatDate } from "@/lib/dates";

/** The Patients who granted the Doctor access, and when each grant ends. */
export function MyPatientsScreen({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
}) {
  const { session, me } = useRoleGuard(auth, api, "doctor");
  const isDoctor = me.data?.role === "doctor";
  const patients = useQuery({
    queryKey: ["doctor-patients", session?.user.id],
    queryFn: () => fetchMyPatients(api),
    enabled: isDoctor,
  });

  const title = "Your Patients";
  if (session && (me.isError || patients.isError)) {
    return (
      <AppPage title={title}>
        <ErrorState
          title="We couldn’t load your Patients"
          action={
            <Button variant="secondary" onClick={() => patients.refetch()}>
              Try again
            </Button>
          }
        >
          Check your connection, then try again.
        </ErrorState>
      </AppPage>
    );
  }
  if (!session || !patients.data) {
    return (
      <AppPage title={title}>
        <Loading label="Loading your Patients" className="flex flex-col gap-3">
          <Skeleton className="h-20" />
          <Skeleton className="h-20" />
        </Loading>
      </AppPage>
    );
  }
  return (
    <AppPage
      title={title}
      description="Everyone who gave you access to their record. Access ends on the date each Patient chose."
      actions={<ButtonLink href="/doctor/request">Request access</ButtonLink>}
    >
      {patients.data.length === 0 ? (
        <EmptyState title="No Patients yet">
          No Patient has granted you access yet. Ask a Patient for their Medical
          ID, then request access.
        </EmptyState>
      ) : (
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {patients.data.map((p) => (
            <li key={p.patient_id}>
              <Link
                href={`/doctor/patients/${p.patient_id}`}
                className="group flex items-center justify-between gap-4 py-4"
              >
                <span className="flex flex-col gap-1">
                  <span className="text-body-lg font-semibold text-ink underline decoration-transparent decoration-1 underline-offset-4 group-hover:decoration-current">
                    {p.full_name}
                  </span>
                  <span className="flex flex-wrap gap-x-4 text-label font-normal text-muted tabular-nums">
                    <span>{p.medical_id}</span>
                    <span>Access until {formatDate(p.expires_at)}</span>
                  </span>
                </span>
                <IconChevronRight size={20} className="text-muted rtl:-scale-x-100" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </AppPage>
  );
}
