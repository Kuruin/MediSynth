import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { TimelineScreen } from "@/components/patient/timeline";
import { Timeline } from "@/components/record/timeline";
import {
  DOCTOR,
  fakeApi,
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
      test_as_printed: "Haemoglobin (Hb)",
      value_as_printed: "14.9",
      unit: "g/dL",
      range_as_printed: "12.0-15.5",
    }),
    testFinding({
      test_as_printed: "MCV",
      value_as_printed: "78.7",
      unit: "fL",
      range_as_printed: "83.0-101.0",
      flagged_on_report: true,
      abnormal_vs_range: true,
      abnormal: true,
    }),
    testFinding({
      test_as_printed: "TG",
      value_as_printed: "179",
      unit: "mg/dL",
      range_as_printed: "< 150",
      flagged_on_report: false,
      abnormal_vs_range: true,
      abnormal: true,
    }),
  ],
});

const PRESCRIPTION = report({
  report_type: "prescription",
  report_date: "2026-02-14",
  upload_mime_type: "image/jpeg",
  findings: [
    medicationFinding({
      name_as_printed: "Tab. Telmisartan 40 mg",
      dose: "40 mg",
      frequency: "1-0-0",
      duration: "15 days",
      instructions: "morning",
    }),
  ],
});

const UNDATED = report({ report_type: "other", report_date: null });

function renderScreen(api: ReturnType<typeof fakeApi>["api"]) {
  const openUrl = vi.fn(async (getUrl: () => Promise<string>) => {
    await getUrl();
  });
  renderWithQuery(
    <TimelineScreen
      auth={storedSessionAuth(true)}
      api={api}
      openUrl={openUrl}
    />,
  );
  return { openUrl, user: userEvent.setup() };
}

/** An element's text with whitespace collapsed, as a reader sees it. */
function text(element: Element | undefined): string {
  return (element?.textContent ?? "").replace(/\s+/g, " ").trim();
}

async function reportCards() {
  const list = await screen.findByRole("list", { name: /your reports/i });
  return within(list).getAllByRole("article");
}

describe("Timeline", () => {
  it("shows the Patient's Reports in the order the API gives, with their dates", async () => {
    const { api } = fakeApi(PATIENT, {
      timeline: { reports: [PRESCRIPTION, LAB, UNDATED] },
    });
    renderScreen(api);

    const cards = await reportCards();
    expect(
      cards.map((c) => within(c).getByRole("heading").textContent),
    ).toEqual(["Prescription", "Lab report", "Other document"]);
    expect(text(cards[0])).toContain("14 Feb 2026");
    expect(text(cards[1])).toContain("10 Feb 2026");
    expect(text(cards[2])).toContain("No date on the report");
  });

  it("shows each test's value, unit and range as printed", async () => {
    const { api } = fakeApi(PATIENT, { timeline: { reports: [LAB] } });
    renderScreen(api);

    const lab = (await reportCards())[0]!;
    const hb = within(lab).getByText("Haemoglobin (Hb)").closest("li")!;
    expect(text(hb)).toContain("14.9 g/dL");
    expect(text(hb)).toContain("Range: 12.0-15.5");
  });

  it("shows each medication's name, dose, frequency, duration and instructions", async () => {
    const { api } = fakeApi(PATIENT, { timeline: { reports: [PRESCRIPTION] } });
    renderScreen(api);

    const rx = (await reportCards())[0]!;
    const med = within(rx).getByText("Tab. Telmisartan 40 mg").closest("li")!;
    expect(text(med)).toContain("Dose: 40 mg");
    expect(text(med)).toContain("Frequency: 1-0-0");
    expect(text(med)).toContain("Duration: 15 days");
    expect(text(med)).toContain("Instructions: morning");
  });

  it("names abnormal values in words, not by colour alone", async () => {
    const { api } = fakeApi(PATIENT, { timeline: { reports: [LAB] } });
    renderScreen(api);

    const lab = (await reportCards())[0]!;
    const row = (name: string) => within(lab).getByText(name).closest("li")!;
    expect(text(row("MCV"))).toContain("Flagged on the report");
    expect(text(row("TG"))).toContain("Outside the printed range");
    expect(text(row("Haemoglobin (Hb)"))).not.toMatch(/flagged|outside/i);
  });

  it("carries the disclaimer", async () => {
    const { api } = fakeApi(PATIENT, { timeline: { reports: [LAB] } });
    renderScreen(api);

    expect(
      await screen.findByText(
        /MediSynth organises records and is not a diagnostic tool/i,
      ),
    ).toBeTruthy();
  });

  it("opens a Report's original file with a fresh signed URL", async () => {
    const fake = fakeApi(PATIENT, { timeline: { reports: [PRESCRIPTION] } });
    const { openUrl, user } = renderScreen(fake.api);

    const rx = (await reportCards())[0]!;
    await user.click(
      within(rx).getByRole("button", { name: /open the original file/i }),
    );

    expect(openUrl).toHaveBeenCalledTimes(1);
    expect(fake.fileUrlRequests).toEqual([PRESCRIPTION.upload_id]);
  });

  it("says so when there are no Reports yet", async () => {
    const { api } = fakeApi(PATIENT, { timeline: { reports: [] } });
    renderScreen(api);

    expect(await screen.findByText(/no reports yet/i)).toBeTruthy();
  });

  it("sends a Doctor to their own home", async () => {
    const { api } = fakeApi(DOCTOR);
    renderScreen(api);

    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/doctor"),
    );
  });
});

describe("Timeline component, read-only", () => {
  it("renders without a file opener or actions (for the Doctor and Share link views)", () => {
    renderWithQuery(<Timeline timeline={{ reports: [LAB] }} />);

    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.getByText("MCV")).toBeTruthy();
    expect(screen.getByText(/not a diagnostic tool/i)).toBeTruthy();
  });
});
