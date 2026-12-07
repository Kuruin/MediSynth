"use client";

import type { SupabaseClient } from "@supabase/supabase-js";
import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { nextStop, useAuthSession, useMe } from "@/components/auth/account";
import { Button, Card, ErrorText, Field, inputClass } from "@/components/form";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import type { ApiClient } from "@/lib/api/client";

/** Supabase Auth sends 6-digit codes. */
const CODE_LENGTH = 6;

/** The parts of Supabase Auth the sign-in screen uses (login only, ADR 0003). */
export type EmailAuth = Pick<
  SupabaseClient["auth"],
  "signInWithOtp" | "verifyOtp" | "signOut" | "onAuthStateChange"
>;

/**
 * Sign in by email (ADR 0007): one-time code or magic link, no password.
 * Once signed in, sends the user on by `GET /me`: to onboarding until they
 * have a role, then a Patient to their Medical ID.
 */
export function SignIn({ auth, api }: { auth: EmailAuth; api: ApiClient }) {
  const session = useAuthSession(auth);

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
  const [resent, setResent] = useState(false);

  function emailCode(to: string) {
    return auth.signInWithOtp({
      email: to,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/sign-in`,
      },
    });
  }

  async function sendCode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error } = await emailCode(email);
    setBusy(false);
    if (error) {
      setError("We couldn’t send the email. Check the address and try again.");
    } else {
      setSentTo(email);
    }
  }

  async function resendCode() {
    if (!sentTo) return;
    setBusy(true);
    setError(null);
    setResent(false);
    setCode("");
    const { error } = await emailCode(sentTo);
    setBusy(false);
    if (error) setError("We couldn’t send a new code. Try again in a moment.");
    else setResent(true);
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
    if (error) setError("That code didn’t work. Check it, or send a new code.");
  }

  if (sentTo === null) {
    return (
      <Card title="Sign in">
        <form onSubmit={sendCode} className="mt-6 flex flex-col gap-4">
          <Field label="Email">
            <input
              type="email"
              required
              maxLength={254}
              autoComplete="email"
              inputMode="email"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "email-error" : undefined}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={inputClass}
            />
          </Field>
          <ErrorText error={error} id="email-error" />
          <Button disabled={busy}>Email me a code</Button>
        </form>
        <p className="mt-4 text-label font-normal text-muted">
          No password. We email you a code and a sign-in link.
        </p>
      </Card>
    );
  }

  return (
    <Card title="Check your email">
      <p id="code-help" className="mt-2 text-body">
        We sent a code to{" "}
        <strong className="text-ink [overflow-wrap:anywhere]">{sentTo}</strong>.
        Enter it below, or open the link in the email on this device.
      </p>
      <form onSubmit={verifyCode} className="mt-6 flex flex-col gap-4">
        <div className="flex flex-col gap-2">
          <label htmlFor="sign-in-code" className="text-label text-ink">
            Code
          </label>
          <InputOTP
            id="sign-in-code"
            required
            autoFocus
            autoComplete="one-time-code"
            maxLength={CODE_LENGTH}
            value={code}
            onChange={setCode}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? "code-help code-error" : "code-help"}
          >
            <InputOTPGroup>
              {Array.from({ length: CODE_LENGTH }, (_, i) => (
                <InputOTPSlot key={i} index={i} />
              ))}
            </InputOTPGroup>
          </InputOTP>
        </div>
        <ErrorText error={error} id="code-error" />
        <p role="status" className="text-label font-normal text-muted">
          {resent ? "We sent a new code. Use the newest one." : null}
        </p>
        <Button disabled={busy}>Sign in</Button>
      </form>
      <div className="mt-4 flex flex-wrap gap-x-6">
        <button
          type="button"
          disabled={busy}
          onClick={resendCode}
          className="min-h-11 text-label text-ink underline decoration-1 underline-offset-4 hover:decoration-2 disabled:text-muted"
        >
          Send a new code
        </button>
        <button
          type="button"
          onClick={() => {
            setSentTo(null);
            setCode("");
            setError(null);
            setResent(false);
          }}
          className="min-h-11 text-label text-ink underline decoration-1 underline-offset-4 hover:decoration-2"
        >
          Use a different email
        </button>
      </div>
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
  const router = useRouter();
  const me = useMe(api, userId);

  // Where a signed-in user belongs: onboarding until they have a role.
  useEffect(() => {
    if (me.data) router.replace(nextStop(me.data));
  }, [me.data, router]);

  async function signOut() {
    await auth.signOut();
    queryClient.removeQueries({ queryKey: ["me"] });
  }

  return (
    <Card title="You’re signed in">
      <p className="mt-2 text-body [overflow-wrap:anywhere]" aria-live="polite">
        {me.isPending
          ? "Loading your account…"
          : me.isError
            ? "We couldn’t load your account. Try again in a moment."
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
