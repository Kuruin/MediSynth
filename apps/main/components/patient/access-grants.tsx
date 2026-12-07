"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useId, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  InlineError,
  Loading,
  Skeleton,
} from "@/components/ui/states";
import { StatusTag } from "@/components/ui/status-tag";
import {
  fetchGrants,
  revokeGrant,
  type ApiClient,
  type PatientGrant,
} from "@/lib/api/client";
import { formatDate } from "@/lib/dates";

export function accessGrantsQueryKey(userId: string | undefined) {
  return ["access-grants", userId] as const;
}

/**
 * The Doctors who can see the Patient's record now (their declared
 * registration, "not verified", and when access ends), each with a revoke
 * that asks for confirmation first. Render it only once the Patient has
 * passed the consent gate.
 */
export function AccessGrants({
  api,
  userId,
}: {
  api: ApiClient;
  userId: string | undefined;
}) {
  const headingId = useId();
  const grants = useQuery({
    queryKey: accessGrantsQueryKey(userId),
    queryFn: () => fetchGrants(api),
    enabled: userId !== undefined,
  });

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h2 id={headingId} className="text-heading text-ink">
        Doctors who can see your record
      </h2>
      {grants.isError ? (
        <ErrorState title="We couldn’t load who has access">
          Try again in a moment.
        </ErrorState>
      ) : !grants.data ? (
        <Loading label="Loading…">
          <Skeleton className="h-40 rounded-tile" />
        </Loading>
      ) : grants.data.length === 0 ? (
        <EmptyState title="No doctor can see your record.">
          When you approve a request, the doctor appears here with the date
          their access ends.
        </EmptyState>
      ) : (
        <ul className="flex flex-col gap-4">
          {grants.data.map((grant) => (
            <li key={grant.id}>
              <GrantItem api={api} userId={userId} grant={grant} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

/** A Doctor as they declared themselves: name, field, registration, not verified. */
export function DoctorSummary({
  doctor,
  children,
}: {
  doctor: PatientGrant["doctor"];
  children?: ReactNode;
}) {
  return (
    <article className="flex flex-col gap-4 rounded-tile border border-border p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="flex flex-col gap-1">
          <p className="text-body-lg font-semibold text-ink">
            {doctor.full_name}
          </p>
          <p className="text-body">{doctor.specialization}</p>
        </div>
        {doctor.registration_verified ? (
          <StatusTag tone="normal">Registration verified</StatusTag>
        ) : (
          <StatusTag tone="flagged">Registration not verified</StatusTag>
        )}
      </div>
      <dl className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <dt className="text-label font-normal text-muted">
            Registration number
          </dt>
          <dd className="text-ink tabular-nums">
            {doctor.registration_number}
          </dd>
        </div>
        <div className="flex flex-col gap-1">
          <dt className="text-label font-normal text-muted">
            Registration council
          </dt>
          <dd className="text-ink">{doctor.registration_council}</dd>
        </div>
      </dl>
      {children}
    </article>
  );
}

function GrantItem({
  api,
  userId,
  grant,
}: {
  api: ApiClient;
  userId: string | undefined;
  grant: PatientGrant;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const revoke = useMutation({
    mutationFn: () => revokeGrant(api, grant.id),
    onSettled: () =>
      queryClient.invalidateQueries({
        queryKey: accessGrantsQueryKey(userId),
      }),
  });
  const { doctor } = grant;

  return (
    <DoctorSummary doctor={doctor}>
      <p className="font-semibold text-ink tabular-nums">
        Can see your record until {formatDate(grant.expires_at)}
      </p>
      {confirming && (
        <p className="text-label font-normal text-body">
          {doctor.full_name} will stop seeing your record straight away.
        </p>
      )}
      <div className="flex flex-col gap-3 sm:flex-row">
        {confirming ? (
          <>
            <Button
              variant="destructive"
              loading={revoke.isPending}
              onClick={() => revoke.mutate()}
            >
              Yes, revoke
            </Button>
            <Button
              variant="secondary"
              disabled={revoke.isPending}
              onClick={() => setConfirming(false)}
            >
              Keep access
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            Revoke access
          </Button>
        )}
      </div>
      <InlineError>
        {revoke.isError ? "That didn't work. Refresh and try again." : null}
      </InlineError>
    </DoctorSummary>
  );
}
