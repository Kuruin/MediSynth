"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { ErrorText } from "@/components/form";
import { AppPage } from "@/components/patient/app-shell";
import { useConsentGate } from "@/components/patient/consent";
import { Button } from "@/components/ui/button";
import { ErrorState, Loading, Skeleton } from "@/components/ui/states";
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
  const { session, me } = useRoleGuard(auth, api, "patient");
  const userId = session?.user.id;
  const consented = useConsentGate(api, userId, me.data?.role);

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
      <ErrorState
        title="We couldn’t load your Timeline"
        action={
          <Button variant="secondary" onClick={() => timeline.refetch()}>
            Try again
          </Button>
        }
      >
        Check your connection, then try again.
      </ErrorState>
    );
  } else if (!timeline.data) {
    body = (
      <Loading label="Loading your Timeline" className="flex flex-col gap-6">
        <Skeleton className="h-12 rounded-control" />
        <Skeleton className="h-64 rounded-tile" />
        <Skeleton className="h-96 rounded-tile" />
      </Loading>
    );
  } else {
    body = (
      <>
        <Timeline
          timeline={timeline.data}
          listLabel="Your reports"
          emptyText="No reports yet. Upload one from Reports, and it appears here once it’s processed."
          summaryLanguage={me.data?.patient?.preferred_language}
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
    <AppPage
      title="Your Timeline"
      description="Your reports by the date on each report, newest first."
    >
      {body}
    </AppPage>
  );
}
