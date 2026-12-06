"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { DoctorLinks } from "@/components/doctor/links";
import { Card } from "@/components/form";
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
  const router = useRouter();
  const session = useAuthSession(auth);
  const me = useMe(api, session?.user.id);

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "doctor") {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, router]);

  const doctor = me.data?.doctor;
  if (session && me.isError) {
    return (
      <Card title="Your Doctor account">
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load your account. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!session || !doctor) {
    return <Card title="Your Doctor account">Loading…</Card>;
  }
  return <DoctorCard doctor={doctor} />;
}

function DoctorCard({ doctor }: { doctor: DoctorProfile }) {
  return (
    <Card title="Your Doctor account">
      <p className="mt-6 font-heading text-xl font-semibold text-ink">
        {doctor.full_name}
      </p>
      <p className="mt-1 text-ink-body">{doctor.specialization}</p>
      <dl className="mt-6 flex flex-col gap-4 text-base">
        <div>
          <dt className="text-sm text-ink-muted">Registration number</dt>
          <dd className="font-mono text-ink">{doctor.registration_number}</dd>
        </div>
        <div>
          <dt className="text-sm text-ink-muted">Registration council</dt>
          <dd className="text-ink">{doctor.registration_council}</dd>
        </div>
      </dl>
      <p className="mt-6 inline-flex rounded-full border border-line-strong px-3 py-1 text-sm font-medium text-ink">
        {doctor.registration_verified
          ? "Registration verified"
          : "Registration not verified"}
      </p>
      <p className="mt-4 text-sm text-ink-muted">
        Patients see this when you ask to view their records. You can see a
        Patient&apos;s records only after they grant you access.
      </p>
      <div className="mt-6">
        <DoctorLinks />
      </div>
    </Card>
  );
}
