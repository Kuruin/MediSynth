import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { PublicEmergencyCardScreen } from "@/components/emergency/public-card";
import type { PublicEmergencyCard } from "@/lib/api/client";
import { emptyFields, fakeApi, PATIENT, renderWithQuery } from "./support";

afterEach(cleanup);

const TOKEN = "q".repeat(43);

function publicCard(
  language: PublicEmergencyCard["preferred_language"],
): PublicEmergencyCard {
  return {
    identity: { full_name: "Asha Patil", age: 42, sex: "female" },
    preferred_language: language,
    updated_at: "2026-12-06T12:00:00+05:30",
    photo_url: null,
    fields: {
      ...emptyFields(),
      allergies: {
        state: "value",
        value: [{ substance: "Penicillin", reaction: "Rash" }],
        visible: true,
      },
      blood_thinners: { state: "none_known", value: null, visible: true },
      critical_conditions: {
        state: "value",
        value: { conditions: ["diabetes", "epilepsy"], other: null },
        visible: true,
      },
      emergency_contacts: {
        state: "value",
        value: [
          {
            name: "Rohan Patil",
            relationship: "Son",
            phone: "+91 98200 12345",
          },
          { name: "Meena Patil", relationship: null, phone: "022 2345 6789" },
        ],
        visible: true,
      },
      blood_group: { state: "value", value: "O+", visible: true },
    },
  };
}

function renderCard(card: PublicEmergencyCard | null, token = TOKEN) {
  const { api, publicCardRequests } = fakeApi(PATIENT, {
    publicCards: card ? { [TOKEN]: card } : {},
  });
  renderWithQuery(<PublicEmergencyCardScreen api={api} token={token} />);
  return publicCardRequests;
}

const label = (english: RegExp) =>
  screen.getByText(english, { selector: "dt span" }).closest("dt")!;

describe("Public Emergency card", () => {
  it("shows each field in English with the Patient's language alongside", async () => {
    renderCard(publicCard("mr"));

    expect(await screen.findByText("Asha Patil")).toBeTruthy();
    const allergies = label(/^allergies$/i);
    const marathi = within(allergies).getByText("ॲलर्जी");
    expect(marathi.getAttribute("lang")).toBe("mr");
    expect(
      within(label(/^blood thinners$/i)).getByText(/रक्त पातळ/),
    ).toBeTruthy();
    // Fixed answers are translated too; what the Patient typed is shown as typed.
    expect(screen.getByText(/^none known$/i)).toBeTruthy();
    expect(screen.getByText("कोणतीही माहीत नाही")).toBeTruthy();
    expect(screen.getByText(/^diabetes, epilepsy$/i)).toBeTruthy();
    expect(screen.getByText("मधुमेह, अपस्मार")).toBeTruthy();
    expect(screen.getByText(/penicillin: rash/i)).toBeTruthy();
    expect(
      screen.getByText(/blood group \(self-reported\)/i, { selector: "span" }),
    ).toBeTruthy();
  });

  it("uses Hindi for a Hindi speaker", async () => {
    renderCard(publicCard("hi"));

    const allergies = await screen.findByText("एलर्जी");
    expect(allergies.getAttribute("lang")).toBe("hi");
    expect(screen.getByText("कोई ज्ञात नहीं")).toBeTruthy();
  });

  it("shows English only for an English speaker", async () => {
    renderCard(publicCard("en"));

    await screen.findByText("Asha Patil");
    expect(document.body.textContent).not.toMatch(/[ऀ-ॿ]/);
  });

  it("makes each emergency contact tap-to-call", async () => {
    renderCard(publicCard("mr"));

    const first = await screen.findByRole("link", {
      name: /call rohan patil/i,
    });
    const second = screen.getByRole("link", { name: /call meena patil/i });
    expect(first.getAttribute("href")).toBe("tel:+919820012345");
    expect(second.getAttribute("href")).toBe("tel:02223456789");
  });

  it("shows nothing the API left out", async () => {
    renderCard(publicCard("en"));

    await screen.findByText("Asha Patil");
    expect(screen.queryByText(/implanted devices/i)).toBeNull();
    expect(screen.queryByText(/other current medications/i)).toBeNull();
  });

  it("says when the QR code is not valid", async () => {
    const requests = renderCard(null, "r".repeat(43));

    expect(await screen.findByText(/this qr code isn.t valid/i)).toBeTruthy();
    expect(requests).toEqual(["r".repeat(43)]);
  });
});
