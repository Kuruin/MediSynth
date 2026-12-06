import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Onboarding } from "@/components/onboarding/onboarding";
import {
  fakeApi,
  NEW_USER,
  PATIENT,
  renderWithQuery,
  storedSessionAuth,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

describe("onboarding", () => {
  it("lets a new user become a Patient and sends them to their Medical ID", async () => {
    const { api, onboardings } = fakeApi(NEW_USER);
    renderWithQuery(<Onboarding auth={storedSessionAuth(true)} api={api} />);
    const user = userEvent.setup();

    await user.click(await screen.findByRole("radio", { name: /patient/i }));
    await user.type(screen.getByLabelText(/full name/i), "Asha Patil");
    await user.type(screen.getByLabelText(/date of birth/i), "1984-03-17");
    await user.selectOptions(screen.getByLabelText(/^sex/i), "female");
    await user.click(screen.getByRole("radio", { name: /marathi/i }));
    await user.click(
      screen.getByRole("button", { name: /create my medical id/i }),
    );

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/medical-id"),
    );
    expect(onboardings).toEqual([
      {
        role: "patient",
        full_name: "Asha Patil",
        date_of_birth: "1984-03-17",
        sex: "female",
        preferred_language: "mr",
      },
    ]);
  });

  it("does not offer the Doctor role yet", async () => {
    const { api } = fakeApi(NEW_USER);
    renderWithQuery(<Onboarding auth={storedSessionAuth(true)} api={api} />);

    const doctor = await screen.findByRole("radio", { name: /doctor/i });
    expect((doctor as HTMLInputElement).disabled).toBe(true);
  });

  it("sends a user who already has a role to their Medical ID", async () => {
    const { api, onboardings } = fakeApi(PATIENT);
    renderWithQuery(<Onboarding auth={storedSessionAuth(true)} api={api} />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/medical-id"),
    );
    expect(screen.queryByRole("radio", { name: /patient/i })).toBeNull();
    expect(onboardings).toEqual([]);
  });

  it("sends a signed-out visitor to sign in", async () => {
    const { api } = fakeApi(NEW_USER);
    renderWithQuery(<Onboarding auth={storedSessionAuth(false)} api={api} />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/sign-in"),
    );
  });
});
