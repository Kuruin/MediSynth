import { act, cleanup, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyPatientsScreen } from "@/components/doctor/my-patients";
import { RequestAccessScreen } from "@/components/doctor/request-access";
import type { Camera } from "@/components/doctor/qr-camera";
import {
  DOCTOR,
  fakeApi,
  GRANTED_PATIENT,
  PATIENT,
  renderWithQuery,
  storedSessionAuth,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

const PROBLEMS = "https://medisynth.app/problems";

/** A phone camera that "sees" whatever the test shows it. */
function fakeCamera(supported = true) {
  let show: ((code: string) => void) | undefined;
  const stop = vi.fn();
  const camera: Camera = {
    supported: () => supported,
    open: (_video, onCode) => {
      show = onCode;
      return stop;
    },
  };
  return {
    camera,
    stop,
    show: (code: string) => act(() => show?.(code)),
  };
}

describe("Request access (Doctor)", () => {
  it("asks the Patient with the typed Medical ID", async () => {
    const { api, calls } = fakeApi(DOCTOR);
    renderWithQuery(
      <RequestAccessScreen auth={storedSessionAuth(true)} api={api} />,
    );

    await userEvent.type(
      await screen.findByLabelText(/medical id/i),
      "MS-7K3Q-92XD",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /send request/i }),
    );

    expect(await screen.findByText(/request sent/i)).toBeTruthy();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/access-requests",
      body: { medical_id: "MS-7K3Q-92XD" },
    });
  });

  it("fills the Medical ID from a scanned QR code", async () => {
    const { api } = fakeApi(DOCTOR);
    const { camera, show, stop } = fakeCamera();
    renderWithQuery(
      <RequestAccessScreen
        auth={storedSessionAuth(true)}
        api={api}
        camera={camera}
      />,
    );

    await userEvent.click(
      await screen.findByRole("button", { name: /scan qr code/i }),
    );
    show("not a medical id");
    show("MS-7K3Q-92XD");

    const input = (await screen.findByLabelText(
      /medical id/i,
    )) as HTMLInputElement;
    expect(input.value).toBe("MS-7K3Q-92XD");
    expect(stop).toHaveBeenCalled();
  });

  it("offers typing when the phone cannot scan", async () => {
    const { api } = fakeApi(DOCTOR);
    renderWithQuery(
      <RequestAccessScreen
        auth={storedSessionAuth(true)}
        api={api}
        camera={fakeCamera(false).camera}
      />,
    );

    expect(await screen.findByLabelText(/medical id/i)).toBeTruthy();
    expect(screen.queryByRole("button", { name: /scan qr code/i })).toBeNull();
  });

  it.each([
    [404, "patient-not-found", /no patient has this medical id/i],
    [409, "request-pending", /already asked/i],
    [409, "already-granted", /already granted you access/i],
    [409, "recently-declined", /after 24 hours/i],
  ])("explains a %i %s answer", async (status, type, message) => {
    const { api } = fakeApi(DOCTOR, {
      access: { requestProblem: { status, type: `${PROBLEMS}/${type}` } },
    });
    renderWithQuery(
      <RequestAccessScreen auth={storedSessionAuth(true)} api={api} />,
    );

    await userEvent.type(
      await screen.findByLabelText(/medical id/i),
      "MS-7K3Q-92XD",
    );
    await userEvent.click(
      screen.getByRole("button", { name: /send request/i }),
    );

    expect((await screen.findByRole("alert")).textContent).toMatch(message);
  });

  it("sends a Patient to their own screens", async () => {
    const { api } = fakeApi(PATIENT);
    renderWithQuery(
      <RequestAccessScreen auth={storedSessionAuth(true)} api={api} />,
    );

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/medical-id"),
    );
  });
});

describe("My Patients (Doctor)", () => {
  it("lists the Patients who granted access, with the expiry date", async () => {
    const { api } = fakeApi(DOCTOR, {
      access: { patients: [GRANTED_PATIENT] },
    });
    renderWithQuery(
      <MyPatientsScreen auth={storedSessionAuth(true)} api={api} />,
    );

    expect(await screen.findByText("Asha Patil")).toBeTruthy();
    expect(screen.getByText("MS-7K3Q-92XD")).toBeTruthy();
    expect(screen.getByText(/until 5 Jan 2027/i)).toBeTruthy();
  });

  it("says so when no Patient has granted access", async () => {
    const { api } = fakeApi(DOCTOR);
    renderWithQuery(
      <MyPatientsScreen auth={storedSessionAuth(true)} api={api} />,
    );

    expect(await screen.findByText(/no patient has granted/i)).toBeTruthy();
  });

  it("sends a Patient to their own screens", async () => {
    const { api } = fakeApi(PATIENT);
    renderWithQuery(
      <MyPatientsScreen auth={storedSessionAuth(true)} api={api} />,
    );

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/medical-id"),
    );
  });
});
