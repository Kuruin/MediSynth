import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { InviteDoctorScreen } from "@/components/patient/invite-doctor";
import {
  DOCTOR,
  fakeApi,
  OPEN_INVITE,
  PATIENT,
  renderWithQuery,
  storedSessionAuth,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

function renderScreen(api: ReturnType<typeof fakeApi>["api"]) {
  return renderWithQuery(
    <InviteDoctorScreen auth={storedSessionAuth(true)} api={api} />,
  );
}

describe("Inviting a Doctor (Patient)", () => {
  it("invites by email for 30 days unless the Patient picks another duration", async () => {
    const { api, calls } = fakeApi(PATIENT);
    renderScreen(api);
    const user = userEvent.setup();

    const duration = await screen.findByLabelText(/how long/i);
    expect((duration as HTMLSelectElement).value).toBe("30d");
    await user.type(
      screen.getByLabelText(/doctor's email/i),
      "dr.rao@clinic.example",
    );
    await user.selectOptions(duration, "6mo");
    await user.click(screen.getByRole("button", { name: /send invite/i }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        path: "/invites",
        body: { email: "dr.rao@clinic.example", duration: "6mo" },
      }),
    );
    expect(
      await screen.findByText(/invite sent to dr.rao@clinic.example/i),
    ).toBeTruthy();
    const list = screen.getByRole("list", { name: /open invites/i });
    expect(within(list).getByText("dr.rao@clinic.example")).toBeTruthy();
    expect(
      (screen.getByLabelText(/doctor's email/i) as HTMLInputElement).value,
    ).toBe("");
  });

  it("lists open invites and withdraws one", async () => {
    const { api, calls } = fakeApi(PATIENT, {
      invites: { open: [OPEN_INVITE] },
    });
    renderScreen(api);
    const user = userEvent.setup();

    expect(await screen.findByText(OPEN_INVITE.email)).toBeTruthy();
    expect(
      screen.getByText(/access for 30 days\. link works until 13 Dec 2026/i),
    ).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /withdraw/i }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "DELETE",
        path: `/invites/${OPEN_INVITE.id}`,
        body: undefined,
      }),
    );
    await waitFor(() =>
      expect(screen.queryByText(OPEN_INVITE.email)).toBeNull(),
    );
  });

  it("says the email holds no health information", async () => {
    renderScreen(fakeApi(PATIENT).api);

    expect(await screen.findByText(/no health information/i)).toBeTruthy();
  });

  it("sends a Doctor away to their home", async () => {
    renderScreen(fakeApi(DOCTOR).api);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
  });

  it("sends a Patient without consent to accept the terms first", async () => {
    const { api, calls } = fakeApi(PATIENT, { consent: "none" });
    renderScreen(api);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/consent"),
    );
    expect(calls).toEqual([]);
  });
});
