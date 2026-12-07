"use client";

import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { AppPage } from "@/components/patient/app-shell";
import { Loading, Skeleton } from "@/components/ui/states";
import { useConsentGate } from "@/components/patient/consent";
import type { ApiClient } from "@/lib/api/client";

/**
 * The Patient's Medical ID and its QR code. A Doctor types the ID or scans the
 * QR to request access; the QR holds the Medical ID itself, nothing else.
 */
export function MedicalIdScreen({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
}) {
  const { session, me } = useRoleGuard(auth, api, "patient");
  const consented = useConsentGate(api, session?.user.id, me.data?.role);

  const medicalId = consented ? me.data?.patient?.medical_id : undefined;
  if (session && me.isError) {
    return (
      <AppPage title={"Your Medical ID"}>
        <div className="flex max-w-reading flex-col">
          <p className="mt-2 text-body">
            We couldn&apos;t load your Medical ID. Try again in a moment.
          </p>
        </div>
      </AppPage>
    );
  }
  if (!session || !medicalId) {
    return (
      <AppPage title={"Your Medical ID"}>
        <Loading label="Loading…">
          <Skeleton className="h-64 max-w-reading rounded-tile" />
        </Loading>
      </AppPage>
    );
  }
  return <MedicalIdCard medicalId={medicalId} />;
}

export function MedicalIdCard({ medicalId }: { medicalId: string }) {
  return (
    <AppPage title={"Your Medical ID"}>
      <div className="flex max-w-reading flex-col">
        <p className="mt-2 text-body">
          Give this to a doctor so they can ask to see your records. You decide
          whether they can.
        </p>
        <p className="mt-8 text-display tracking-wide text-ink tabular-nums">
          {medicalId}
        </p>
        {/* Dark on white in both themes, so every scanner reads it. */}
        <div className="mt-6 flex justify-center self-start rounded-tile border border-border bg-white p-6">
          <div>
            <QRCodeSVG
              value={medicalId}
              size={208}
              level="M"
              marginSize={0}
              bgColor="#ffffff"
              fgColor="#111110"
              role="img"
              aria-label={`QR code of your Medical ID, ${medicalId}`}
            />
          </div>
        </div>
        <nav className="mt-6 flex flex-col items-start">
          <Link
            href="/access"
            className="inline-flex min-h-11 items-center font-medium text-ink underline decoration-1 underline-offset-4 hover:decoration-2"
          >
            Doctors asking for access
          </Link>
          <Link
            href="/access-log"
            className="inline-flex min-h-11 items-center font-medium text-ink underline decoration-1 underline-offset-4 hover:decoration-2"
          >
            See who has seen your records
          </Link>
        </nav>
      </div>
    </AppPage>
  );
}
