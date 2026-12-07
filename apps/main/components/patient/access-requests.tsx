"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import {
  AccessGrants,
  accessGrantsQueryKey,
  DoctorSummary,
} from "@/components/patient/access-grants";
import { AppPage } from "@/components/patient/app-shell";
import { Button, ButtonLink } from "@/components/ui/button";
import { IconPlus } from "@/components/ui/icons";
import {
  EmptyState,
  ErrorState,
  InlineError,
  Loading,
  Skeleton,
} from "@/components/ui/states";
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
  const { session, me } = useRoleGuard(auth, api, "patient");
  const userId = session?.user.id;
  const consented = useConsentGate(api, userId, me.data?.role);
  const requests = useQuery({
    queryKey: accessRequestsQueryKey(userId),
    queryFn: () => fetchAccessRequests(api),
    enabled: consented && userId !== undefined,
  });

  const title = "Doctors asking for access";
  const description =
    "A doctor you approve can view your whole record, read-only, until the access ends. You can decline anyone you don’t know.";
  if (session && (me.isError || requests.isError)) {
    return (
      <AppPage title={title}>
        <ErrorState title="We couldn’t load your requests">
          Try again in a moment.
        </ErrorState>
      </AppPage>
    );
  }
  if (!session || !consented || !requests.data) {
    return (
      <AppPage title={title} description={description}>
        <Loading label="Loading…">
          <Skeleton className="h-64 rounded-tile" />
        </Loading>
      </AppPage>
    );
  }
  return (
    <AppPage
      title={title}
      description={description}
      actions={
        <ButtonLink href="/access/invite" variant="secondary">
          <IconPlus size={20} />
          Invite a doctor by email
        </ButtonLink>
      }
    >
      <div className="grid items-start gap-12 lg:grid-cols-2">
        <section
          aria-labelledby="waiting-heading"
          className="flex flex-col gap-4"
        >
          <h2 id="waiting-heading" className="text-heading text-ink">
            Waiting for your answer
          </h2>
          {requests.data.length === 0 ? (
            <EmptyState title="No one is waiting for an answer.">
              A doctor asks with your Medical ID. Their request appears here for
              you to approve or decline.
            </EmptyState>
          ) : (
            <ul className="flex flex-col gap-4">
              {requests.data.map((request) => (
                <li key={request.id}>
                  <RequestItem api={api} userId={userId} request={request} />
                </li>
              ))}
            </ul>
          )}
        </section>
        <AccessGrants api={api} userId={userId} />
      </div>
    </AppPage>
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
    <DoctorSummary doctor={doctor}>
      <div className="flex flex-col gap-2">
        <label htmlFor={durationId} className="text-label text-ink">
          How long they can see your record
        </label>
        <select
          id={durationId}
          className="min-h-10 w-full rounded-control border border-border-input bg-canvas pointer-coarse:min-h-11 px-4 text-base text-ink hover:border-ink focus-visible:border-ink"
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
      <div className="flex flex-col gap-3 sm:flex-row">
        <Button
          loading={approve.isPending}
          disabled={busy}
          onClick={() => approve.mutate()}
        >
          Approve
        </Button>
        <Button
          variant="secondary"
          loading={decline.isPending}
          disabled={busy}
          onClick={() => decline.mutate()}
        >
          Decline
        </Button>
      </div>
      <InlineError>
        {failed
          ? "That didn't work. The request may have expired; refresh and try again."
          : null}
      </InlineError>
    </DoctorSummary>
  );
}
