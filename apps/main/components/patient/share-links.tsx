"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { QRCodeSVG } from "qrcode.react";
import { useId, useState } from "react";
import { useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { AppPage } from "@/components/patient/app-shell";
import { useConsentGate } from "@/components/patient/consent";
import { Button } from "@/components/ui/button";
import { IconChevronRight, IconShare, IconUsers } from "@/components/ui/icons";
import { EmptyState, ErrorState, InlineError, Loading, Skeleton } from "@/components/ui/states";
import {
  type ApiClient,
  type CreatedShareLink,
  createShareLink,
  fetchShareLinks,
  revokeShareLink,
  type ShareDuration,
  type ShareLink,
} from "@/lib/api/client";
import { formatDateTime } from "@/lib/dates";

/*
 * Share links (spec #23 story 21): the Patient makes a link that lets anyone
 * holding it see their whole record, read-only, until it expires (1 hour,
 * 24 hours by default, or 7 days), shown as a QR code and a URL to copy. The
 * token is shown once: only its hash is stored. The Patient can turn any
 * working link off at once.
 */

export function shareLinksQueryKey(userId: string | undefined) {
  return ["share-links", userId] as const;
}

const DURATIONS: { value: ShareDuration; label: string }[] = [
  { value: "1h", label: "1 hour" },
  { value: "24h", label: "24 hours" },
  { value: "7d", label: "7 days" },
];

/** The URL a Share link opens; the token is in the fragment, which browsers
 * never send to the web host, so it stays out of its request logs. */
export function shareUrl(token: string) {
  return `${window.location.origin}/share#${token}`;
}

export function ShareLinksScreen({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
}) {
  const { session, me } = useRoleGuard(auth, api, "patient");
  const userId = session?.user.id;
  const consented = useConsentGate(api, userId, me.data?.role);

  return (
    <AppPage
      title="Share your record"
      description="Anyone with a Share link can see your whole record, read-only, without an account, until the link expires. Every time it is opened is recorded in your Access log."
    >
      {consented && userId ? (
        <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
          <CreateShareLink api={api} userId={userId} />
          <div className="flex flex-col gap-12">
            <WorkingLinks api={api} userId={userId} />
            <Link
              href="/access"
              className="group flex items-center gap-4 rounded-tile border border-border p-6 transition-colors duration-150 hover:border-border-strong"
            >
              <IconUsers size={24} className="shrink-0 text-ink" />
              <span className="flex flex-1 flex-col gap-1">
                <span className="text-body-lg font-semibold text-ink">Doctor access</span>
                <span className="text-body">
                  Doctors asking to see your record, and who has access now.
                </span>
              </span>
              <IconChevronRight size={20} className="text-muted rtl:-scale-x-100" />
            </Link>
          </div>
        </div>
      ) : session && me.isError ? (
        <ErrorState title="We couldn’t load this page">
          Check your connection, then reload the page.
        </ErrorState>
      ) : (
        <Loading label="Loading" className="flex flex-col gap-4">
          <Skeleton className="h-64 rounded-tile" />
        </Loading>
      )}
    </AppPage>
  );
}

function CreateShareLink({ api, userId }: { api: ApiClient; userId: string }) {
  const queryClient = useQueryClient();
  const [duration, setDuration] = useState<ShareDuration>("24h");
  const create = useMutation({
    mutationFn: () => createShareLink(api, duration),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: shareLinksQueryKey(userId) }),
  });

  return (
    <section className="flex flex-col gap-6 rounded-tile border border-border p-6 sm:p-8">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate();
        }}
        className="flex flex-col gap-6"
      >
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-heading text-ink">How long should it work?</legend>
          <div className="flex flex-wrap gap-3">
            {DURATIONS.map((d) => (
              <label
                key={d.value}
                className="inline-flex min-h-12 cursor-pointer items-center gap-3 rounded-control border border-border-strong px-4 text-base text-ink transition-colors duration-150 hover:border-border-input has-checked:border-ink has-checked:bg-subtle has-checked:outline-[0.5px] has-checked:outline-ink has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink"
              >
                <input
                  type="radio"
                  name="share-duration"
                  value={d.value}
                  checked={duration === d.value}
                  onChange={() => setDuration(d.value)}
                  className="size-5 accent-ink focus-visible:outline-none"
                />
                {d.label}
              </label>
            ))}
          </div>
        </fieldset>
        <Button type="submit" size="lg" loading={create.isPending} className="w-full sm:w-fit">
          {create.isPending ? null : <IconShare size={20} />}
          {create.isPending ? "Creating…" : "Create Share link"}
        </Button>
        <InlineError>
          {create.isError ? "We couldn’t create the link. Try again in a moment." : null}
        </InlineError>
      </form>
      {create.data && <NewLink link={create.data} />}
    </section>
  );
}

