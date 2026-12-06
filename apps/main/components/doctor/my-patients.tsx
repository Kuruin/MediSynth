"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { DoctorLinks } from "@/components/doctor/links";
import { Card } from "@/components/form";
import { fetchMyPatients, type ApiClient } from "@/lib/api/client";

const dateFormat = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Kolkata",
});

/** "5 Jan 2027": a date as Indian users read it, in India time. */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

/** The Patients who granted the Doctor access, and when each grant ends. */
export function MyPatientsScreen({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
}) {
  const router = useRouter();
  const session = useAuthSession(auth);
  const me = useMe(api, session?.user.id);
  const isDoctor = me.data?.role === "doctor";
  const patients = useQuery({
    queryKey: ["doctor-patients", session?.user.id],
    queryFn: () => fetchMyPatients(api),
    enabled: isDoctor,
  });

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "doctor") {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, router]);

  const title = "Your Patients";
  if (session && (me.isError || patients.isError)) {
    return (
      <Card title={title}>
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load your Patients. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!session || !patients.data) {
    return <Card title={title}>Loading…</Card>;
  }
  return (
    <Card title={title}>
      {patients.data.length === 0 ? (
        <p className="mt-4 text-ink-body">
          No Patient has granted you access yet. Ask a Patient for their Medical
          ID to request it.
        </p>
      ) : (
        <ul className="mt-6 flex flex-col divide-y divide-line">
          {patients.data.map((p) => (
            <li key={p.patient_id} className="flex flex-col gap-1 py-4">
              <Link
                href={`/doctor/patients/${p.patient_id}`}
                className="inline-flex min-h-11 items-center font-heading text-lg font-semibold text-ink underline"
              >
                {p.full_name}
              </Link>
              <span className="font-mono text-sm text-ink-body">
                {p.medical_id}
              </span>
              <span className="text-sm text-ink-muted">
                Access until {formatDate(p.expires_at)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <div className="mt-6">
        <DoctorLinks />
      </div>
    </Card>
  );
}
