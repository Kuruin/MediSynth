"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import {
  nextStop,
  meQueryKey,
  useAuthSession,
  useMe,
} from "@/components/auth/account";
import type { EmailAuth } from "@/components/auth/sign-in";
import { Button, Card, ErrorText, Field, inputClass } from "@/components/form";
import {
  ApiError,
  onboard,
  type ApiClient,
  type DoctorOnboarding,
  type PatientOnboarding,
} from "@/lib/api/client";

type Sex = PatientOnboarding["sex"];
type Language = PatientOnboarding["preferred_language"];
type Role = "patient" | "doctor";

const SEXES: { value: Sex; label: string }[] = [
  { value: "female", label: "Female" },
  { value: "male", label: "Male" },
  { value: "other", label: "Other" },
];

export const LANGUAGES: { value: Language; label: string; lang: string }[] = [
  { value: "en", label: "English", lang: "en" },
  { value: "hi", label: "हिन्दी · Hindi", lang: "hi" },
  { value: "mr", label: "मराठी · Marathi", lang: "mr" },
];

/**
 * First visit after sign-in: choose a role and enter a profile. A Patient gets
 * a Medical ID; a Doctor declares their registration. The role is chosen once.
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
    else if (me.data?.onboarded) router.replace(nextStop(me.data));
  }, [session, me.data, router]);

  if (session === undefined || me.isPending) {
    return <Card title="Set up your account">Loading…</Card>;
  }
  if (me.isError) {
    return (
      <Card title="Set up your account">
        <p className="mt-2 text-body">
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
  const [role, setRole] = useState<Role | null>(null);

  const create = useMutation({
    mutationFn: (body: PatientOnboarding | DoctorOnboarding) =>
      onboard(api, body),
    onSuccess: (me) => {
      queryClient.setQueryData(meQueryKey(userId), me);
      router.replace(nextStop(me));
    },
    onError: (error) => {
      // Already set up (e.g. in another tab): reload /me, which sends them on.
      if (error instanceof ApiError && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: meQueryKey(userId) });
      }
    },
  });

  return (
    <Card title="Set up your account">
      <div className="mt-6 flex flex-col gap-6">
        <fieldset className="flex flex-col gap-3">
          <legend className="mb-3 text-label text-ink">I am a</legend>
          <Choice
            name="role"
            checked={role === "patient"}
            onChange={() => setRole("patient")}
            hint="Keep your own medical records"
          >
            Patient
          </Choice>
          <Choice
            name="role"
            checked={role === "doctor"}
            onChange={() => setRole("doctor")}
            hint="View records that are shared with you"
          >
            Doctor
          </Choice>
          <p className="text-label font-normal text-muted">
            You can&apos;t change this later.
          </p>
        </fieldset>

        {role === "patient" && (
          <PatientForm
            pending={create.isPending}
            failed={create.isError}
            onSubmit={(body) => create.mutate(body)}
          />
        )}
        {role === "doctor" && (
          <DoctorForm
            pending={create.isPending}
            failed={create.isError}
            onSubmit={(body) => create.mutate(body)}
          />
        )}
      </div>
    </Card>
  );
}

function PatientForm({
  pending,
  failed,
  onSubmit,
}: {
  pending: boolean;
  failed: boolean;
  onSubmit: (body: PatientOnboarding) => void;
}) {
  const [fullName, setFullName] = useState("");
  const [dateOfBirth, setDateOfBirth] = useState("");
  const [sex, setSex] = useState<Sex | "">("");
  const [language, setLanguage] = useState<Language | null>(null);
  const today = new Date().toISOString().slice(0, 10);

  function submit(event: FormEvent) {
    event.preventDefault();
    if (sex === "" || language === null) return;
    onSubmit({
      role: "patient",
      full_name: fullName.trim(),
      date_of_birth: dateOfBirth,
      sex,
      preferred_language: language,
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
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
        <legend className="mb-3 text-label text-ink">Preferred language</legend>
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
          failed
            ? "We couldn't create your Medical ID. Check your details and try again."
            : null
        }
      />
      <Button disabled={pending}>Create my Medical ID</Button>
    </form>
  );
}

function DoctorForm({
  pending,
  failed,
  onSubmit,
}: {
  pending: boolean;
  failed: boolean;
  onSubmit: (body: DoctorOnboarding) => void;
}) {
  const [fullName, setFullName] = useState("");
  const [specialization, setSpecialization] = useState("");
  const [registrationNumber, setRegistrationNumber] = useState("");
  const [registrationCouncil, setRegistrationCouncil] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    onSubmit({
      role: "doctor",
      full_name: fullName.trim(),
      specialization: specialization.trim(),
      registration_number: registrationNumber.trim(),
      registration_council: registrationCouncil.trim(),
    });
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-6">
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
      <Field label="Specialization">
        <input
          required
          maxLength={200}
          placeholder="e.g. General medicine"
          value={specialization}
          onChange={(e) => setSpecialization(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Registration number">
        <input
          required
          maxLength={50}
          autoCapitalize="characters"
          spellCheck={false}
          value={registrationNumber}
          onChange={(e) => setRegistrationNumber(e.target.value)}
          className={inputClass}
        />
      </Field>
      <Field label="Registration council">
        <input
          required
          maxLength={200}
          placeholder="e.g. Maharashtra Medical Council"
          value={registrationCouncil}
          onChange={(e) => setRegistrationCouncil(e.target.value)}
          className={inputClass}
        />
      </Field>
      <p className="text-label font-normal text-muted">
        Patients will see your registration as not verified until MediSynth
        checks it. Being a Doctor doesn&apos;t show you any records: each
        Patient decides whether you can see theirs.
      </p>
      <ErrorText
        error={
          failed
            ? "We couldn't create your Doctor account. Check your details and try again."
            : null
        }
      />
      <Button disabled={pending}>Create my Doctor account</Button>
    </form>
  );
}

export function Choice({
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
      className={`flex min-h-10 items-center gap-3 rounded-control border border-border-strong px-4 py-3 text-base text-ink transition-[border-color,background-color] duration-150 hover:border-border-input has-checked:border-ink has-checked:bg-subtle has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-ink ${disabled ? "opacity-60" : "cursor-pointer"}`}
    >
      <input
        type="radio"
        name={name}
        checked={checked ?? false}
        onChange={onChange}
        disabled={disabled}
        required={required}
        className="size-5 shrink-0 accent-ink focus-visible:outline-none"
      />
      <span className="flex flex-col">
        <span lang={lang} className="font-medium">
          {children}
        </span>
        {hint && (
          <span className="text-label font-normal text-muted">{hint}</span>
        )}
      </span>
    </label>
  );
}
