import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AccessRequestsScreen } from "@/components/patient/access-requests";
import {
  ACTIVE_GRANT,
  fakeApi,
  PATIENT,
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

async function grantsSection() {
  return within(
    await screen.findByRole("region", { name: /doctors who can see/i }),
  );
}

describe("Access grants (Patient)", () => {
  it("lists each Doctor who can see the record, unverified, with the end date", async () => {
    const { api } = fakeApi(PATIENT, { access: { grants: [ACTIVE_GRANT] } });
    renderScreen(api);

    const grants = await grantsSection();
    expect(await grants.findByText("Dr Meera Joshi")).toBeTruthy();
    expect(grants.getByText("General medicine")).toBeTruthy();
    expect(grants.getByText(/MMC-2011-04521/)).toBeTruthy();
    expect(grants.getByText(/registration not verified/i)).toBeTruthy();
    expect(grants.getByText(/until 5 Jan 2027/i)).toBeTruthy();
  });

  it("revokes a grant after the Patient confirms", async () => {
    const { api, calls } = fakeApi(PATIENT, {
      access: { grants: [ACTIVE_GRANT] },
    });
    renderScreen(api);

    const grants = await grantsSection();
    await userEvent.click(
      await grants.findByRole("button", { name: /revoke/i }),
    );
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
    await userEvent.click(grants.getByRole("button", { name: /yes, revoke/i }));

    await waitFor(() =>
      expect(calls).toContainEqual({
        method: "DELETE",
        path: `/grants/${ACTIVE_GRANT.id}`,
        body: undefined,
      }),
    );
    expect(await grants.findByText(/no doctor can see/i)).toBeTruthy();
    expect(grants.queryByText("Dr Meera Joshi")).toBeNull();
  });

  it("keeps the grant when the Patient changes their mind", async () => {
    const { api, calls } = fakeApi(PATIENT, {
      access: { grants: [ACTIVE_GRANT] },
    });
    renderScreen(api);

    const grants = await grantsSection();
    await userEvent.click(
      await grants.findByRole("button", { name: /revoke/i }),
    );
    await userEvent.click(grants.getByRole("button", { name: /keep/i }));

    expect(grants.getByRole("button", { name: /revoke/i })).toBeTruthy();
    expect(calls.some((c) => c.method === "DELETE")).toBe(false);
  });

  it("says so when no Doctor has access", async () => {
    const { api } = fakeApi(PATIENT);
    renderScreen(api);

    const grants = await grantsSection();
    expect(await grants.findByText(/no doctor can see/i)).toBeTruthy();
  });
});
