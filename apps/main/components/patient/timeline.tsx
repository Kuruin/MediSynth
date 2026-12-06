"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { ErrorText } from "@/components/form";
import { useConsentGate } from "@/components/patient/consent";
import { FindingActions } from "@/components/patient/finding-actions";
import { Timeline } from "@/components/record/timeline";
import { type ApiClient, fetchFileUrl, fetchTimeline } from "@/lib/api/client";

/** Opens a URL that is only known after an API call, in a new tab. */
export type OpenUrl = (getUrl: () => Promise<string>) => Promise<void>;

/**
 * Opens the tab straight away, inside the click (so phone browsers don't
 * block it as a pop-up), then points it at the URL once the API returns it.
 * Without a tab (pop-ups blocked), the current page goes there instead.
 */
export const openInNewTab: OpenUrl = async (getUrl) => {
  const tab = window.open("about:blank", "_blank");
  if (tab) tab.opener = null;
  try {
    const url = await getUrl();
    if (tab) tab.location.href = url;
    else window.location.assign(url);
  } catch (error) {
    tab?.close();
    throw error;
  }
};

export function timelineQueryKey(userId: string | undefined) {
  return ["timeline", userId] as const;
}

/** The Patient's own Timeline, with the original file of each Report. */
export function TimelineScreen({
  auth,
  api,
  openUrl = openInNewTab,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
  openUrl?: OpenUrl;
}) {
  const router = useRouter();
  const session = useAuthSession(auth);
  const userId = session?.user.id;
  const me = useMe(api, userId);
  const consented = useConsentGate(api, userId, me.data?.role);

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "patient") {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, router]);

  const timeline = useQuery({
    queryKey: timelineQueryKey(userId),
    queryFn: () => fetchTimeline(api),
    enabled: consented,
  });

  const open = useMutation({
    mutationFn: (uploadId: string) =>
      openUrl(async () => (await fetchFileUrl(api, uploadId)).url),
  });

  let body;
  if (timeline.isError || (session && me.isError)) {
    body = (
      <p className="text-ink-body">
        We couldn&apos;t load your Timeline. Try again in a moment.
      </p>
    );
  } else if (!timeline.data) {
    body = <p className="text-ink-body">Loading…</p>;
  } else {
    body = (
      <>
        <Timeline
          timeline={timeline.data}
          listLabel="Your reports"
          onOpenFile={(r) => open.mutate(r.upload_id)}
          openingUploadId={open.isPending ? open.variables : null}
          findingActions={(finding) => (
            <FindingActions
              api={api}
              finding={finding}
              queryKey={timelineQueryKey(userId)}
            />
          )}
        />
        <ErrorText
          error={
            open.error
              ? "We couldn't open that file. Try again in a moment."
              : null
          }
        />
      </>
    );
  }

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink">
          Your Timeline
        </h1>
        <p className="text-ink-body">
          Your reports by the date on each report, newest first.
        </p>
      </div>
      {body}
      <p className="text-sm">
        <Link
          href="/home"
          className="inline-flex min-h-11 items-center font-medium text-ink underline"
        >
          Back to your uploads
        </Link>
      </p>
    </div>
  );
}
