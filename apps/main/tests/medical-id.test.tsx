import { cleanup, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MedicalIdScreen } from "@/components/patient/medical-id";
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

describe("Medical ID", () => {
  it("shows the Patient their Medical ID and its QR code", async () => {
    const { api } = fakeApi(PATIENT);
    renderWithQuery(
      <MedicalIdScreen auth={storedSessionAuth(true)} api={api} />,
    );

    expect(await screen.findByText("MS-7K3Q-92XD")).toBeTruthy();
    const qr = screen.getByRole("img", { name: /qr code.*MS-7K3Q-92XD/i });
    expect(qr.querySelector("path")).toBeTruthy();
  });

  it("sends a user without a role to onboarding", async () => {
    const { api } = fakeApi(NEW_USER);
    renderWithQuery(
      <MedicalIdScreen auth={storedSessionAuth(true)} api={api} />,
    );

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/onboarding"),
    );
  });

  it("sends a Doctor to the Doctor home, not the Patient screens", async () => {
    const { api } = fakeApi(DOCTOR);
    renderWithQuery(
      <MedicalIdScreen auth={storedSessionAuth(true)} api={api} />,
    );

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
    expect(screen.queryByRole("img", { name: /qr code/i })).toBeNull();
  });

  it("sends a signed-out visitor to sign in", async () => {
    const { api } = fakeApi(PATIENT);
    renderWithQuery(
      <MedicalIdScreen auth={storedSessionAuth(false)} api={api} />,
    );

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/sign-in"),
    );
    expect(screen.queryByText("MS-7K3Q-92XD")).toBeNull();
  });
});
