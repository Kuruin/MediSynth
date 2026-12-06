import { cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConsentScreen } from "@/components/patient/consent";
import { MedicalIdScreen } from "@/components/patient/medical-id";
import {
  CURRENT_TERMS,
  DOCTOR,
  fakeApi,
  NEW_TERMS,
  NEW_USER,
  PATIENT,
  renderWithQuery,
  storedSessionAuth,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

describe("Processing consent", () => {
  it("names the purpose, the processors and storage in India, then records acceptance", async () => {
    const { api, consents } = fakeApi(PATIENT, { consent: "none" });
    renderWithQuery(<ConsentScreen auth={storedSessionAuth(true)} api={api} />);
    const user = userEvent.setup();

    await screen.findByRole("button", { name: /i agree/i });
    expect(screen.getByText(/organise your medical records/i)).toBeTruthy();
    expect(screen.getByText(/language model/i)).toBeTruthy();
    expect(screen.getByText(/text-to-speech/i)).toBeTruthy();
    expect(screen.getByText(/email/i)).toBeTruthy();
    expect(screen.getByText(/stored in India/i)).toBeTruthy();
    expect(screen.queryByText(/terms have changed/i)).toBeNull();

    await user.click(screen.getByRole("button", { name: /i agree/i }));

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/medical-id"),
    );
    expect(consents).toEqual([{ terms_version: CURRENT_TERMS }]);
  });

  it("asks a Patient to accept again when the terms have changed", async () => {
    const { api, consents } = fakeApi(PATIENT, { consent: "outdated" });
    renderWithQuery(<ConsentScreen auth={storedSessionAuth(true)} api={api} />);
    const user = userEvent.setup();

    expect(await screen.findByText(/terms have changed/i)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: /i agree/i }));

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/medical-id"),
    );
    expect(consents).toEqual([{ terms_version: NEW_TERMS }]);
  });

  it("sends a Patient who already accepted on to their Medical ID", async () => {
    const { api } = fakeApi(PATIENT);
    renderWithQuery(<ConsentScreen auth={storedSessionAuth(true)} api={api} />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/medical-id"),
    );
  });

  it("sends a user without a role to onboarding first", async () => {
    const { api } = fakeApi(NEW_USER, { consent: "none" });
    renderWithQuery(<ConsentScreen auth={storedSessionAuth(true)} api={api} />);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/onboarding"),
    );
  });

  it("sends a Doctor to the Doctor home: Doctors give no Processing consent", async () => {
    const { api, consents } = fakeApi(DOCTOR, { consent: "none" });
    renderWithQuery(<ConsentScreen auth={storedSessionAuth(true)} api={api} />);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
    expect(consents).toEqual([]);
  });

  it.each(["none", "outdated"] as const)(
    "keeps a Patient without current consent (%s) out of the Patient screens",
    async (consent) => {
      const { api } = fakeApi(PATIENT, { consent });
      renderWithQuery(
        <MedicalIdScreen auth={storedSessionAuth(true)} api={api} />,
      );

      await waitFor(() =>
        expect(router.replace).toHaveBeenCalledWith("/consent"),
      );
      expect(screen.queryByText("MS-7K3Q-92XD")).toBeNull();
    },
  );
});
