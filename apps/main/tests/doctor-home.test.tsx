import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DoctorHome } from "@/components/doctor/doctor-home";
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

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

describe("Doctor home", () => {
  it("shows the Doctor their registration, marked not verified", async () => {
    const { api } = fakeApi(DOCTOR);
    renderWithQuery(<DoctorHome auth={storedSessionAuth(true)} api={api} />);

    expect(await screen.findByText("Dr Meera Joshi")).toBeTruthy();
    expect(screen.getByText("General medicine")).toBeTruthy();
    expect(screen.getByText(/MMC-2011-04521/)).toBeTruthy();
    expect(screen.getByText(/Maharashtra Medical Council/)).toBeTruthy();
    expect(screen.getByText(/registration not verified/i)).toBeTruthy();
    expect(router.replace).not.toHaveBeenCalled();
  });

  it("sends a Patient to their own screens", async () => {
    const { api } = fakeApi(PATIENT);
    renderWithQuery(<DoctorHome auth={storedSessionAuth(true)} api={api} />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/medical-id"),
    );
    expect(screen.queryByText(/registration not verified/i)).toBeNull();
  });

  it("sends a user without a role to onboarding", async () => {
    const { api } = fakeApi(NEW_USER);
    renderWithQuery(<DoctorHome auth={storedSessionAuth(true)} api={api} />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/onboarding"),
    );
  });

  it("sends a signed-out visitor to sign in", async () => {
    const { api } = fakeApi(DOCTOR);
    renderWithQuery(<DoctorHome auth={storedSessionAuth(false)} api={api} />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/sign-in"),
    );
  });
});
