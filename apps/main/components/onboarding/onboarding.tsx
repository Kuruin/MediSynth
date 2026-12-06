"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { meQueryKey, useAuthSession, useMe } from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { Button, Card, ErrorText, Field, inputClass } from "@/components/form";
import {
  ApiError,
  onboard,
  type ApiClient,
  type PatientOnboarding,
} from "@/lib/api/client";

type Sex = PatientOnboarding["sex"];
type Language = PatientOnboarding["preferred_language"];

const SEXES: { value: Sex; label: string }[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
];

const LANGUAGES: { value: Language; label: string; lang: string }[] = [
  { value: "en", label: "English", lang: "en" },
  { value: "hi", label: "हिन्दी · Hindi", lang: "hi" },
  { value: "mr", label: "मराठी · Marathi", lang: "mr" },
];

/**
 * First visit after sign-in: choose a role (Patient now; Doctor in a later
 * release), enter a profile, and get a Medical ID. The role is chosen once.
 */
export function Onboarding({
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

  useEffect(() => {
    if (session === null) router.replace("/sign-in");
    else if (me.data?.role === "patient") router.replace("/medical-id");
  }, [session, me.data, router]);

  if (session === undefined || me.isPending) {
    return <Card title="Set up your account">Loading…</Card>;
  }
  if (me.isError) {
    return (
      <Card title="Set up your account">
        <p className="mt-2 text-ink-body">
          We couldn&apos;t load your account. Try again in a moment.
        </p>
      </Card>
    );
  }
  if (me.data.onboarded) {
    return <Card title="Set up your account">Your account is ready.</Card>;
  }
  return <OnboardingForm api={api} userId={me.data.user_id} />;
}

function OnboardingForm({ api, userId }: { api: ApiClient; userId: string }) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [role, setRole] = useState<"patient" | null>(null);
  const [fullName, setFullName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [sex, setSex] = useState<Sex | "">("");
  const [language, setLanguage] = useState<Language | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  const create = useMutation({
    mutationFn: (body: PatientOnboarding) => onboard(api, body),
    onSuccess: (me) => {
      queryClient.setQueryData(meQueryKey(userId), me);
      router.replace("/medical-id");
    },
    onError: (error) => {
      // Already set up (e.g. in another tab): reload /me, which sends them on.
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: meQueryKey(userId) });
      }
    },
  });

  function submit(event: FormEvent) {
    event.preventDefault();
    if (role !== "patient" || sex === "" || language === null) return;
    create.mutate({
      role,
      full_name: fullName.trim(),
      date_of_birth: dateOfBirth,
      sex,
      preferred_language: language,
    });
  }

  return (
    <Card title="Set up your account">
      <form onSubmit={submit} className="mt-6 flex flex-col gap-6">
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-sm font-medium text-ink">I am a</legend>
          <Choice
            name="role"
            checked={role === "patient"}
            onChange={() => setRole("patient")}
            hint="Keep your own medical records"
          >
            Patient
          </Choice>
          <Choice name="role" disabled hint="Doctor accounts open soon">
            Doctor
          </Choice>
          <p className="text-sm text-ink-muted">
            You can&apos;t change this later.
          </p>
        </fieldset>

        {role === "patient" && (
          <>
            <Field label="Full name">
              <input
                required
                autoComplete="name"
                maxLength={200}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Date of birth">
              <input
                type="date"
                required
                autoComplete="bday"
                min="1900-01-01"
                max={today}
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className={inputClass}
              />
            </Field>
            <Field label="Sex">
              <select
                required
                value={sex}
                onChange={(e) => setSex(e.target.value as Sex)}
                className={inputClass}
              >
                <option value="" disabled>
                  Choose
                </option>
                {SEXES.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </select>
            </Field>
            <fieldset className="flex flex-col gap-3">
              <legend className="mb-3 text-sm font-medium text-ink">
                Preferred language
              </legend>
              {LANGUAGES.map((l) => (
                <Choice
                  key={l.value}
                  name="preferred_language"
                  required
                  checked={language === l.value}
                  onChange={() => setLanguage(l.value)}
                  lang={l.lang}
                >
                  {l.label}
                </Choice>
              ))}
            </fieldset>
            <ErrorText
              error={
                create.isError
                  ? "We couldn't create your Medical ID. Check your details and try again."
                  : null
              }
            />
            <Button disabled={create.isPending}>Create my Medical ID</Button>
          </>
        )}
      </form>
    </Card>
  );
}

function Choice({
  name,
  checked,
  onChange,
  disabled,
  required,
  hint,
  lang,
  children,
}: {
  name: string;
  checked?: boolean;
  onChange?: () => void;
  disabled?: boolean;
  required?: boolean;
  hint?: string;
  lang?: string;
  children: ReactNode;
}) {
  return (
    <label
      className={`flex min-h-12 items-center gap-3 rounded-xl border border-line-strong px-4 py-3 text-base text-ink has-checked:border-ink ${disabled ? "opacity-60" : "cursor-pointer"}`}
    >
      <input
        type="radio"
        name={name}
        checked={checked ?? false}
        onChange={onChange}
        disabled={disabled}
        required={required}
        className="size-5 accent-ink"
      />
      <span className="flex flex-col">
        <span lang={lang} className="font-medium">
          {children}
        </span>
        {hint && <span className="text-sm text-ink-muted">{hint}</span>}
      </span>
    </label>
  );
}
