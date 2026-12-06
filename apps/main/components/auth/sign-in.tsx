"use client";

import type { Session, SupabaseClient } from "@supabase/supabase-js";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { fetchMe, type ApiClient } from "@/lib/api/client";

/** The parts of Supabase Auth the sign-in screen uses (login only, ADR 0003). */
export type EmailAuth = Pick<
  SupabaseClient["auth"],
  "signInWithOtp" | "verifyOtp" | "signOut" | "onAuthStateChange"
>;

/**
 * Sign in by email (ADR 0007): one-time code or magic link, no password.
 * Once signed in, shows who the API says the user is (`GET /me`).
 */
export function SignIn({ auth, api }: { auth: EmailAuth; api: ApiClient }) {
  // undefined until supabase-js reports the stored session (if any).
  const [session, setSession] = useState<Session | null | undefined>();

  useEffect(() => {
    const { data } = auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [auth]);

  if (session === undefined) {
    return <Card title="Sign in">Loading…</Card>;
  }
  if (session === null) {
    return <EmailSignIn auth={auth} />;
  }
  return <SignedIn auth={auth} api={api} userId={session.user.id} />;
}

function EmailSignIn({ auth }: { auth: EmailAuth }) {
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await auth.signInWithOtp({
      email,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/sign-in`,
      },
    });
    setBusy(false);
    if (error) {
      setError("We couldn't send the email. Check the address and try again.");
    } else {
      setSentTo(email);
    }
  }

  async function verifyCode(event: FormEvent) {
    event.preventDefault();
    if (!sentTo) return;
    setBusy(true);
    setError(null);
    const { error } = await auth.verifyOtp({
      email: sentTo,
      token: code.trim(),
      type: "email",
    });
    setBusy(false);
    // On success supabase-js announces the session; <SignIn> switches view.
    if (error)
      setError("That code didn't work. Check it, or ask for a new one.");
  }

  if (sentTo === null) {
    return (
      <Card title="Sign in">
        <form onSubmit={sendCode} className="mt-6 flex flex-col gap-4">
          <Field label="Email">
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </Field>
          <ErrorText error={error} />
          <Button disabled={busy}>Email me a code</Button>
        </form>
        <p className="mt-4 text-sm text-ink-muted">
          No password. We email you a code and a sign-in link.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Check your email">
      <p className="mt-2 text-ink-body" aria-live="polite">
        We sent a code to <strong className="text-ink">{sentTo}</strong>. Enter
        it below, or open the link in the email on this device.
      </p>
      <form onSubmit={verifyCode} className="mt-6 flex flex-col gap-4">
        <Field label="Code">
          <input
            required
            autoComplete="one-time-code"
            inputMode="numeric"
            pattern="[0-9]*"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            className={`${inputClass} tracking-[0.3em]`}
          />
        </Field>
        <ErrorText error={error} />
        <Button disabled={busy}>Sign in</Button>
      </form>
      <button
        type="button"
        onClick={() => {
          setSentTo(null);
          setCode("");
          setError(null);
        }}
        className="mt-4 min-h-11 text-sm font-medium text-ink underline underline-offset-4"
      >
        Use a different email
      </button>
    </Card>
  );
}

function SignedIn({
  auth,
  api,
  userId,
}: {
  auth: EmailAuth;
  api: ApiClient;
  userId: string;
}) {
  const queryClient = useQueryClient();
  const me = useQuery({
    queryKey: ["me", userId],
    queryFn: () => fetchMe(api),
  });

  async function signOut() {
    await auth.signOut();
    queryClient.removeQueries({ queryKey: ["me"] });
  }

  return (
    <Card title="You're signed in">
      <p className="mt-2 text-ink-body" aria-live="polite">
        {me.isPending
          ? "Loading your account…"
          : me.isError
            ? "We couldn't load your account. Try again in a moment."
            : `Signed in as ${me.data.email ?? "your account"}`}
      </p>
      <div className="mt-6">
        <Button type="button" variant="secondary" onClick={signOut}>
          Sign out
        </Button>
      </div>
    </Card>
  );
}

const inputClass =
  "min-h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-base text-ink outline-none focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-ink/20";

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink">
        {title}
      </h1>
      {children}
    </div>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2 text-sm font-medium text-ink">
      {label}
      {children}
    </label>
  );
}

function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-accent-strong">
      {error}
    </p>
  );
}

function Button({
  children,
  variant = "primary",
  type = "submit",
  disabled,
  onClick,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary";
  type?: "submit" | "button";
  disabled?: boolean;
  onClick?: () => void;
}) {
  const look =
    variant === "primary"
      ? "bg-ink text-white hover:bg-ink/90"
      : "border border-line-strong bg-surface text-ink hover:bg-surface-soft";
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-12 w-full rounded-full px-6 text-base font-semibold transition-colors disabled:opacity-60 ${look}`}
    >
      {children}
    </button>
  );
}
