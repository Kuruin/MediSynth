"use client";

import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { DoctorLinks } from "@/components/doctor/links";
import { AppPage } from "@/components/patient/app-shell";
import { ButtonLink } from "@/components/ui/button";
import { ErrorState, Loading, Skeleton } from "@/components/ui/states";
import { StatusTag } from "@/components/ui/status-tag";
import type { ApiClient, Me } from "@/lib/api/client";

type DoctorProfile = NonNullable<Me["doctor"]>;

/**
 * Where a Doctor lands: their declared registration as Patients see it. Being
 * a Doctor shows no records by itself; each Patient grants access separately.
 */
export function DoctorHome({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
}) {
  const { session, me } = useRoleGuard(auth, api, "doctor");

  const doctor = me.data?.doctor;
  if (session && me.isError) {
    return (
      <AppPage title="Your Doctor account">
        <ErrorState title="We couldn’t load your account">
          Check your connection, then reload the page.
        </ErrorState>
      </AppPage>
    );
  }
  if (!session || !doctor) {
    return (
      <AppPage title="Your Doctor account">
        <Loading label="Loading your account">
          <Skeleton className="h-64 rounded-tile" />
        </Loading>
      </AppPage>
    );
  }
  return <DoctorCard doctor={doctor} />;
}

function DoctorCard({ doctor }: { doctor: DoctorProfile }) {
  return (
    <AppPage
      title="Your Doctor account"
      description="Patients see this when you ask to view their records. You can see a Patient’s records only after they give you access."
      actions={<ButtonLink href="/doctor/request">Request access</ButtonLink>}
    >
      <section className="flex flex-col gap-6 rounded-tile border border-border p-6 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex flex-col gap-1">
            <p className="text-heading text-ink">{doctor.full_name}</p>
            <p className="text-body">{doctor.specialization}</p>
          </div>
          {doctor.registration_verified ? (
            <StatusTag tone="normal">Registration verified</StatusTag>
          ) : (
            <StatusTag tone="flagged">Registration not verified</StatusTag>
          )}
        </div>
        <dl className="grid gap-4 border-t border-border pt-6 sm:grid-cols-2">
          <div className="flex flex-col gap-1">
            <dt className="text-label font-normal text-muted">Registration number</dt>
            <dd className="text-ink tabular-nums">{doctor.registration_number}</dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-label font-normal text-muted">Registration council</dt>
            <dd className="text-ink">{doctor.registration_council}</dd>
          </div>
        </dl>
      </section>
      <DoctorLinks />
    </AppPage>
  );
}
