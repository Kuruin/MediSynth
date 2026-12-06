"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { homeFor, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { Button, Card, ErrorText } from "@/components/form";
import {
  acceptTerms,
  ApiError,
  fetchConsent,
  type ApiClient,
} from "@/lib/api/client";

/** Where a Patient goes once they have current Processing consent. */
const PATIENT_HOME = homeFor({ role: "patient" });

export function consentQueryKey(userId: string | undefined) {
  return ["consent", userId] as const;
}

/** `GET /consents/current`: the current terms and whether the user accepted them. */
export function useProcessingConsent(
  api: ApiClient,
  userId: string | undefined,
  enabled = true,
) {
  return useQuery({
    queryKey: consentQueryKey(userId),
    queryFn: () => fetchConsent(api),
    enabled: enabled && userId !== undefined,
  });
}

/**
 * For every Patient screen: sends a Patient without Processing consent to the
 * current terms version to `/consent`. Returns true once consent is confirmed.
 */
export function useConsentGate(
  api: ApiClient,
  userId: string | undefined,
  role: string | null | undefined,
): boolean {
  const router = useRouter();
  const consent = useProcessingConsent(api, userId, role === "patient");
  const accepted = consent.data ? consent.data.accepted_at !== null : undefined;
  useEffect(() => {
    if (accepted === false) router.replace("/consent");
  }, [accepted, router]);
  return accepted === true;
}

/** What a Patient agrees to: purpose, processors and where data is stored. */
export function TermsSummary() {
  return (
    <div className="flex flex-col gap-4 text-ink-body">
      <section>
        <h2 className="text-sm font-semibold text-ink">Why</h2>
        <p className="mt-1">
          MediSynth keeps the reports you upload so it can organise your medical
          records, explain them in plain words, and show them only to doctors
          you choose. It is not a diagnostic tool.
        </p>
      </section>
      <section>
        <h2 className="text-sm font-semibold text-ink">
          Services that process your data
        </h2>
        <ul className="mt-1 list-disc pl-5">
          <li>
            A large language model (AI) reads your reports to find test results
            and medicines.
          </li>
          <li>A text-to-speech service reads explanations aloud.</li>
          <li>An email service sends your sign-in codes.</li>
        </ul>
      </section>
      <section>
        <h2 className="text-sm font-semibold text-ink">Where</h2>
        <p className="mt-1">Your records are stored in India.</p>
      </section>
      <p className="text-sm text-ink-muted">
        To withdraw, delete your account: everything except the log of who
        viewed your records is deleted.
      </p>
    </div>
  );
}

/**
 * Processing consent: a new Patient accepts the current terms version before
 * using their records, and accepts again whenever the terms change.
 */
export function ConsentScreen({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange">;
  api: ApiClient;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const session = useAuthSession(auth);
  const userId = session?.user.id;
  const me = useMe(api, userId);
  const isPatient = me.data?.role === "patient";
  const consent = useProcessingConsent(api, userId, isPatient);
  const accepted = consent.data?.accepted_at != null;

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data && me.data.role !== "patient") {
      router.replace(homeFor(me.data));
    } else if (accepted) router.replace(PATIENT_HOME);
  }, [session, me.data, accepted, router]);

  const accept = useMutation({
    mutationFn: (version: string) => acceptTerms(api, version),
    onSuccess: (data) => {
      queryClient.setQueryData(consentQueryKey(userId), data);
    },
    onError: (error) => {
      // The terms changed while the screen was open: show the new version.
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({
          queryKey: consentQueryKey(userId),
        });
      }
    },
  });

  const title = "Before you start";
  if (session && (me.isError || consent.isError)) {
    return (
      <Card title={title}>
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load the terms. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (!consent.data || accepted) {
    return <Card title={title}>Loading…</Card>;
  }
  const { terms, previously_accepted_version } = consent.data;
  return (
    <Card title={title}>
      {previously_accepted_version !== null && (
        <p
          role="status"
          className="mt-2 rounded-xl bg-surface-soft p-3 text-ink"
        >
          Our terms have changed since you last agreed. Please read them and
          agree again to continue.
        </p>
      )}
      <p className="mt-2 text-ink-body">
        Read how MediSynth uses your data (terms version {terms.version}).
      </p>
      <div className="mt-6">
        <TermsSummary />
      </div>
      <div className="mt-6 flex flex-col gap-3">
        <ErrorText
          error={
            accept.isError
              ? accept.error instanceof ApiError && accept.error.status === 409
                ? "The terms were just updated. Please read them again."
                : "We couldn't save your answer. Try again."
              : null
          }
        />
        <Button
          type="button"
          disabled={accept.isPending}
          onClick={() => accept.mutate(terms.version)}
        >
          I agree
        </Button>
      </div>
    </Card>
  );
}
