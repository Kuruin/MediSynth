import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignIn } from "@/components/auth/sign-in";
import { AcceptInviteScreen } from "@/components/doctor/accept-invite";
import { Onboarding } from "@/components/onboarding/onboarding";
import {
  DOCTOR,
  fakeApi,
  NEW_USER,
  PATIENT,
  renderWithQuery,
  storedSessionAuth,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

const TOKEN = "q3VxT0hS1bWm6Jw2c9k4Yf8Lr5Np7Dg0Ae1Zs3Uv6Xa";
const PROBLEMS = "https://medisynth.app/problems";

beforeEach(() => {
  router.replace.mockReset();
  localStorage.clear();
});
afterEach(cleanup);

function renderScreen(api: ReturnType<typeof fakeApi>["api"], signedIn = true) {
  return renderWithQuery(
    <AcceptInviteScreen
      auth={storedSessionAuth(signedIn)}
      api={api}
      token={TOKEN}
    />,
  );
}

describe("Accepting an invite (Doctor)", () => {
  it("accepts and shows whose records the Doctor can now see, and until when", async () => {
    const { api, calls } = fakeApi(DOCTOR);
    renderScreen(api);

    await userEvent.click(
      await screen.findByRole("button", { name: /accept/i }),
    );

    expect(await screen.findByText(/Asha Patil/)).toBeTruthy();
    expect(screen.getByText(/5 Jan 2027/)).toBeTruthy();
    expect(calls).toContainEqual({
      method: "POST",
      path: `/invites/${TOKEN}/accept`,
      body: undefined,
    });
    expect(
      screen.getByRole("link", { name: /your patients/i }).getAttribute("href"),
    ).toBe("/doctor/patients");
  });

  it.each([
    ["invite-expired", 410, /expired/i],
    ["invite-revoked", 410, /withdrew/i],
    ["invite-accepted", 410, /already been accepted/i],
    ["invite-wrong-email", 403, /different email/i],
    ["invite-not-found", 404, /not valid/i],
  ])("explains a refused invite (%s)", async (type, status, message) => {
    const { api } = fakeApi(DOCTOR, {
      invites: { acceptProblem: { status, type: `${PROBLEMS}/${type}` } },
    });
    renderScreen(api);

    await userEvent.click(
      await screen.findByRole("button", { name: /accept/i }),
    );

    expect(await screen.findByText(message)).toBeTruthy();
  });

  it("sends a signed-out visitor to sign in, then back to the invite", async () => {
    renderScreen(fakeApi(DOCTOR).api, false);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/sign-in"),
    );
    cleanup();
    router.replace.mockReset();

    renderWithQuery(
      <SignIn auth={storedSessionAuth(true)} api={fakeApi(DOCTOR).api} />,
    );
    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(`/invite/${TOKEN}`),
    );
  });

  it("sends a new user through onboarding, then back to the invite", async () => {
    renderScreen(fakeApi(NEW_USER).api);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/onboarding"),
    );
    cleanup();
    router.replace.mockReset();

    renderWithQuery(
      <Onboarding auth={storedSessionAuth(true)} api={fakeApi(NEW_USER).api} />,
    );
    const user = userEvent.setup();
    await user.click(await screen.findByRole("radio", { name: /doctor/i }));
    await user.type(screen.getByLabelText(/full name/i), "Dr Meera Joshi");
    await user.type(screen.getByLabelText(/specialization/i), "Medicine");
    await user.type(screen.getByLabelText(/registration number/i), "MMC-1");
    await user.type(screen.getByLabelText(/registration council/i), "MMC");
    await user.click(
      screen.getByRole("button", { name: /create my doctor account/i }),
    );

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith(`/invite/${TOKEN}`),
    );
  });

  it("tells a Patient account the invite is for a Doctor", async () => {
    const { api, calls } = fakeApi(PATIENT);
    renderScreen(api);

    expect(await screen.findByText(/for a doctor/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /accept/i })).toBeNull();
    expect(calls).toEqual([]);
  });

  it("goes home normally once the invite has been opened", async () => {
    renderScreen(fakeApi(DOCTOR).api);
    await screen.findByRole("button", { name: /accept/i });
    cleanup();

    renderWithQuery(
      <SignIn auth={storedSessionAuth(true)} api={fakeApi(DOCTOR).api} />,
    );
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
  });
});
