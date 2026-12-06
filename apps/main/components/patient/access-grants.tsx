"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { formatDate } from "@/components/doctor/my-patients";
import { Button, ErrorText } from "@/components/form";
import {
  fetchGrants,
  revokeGrant,
  type ApiClient,
  type PatientGrant,
} from "@/lib/api/client";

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
    <section aria-labelledby={headingId} className="mt-8">
      <h2
        id={headingId}
        className="font-heading text-xl font-semibold text-ink"
      >
        Doctors who can see your record
      </h2>
      {grants.isError ? (
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load who has access. Try again in a moment.
        </p>
      ) : !grants.data ? (
        <p className="mt-2 text-ink-muted">Loading…</p>
      ) : grants.data.length === 0 ? (
        <p className="mt-2 text-ink-muted">No doctor can see your record.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-6">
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
      <p className="mt-3 text-ink-body">
        Can see your record until {formatDate(grant.expires_at)}
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        {confirming ? (
          <>
            <Button
              type="button"
              disabled={revoke.isPending}
              onClick={() => revoke.mutate()}
            >
              Yes, revoke
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={revoke.isPending}
              onClick={() => setConfirming(false)}
            >
              Keep access
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirming(true)}
          >
            Revoke access
          </Button>
        )}
      </div>
      {confirming && (
        <p className="mt-2 text-sm text-ink-body">
          {doctor.full_name} will stop seeing your record straight away.
        </p>
      )}
      <div className="mt-2">
        <ErrorText
          error={
            revoke.isError ? "That didn't work. Refresh and try again." : null
          }
        />
      </div>
    </article>
  );
}
