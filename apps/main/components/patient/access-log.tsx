"use client";

import { useInfiniteQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { Button, Card } from "@/components/form";
import { useConsentGate } from "@/components/patient/consent";
import {
  type AccessLogAction,
  type AccessLogItem,
  type ApiClient,
  fetchAccessLog,
} from "@/lib/api/client";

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

const when = new Intl.DateTimeFormat("en-IN", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Kolkata",
});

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
  const router = useRouter();
  const session = useAuthSession(auth);
  const me = useMe(api, session?.user.id);
  const consented = useConsentGate(api, session?.user.id, me.data?.role);

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "patient") {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, router]);

  const log = useInfiniteQuery({
    queryKey: accessLogQueryKey(session?.user.id),
    queryFn: ({ pageParam }) => fetchAccessLog(api, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.next_cursor ?? undefined,
    enabled: consented,
  });

  if (log.isError || (session && me.isError)) {
    return (
      <Card title="Access log">
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load your Access log. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!log.data) return <Card title="Access log">Loading…</Card>;

  const entries = log.data.pages.flatMap((p) => p.entries);
  return (
    <Card title="Access log">
      <p className="mt-2 text-ink-body">
        Everyone who has seen or changed your records, newest first.
      </p>
      {entries.length === 0 ? (
        <p className="mt-6 text-ink-body">Nothing here yet.</p>
      ) : (
        <ol className="mt-6 flex flex-col divide-y divide-line">
          {entries.map((e) => (
            <li key={e.id} className="flex flex-col gap-1 py-3">
              <span className="text-base text-ink">{describeAccess(e)}</span>
              <time
                dateTime={e.at}
                className="text-sm text-ink-body tabular-nums"
              >
                {when.format(new Date(e.at))}
              </time>
            </li>
          ))}
        </ol>
      )}
      {log.hasNextPage ? (
        <div className="mt-6">
          <Button
            type="button"
            variant="secondary"
            disabled={log.isFetchingNextPage}
            onClick={() => void log.fetchNextPage()}
          >
            {log.isFetchingNextPage ? "Loading…" : "Show older entries"}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
