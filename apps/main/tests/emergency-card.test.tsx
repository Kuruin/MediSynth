import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmergencyCardScreen } from "@/components/patient/emergency-card";
import {
  DOCTOR,
  emptyCard,
  emptyFields,
  fakeApi,
  PATIENT,
  PHOTO_UPLOAD_URL,
  renderWithQuery,
  storedSessionAuth,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => {
  router.replace.mockReset();
  localStorage.clear();
});
afterEach(cleanup);

const COMPLETE = {
  ...emptyFields(),
  allergies: {
    state: "value" as const,
    value: [{ substance: "Penicillin", reaction: "Rash" }],
    visible: true,
  },
  blood_thinners: { state: "none_known" as const, value: null, visible: true },
  critical_conditions: {
    state: "value" as const,
    value: { conditions: ["diabetes" as const], other: null },
    visible: true,
  },
  emergency_contacts: {
    state: "value" as const,
    value: [
      { name: "Rohan Patil", relationship: "Son", phone: "+91 98200 12345" },
    ],
    visible: true,
  },
  blood_group: {
    state: "value" as const,
    value: "O+" as const,
    visible: false,
  },
  languages: {
    state: "value" as const,
    value: "Marathi, Hindi",
    visible: true,
  },
};

function renderEditor(
  api: ReturnType<typeof fakeApi>["api"],
  upload = vi.fn(),
) {
  renderWithQuery(
    <EmergencyCardScreen
      auth={storedSessionAuth(true)}
      api={api}
      uploadFile={upload}
    />,
  );
  return upload;
}

const field = (name: RegExp) => screen.getByRole("group", { name });
const preview = () =>
  screen.getByRole("region", {
    name: /preview of your public emergency card/i,
  });

