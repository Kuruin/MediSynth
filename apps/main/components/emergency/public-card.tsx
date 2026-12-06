"use client";

import { useQuery } from "@tanstack/react-query";
import { CardTitle, EmergencyCardBody } from "@/components/emergency/card";
import { type ApiClient, fetchPublicEmergencyCard } from "@/lib/api/client";

/*
 * The public Emergency card (spec #23 story 25): what anyone who scans the
 * card's QR sees, without signing in. Mobile-first and readable at arm's
 * length. The API answers only for an active card's current QR token, with
 * only the fields the Patient chose to show, and logs each view.
 */

export function publicCardQueryKey(token: string) {
  return ["public-emergency-card", token] as const;
}

export function PublicEmergencyCardScreen({
  api,
  token,
}: {
  api: ApiClient;
  token: string;
}) {
  const card = useQuery({
    queryKey: publicCardQueryKey(token),
    queryFn: () => fetchPublicEmergencyCard(api, token),
    // Each fetch is a logged view: don't refetch behind the reader's back.
    staleTime: Infinity,
    refetchOnWindowFocus: false,
  });

  if (card.isPending) return <Notice>Loading the Emergency card…</Notice>;
  if (card.isError)
    return (
      <Notice>
        We couldn&apos;t load this Emergency card. Check the connection and try
        again.
      </Notice>
    );
  if (card.data === null)
    return (
      <Notice>
        This QR code isn&apos;t valid. The card may have been switched off, or
        its owner made a new QR code.
      </Notice>
    );

  const data = card.data;
  return (
    <article
      aria-label="Emergency card"
      className="w-full max-w-xl rounded-2xl border-2 border-ink bg-surface p-5 sm:p-8"
    >
      <EmergencyCardBody
        eyebrow={<CardTitle language={data.preferred_language} />}
        photoAlt={`Photo of ${data.identity.full_name}`}
        content={{
          identity: data.identity,
          fields: data.fields,
          photoUrl: data.photo_url,
          updatedAt: data.updated_at,
          language: data.preferred_language,
        }}
      />
      <p className="mt-6 border-t border-line pt-4 text-base text-ink-body">
        Typed by the patient and not checked by a doctor. MediSynth is not a
        diagnostic tool.
      </p>
    </article>
  );
}

function Notice({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="status"
      className="w-full max-w-xl rounded-2xl border border-line bg-surface p-6 text-xl text-ink"
    >
      {children}
    </p>
  );
}
