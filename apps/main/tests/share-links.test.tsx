import { cleanup, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ShareLinksScreen } from "@/components/patient/share-links";
import { SharedRecordScreen } from "@/components/share/shared-record";
import type { SharedRecord } from "@/lib/api/client";
import {
  DOCTOR,
  fakeApi,
  medicationFinding,
  PATIENT,
  renderWithQuery,
  report,
  SHARE_LINK,
  storedSessionAuth,
  testFinding,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

function renderLinks(api: ReturnType<typeof fakeApi>["api"]) {
  renderWithQuery(
    <ShareLinksScreen auth={storedSessionAuth(true)} api={api} />,
  );
}

describe("Share link screen", () => {
  it("creates a 24-hour link by default and shows its QR code and URL", async () => {
    const { api, calls } = fakeApi(PATIENT);
    renderLinks(api);

    await userEvent.click(
      await screen.findByRole("button", { name: /create share link/i }),
    );

    const qr = await screen.findByRole("img", { name: /qr code/i });
    expect(qr).toBeTruthy();
    const url = `${window.location.origin}/share#share-token-1`;
    expect(screen.getByText(url)).toBeTruthy();
    expect(calls).toContainEqual({
      method: "POST",
      path: "/share-links",
      body: { duration: "24h" },
    });
    expect(screen.getByText(/shown only now/i)).toBeTruthy();
  });

  it("lets the Patient choose 1 hour or 7 days", async () => {
    const { api, calls } = fakeApi(PATIENT);
    renderLinks(api);

    await userEvent.click(await screen.findByRole("radio", { name: "7 days" }));
    await userEvent.click(
      screen.getByRole("button", { name: /create share link/i }),
    );

    await screen.findByRole("img", { name: /qr code/i });
    expect(calls).toContainEqual({
      method: "POST",
      path: "/share-links",
      body: { duration: "7d" },
    });
  });

  it("copies the URL", async () => {
    const user = userEvent.setup();
    const { api } = fakeApi(PATIENT);
    renderLinks(api);

    await user.click(
      await screen.findByRole("button", { name: /create share link/i }),
    );
    await user.click(await screen.findByRole("button", { name: /copy link/i }));

    expect(await navigator.clipboard.readText()).toBe(
      `${window.location.origin}/share#share-token-1`,
    );
    expect(screen.getByRole("status").textContent).toMatch(/copied/i);
  });

  it("lists working links and revokes one after confirming", async () => {
    const { api, calls } = fakeApi(PATIENT, {
      shareLinks: { links: [SHARE_LINK] },
    });
    renderLinks(api);

    const list = await screen.findByRole("list", { name: /working links/i });
    expect(within(list).getByText(/works until/i)).toBeTruthy();
    await userEvent.click(
      within(list).getByRole("button", { name: /turn off/i }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: /yes, turn off/i }),
    );

    expect(await screen.findByText(/no share links are working/i)).toBeTruthy();
    expect(calls).toContainEqual({
      method: "DELETE",
      path: `/share-links/${SHARE_LINK.id}`,
      body: undefined,
    });
  });

  it("sends a Doctor to their home", async () => {
    const { api } = fakeApi(DOCTOR);
    renderLinks(api);

    await vi.waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/doctor"),
    );
  });
});

const TOKEN = "s".repeat(43);

const RECORD: SharedRecord = {
  patient: { full_name: "Asha Patil", age: 42, sex: "female" },
  expires_at: "2026-12-07T10:00:00+05:30",
  timeline: {
    reports: [
      report({
        report_type: "lab_report",
        report_date: "2026-02-10",
        findings: [
          testFinding({
            test_as_printed: "MCV",
            value_as_printed: "78.7",
            flagged_on_report: true,
            abnormal: true,
          }),
        ],
      }),
      report({
        report_type: "prescription",
        report_date: "2026-01-05",
        findings: [medicationFinding({ name_as_printed: "Tab. Metformin" })],
      }),
    ],
  },
};

function renderShared(token: string) {
  const { api, sharedRecordRequests } = fakeApi(PATIENT, {
    shareLinks: { records: { [TOKEN]: RECORD } },
  });
  renderWithQuery(<SharedRecordScreen api={api} token={token} />);
  return sharedRecordRequests;
}

describe("Shared record (public view)", () => {
  it("shows whose record it is and their Timeline, read-only", async () => {
    renderShared(TOKEN);

    expect(await screen.findByText("Asha Patil")).toBeTruthy();
    expect(screen.getByText(/42 years/i)).toBeTruthy();
    expect(screen.getByText("MCV")).toBeTruthy();
    expect(screen.getByText("Tab. Metformin")).toBeTruthy();
    expect(screen.getByText(/flagged on the report/i)).toBeTruthy();
    expect(screen.getByText(/link works until/i)).toBeTruthy();
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("carries the disclaimer", async () => {
    renderShared(TOKEN);

    await screen.findByText("Asha Patil");
    expect(document.body.textContent).toMatch(/not a diagnostic tool/i);
  });

  it("says when the link has expired or was turned off", async () => {
    const requests = renderShared("t".repeat(43));

    expect(await screen.findByText(/expired or was turned off/i)).toBeTruthy();
    expect(requests).toEqual(["t".repeat(43)]);
  });
});
