"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { AppPage } from "@/components/patient/app-shell";
import { Button } from "@/components/ui/button";
import {
  EmptyState,
  ErrorState,
  Loading,
  Skeleton,
} from "@/components/ui/states";
import { useConsentGate } from "@/components/patient/consent";
import {
  type AccessLogAction,
  type AccessLogItem,
  type ApiClient,
  fetchAccessLog,
} from "@/lib/api/client";
import { formatDateTime } from "@/lib/dates";
import { Morph } from "@/components/ui/morph";

/**
 * What happened, in plain words, after the actor's name ("Dr Rao" + "viewed
 * your records"). One for every action in spec #23 §6.5: the type makes a new
 * action fail the type check until it has a label here.
 */
export const ACTION_LABELS: Record<AccessLogAction, string> = {
  "upload.create": "uploaded a file",
  "upload.delete": "deleted an uploaded file",
  "file.view": "opened an uploaded file",
  "record.view": "viewed your records",
  "finding.correct": "corrected a finding",
  "finding.delete": "deleted a finding",
  "request.create": "asked to see your records",
  "request.approve": "approved a doctor's request to see your records",
  "request.decline": "declined a doctor's request to see your records",
  "invite.create": "invited a doctor to see your records",
  "invite.accept": "accepted your invite to see your records",
  "grant.revoke": "ended a doctor's access to your records",
  "share_link.create": "created a Share link",
  "share_link.open": "opened your records",
  "share_link.revoke": "turned off a Share link",
  "emergency_card.update": "updated your Emergency card",
  "emergency_card.view": "viewed your Emergency card",
  "emergency_card.regenerate": "made a new Emergency card QR code",
  "consent.accept": "accepted the terms",
  "account.delete": "deleted the account",
};

/** Who did it: you, a named Doctor, a Share link holder, the public Emergency card. */
function actorLabel(actor: AccessLogItem["actor"]): string {
  switch (actor.type) {
    case "patient":
      return "You";
    case "doctor":
      return actor.name ?? "A doctor who has since deleted their account";
    case "share_link":
      return "Someone with a Share link";
    case "emergency_public":
      return "Someone using your Emergency card QR code";
    case "system":
      return "MediSynth";
  }
}

/** One Access log entry as a sentence, e.g. "Dr Kavita Rao viewed your records". */
export function describeAccess(entry: AccessLogItem): string {
  const what = ACTION_LABELS[entry.action] ?? "did something to your records";
  return `${actorLabel(entry.actor)} ${what}`;
}

export function accessLogQueryKey(userId: string | undefined) {
  return ["access-log", userId] as const;
}

/**
 * The Patient's Access log: who viewed or changed what, and when, newest
 * first, including Share link opens and Emergency card views.
 */
export function AccessLogScreen({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
}) {
  const { session, me } = useRoleGuard(auth, api, "patient");
  const consented = useConsentGate(api, session?.user.id, me.data?.role);

  const log = useInfiniteQuery({
    queryKey: accessLogQueryKey(session?.user.id),
    queryFn: ({ pageParam }) => fetchAccessLog(api, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: consented,
  });

  const title = "Access log";
  const description =
    "Everyone who has seen or changed your records, newest first.";
  if (log.isError || (session && me.isError)) {
    return (
      <AppPage title={title}>
        <ErrorState title="We couldn’t load your Access log">
          Try again in a moment.
        </ErrorState>
      </AppPage>
    );
  }
  if (!log.data)
    return (
      <AppPage title={title} description={description}>
        <Loading label="Loading…" className="flex flex-col gap-3">
          <Skeleton className="h-14 rounded-control" />
          <Skeleton className="h-14 rounded-control" />
          <Skeleton className="h-14 rounded-control" />
        </Loading>
      </AppPage>
    );

  const entries = log.data.pages.flatMap((p) => p.entries);
  return (
    <AppPage title={title} description={description}>
      <div className="flex max-w-reading flex-col gap-6">
        {entries.length === 0 ? (
          <EmptyState title="Nothing here yet.">
            When you, a doctor, a Share link or your Emergency card QR opens
            your record, it’s listed here.
          </EmptyState>
        ) : (
          <ol className="flex flex-col divide-y divide-border border-y border-border">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-col gap-1 py-4">
                <span className="text-ink">{describeAccess(e)}</span>
                <time
                  dateTime={e.at}
                  className="text-label font-normal text-muted tabular-nums"
                >
                  {formatDateTime(e.at)}
                </time>
              </li>
            ))}
          </ol>
        )}
        {log.hasNextPage ? (
          <Button
            variant="secondary"
            loading={log.isFetchingNextPage}
            onClick={() => void log.fetchNextPage()}
            className="self-start"
          >
            <Morph>{log.isFetchingNextPage ? "Loading…" : "Show older entries"}</Morph>
          </Button>
        ) : null}
      </div>
    </AppPage>
  );
}
