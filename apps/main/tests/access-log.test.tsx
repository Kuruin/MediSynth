import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  AccessLogScreen,
  describeAccess,
} from "@/components/patient/access-log";
import { MedicalIdCard } from "@/components/patient/medical-id";
import type { AccessLogAction, AccessLogItem } from "@/lib/api/client";
import {
  DOCTOR,
  fakeApi,
  PATIENT,
  renderWithQuery,
  storedSessionAuth,
  USER_ID,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

const DOCTOR_ID = "0d5e8a3c-1b7f-4e2a-9c61-5f4b2d8e7a10";

let n = 0;
function entry(
  action: AccessLogAction,
  actor: AccessLogItem["actor"],
  at = "2026-12-06T10:30:00+05:30",
): AccessLogItem {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    at,
    actor,
    action,
    target_type: null,
    target_id: null,
  };
}

const you = { type: "patient", id: USER_ID, name: null } as const;
const drRao = { type: "doctor", id: DOCTOR_ID, name: "Dr Kavita Rao" } as const;

/** Every action in spec #23 §6.5. */
const SPEC_ACTIONS: AccessLogAction[] = [
  "upload.create",
  "upload.delete",
  "file.view",
  "record.view",
  "finding.correct",
  "finding.delete",
  "request.create",
  "request.approve",
  "request.decline",
  "invite.create",
  "invite.accept",
  "grant.revoke",
  "share_link.create",
  "share_link.open",
  "share_link.revoke",
  "emergency_card.update",
  "emergency_card.view",
  "emergency_card.regenerate",
  "consent.accept",
  "account.delete",
];

function renderScreen(api: ReturnType<typeof fakeApi>["api"]) {
  renderWithQuery(<AccessLogScreen auth={storedSessionAuth(true)} api={api} />);
}

describe("Access log", () => {
  it("shows who did what, newest first, in plain words", async () => {
    const { api } = fakeApi(PATIENT, {
      accessLog: [
        [
          entry("record.view", drRao, "2026-12-06T11:00:00+05:30"),
          entry("consent.accept", you, "2026-12-06T10:00:00+05:30"),
        ],
      ],
    });
    renderScreen(api);

    const items = await screen.findAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual([
      expect.stringContaining("Dr Kavita Rao viewed your records"),
      expect.stringContaining("You accepted the terms"),
    ]);
    const newest = items[0];
    if (!newest) throw new Error("no entries");
    expect(within(newest).getByText(/6 Dec 2026/)).toBeTruthy();
  });

  it.each(SPEC_ACTIONS)("has a plain-words label for %s", (action) => {
    const text = describeAccess(entry(action, you));

    expect(text).toMatch(/^You [a-z]/);
    expect(text).not.toContain(action);
    expect(text).not.toMatch(/[._]/);
  });

  it("gives every action its own label", () => {
    const labels = SPEC_ACTIONS.map((a) => describeAccess(entry(a, you)));
    expect(new Set(labels).size).toBe(SPEC_ACTIONS.length);
  });

  it("names each kind of actor", () => {
    const sentences = [
      entry("record.view", drRao),
      entry("request.create", { type: "doctor", id: DOCTOR_ID, name: null }),
      entry("share_link.open", { type: "share_link", id: null, name: null }),
      entry("emergency_card.view", {
        type: "emergency_public",
        id: null,
        name: null,
      }),
      entry("account.delete", { type: "system", id: null, name: null }),
    ].map(describeAccess);

    expect(sentences).toEqual([
      "Dr Kavita Rao viewed your records",
      "A doctor who has since deleted their account asked to see your records",
      "Someone with a Share link opened your records",
      "Someone using your Emergency card QR code viewed your Emergency card",
      "MediSynth deleted the account",
    ]);
  });

  it("loads older entries a page at a time", async () => {
    const { api } = fakeApi(PATIENT, {
      accessLog: [
        [
          entry("emergency_card.view", {
            type: "emergency_public",
            id: null,
            name: null,
          }),
        ],
        [entry("upload.create", you, "2026-11-01T09:00:00+05:30")],
      ],
    });
    renderScreen(api);

    expect(await screen.findAllByRole("listitem")).toHaveLength(1);
    await userEvent.click(
      screen.getByRole("button", { name: "Show older entries" }),
    );

    await waitFor(() =>
      expect(screen.getAllByRole("listitem")).toHaveLength(2),
    );
    expect(screen.getByText("You uploaded a file")).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "Show older entries" }),
    ).toBeNull();
  });

  it("says so when the log is empty", async () => {
    const { api } = fakeApi(PATIENT, { accessLog: [] });
    renderScreen(api);

    expect(await screen.findByText("Nothing here yet.")).toBeTruthy();
  });

  it("sends a Patient without current consent to the terms first", async () => {
    const { api } = fakeApi(PATIENT, {
      consent: "none",
      accessLog: [[entry("consent.accept", you)]],
    });
    renderScreen(api);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/consent"),
    );
    expect(screen.queryByRole("listitem")).toBeNull();
  });

  it("is reachable from the Medical ID screen", () => {
    renderWithQuery(<MedicalIdCard medicalId="MS-7K3Q-92XD" />);

    expect(
      screen.getByRole("link", { name: /who has seen your records/i }),
    ).toHaveProperty("pathname", "/access-log");
  });

  it("sends a Doctor to the Doctor home", async () => {
    const { api } = fakeApi(DOCTOR);
    renderScreen(api);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
    expect(screen.queryByRole("listitem")).toBeNull();
  });
});
