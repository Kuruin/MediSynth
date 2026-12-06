"use client";

import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { Card } from "@/components/form";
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
      <Card title="Your Medical ID">
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load your Medical ID. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!session || !medicalId) {
    return <Card title="Your Medical ID">Loading…</Card>;
  }
  return <MedicalIdCard medicalId={medicalId} />;
}

export function MedicalIdCard({ medicalId }: { medicalId: string }) {
  return (
    <Card title="Your Medical ID">
      <p className="mt-2 text-ink-body">
        Give this to a doctor so they can ask to see your records. You decide
        whether they can.
      </p>
      <p className="mt-6 text-center font-mono text-3xl font-semibold tracking-wider text-ink tabular-nums">
        {medicalId}
      </p>
      <div className="mt-6 flex justify-center">
        <div className="rounded-xl bg-white p-4">
          <QRCodeSVG
            value={medicalId}
            size={208}
            level="M"
            marginSize={0}
            role="img"
            aria-label={`QR code of your Medical ID, ${medicalId}`}
          />
        </div>
      </div>
      <nav className="mt-6 flex flex-col items-center">
        <Link
          href="/access"
          className="inline-flex min-h-12 items-center font-semibold text-ink underline underline-offset-4"
        >
          Doctors asking for access
        </Link>
        <Link
          href="/access-log"
          className="inline-flex min-h-12 items-center font-semibold text-ink underline underline-offset-4"
        >
          See who has seen your records
        </Link>
      </nav>
    </Card>
  );
}
