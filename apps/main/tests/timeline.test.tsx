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
    ).toEqual(["Prescription", "Lab report", "Other report"]);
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

const CORRECTED_TG = testFinding({
  test_as_printed: "TG",
  value_as_printed: "179",
  unit: "mg/dL",
  range_as_printed: "< 150",
  abnormal_vs_range: true,
  abnormal: true,
  corrections: [
    {
      field: "value_as_printed",
      original_value: "179",
      corrected_value: "17.9",
      corrected_at: "2026-12-06T10:00:00+05:30",
    },
  ],
});

describe("Corrections on the Timeline", () => {
  it("shows the corrected value, a corrected-by-patient mark and the original (read-only views too)", () => {
    renderWithQuery(
      <Timeline
        timeline={{ reports: [report({ findings: [CORRECTED_TG] })] }}
      />,
    );

    const row = screen.getByText("TG").closest("li")!;
    expect(text(row)).toContain("17.9 mg/dL");
    expect(text(row)).toContain("Corrected by patient");
    expect(text(row)).toContain("On the report: Value 179");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("shows a corrected medication field with the printed one", () => {
    const med = medicationFinding({
      dose: "40 mg",
      corrections: [
        {
          field: "dose",
          original_value: "40 mg",
          corrected_value: "20 mg",
          corrected_at: "2026-12-06T10:00:00+05:30",
        },
      ],
    });
    renderWithQuery(
      <Timeline timeline={{ reports: [report({ findings: [med] })] }} />,
    );

    const row = screen.getByText(med.name_as_printed).closest("li")!;
    expect(text(row)).toContain("Dose: 20 mg");
    expect(text(row)).toContain("Corrected by patient");
    expect(text(row)).toContain("On the report: Dose 40 mg");
  });
});

describe("Correcting and deleting a Finding", () => {
  async function tgRow() {
    const lab = (await reportCards())[0]!;
    return within(lab).getByText("TG").closest("li")! as HTMLElement;
  }

  it("corrects only the fields the Patient changed", async () => {
    const fake = fakeApi(PATIENT, { timeline: { reports: [LAB] } });
    const { user } = renderScreen(fake.api);
    const tg = LAB.findings[2]!;

    await user.click(
      within(await tgRow()).getByRole("button", { name: /correct/i }),
    );
    const value = within(await tgRow()).getByLabelText("Value");
    await user.clear(value);
    await user.type(value, "17.9");
    await user.click(
      within(await tgRow()).getByRole("button", { name: /save/i }),
    );

    expect(fake.findingCalls).toEqual([
      { method: "PATCH", id: tg.id, body: { value_as_printed: "17.9" } },
    ]);
    await vi.waitFor(async () =>
      expect(text(await tgRow())).toContain("Corrected by patient"),
    );
    expect(text(await tgRow())).toContain("17.9 mg/dL");
  });

  it("deletes a Finding after the Patient confirms", async () => {
    const fake = fakeApi(PATIENT, { timeline: { reports: [LAB] } });
    const { user } = renderScreen(fake.api);
    const tg = LAB.findings[2]!;

    await user.click(
      within(await tgRow()).getByRole("button", { name: /delete/i }),
    );
    await user.click(
      within(await tgRow()).getByRole("button", { name: /keep it/i }),
    );
    expect(fake.findingCalls).toEqual([]);

    await user.click(
      within(await tgRow()).getByRole("button", { name: /delete/i }),
    );
    await user.click(
      within(await tgRow()).getByRole("button", { name: /yes, delete/i }),
    );

    expect(fake.findingCalls).toEqual([
      { method: "DELETE", id: tg.id, body: null },
    ]);
    await vi.waitFor(() => expect(screen.queryByText("TG")).toBeNull());
    expect(screen.getByText("MCV")).toBeTruthy();
  });
});

describe("Trends", () => {
  /** S020-S022 in the synthetic corpus: one Patient, HbA1c improving. */
  const hba1c = (date: string, value: string, range: string) =>
    report({
      report_date: date,
      findings: [
        testFinding({
          catalogue_test: "HbA1c",
          test_as_printed: "Glycosylated Haemoglobin",
          value_as_printed: value,
          unit: "%",
          range_as_printed: range,
          flagged_on_report: true,
          abnormal_vs_range: true,
          abnormal: true,
        }),
        testFinding({
          catalogue_test: "HDL cholesterol",
          test_as_printed: "HDL-C",
          value_as_printed: { "2025-04-06": "65", "2025-07-05": "86" }[date] ?? "51",
          unit: "mg/dL",
          range_as_printed: ">40",
        }),
      ],
    });
  const SERIES = [
    hba1c("2025-10-03", "6.4", "Non-diabetic: < 5.7"),
    hba1c("2025-07-05", "7.1", "< 5.7"),
    hba1c("2025-04-06", "7.8", "< 5.7"),
  ];

  it("charts each test on 2 or more Reports, described in words", () => {
    renderWithQuery(<Timeline timeline={{ reports: SERIES }} />);

    const trends = screen.getByRole("region", { name: "Trends" });
    const charts = within(trends).getAllByRole("img");
    expect(charts.map((c) => c.getAttribute("aria-label"))).toEqual([
      "HbA1c in %, 3 values from 6 Apr 2025 to 3 Oct 2025: 7.8, 7.1, 6.4. 3 are marked (3 above the range). Shaded: the range printed on the latest report, Non-diabetic: < 5.7.",
      "HDL cholesterol in mg/dL, 3 values from 6 Apr 2025 to 3 Oct 2025: 65, 86, 51. Shaded: the range printed on the latest report, >40.",
    ]);
  });

  it("lists every value with its date, and names marked ones in words, not by colour alone", () => {
    renderWithQuery(<Timeline timeline={{ reports: SERIES }} />);

    const trends = screen.getByRole("region", { name: "Trends" });
    const card = within(trends)
      .getByRole("heading", { name: "HbA1c" })
      .closest("article")!;
    const values = within(card as HTMLElement)
      .getAllByRole("listitem")
      .map((li) => text(li));
    expect(values).toEqual([
      "6 Apr 2025 7.8 % ▲ Flagged on the report, above the range",
      "5 Jul 2025 7.1 % ▲ Flagged on the report, above the range",
      "3 Oct 2025 6.4 % ▲ Flagged on the report, above the range",
    ]);
    expect(text(card)).toContain("Range on the latest report: Non-diabetic: < 5.7");
  });

  it("is left out when no test is on 2 Reports", () => {
    renderWithQuery(<Timeline timeline={{ reports: [LAB] }} />);

    expect(screen.queryByRole("region", { name: "Trends" })).toBeNull();
  });
});

describe("Patient summary", () => {
  const SUMMARY = {
    en: "This lab report shows MCV 78.7 fL, below the printed range.",
    hi: "इस लैब रिपोर्ट में MCV 78.7 fL है, जो छपी हुई सीमा से कम है।",
    mr: "या लॅब रिपोर्टमध्ये MCV 78.7 fL आहे, जे छापलेल्या मर्यादेपेक्षा कमी आहे.",
  };
  const SUMMARISED = report({ ...LAB, patient_summary: SUMMARY });

  it("opens in the Patient's preferred language and switches on request", async () => {
    const { api } = fakeApi(PATIENT, { timeline: { reports: [SUMMARISED] } });
    const { user } = renderScreen(api);

    const lab = (await reportCards())[0]!;
    const summary = within(lab).getByRole("region", { name: /summary/i });
    const shown = () => summary.querySelector("p[lang]");
    expect(shown()?.textContent).toBe(SUMMARY.mr);
    expect(shown()?.getAttribute("lang")).toBe("mr");
    const marathi = within(summary).getByRole("button", { name: "मराठी" });
    expect(marathi.getAttribute("aria-pressed")).toBe("true");

    await user.click(within(summary).getByRole("button", { name: "English" }));
    expect(shown()?.textContent).toBe(SUMMARY.en);
    expect(shown()?.getAttribute("lang")).toBe("en");

    await user.click(within(summary).getByRole("button", { name: "हिंदी" }));
    expect(shown()?.textContent).toBe(SUMMARY.hi);
    expect(marathi.getAttribute("aria-pressed")).toBe("false");
  });

  it("says, in the language picked, that it was written automatically and can be wrong", async () => {
    const { api } = fakeApi(PATIENT, { timeline: { reports: [SUMMARISED] } });
    const { user } = renderScreen(api);

    const lab = (await reportCards())[0]!;
    const summary = within(lab).getByRole("region", { name: /summary/i });
    expect(text(summary)).toContain("आपोआप लिहिला आहे");

    await user.click(within(summary).getByRole("button", { name: "English" }));
    expect(text(summary)).toMatch(/written automatically/i);
    expect(text(summary)).toMatch(/can be wrong/i);
  });

  it("switches one Report's language without changing the others", async () => {
    const other = report({ ...SUMMARISED, id: "second-report" });
    const { api } = fakeApi(PATIENT, {
      timeline: { reports: [SUMMARISED, other] },
    });
    const { user } = renderScreen(api);

    const [first, second] = await reportCards();
    const firstSummary = within(first!).getByRole("region", {
      name: /summary/i,
    });
    await user.click(
      within(firstSummary).getByRole("button", { name: "English" }),
    );

    expect(firstSummary.querySelector("p[lang]")?.textContent).toBe(SUMMARY.en);
    const secondSummary = within(second!).getByRole("region", {
      name: /summary/i,
    });
    expect(secondSummary.querySelector("p[lang]")?.textContent).toBe(
      SUMMARY.mr,
    );
  });

  it("is left out for a Report without one", async () => {
    const { api } = fakeApi(PATIENT, { timeline: { reports: [LAB] } });
    renderScreen(api);

    const lab = (await reportCards())[0]!;
    expect(within(lab).queryByRole("region", { name: /summary/i })).toBeNull();
  });

  it("opens in English on the read-only views", () => {
    renderWithQuery(<Timeline timeline={{ reports: [SUMMARISED] }} />);

    const summary = screen.getByRole("region", { name: /summary/i });
    expect(summary.querySelector("p[lang]")?.textContent).toBe(SUMMARY.en);
  });
});
