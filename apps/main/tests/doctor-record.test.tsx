import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MyPatientsScreen } from "@/components/doctor/my-patients";
import { PatientRecordScreen } from "@/components/doctor/patient-record";
import { RequestAccessScreen } from "@/components/doctor/request-access";
import {
  DOCTOR,
  fakeApi,
  GRANTED_PATIENT,
  medicationFinding,
  PATIENT,
  renderWithQuery,
  report,
  storedSessionAuth,
  testFinding,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

const LAB = report({
  report_type: "lab_report",
  report_date: "2026-02-10",
  findings: [
    testFinding({
      test_as_printed: "MCV",
      value_as_printed: "78.7",
      unit: "fL",
      range_as_printed: "83.0-101.0",
      flagged_on_report: true,
      abnormal: true,
    }),
  ],
});
const PRESCRIPTION = report({
  report_type: "prescription",
  report_date: "2026-02-14",
  upload_mime_type: "image/jpeg",
  findings: [medicationFinding({ name_as_printed: "Tab. Telmisartan 40 mg" })],
});

const RECORD = {
  patient: GRANTED_PATIENT,
  reports: [PRESCRIPTION, LAB],
};

function text(element: Element | null | undefined): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

function renderRecord(
  api: ReturnType<typeof fakeApi>["api"],
  patientId = GRANTED_PATIENT.patient_id,
) {
  const openUrl = vi.fn(async (getUrl: () => Promise<string>) => {
    await getUrl();
  });
  renderWithQuery(
    <PatientRecordScreen
      auth={storedSessionAuth(true)}
      api={api}
      patientId={patientId}
      openUrl={openUrl}
    />,
  );
  return { openUrl, user: userEvent.setup() };
}

describe("A granted Patient's record (Doctor)", () => {
  it("names the Patient and shows their Reports read-only until access ends", async () => {
    const { api } = fakeApi(DOCTOR, {
      doctorRecords: { [GRANTED_PATIENT.patient_id]: RECORD },
    });
    renderRecord(api);

    expect(
      await screen.findByRole("heading", { name: "Asha Patil" }),
    ).toBeTruthy();
    expect(screen.getByText("MS-7K3Q-92XD")).toBeTruthy();
    expect(text(document.body)).toMatch(/read-only/i);
    expect(text(document.body)).toMatch(/access until 5 Jan 2027/i);
    const list = screen.getByRole("list", { name: /asha patil's reports/i });
    const cards = within(list).getAllByRole("article");
    expect(
      cards.map((c) => within(c).getByRole("heading").textContent),
    ).toEqual(["Prescription", "Lab report"]);
    expect(text(cards[1])).toContain("Flagged on the report");
  });

  it("carries the disclaimer and offers nothing but opening the original files", async () => {
    const { api } = fakeApi(DOCTOR, {
      doctorRecords: { [GRANTED_PATIENT.patient_id]: RECORD },
    });
    renderRecord(api);

    await screen.findByRole("heading", { name: "Asha Patil" });
    expect(text(document.body)).toMatch(/not a diagnostic tool/i);
    const buttons = screen.getAllByRole("button").map((b) => b.textContent);
    expect(buttons).toEqual([
      "Open the original file",
      "Open the original file",
    ]);
    expect(text(document.body)).not.toMatch(/export|download all/i);
  });

  it("opens an original file through the Doctor's file URL", async () => {
    const { api, doctorFileUrlRequests } = fakeApi(DOCTOR, {
      doctorRecords: { [GRANTED_PATIENT.patient_id]: RECORD },
    });
    const { openUrl, user } = renderRecord(api);

    const buttons = await screen.findAllByRole("button", {
      name: /open the original file/i,
    });
    await user.click(buttons[1]!);

    await waitFor(() => expect(openUrl).toHaveBeenCalledTimes(1));
    expect(doctorFileUrlRequests).toEqual([
      `${GRANTED_PATIENT.patient_id}/${LAB.upload_id}`,
    ]);
  });

  it("says access has ended, and shows nothing, without an active grant", async () => {
    const { api } = fakeApi(DOCTOR);
    renderRecord(api);

    expect(
      await screen.findByText(/you don.t have access to this record/i),
    ).toBeTruthy();
    expect(screen.queryByRole("article")).toBeNull();
    expect(
      screen.getByRole("link", { name: /your patients/i }).getAttribute("href"),
    ).toBe("/doctor/patients");
  });

  it("sends a Patient to their own screens", async () => {
    const { api } = fakeApi(PATIENT);
    renderRecord(api);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/home"));
  });
});

describe("Opening a record from My Patients", () => {
  it("links each Patient to their record", async () => {
    const { api } = fakeApi(DOCTOR, {
      access: { patients: [GRANTED_PATIENT] },
    });
    renderWithQuery(
      <MyPatientsScreen auth={storedSessionAuth(true)} api={api} />,
    );

    const link = await screen.findByRole("link", { name: /asha patil/i });
    expect(link.getAttribute("href")).toBe(
      `/doctor/patients/${GRANTED_PATIENT.patient_id}`,
    );
  });
});

describe("The Doctor's own requests", () => {
  it("lists each request's Medical ID and outcome", async () => {
    const { api } = fakeApi(DOCTOR, {
      access: {
        myRequests: [
          {
            id: "a1",
            medical_id: "MS-7K3Q-92XD",
            status: "pending",
            created_at: "2026-12-06T09:00:00+05:30",
            expires_at: "2026-12-13T09:00:00+05:30",
            decided_at: null,
          },
          {
            id: "a2",
            medical_id: "MS-4H8P-21LM",
            status: "declined",
            created_at: "2026-12-01T09:00:00+05:30",
            expires_at: "2026-12-08T09:00:00+05:30",
            decided_at: "2026-12-02T09:00:00+05:30",
          },
        ],
      },
    });
    renderWithQuery(
      <RequestAccessScreen auth={storedSessionAuth(true)} api={api} />,
    );

    const list = await screen.findByRole("list", { name: /your requests/i });
    const items = within(list).getAllByRole("listitem").map(text);
    expect(items[0]).toMatch(/MS-7K3Q-92XD.*waiting/i);
    expect(items[1]).toMatch(/MS-4H8P-21LM.*declined/i);
  });
});
