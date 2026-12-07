"use client";

import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo } from "react";
import type { EmailAuth } from "@/components/auth/sign-in";
import { SignIn } from "@/components/auth/sign-in";
import { AuthFrame } from "@/components/form";
import { AppShell } from "@/components/patient/app-shell";
import { PatientHome } from "@/components/patient/home";
import { createApiClient, type Upload } from "@/lib/api/client";
import {
  demoUploads,
  hugeUploads,
  oneUpload,
  PATIENT_ME,
  worstUploads,
} from "./fixtures";

const STATES = {
  demo: { label: "Demo", uploads: demoUploads },
  worst: { label: "Worst case", uploads: worstUploads },
  empty: { label: "Empty", uploads: () => [] as Upload[] },
  one: { label: "One", uploads: oneUpload },
  huge: { label: "1,000 rows", uploads: hugeUploads },
  signin: { label: "Sign-in", uploads: () => [] as Upload[] },
} as const;
type State = keyof typeof STATES;

const SESSION = {
  access_token: "dev",
  refresh_token: "dev",
  expires_in: 3600,
  token_type: "bearer",
  user: { id: PATIENT_ME.user_id, email: PATIENT_ME.email },
} as unknown as Session;

/** Supabase Auth stand-in: signed in or out, codes always send, never verify. */
function fakeAuth(signedIn: boolean): EmailAuth {
  return {
    signInWithOtp: async () => ({ data: {}, error: null }),
    verifyOtp: async () => ({ data: {}, error: { message: "invalid" } }),
    signOut: async () => ({ error: null }),
    onAuthStateChange: (cb: (e: AuthChangeEvent, s: Session | null) => void) => {
      queueMicrotask(() => cb("INITIAL_SESSION", signedIn ? SESSION : null));
      return { data: { subscription: { unsubscribe() {} } } };
    },
  } as unknown as EmailAuth;
}

/** The API stand-in: the fixture goes in where GET /uploads answers. */
function fakeApi(initial: Upload[]) {
  let uploads = [...initial];
  return createApiClient({
    baseUrl: "http://api.dev",
    getAccessToken: async () => "dev",
    fetch: async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname === "/me") return Response.json(PATIENT_ME);
      if (pathname === "/consents/current")
        return Response.json({
          terms: { version: "2026-12-06", published_at: "2026-12-06T00:00:00+05:30", text_url: "/terms" },
          accepted_at: "2026-12-06T10:00:00+05:30",
          previously_accepted_version: null,
        });
      if (request.method === "GET" && pathname === "/uploads") return Response.json(uploads);
      const retry = pathname.match(/^\/uploads\/([^/]+)\/retry$/);
      if (retry) {
        uploads = uploads.map((u) => (u.id === retry[1] ? { ...u, status: "queued", error: null } : u));
        return Response.json(uploads.find((u) => u.id === retry[1]));
      }
      const one = pathname.match(/^\/uploads\/([^/]+)$/);
      if (request.method === "DELETE" && one) {
        uploads = uploads.filter((u) => u.id !== one[1]);
        return new Response(null, { status: 202 });
      }
      return new Response(null, { status: 404 });
    },
  });
}

function Screen() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const raw = params.get("data");
  const state: State = raw && raw in STATES ? (raw as State) : "demo";

  // A fresh cache and API per state, so switching never shows the last fixture.
  const { client, api } = useMemo(
    () => ({ client: new QueryClient(), api: fakeApi(STATES[state].uploads()) }),
    [state],
  );

  return (
    <QueryClientProvider client={client} key={state}>
      {state === "signin" ? (
        <AuthFrame>
          <SignIn auth={fakeAuth(false)} api={api} />
        </AuthFrame>
      ) : (
        <AppShell>
          <PatientHome auth={fakeAuth(true)} api={api} sendFile={async () => {}} />
        </AppShell>
      )}
      <div
        hidden={params.has("shot")}
        role="radiogroup"
        aria-label="Data"
        style={{
          position: "fixed",
          insetInline: 0,
          bottom: 12,
          margin: "0 auto",
          width: "max-content",
          maxWidth: "calc(100vw - 16px)",
          overflowX: "auto",
          display: "flex",
          gap: 2,
          padding: 3,
          borderRadius: 10,
          background: "#e5e5e5",
          font: "12px system-ui, sans-serif",
          zIndex: 9999,
        }}
      >
        {(Object.keys(STATES) as State[]).map((key) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={key === state}
            onClick={() => router.replace(`${pathname}?data=${key}`)}
            style={{
              border: 0,
              borderRadius: 7,
              padding: "6px 10px",
              whiteSpace: "nowrap",
              cursor: "pointer",
              color: "#111",
              background: key === state ? "#fff" : "transparent",
              boxShadow: key === state ? "0 1px 2px rgb(0 0 0 / 0.15)" : "none",
            }}
          >
            {STATES[key].label}
          </button>
        ))}
      </div>
    </QueryClientProvider>
  );
}

export function BreakReports() {
  return (
    <Suspense>
      <Screen />
    </Suspense>
  );
}
