"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useId, useState, type FormEvent } from "react";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { AppPage } from "@/components/patient/app-shell";
import { Loading, Skeleton } from "@/components/ui/states";
import { Button, ErrorText, Field, inputClass } from "@/components/form";
import { DURATIONS } from "@/components/patient/access-requests";
import { useConsentGate } from "@/components/patient/consent";
import {
  fetchInvites,
  inviteDoctor,
  revokeInvite,
  type ApiClient,
  type DoctorInvite,
  type GrantDuration,
} from "@/lib/api/client";
import { formatDate } from "@/lib/dates";

export function invitesQueryKey(userId: string | undefined) {
  return ["invites", userId] as const;
}

const durationLabel = (d: GrantDuration) =>
  DURATIONS.find((x) => x.value === d)?.label ?? d;

/**
 * A Patient invites a Doctor by email with a duration. The Doctor gets a
 * link; when they sign in as a Doctor and accept, they get access for that
 * long. Open invites are listed and can be withdrawn.
 */
export function InviteDoctorScreen({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
}) {
  const { session, me } = useRoleGuard(auth, api, "patient");
  const userId = session?.user.id;
  const consented = useConsentGate(api, userId, me.data?.role);
  const invites = useQuery({
    queryKey: invitesQueryKey(userId),
    queryFn: () => fetchInvites(api),
    enabled: consented && userId !== undefined,
  });

  const title = "Invite a doctor";
  if (session && (me.isError || invites.isError)) {
    return (
      <AppPage title={title}>
        <div className="flex max-w-reading flex-col">
          <p className="mt-2 text-body">
            We couldn&apos;t load your invites. Try again in a moment.
          </p>
        </div>
      </AppPage>
    );
  }
  if (!session || !consented || !invites.data) {
    return (
      <AppPage title={title}>
        <Loading label="Loading…">
          <Skeleton className="h-64 max-w-reading rounded-tile" />
        </Loading>
      </AppPage>
    );
  }
  return (
    <AppPage title={title}>
      <div className="flex max-w-reading flex-col">
        <p className="mt-2 text-body">
          We email your doctor a link. Once they sign in as a doctor and accept,
          they can view your whole record, read-only, for the time you choose.
          The email holds no health information.
        </p>
        <InviteForm api={api} userId={userId} />
        {invites.data.length > 0 && (
          <section className="mt-8">
            <h2 className="text-heading text-ink">Waiting to be accepted</h2>
            <ul aria-label="Open invites" className="mt-3 flex flex-col gap-4">
              {invites.data.map((invite) => (
                <li key={invite.id}>
                  <InviteItem api={api} userId={userId} invite={invite} />
                </li>
              ))}
            </ul>
          </section>
        )}
        <p className="mt-6 flex flex-wrap gap-x-6 gap-y-2 text-label font-normal">
          <Link
            href="/access"
            className="font-medium text-ink underline decoration-1 underline-offset-4 hover:decoration-2"
          >
            Doctors asking for access
          </Link>
          <Link
            href="/home"
            className="font-medium text-ink underline decoration-1 underline-offset-4 hover:decoration-2"
          >
            Home
          </Link>
        </p>
      </div>
    </AppPage>
  );
}

function InviteForm({
  api,
  userId,
}: {
  api: ApiClient;
  userId: string | undefined;
}) {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [duration, setDuration] = useState<GrantDuration>("30d");
  const durationId = useId();
  const send = useMutation({
    mutationFn: () => inviteDoctor(api, email.trim(), duration),
    onSuccess: () => {
      setEmail("");
      void queryClient.invalidateQueries({
        queryKey: invitesQueryKey(userId),
      });
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    send.mutate();
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
      <Field label="Doctor's email">
        <input
          type="email"
          required
          autoComplete="off"
          inputMode="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          className={inputClass}
        />
      </Field>
      <div className="flex flex-col gap-2">
        <label htmlFor={durationId} className="text-label text-ink">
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
      <ErrorText
        error={
          send.isError
            ? "We couldn't send the invite. Check the address and try again."
            : null
        }
      />
      <Button disabled={send.isPending}>Send invite</Button>
      {send.isSuccess && (
        <p className="text-label font-normal text-body" aria-live="polite">
          Invite sent to {send.data.email}.
        </p>
      )}
    </form>
  );
}

function InviteItem({
  api,
  userId,
  invite,
}: {
  api: ApiClient;
  userId: string | undefined;
  invite: DoctorInvite;
}) {
  const queryClient = useQueryClient();
  const withdraw = useMutation({
    mutationFn: () => revokeInvite(api, invite.id),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: invitesQueryKey(userId) }),
  });

  return (
    <article className="flex flex-col gap-2 rounded-control border border-border p-4">
      <p className="break-all font-medium text-ink">{invite.email}</p>
      <p className="text-label font-normal text-body">
        Access for {durationLabel(invite.duration)}. Link works until{" "}
        {formatDate(invite.expires_at)}.
      </p>
      <div>
        <Button
          type="button"
          variant="secondary"
          disabled={withdraw.isPending}
          onClick={() => withdraw.mutate()}
        >
          Withdraw invite
        </Button>
      </div>
      <ErrorText
        error={withdraw.isError ? "That didn't work. Try again." : null}
      />
    </article>
  );
}
