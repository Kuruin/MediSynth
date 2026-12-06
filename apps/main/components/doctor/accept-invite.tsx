"use client";

import { useMutation } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { useAuthSession, useMe } from "@/components/auth/account";
import { clearReturnTo, rememberReturnTo } from "@/components/auth/return-to";
import type { EmailAuth } from "@/components/auth/sign-in";
import { formatDate } from "@/components/doctor/my-patients";
import { Button, Card, ErrorText } from "@/components/form";
import { acceptInvite, ApiProblem, type ApiClient } from "@/lib/api/client";

const PROBLEMS = "https://medisynth.app/problems";

const REFUSALS: Record<string, string> = {
  [`${PROBLEMS}/invite-expired`]:
    "This invite has expired. Ask the patient to send a new one.",
  [`${PROBLEMS}/invite-revoked`]: "The patient withdrew this invite.",
  [`${PROBLEMS}/invite-accepted`]: "This invite has already been accepted.",
  [`${PROBLEMS}/invite-wrong-email`]:
    "This invite was sent to a different email address. Sign out and sign in with the address the invite was sent to.",
  [`${PROBLEMS}/invite-not-found`]:
    "This invite link is not valid. Check you opened the whole link from the email.",
};

function refusal(error: unknown): string {
  return (
    (error instanceof ApiProblem && error.type && REFUSALS[error.type]) ||
    "We couldn't accept the invite. Try again in a moment."
  );
}

/**
 * The page an invite email links to (`/invite/<token>`). A signed-out
 * visitor signs in first and a new user onboards first; both come back here
 * (`return-to`). A Doctor accepts, which creates an Access grant for the
 * duration the Patient chose.
 */
export function AcceptInviteScreen({
  auth,
  api,
  token,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
  token: string;
}) {
  const router = useRouter();
  const session = useAuthSession(auth);
  const me = useMe(api, session?.user.id);
  const role = me.data?.role;
  const accept = useMutation({ mutationFn: () => acceptInvite(api, token) });

  useEffect(() => {
    const here = `/invite/${token}`;
    if (session === null) {
      rememberReturnTo(here);
      router.replace("/sign-in");
    } else if (me.data && me.data.role === null) {
      rememberReturnTo(here);
      router.replace("/onboarding");
    } else if (me.data) {
      clearReturnTo();
    }
  }, [session, me.data, token, router]);

  const title = "Invite to view records";
  if (session && me.isError) {
    return (
      <Card title={title}>
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load your account. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!session || !me.data || role === null) {
    return <Card title={title}>Loading…</Card>;
  }
  if (role !== "doctor") {
    return (
      <Card title={title}>
        <p className="mt-2 text-ink-body">
          This invite is for a doctor. You&apos;re signed in with a patient
          account: sign out, then sign in as the doctor the invite was sent to.
        </p>
        <p className="mt-6 text-sm">
          <Link href="/home" className="font-medium text-ink underline">
            Back to your home
          </Link>
        </p>
      </Card>
    );
  }
  if (accept.data) {
    const patient = accept.data;
    return (
      <Card title="Invite accepted">
        <p className="mt-2 text-ink-body" aria-live="polite">
          You can now view{" "}
          <strong className="text-ink">{patient.full_name}</strong>&apos;s
          records, read-only, until {formatDate(patient.expires_at)}.
        </p>
        <p className="mt-2 font-mono text-sm text-ink-body">
          {patient.medical_id}
        </p>
        <p className="mt-6 text-sm">
          <Link
            href="/doctor/patients"
            className="font-medium text-ink underline"
          >
            Your Patients
          </Link>
        </p>
      </Card>
    );
  }
  return (
    <Card title={title}>
      <p className="mt-2 text-ink-body">
        A patient invited you to view their health records, read-only. Accept to
        see who invited you and their records for the time they chose.
      </p>
      <div className="mt-6 flex flex-col gap-3">
        <Button
          type="button"
          disabled={accept.isPending}
          onClick={() => accept.mutate()}
        >
          Accept invite
        </Button>
        <ErrorText error={accept.isError ? refusal(accept.error) : null} />
      </div>
    </Card>
  );
}
