import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRequestsScreen } from "@/components/patient/access-requests";
import {
  DOCTOR,
  fakeApi,
  PATIENT,
  PENDING_REQUEST,
  renderWithQuery,
  storedSessionAuth,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

function renderScreen(api: ReturnType<typeof fakeApi>["api"]) {
  return renderWithQuery(
    <AccessRequestsScreen auth={storedSessionAuth(true)} api={api} />,
  );
}

describe("Access requests (Patient)", () => {
  it("shows who is asking, marked registration not verified", async () => {
    const { api } = fakeApi(PATIENT, {
      access: { requests: [PENDING_REQUEST] },
    });
    renderScreen(api);

    expect(await screen.findByText("Dr Meera Joshi")).toBeTruthy();
    expect(screen.getByText("General medicine")).toBeTruthy();
    expect(screen.getByText(/MMC-2011-04521/)).toBeTruthy();
    expect(screen.getByText(/Maharashtra Medical Council/)).toBeTruthy();
    expect(screen.getByText(/registration not verified/i)).toBeTruthy();
  });

  it("approves for 30 days unless the Patient picks another duration", async () => {
    const { api, calls } = fakeApi(PATIENT, {
      access: { requests: [PENDING_REQUEST] },
    });
    renderScreen(api);

    const duration = await screen.findByLabelText(/how long/i);
    expect((duration as HTMLSelectElement).value).toBe("30d");
    await userEvent.click(screen.getByRole("button", { name: /approve/i }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        path: `/access-requests/${PENDING_REQUEST.id}/approve`,
        body: { duration: "30d" },
      }),
    );
    expect(await screen.findByText(/no one is waiting/i)).toBeTruthy();
  });

  it("approves for the duration the Patient picks", async () => {
    const { api, calls } = fakeApi(PATIENT, {
      access: { requests: [PENDING_REQUEST] },
    });
    renderScreen(api);

    await userEvent.selectOptions(
      await screen.findByLabelText(/how long/i),
      "6 months",
    );
    await userEvent.click(screen.getByRole("button", { name: /approve/i }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        path: `/access-requests/${PENDING_REQUEST.id}/approve`,
        body: { duration: "6mo" },
      }),
    );
  });

  it("declines a request", async () => {
    const { api, calls } = fakeApi(PATIENT, {
      access: { requests: [PENDING_REQUEST] },
    });
    renderScreen(api);

    await userEvent.click(
      await screen.findByRole("button", { name: /decline/i }),
    );

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "POST",
        path: `/access-requests/${PENDING_REQUEST.id}/decline`,
        body: undefined,
      }),
    );
    expect(await screen.findByText(/no one is waiting/i)).toBeTruthy();
  });

  it("says so when no one is waiting", async () => {
    const { api } = fakeApi(PATIENT);
    renderScreen(api);

    expect(await screen.findByText(/no one is waiting/i)).toBeTruthy();
  });

  it("sends a Doctor to the Doctor home", async () => {
    const { api } = fakeApi(DOCTOR);
    renderScreen(api);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
  });

  it("asks a Patient without consent to accept the terms first", async () => {
    const { api, calls } = fakeApi(PATIENT, {
      consent: "none",
      access: { requests: [PENDING_REQUEST] },
    });
    renderScreen(api);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/consent"),
    );
    expect(screen.queryByText("Dr Meera Joshi")).toBeNull();
    expect(calls).toEqual([]);
  });
});