describe("Emergency card editor", () => {
  it("lists the required fields still to answer and won't activate yet", async () => {
    const { api, cardLog } = fakeApi(PATIENT);
    renderEditor(api);

    const status = await screen.findByText(/answer these to activate/i);
    expect(status.textContent).toMatch(
      /allergies.*blood thinners.*critical conditions.*emergency contacts/i,
    );
    const activate = screen.getByRole("button", { name: /activate card/i });
    expect((activate as HTMLButtonElement).disabled).toBe(true);
    expect(cardLog).toEqual([]);
  });

  it("saves each answer as a value, None known or Prefer not to say", async () => {
    const { api, cardSaves } = fakeApi(PATIENT);
    renderEditor(api);
    const user = userEvent.setup();

    await screen.findByRole("button", { name: /^save/i });
    const allergies = field(/^allergies/i);
    await user.click(
      within(allergies).getByRole("radio", { name: /enter details/i }),
    );
    await user.type(
      within(allergies).getByRole("textbox", { name: /allergy 1/i }),
      "Latex",
    );
    await user.type(
      within(allergies).getByRole("textbox", { name: /reaction 1/i }),
      "Hives",
    );
    await user.click(
      within(field(/blood thinners/i)).getByRole("radio", {
        name: /none known/i,
      }),
    );
    await user.click(
      within(field(/critical conditions/i)).getByRole("radio", {
        name: /prefer not to say/i,
      }),
    );
    const contacts = field(/emergency contacts/i);
    await user.type(
      within(contacts).getByRole("textbox", { name: /name 1/i }),
      "Rohan Patil",
    );
    await user.type(
      within(contacts).getByRole("textbox", { name: /phone 1/i }),
      "+91 98200 12345",
    );
    await user.click(screen.getByRole("button", { name: /^save/i }));

    await waitFor(() => expect(cardSaves).toHaveLength(1));
    const saved = cardSaves[0]!;
    expect(saved.allergies).toEqual({
      state: "value",
      value: [{ substance: "Latex", reaction: "Hives" }],
      visible: true,
    });
    expect(saved.blood_thinners).toEqual({
      state: "none_known",
      value: null,
      visible: true,
    });
    expect(saved.critical_conditions).toEqual({
      state: "prefer_not_to_say",
      value: null,
      visible: true,
    });
    expect(saved.emergency_contacts).toEqual({
      state: "value",
      value: [
        { name: "Rohan Patil", relationship: null, phone: "+91 98200 12345" },
      ],
      visible: true,
    });
    expect(saved.medications.state).toBeNull();
    expect(
      await screen.findByRole("button", { name: /activate card/i }),
    ).toHaveProperty("disabled", false);
  });

  it("previews only what the public card will show", async () => {
    const { api } = fakeApi(PATIENT, {
      card: { ...emptyCard(), fields: COMPLETE, missing: [] },
    });
    renderEditor(api);

    await screen.findByText(/answer these|ready to activate|active/i);
    const card = preview();
    expect(within(card).getByText("Asha Patil")).toBeTruthy();
    expect(within(card).getByText(/42/)).toBeTruthy();
    expect(within(card).getByText(/penicillin/i)).toBeTruthy();
    expect(within(card).getByText(/rash/i)).toBeTruthy();
    expect(within(card).getByText(/none known/i)).toBeTruthy();
    expect(within(card).getByText(/diabetes/i)).toBeTruthy();
    expect(within(card).getByText(/marathi, hindi/i)).toBeTruthy();
    const call = within(card).getByRole("link", { name: /call rohan patil/i });
    expect(call.getAttribute("href")).toBe("tel:+919820012345");
    // Blood group is hidden by the Patient's choice.
    expect(within(card).queryByText(/blood group/i)).toBeNull();
    expect(within(card).queryByText("O+")).toBeNull();
  });

  it("lets the Patient show an optional field, labelled self-reported for blood group", async () => {
    const { api, cardSaves } = fakeApi(PATIENT, {
      card: { ...emptyCard(), fields: COMPLETE, missing: [] },
    });
    renderEditor(api);
    const user = userEvent.setup();

    const bloodGroup = await screen.findByRole("group", {
      name: /blood group/i,
    });
    await user.click(
      within(bloodGroup).getByRole("checkbox", {
        name: /show on the public card/i,
      }),
    );

    expect(
      within(preview()).getByText(/blood group \(self-reported\)/i),
    ).toBeTruthy();
    expect(within(preview()).getByText("O+")).toBeTruthy();
    // Required fields have no visibility choice.
    expect(
      within(field(/^allergies/i)).queryByRole("checkbox", {
        name: /show on the public card/i,
      }),
    ).toBeNull();
    await user.click(screen.getByRole("button", { name: /^save/i }));
    await waitFor(() => expect(cardSaves[0]?.blood_group.visible).toBe(true));
  });

  it("activates a complete card", async () => {
    const { api, cardLog } = fakeApi(PATIENT, {
      card: { ...emptyCard(), fields: COMPLETE, missing: [] },
    });
    renderEditor(api);
    const user = userEvent.setup();

    await user.click(
      await screen.findByRole("button", { name: /activate card/i }),
    );

    expect(await screen.findByText(/your card is active/i)).toBeTruthy();
    expect(cardLog).toEqual(["activate"]);
  });

  it("shows the QR once the card is active, and again on this device", async () => {
    const { api } = fakeApi(PATIENT, {
      card: { ...emptyCard(), fields: COMPLETE, missing: [] },
    });
    renderEditor(api);
    const user = userEvent.setup();

    expect(screen.queryByRole("img", { name: /qr code/i })).toBeNull();
    await user.click(
      await screen.findByRole("button", { name: /activate card/i }),
    );

    expect(
      await screen.findByRole("img", {
        name: /qr code of your emergency card/i,
      }),
    ).toBeTruthy();
    const link = screen.getByRole("link", { name: /open your public card/i });
    expect(link.getAttribute("href")).toMatch(/\/emergency#qr-token-1$/);

    // Only a hash is stored by the API: this device keeps the token to show it again.
    cleanup();
    renderEditor(api);
    expect(
      await screen.findByRole("img", {
        name: /qr code of your emergency card/i,
      }),
    ).toBeTruthy();
  });

  it("makes a new QR when asked, after a warning that the old one stops working", async () => {
    const { api, cardLog } = fakeApi(PATIENT, {
      card: {
        ...emptyCard(),
        fields: COMPLETE,
        missing: [],
        active: true,
        has_qr: true,
      },
    });
    renderEditor(api);
    const user = userEvent.setup();

    // Made on another device: the token can't be shown again.
    expect(
      await screen.findByText(/qr code was made on another device/i),
    ).toBeTruthy();
    await user.click(
      screen.getByRole("button", { name: /make a new qr code/i }),
    );
    expect(screen.getByText(/old qr code will stop working/i)).toBeTruthy();
    expect(cardLog).toEqual([]);
    await user.click(screen.getByRole("button", { name: /yes, make a new/i }));

    expect(
      await screen.findByRole("img", {
        name: /qr code of your emergency card/i,
      }),
    ).toBeTruthy();
    expect(
      screen
        .getByRole("link", { name: /open your public card/i })
        .getAttribute("href"),
    ).toMatch(/#qr-token-1$/);
    expect(cardLog).toEqual(["regenerate"]);
  });

  it("uploads the photo to the signed URL the API issues", async () => {
    const { api, cardLog } = fakeApi(PATIENT);
    const upload = renderEditor(
      api,
      vi.fn(async () => undefined),
    );
    const user = userEvent.setup();
    const photo = new File([new Uint8Array([137, 80, 78, 71])], "me.png", {
      type: "image/png",
    });

    await user.upload(await screen.findByLabelText(/^photo$/i), photo);

    await waitFor(() =>
      expect(upload).toHaveBeenCalledWith(PHOTO_UPLOAD_URL, photo),
    );
    expect(cardLog).toEqual(["photo"]);
  });

  it("sends a Doctor to the Doctor home", async () => {
    const { api } = fakeApi(DOCTOR);
    renderEditor(api);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
    expect(screen.queryByRole("button", { name: /^save/i })).toBeNull();
  });
});
