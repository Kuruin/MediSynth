"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useState } from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { Button, Card, ErrorText, inputClass } from "@/components/form";
import {
  AccessGrants,
  accessGrantsQueryKey,
} from "@/components/patient/access-grants";
import { useConsentGate } from "@/components/patient/consent";
import {
  approveAccessRequest,
  declineAccessRequest,
  fetchAccessRequests,
  type ApiClient,
  type GrantDuration,
  type PendingAccessRequest,
} from "@/lib/api/client";

export const DURATIONS: { value: GrantDuration; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "6mo", label: "6 months" },
  { value: "1y", label: "1 year" },
];
const DEFAULT_DURATION: GrantDuration = "30d";

export function accessRequestsQueryKey(userId: string | undefined) {
  return ["access-requests", userId] as const;
}

/**
 * A Patient's pending Access requests: who is asking (their declared
 * registration, "not verified"), approve for a chosen duration, or decline.
 */
export function AccessRequestsScreen({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
}) {
  const router = useRouter();
  const session = useAuthSession(auth);
  const userId = session?.user.id;
  const me = useMe(api, userId);
  const consented = useConsentGate(api, userId, me.data?.role);
  const requests = useQuery({
    queryKey: accessRequestsQueryKey(userId),
    queryFn: () => fetchAccessRequests(api),
    enabled: consented && userId !== undefined,
  });

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "patient") {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, router]);

  const title = "Doctors asking for access";
  if (session && (me.isError || requests.isError)) {
    return (
      <Card title={title}>
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load your requests. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!session || !consented || !requests.data) {
    return <Card title={title}>Loading…</Card>;
  }
  return (
    <Card title={title}>
      <p className="mt-2 text-ink-body">
        A doctor you approve can view your whole record, read-only, until the
        access ends. You can decline anyone you don&apos;t know.
      </p>
      {requests.data.length === 0 ? (
        <p className="mt-6 text-ink-muted">No one is waiting for an answer.</p>
      ) : (
        <ul className="mt-6 flex flex-col gap-6">
          {requests.data.map((request) => (
            <li key={request.id}>
              <RequestItem api={api} userId={userId} request={request} />
            </li>
          ))}
        </ul>
      )}
      <AccessGrants api={api} userId={userId} />
      <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-sm">
        <Link href="/home" className="font-medium text-ink underline">
          Home
        </Link>
        <Link href="/medical-id" className="font-medium text-ink underline">
          Your Medical ID
        </Link>
        <Link href="/access/invite" className="font-medium text-ink underline">
          Invite a doctor by email
        </Link>
      </p>
    </Card>
  );
}

function RequestItem({
  api,
  userId,
  request,
}: {
  api: ApiClient;
  userId: string | undefined;
  request: PendingAccessRequest;
}) {
  const queryClient = useQueryClient();
  const [duration, setDuration] = useState<GrantDuration>(DEFAULT_DURATION);
  const durationId = useId();
  const done = () =>
    Promise.all([
      queryClient.invalidateQueries({
        queryKey: accessRequestsQueryKey(userId),
      }),
      queryClient.invalidateQueries({
        queryKey: accessGrantsQueryKey(userId),
      }),
    ]);
  const approve = useMutation({
    mutationFn: () => approveAccessRequest(api, request.id, duration),
    onSuccess: done,
  });
  const decline = useMutation({
    mutationFn: () => declineAccessRequest(api, request.id),
    onSuccess: done,
  });
  const busy = approve.isPending || decline.isPending;
  const failed = approve.isError || decline.isError;
  const { doctor } = request;

  return (
    <article className="rounded-xl border border-line p-4">
      <p className="font-heading text-lg font-semibold text-ink">
        {doctor.full_name}
      </p>
      <p className="text-ink-body">{doctor.specialization}</p>
      <dl className="mt-3 flex flex-col gap-2 text-sm">
        <div>
          <dt className="text-ink-muted">Registration number</dt>
          <dd className="font-mono text-ink">{doctor.registration_number}</dd>
        </div>
        <div>
          <dt className="text-ink-muted">Registration council</dt>
          <dd className="text-ink">{doctor.registration_council}</dd>
        </div>
      </dl>
      <p className="mt-3 inline-flex rounded-full border border-line-strong px-3 py-1 text-sm font-medium text-ink">
        {doctor.registration_verified
          ? "Registration verified"
          : "Registration not verified"}
      </p>
      <div className="mt-4 flex flex-col gap-2">
        <label htmlFor={durationId} className="text-sm font-medium text-ink">
          How long they can see your record
        </label>
        <select
          id={durationId}
          className={inputClass}
          value={duration}
          onChange={(e) => setDuration(e.target.value as GrantDuration)}
        >
          {DURATIONS.map((d) => (
            <option key={d.value} value={d.value}>
              {d.label}
            </option>
          ))}
        </select>
      </div>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        <Button type="button" disabled={busy} onClick={() => approve.mutate()}>
          Approve
        </Button>
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => decline.mutate()}
        >
          Decline
        </Button>
      </div>
      <div className="mt-2">
        <ErrorText
          error={
            failed
              ? "That didn't work. The request may have expired; refresh and try again."
              : null
          }
        />
      </div>
    </article>
  );
}
