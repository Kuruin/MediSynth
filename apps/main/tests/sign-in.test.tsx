import type { AuthChangeEvent, Session } from "@supabase/supabase-js";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignIn, type EmailAuth } from "@/components/auth/sign-in";
import { createApiClient } from "@/lib/api/client";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

// The code boxes (input-otp) ask where the pointer is; jsdom has no layout.
if (!document.elementFromPoint) document.elementFromPoint = () => null;

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

const EMAIL = "visitor@example.com";
const USER_ID = "6f1c2a7e-4d1b-4c55-9a8e-0b3a2f9d1e77";
const GOOD_CODE = "123456";

function session(): Session {
  return {
    access_token: "token-for-visitor",
    refresh_token: "refresh",
    expires_in: 3600,
    token_type: "bearer",
    user: { id: USER_ID, email: EMAIL } as Session["user"],
  };
}

/** Supabase Auth as the browser sees it: emails a code, verifies it, signs out. */
function fakeAuth() {
  let listener:
    ((event: AuthChangeEvent, s: Session | null) => void) | undefined;
  let current: Session | null = null;
  const emit = (event: AuthChangeEvent, s: Session | null) =>
    act(() => {
      current = s;
      listener?.(event, s);
    });

  const auth = {
    signInWithOtp: vi.fn(async () => ({ data: {}, error: null })),
    verifyOtp: vi.fn(async ({ token }: { token: string }) => {
      if (token !== GOOD_CODE) {
        return {
          data: { session: null, user: null },
          error: { message: "Token has expired or is invalid" },
        };
      }
      const s = session();
      await emit("SIGNED_IN", s);
      return { data: { session: s, user: s.user }, error: null };
    }),
    signOut: vi.fn(async () => {
      await emit("SIGNED_OUT", null);
      return { error: null };
    }),
    onAuthStateChange: vi.fn(
      (cb: (event: AuthChangeEvent, s: Session | null) => void) => {
        listener = cb;
        queueMicrotask(() => cb("INITIAL_SESSION", null));
        return { data: { subscription: { unsubscribe: vi.fn() } } };
      },
    ),
  };
  return {
    auth: auth as unknown as EmailAuth,
    spies: auth,
    emit,
    accessToken: async () => current?.access_token,
  };
}

/** The API's GET /me, which only answers a request carrying the visitor's token. */
function fakeApi(role: "patient" | "doctor" | null) {
  const calls: Request[] = [];
  const fetch = async (request: Request) => {
    calls.push(request);
    const url = new URL(request.url);
    if (url.pathname !== "/me") return new Response(null, { status: 404 });
    if (request.headers.get("authorization") !== "Bearer token-for-visitor") {
      return new Response(null, { status: 401 });
    }
    return Response.json({
      user_id: USER_ID,
      email: EMAIL,
      role,
      onboarded: role !== null,
      patient: null,
      doctor: null,
    });
  };
  return { fetch, calls };
}

function renderSignIn(role: "patient" | "doctor" | null = null) {
  const { auth, spies, emit, accessToken } = fakeAuth();
  const { fetch, calls } = fakeApi(role);
  const api = createApiClient({
    baseUrl: "http://api.test",
    fetch,
    getAccessToken: accessToken,
  });

  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={queryClient}>
      <SignIn auth={auth} api={api} />
    </QueryClientProvider>,
  );
  return { spies, emit, calls, user: userEvent.setup() };
}

describe("sign in with email", () => {
  it("emails a code and signs the visitor in with it, then shows who they are", async () => {
    const { spies, user } = renderSignIn();

    await user.type(await screen.findByLabelText(/email/i), EMAIL);
    await user.click(screen.getByRole("button", { name: /email me a code/i }));

    expect(spies.signInWithOtp).toHaveBeenCalledWith({
      email: EMAIL,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${window.location.origin}/sign-in`,
      },
    });

    await user.type(await screen.findByLabelText(/code/i), GOOD_CODE);
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect(spies.verifyOtp).toHaveBeenCalledWith({
      email: EMAIL,
      token: GOOD_CODE,
      type: "email",
    });
    expect(await screen.findByText(`Signed in as ${EMAIL}`)).toBeTruthy();
  });

  it("keeps the visitor signed out when the code is wrong", async () => {
    const { user } = renderSignIn();

    await user.type(await screen.findByLabelText(/email/i), EMAIL);
    await user.click(screen.getByRole("button", { name: /email me a code/i }));
    await user.type(await screen.findByLabelText(/code/i), "999999");
    await user.click(screen.getByRole("button", { name: /^sign in$/i }));

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /code didn.t work/i,
    );
    expect(screen.queryByText(/signed in as/i)).toBeNull();
  });

  it("sends a new code to the same address when asked", async () => {
    const { spies, user } = renderSignIn();

    await user.type(await screen.findByLabelText(/email/i), EMAIL);
    await user.click(screen.getByRole("button", { name: /email me a code/i }));
    await user.click(
      await screen.findByRole("button", { name: /send a new code/i }),
    );

    await waitFor(() => expect(spies.signInWithOtp).toHaveBeenCalledTimes(2));
    expect(spies.signInWithOtp).toHaveBeenLastCalledWith(
      expect.objectContaining({ email: EMAIL }),
    );
    expect((await screen.findByRole("status")).textContent).toMatch(
      /new code/i,
    );
  });

  it("ties a failed send to the email field", async () => {
    const { spies, user } = renderSignIn();
    spies.signInWithOtp.mockResolvedValueOnce({
      data: {},
      error: { message: "rate limited" },
    } as never);

    const field = await screen.findByLabelText(/email/i);
    await user.type(field, EMAIL);
    await user.click(screen.getByRole("button", { name: /email me a code/i }));

    const alert = await screen.findByRole("alert");
    expect(field.getAttribute("aria-invalid")).toBe("true");
    expect(field.getAttribute("aria-describedby")).toBe(alert.id);
  });

  it("shows the signed-in user after the magic link brings them back", async () => {
    const { emit, calls } = renderSignIn();
    await screen.findByLabelText(/email/i);

    // supabase-js exchanges the ?code= from the magic link and announces the session.
    await emit("SIGNED_IN", session());

    expect(await screen.findByText(`Signed in as ${EMAIL}`)).toBeTruthy();
    expect(calls.map((r) => new URL(r.url).origin)).toEqual([
      "http://api.test",
    ]);
  });

  it("signs out back to the email form", async () => {
    const { emit, spies, user } = renderSignIn();
    await screen.findByLabelText(/email/i);
    await emit("SIGNED_IN", session());
    await screen.findByText(`Signed in as ${EMAIL}`);

    await user.click(screen.getByRole("button", { name: /sign out/i }));

    expect(spies.signOut).toHaveBeenCalled();
    expect(await screen.findByLabelText(/email/i)).toBeTruthy();
    expect(screen.queryByText(/signed in as/i)).toBeNull();
  });

  it("sends a signed-in user without a role to onboarding", async () => {
    const { emit } = renderSignIn(null);
    await screen.findByLabelText(/email/i);

    await emit("SIGNED_IN", session());

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/onboarding"),
    );
  });

  it("sends a signed-in Patient to their Medical ID", async () => {
    const { emit } = renderSignIn("patient");
    await screen.findByLabelText(/email/i);

    await emit("SIGNED_IN", session());

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/home"));
  });

  it("sends a signed-in Doctor to the Doctor home", async () => {
    const { emit } = renderSignIn("doctor");
    await screen.findByLabelText(/email/i);

    await emit("SIGNED_IN", session());

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
  });
});
