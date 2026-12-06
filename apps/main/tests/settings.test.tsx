import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SettingsScreen } from "@/components/patient/settings";
import {
  DOCTOR,
  fakeApi,
  PATIENT,
  renderWithQuery,
  storedSessionAuth,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

describe("Settings", () => {
  it("changes the Patient's preferred language and keeps it", async () => {
    const user = userEvent.setup();
    const fake = fakeApi(PATIENT); // preferred language Marathi
    renderWithQuery(
      <SettingsScreen auth={storedSessionAuth(true)} api={fake.api} />,
    );

    const marathi = await screen.findByRole("radio", { name: /marathi/i });
    expect((marathi as HTMLInputElement).checked).toBe(true);
    await user.click(screen.getByRole("radio", { name: /hindi/i }));
    await user.click(screen.getByRole("button", { name: "Save language" }));

    expect(await screen.findByText("Language saved.")).toBeTruthy();
    expect(fake.meChanges).toEqual([{ preferred_language: "hi" }]);
    const hindi = screen.getByRole("radio", { name: /hindi/i });
    expect((hindi as HTMLInputElement).checked).toBe(true);
  });

  it("deletes the account only after the Patient confirms, then signs out", async () => {
    const user = userEvent.setup();
    const auth = storedSessionAuth(true);
    const fake = fakeApi(PATIENT);
    renderWithQuery(<SettingsScreen auth={auth} api={fake.api} />);

    await user.click(
      await screen.findByRole("button", { name: "Delete my account" }),
    );
    expect(fake.accountDeletions).toBe(0);
    const warning = screen.getByRole("region", {
      name: /delete your account/i,
    });
    expect(warning.textContent).toMatch(/can't be undone/i);
    expect(warning.textContent).toMatch(/access log/i);
    expect(warning.textContent).toMatch(/doctors/i);

    await user.click(
      screen.getByRole("button", { name: "Yes, delete my account" }),
    );

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/"));
    expect(fake.accountDeletions).toBe(1);
    expect(auth.signOut).toHaveBeenCalled();
  });

  it("keeps the account when the Patient changes their mind", async () => {
    const user = userEvent.setup();
    const fake = fakeApi(PATIENT);
    renderWithQuery(
      <SettingsScreen auth={storedSessionAuth(true)} api={fake.api} />,
    );

    await user.click(
      await screen.findByRole("button", { name: "Delete my account" }),
    );
    await user.click(screen.getByRole("button", { name: "Keep my account" }));

    expect(fake.accountDeletions).toBe(0);
    expect(screen.queryByRole("button", { name: /yes, delete/i })).toBeNull();
  });

  it("says so when the deletion fails, and stays signed in", async () => {
    const user = userEvent.setup();
    const auth = storedSessionAuth(true);
    const fake = fakeApi(PATIENT, { deleteAccountFails: true });
    renderWithQuery(<SettingsScreen auth={auth} api={fake.api} />);

    await user.click(
      await screen.findByRole("button", { name: "Delete my account" }),
    );
    await user.click(
      screen.getByRole("button", { name: "Yes, delete my account" }),
    );

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /couldn't delete your account/i,
    );
    expect(auth.signOut).not.toHaveBeenCalled();
  });

  it("sends a Doctor to the Doctor home", async () => {
    const { api } = fakeApi(DOCTOR);
    renderWithQuery(
      <SettingsScreen auth={storedSessionAuth(true)} api={api} />,
    );

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
  });

  it("sends a signed-out visitor to sign in", async () => {
    const { api } = fakeApi(PATIENT);
    renderWithQuery(
      <SettingsScreen auth={storedSessionAuth(false)} api={api} />,
    );

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/sign-in"),
    );
  });
});