function NewLink({ link }: { link: CreatedShareLink }) {
  const url = shareUrl(link.token);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied("yes");
    } catch {
      setCopied("failed");
    }
  }

  return (
    <div className="flex flex-col gap-4 border-t border-border pt-6">
      <p className="text-body">
        Show this QR code or send the link. It works until{" "}
        <strong className="font-semibold text-ink tabular-nums">
          {formatDateTime(link.expires_at)}
        </strong>
        . It’s shown only now: make a new link if you lose it.
      </p>
      {/* The QR stays dark on white in both themes, so every scanner reads it. */}
      <div className="flex justify-center rounded-tile border border-border bg-white p-6">
        <QRCodeSVG
          value={url}
          size={208}
          level="M"
          marginSize={2}
          bgColor="#ffffff"
          fgColor="#111110"
          role="img"
          aria-label="QR code of your Share link"
        />
      </div>
      <p className="rounded-control bg-subtle px-4 py-3 text-label font-normal break-all text-ink">
        {url}
      </p>
      <Button variant="secondary" onClick={copy} className="w-full sm:w-fit">
        Copy link
      </Button>
      <p role="status" className="min-h-6 text-label font-normal text-body">
        {copied === "yes"
          ? "Link copied."
          : copied === "failed"
            ? "Couldn’t copy. Select the link above and copy it."
            : ""}
      </p>
    </div>
  );
}

function WorkingLinks({ api, userId }: { api: ApiClient; userId: string }) {
  const headingId = useId();
  const links = useQuery({
    queryKey: shareLinksQueryKey(userId),
    queryFn: () => fetchShareLinks(api),
  });

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-4">
      <h2 id={headingId} className="text-heading text-ink">
        Working links
      </h2>
      {links.isError ? (
        <ErrorState title="We couldn’t load your links">
          Try again in a moment.
        </ErrorState>
      ) : !links.data ? (
        <Loading label="Loading your links">
          <Skeleton className="h-24 rounded-tile" />
        </Loading>
      ) : links.data.length === 0 ? (
        <EmptyState title="No Share links are working">
          Links you create appear here until they expire or you turn them off.
        </EmptyState>
      ) : (
        <ul aria-labelledby={headingId} className="flex flex-col gap-3">
          {links.data.map((link) => (
            <li key={link.id}>
              <LinkItem api={api} userId={userId} link={link} />
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function LinkItem({
  api,
  userId,
  link,
}: {
  api: ApiClient;
  userId: string;
  link: ShareLink;
}) {
  const queryClient = useQueryClient();
  const [confirming, setConfirming] = useState(false);
  const revoke = useMutation({
    mutationFn: () => revokeShareLink(api, link.id),
    onSettled: () =>
      queryClient.invalidateQueries({ queryKey: shareLinksQueryKey(userId) }),
  });

  return (
    <article className="flex flex-col gap-4 rounded-tile border border-border p-6">
      <p className="text-ink tabular-nums">
        Made {formatDateTime(link.created_at)}. Works until{" "}
        <strong className="font-semibold">{formatDateTime(link.expires_at)}</strong>.
      </p>
      {confirming && (
        <p className="text-label font-normal text-body">
          Anyone with this link will stop seeing your record straight away.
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
              Yes, turn off
            </Button>
            <Button
              variant="secondary"
              disabled={revoke.isPending}
              onClick={() => setConfirming(false)}
            >
              Keep it
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => setConfirming(true)}>
            Turn off
          </Button>
        )}
      </div>
      <InlineError>
        {revoke.isError ? "That didn’t work. Refresh and try again." : null}
      </InlineError>
    </article>
  );
}
