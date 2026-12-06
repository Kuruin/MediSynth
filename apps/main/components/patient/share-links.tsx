"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { useEffect, useId, useState } from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { Button, ErrorText } from "@/components/form";
import { useConsentGate } from "@/components/patient/consent";
import {
  type ApiClient,
  type CreatedShareLink,
  createShareLink,
  fetchShareLinks,
  revokeShareLink,
  type ShareDuration,
  type ShareLink,
} from "@/lib/api/client";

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

const dateTime = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  timeZone: "Asia/Kolkata",
});

/** "7 Dec 2026, 10:00 am" in India time. */
export function formatDateTime(iso: string): string {
  return dateTime.format(new Date(iso));
}

export function ShareLinksScreen({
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

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "patient") {
      router.replace(homeFor(me.data));
    }
  }, [session, me.data, router]);

  return (
    <div className="flex w-full max-w-2xl flex-col gap-4">
      <div className="flex flex-col gap-1">
        <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink">
          Share your record
        </h1>
        <p className="text-ink-body">
          Anyone with a Share link can see your whole record, read-only, without
          an account, until the link expires. Every time it is opened is
          recorded in your Access log.
        </p>
      </div>
      {consented && userId ? (
        <>
          <CreateShareLink api={api} userId={userId} />
          <WorkingLinks api={api} userId={userId} />
        </>
      ) : session && me.isError ? (
        <p className="text-ink-body">
          We couldn&apos;t load this page. Try again in a moment.
        </p>
      ) : (
        <p className="text-ink-body">Loading…</p>
      )}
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

function CreateShareLink({ api, userId }: { api: ApiClient; userId: string }) {
  const queryClient = useQueryClient();
  const [duration, setDuration] = useState<ShareDuration>("24h");
  const create = useMutation({
    mutationFn: () => createShareLink(api, duration),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: shareLinksQueryKey(userId) }),
  });

  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate();
        }}
        className="flex flex-col gap-4"
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="font-heading text-lg font-semibold text-ink">
            How long should it work?
          </legend>
          <div className="flex flex-wrap gap-2">
            {DURATIONS.map((d) => (
              <label
                key={d.value}
                className="inline-flex min-h-12 cursor-pointer items-center gap-2 rounded-full border border-line-strong px-4 text-ink has-[:checked]:border-ink has-[:checked]:bg-surface-soft"
              >
                <input
                  type="radio"
                  name="share-duration"
                  value={d.value}
                  checked={duration === d.value}
                  onChange={() => setDuration(d.value)}
                  className="size-4 accent-ink"
                />
                {d.label}
              </label>
            ))}
          </div>
        </fieldset>
        <Button disabled={create.isPending}>
          {create.isPending ? "Creating…" : "Create Share link"}
        </Button>
        <ErrorText
          error={
            create.isError
              ? "We couldn't create the link. Try again in a moment."
              : null
          }
        />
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
    <div className="mt-6 flex flex-col gap-3 border-t border-line pt-6">
      <p className="text-ink-body">
        Show this QR code or send the link. It works until{" "}
        <strong className="text-ink">{formatDateTime(link.expires_at)}</strong>.
        It is shown only now: make a new link if you lose it.
      </p>
      <div className="flex justify-center rounded-xl bg-surface p-4">
        <QRCodeSVG
          value={url}
          size={208}
          level="M"
          marginSize={2}
          role="img"
          aria-label="QR code of your Share link"
        />
      </div>
      <p className="break-all rounded-xl bg-surface-soft px-4 py-3 font-mono text-sm text-ink">
        {url}
      </p>
      <Button type="button" variant="secondary" onClick={copy}>
        Copy link
      </Button>
      <p role="status" className="min-h-5 text-sm text-ink-body">
        {copied === "yes"
          ? "Link copied."
          : copied === "failed"
            ? "Couldn't copy. Select the link above and copy it."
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
    <section aria-labelledby={headingId} className="mt-4">
      <h2
        id={headingId}
        className="font-heading text-xl font-semibold text-ink"
      >
        Working links
      </h2>
      {links.isError ? (
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load your links. Try again in a moment.
        </p>
      ) : !links.data ? (
        <p className="mt-2 text-ink-muted">Loading…</p>
      ) : links.data.length === 0 ? (
        <p className="mt-2 text-ink-muted">No Share links are working.</p>
      ) : (
        <ul aria-labelledby={headingId} className="mt-4 flex flex-col gap-4">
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
    <article className="rounded-xl border border-line p-4">
      <p className="text-ink">
        Made {formatDateTime(link.created_at)}. Works until{" "}
        <strong>{formatDateTime(link.expires_at)}</strong>.
      </p>
      <div className="mt-4 flex flex-col gap-3 sm:flex-row">
        {confirming ? (
          <>
            <Button
              type="button"
              disabled={revoke.isPending}
              onClick={() => revoke.mutate()}
            >
              Yes, turn off
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={revoke.isPending}
              onClick={() => setConfirming(false)}
            >
              Keep it
            </Button>
          </>
        ) : (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirming(true)}
          >
            Turn off
          </Button>
        )}
      </div>
      {confirming && (
        <p className="mt-2 text-sm text-ink-body">
          Anyone with this link will stop seeing your record straight away.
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
