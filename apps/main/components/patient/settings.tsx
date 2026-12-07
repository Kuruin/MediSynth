"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { meQueryKey, useRoleGuard } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { AppPage } from "@/components/patient/app-shell";
import { Loading, Skeleton } from "@/components/ui/states";
import { Button, ErrorText } from "@/components/form";
import { Choice, LANGUAGES } from "@/components/onboarding/onboarding";
import {
  type ApiClient,
  changeLanguage,
  deleteAccount,
  type Language,
} from "@/lib/api/client";
import { Morph } from "@/components/ui/morph";

/**
 * The Patient's settings (spec §9): their preferred language, and deleting
 * their account. Not consent-gated: withdrawing Processing consent means
 * deleting the account, so a Patient can always get here.
 */
export function SettingsScreen({
  auth,
  api,
}: {
  auth: Pick<EmailAuth, "onAuthStateChange" | "signOut">;
  api: ApiClient;
}) {
  const router = useRouter();
  const { session, me } = useRoleGuard(auth, api, "patient");
  const userId = session?.user.id;

  const patient = me.data?.patient;
  if (session && me.isError) {
    return (
      <AppPage title={"Settings"}>
        <div className="flex max-w-reading flex-col">
          <p className="mt-2 text-body">
            We couldn&apos;t load your settings. Try again in a moment.
          </p>
        </div>
      </AppPage>
    );
  }
  if (!session || !patient)
    return (
      <AppPage title={"Settings"}>
        <Loading label="Loading…">
          <Skeleton className="h-64 max-w-reading rounded-tile" />
        </Loading>
      </AppPage>
    );
  return (
    <AppPage title={"Settings"}>
      <div className="flex max-w-reading flex-col">
        <LanguageForm
          api={api}
          userId={userId}
          current={patient.preferred_language}
        />
        <DeleteAccount
          api={api}
          onDeleted={async () => {
            await auth.signOut();
            router.replace("/");
          }}
        />
        <p className="mt-8 text-label font-normal">
          <Link
            href="/home"
            className="font-medium text-ink underline decoration-1 underline-offset-4 hover:decoration-2"
          >
            Back to your home
          </Link>
        </p>
      </div>
    </AppPage>
  );
}

function LanguageForm({
  api,
  userId,
  current,
}: {
  api: ApiClient;
  userId: string | undefined;
  current: Language;
}) {
  const queryClient = useQueryClient();
  const [language, setLanguage] = useState<Language>(current);
  const save = useMutation({
    mutationFn: (chosen: Language) => changeLanguage(api, chosen),
    onSuccess: (me) => queryClient.setQueryData(meQueryKey(userId), me),
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    save.mutate(language);
  }

  return (
    <form onSubmit={submit} className="mt-6 flex flex-col gap-4">
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-label text-ink">Preferred language</legend>
        {LANGUAGES.map((l) => (
          <Choice
            key={l.value}
            name="preferred_language"
            checked={language === l.value}
            onChange={() => {
              setLanguage(l.value);
              save.reset();
            }}
            lang={l.lang}
          >
            {l.label}
          </Choice>
        ))}
      </fieldset>
      <ErrorText
        error={
          save.isError
            ? "We couldn't save your language. Try again in a moment."
            : null
        }
      />
      {save.isSuccess ? (
        <p role="status" className="text-label font-normal text-body">
          Language saved.
        </p>
      ) : null}
      <Button disabled={save.isPending || language === current}>
        Save language
      </Button>
    </form>
  );
}

function DeleteAccount({
  api,
  onDeleted,
}: {
  api: ApiClient;
  onDeleted: () => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const remove = useMutation({
    mutationFn: () => deleteAccount(api),
    onSuccess: onDeleted,
  });

  return (
    <section
      aria-labelledby="delete-account"
      className="mt-10 border-t border-border pt-6"
    >
      <h2 id="delete-account" className="text-heading text-ink">
        Delete your account
      </h2>
      <p className="mt-2 text-body">
        Withdrawing your consent to processing your records means deleting your
        account.
      </p>
      {confirming ? (
        <div className="mt-4 rounded-control border border-border p-4">
          <p className="text-body">
            All doctors and share links lose access straight away, and your
            emergency card stops working. Your reports, files and details are
            then permanently deleted. Only your access log is kept, as a record
            of who saw your records. This can&apos;t be undone.
          </p>
          <div className="mt-3 flex flex-col gap-3 sm:flex-row">
            <Button
              type="button"
              disabled={remove.isPending}
              onClick={() => remove.mutate()}
            >
              <Morph>{remove.isPending ? "Deleting…" : "Yes, delete my account"}</Morph>
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={remove.isPending}
              onClick={() => setConfirming(false)}
            >
              Keep my account
            </Button>
          </div>
          <div className="mt-2">
            <ErrorText
              error={
                remove.isError
                  ? "We couldn't delete your account. Try again in a moment."
                  : null
              }
            />
          </div>
        </div>
      ) : (
        <div className="mt-4">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setConfirming(true)}
          >
            Delete my account
          </Button>
        </div>
      )}
    </section>
  );
}
