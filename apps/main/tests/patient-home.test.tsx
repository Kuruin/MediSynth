import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PatientHome } from "@/components/patient/home";
import {
  DOCTOR,
  fakeApi,
  PATIENT,
  renderWithQuery,
  storedSessionAuth,
  upload,
} from "./support";

const router = vi.hoisted(() => ({ replace: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));

beforeEach(() => router.replace.mockReset());
afterEach(cleanup);

const REPORT = "%PDF-1.4 blood test";
// sha256 of REPORT, computed independently (Python hashlib).
const REPORT_SHA256 =
  "3c5059d6b23982438e4671ba186e83fa43f76e2a52dc80c4df9a0d5400e6d781";

function pdf(content = REPORT, name = "blood-test.pdf") {
  return new File([content], name, { type: "application/pdf" });
}

function renderHome(api: ReturnType<typeof fakeApi>["api"]) {
  const sendFile = vi.fn(async () => {});
  renderWithQuery(
    <PatientHome
      auth={storedSessionAuth(true)}
      api={api}
      sendFile={sendFile}
    />,
  );
  return { sendFile, user: userEvent.setup({ applyAccept: false }) };
}

describe("Patient home", () => {
  it("lists the Patient's Uploads with their status", async () => {
    const { api } = fakeApi(PATIENT, {
      uploads: [
        upload({ status: "awaiting_file" }),
        upload({ status: "queued" }),
        upload({ status: "processing", mime_type: "image/jpeg" }),
        upload({ status: "processed", mime_type: "image/png" }),
        upload({ status: "failed" }),
      ],
    });
    renderHome(api);

    const list = await screen.findByRole("list", { name: /your uploads/i });
    const statuses = within(list)
      .getAllByRole("listitem")
      .map((item) => item.querySelector("[data-status]")?.textContent);
    expect(statuses).toEqual([
      "Not finished",
      "Uploaded",
      "Processing",
      "Processed",
      "Failed",
    ]);
  });

  it("offers to retry a failed Upload, and shows it queued again", async () => {
    const failed = upload({ status: "failed", error: "extraction_failed" });
    const { api, retried } = fakeApi(PATIENT, {
      uploads: [upload({ status: "processed" }), failed],
    });
    const { user } = renderHome(api);

    const retry = await screen.findByRole("button", { name: /try again/i });
    expect(screen.getAllByRole("button", { name: /try again/i })).toHaveLength(
      1,
    );
    await user.click(retry);

    await waitFor(() => expect(retried).toEqual([failed.id]));
    const list = screen.getByRole("list", { name: /your uploads/i });
    await waitFor(() => expect(within(list).queryByText("Failed")).toBeNull());
    expect(within(list).getByText("Uploaded")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /try again/i })).toBeNull();
  });

  it("says when a retry didn't go through", async () => {
    const failed = upload({ status: "failed", error: "extraction_failed" });
    const { api } = fakeApi(PATIENT, { uploads: [failed], retryFails: true });
    const { user } = renderHome(api);

    await user.click(await screen.findByRole("button", { name: /try again/i }));

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /couldn.t retry/i,
    );
  });

  it("deletes an Upload only after the Patient confirms", async () => {
    const kept = upload({ status: "processed", mime_type: "image/png" });
    const doomed = upload({ status: "processed" });
    const { api, deleted } = fakeApi(PATIENT, { uploads: [kept, doomed] });
    const { user } = renderHome(api);

    const list = await screen.findByRole("list", { name: /your uploads/i });
    const item = () =>
      within(list)
        .getAllByRole("listitem")
        .find((li) => li.textContent?.includes("PDF"))!;
    await user.click(within(item()).getByRole("button", { name: /^delete/i }));

    expect(within(item()).getByText(/permanently deletes/i)).toBeTruthy();
    // Focus moves onto the safe choice, then back to Delete: never lost to the page.
    const keep = within(item()).getByRole("button", { name: /keep it/i });
    expect(document.activeElement).toBe(keep);
    await user.click(keep);
    expect(deleted).toEqual([]);
    expect(within(item()).queryByText(/permanently deletes/i)).toBeNull();
    expect(document.activeElement).toBe(
      within(item()).getByRole("button", { name: /^delete$/i }),
    );

    await user.click(within(item()).getByRole("button", { name: /^delete/i }));
    await user.click(
      within(item()).getByRole("button", { name: /delete upload/i }),
    );

    await waitFor(() => expect(deleted).toEqual([doomed.id]));
    await waitFor(() =>
      expect(within(list).getAllByRole("listitem")).toHaveLength(1),
    );
    expect(within(list).getByText("Image (PNG)")).toBeTruthy();
  });

  it("says when a delete didn't go through", async () => {
    const { api } = fakeApi(PATIENT, {
      uploads: [upload({ status: "processed" })],
      deleteFails: true,
    });
    const { user } = renderHome(api);

    await user.click(await screen.findByRole("button", { name: /^delete/i }));
    await user.click(screen.getByRole("button", { name: /delete upload/i }));

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /couldn.t delete/i,
    );
  });

  it("refreshes the list while an Upload is being processed", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const processing = upload({ status: "processing" });
      const { api, uploads } = fakeApi(PATIENT, { uploads: [processing] });
      renderHome(api);
      const list = await screen.findByRole("list", { name: /your uploads/i });
      expect(within(list).getByText("Processing")).toBeTruthy();

      // The worker finishes it.
      uploads.splice(0, 1, { ...processing, status: "processed" });
      await vi.advanceTimersByTimeAsync(5000);

      await waitFor(() =>
        expect(within(list).getByText("Processed")).toBeTruthy(),
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("says there are no reports yet", async () => {
    const { api } = fakeApi(PATIENT);
    renderHome(api);

    expect(await screen.findByText(/no reports yet/i)).toBeTruthy();
  });

  it("links to the Emergency card and the Access log", async () => {
    const { api } = fakeApi(PATIENT);
    renderHome(api);

    await screen.findByText(/no reports yet/i);
    const hrefs = screen
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    expect(hrefs).toContain("/emergency-card");
    expect(hrefs).toContain("/access-log");
  });

  it("uploads a chosen PDF and shows it as uploaded", async () => {
    const { api, uploadRequests, completed } = fakeApi(PATIENT);
    const { sendFile, user } = renderHome(api);
    const file = pdf();

    await user.upload(await screen.findByLabelText(/choose a file/i), file);

    await waitFor(() => expect(completed).toHaveLength(1));
    expect(uploadRequests).toEqual([
      {
        sha256: REPORT_SHA256,
        size_bytes: file.size,
        mime_type: "application/pdf",
      },
    ]);
    expect(sendFile).toHaveBeenCalledWith(
      expect.objectContaining({ bucket: "uploads", token: expect.any(String) }),
      file,
    );
    const list = await screen.findByRole("list", { name: /your uploads/i });
    await waitFor(() =>
      expect(within(list).getByText("Uploaded")).toBeTruthy(),
    );
    expect(await screen.findByRole("status")).toHaveProperty(
      "textContent",
      expect.stringMatching(/uploaded/i),
    );
  });

  it("refuses the same file again as already uploaded", async () => {
    const { api } = fakeApi(PATIENT, { duplicates: [REPORT_SHA256] });
    const { sendFile, user } = renderHome(api);

    await user.upload(await screen.findByLabelText(/choose a file/i), pdf());

    expect((await screen.findByRole("alert")).textContent).toMatch(
      /already uploaded/i,
    );
    expect(sendFile).not.toHaveBeenCalled();
  });

  it("refuses other file types and files over 20 MB before uploading", async () => {
    const { api, uploadRequests } = fakeApi(PATIENT);
    const { sendFile, user } = renderHome(api);
    const input = await screen.findByLabelText(/choose a file/i);

    await user.upload(
      input,
      new File(["hello"], "notes.docx", {
        type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      }),
    );
    expect((await screen.findByRole("alert")).textContent).toMatch(
      /pdf, jpg or png/i,
    );

    const big = pdf();
    Object.defineProperty(big, "size", { value: 20 * 1024 * 1024 + 1 });
    await user.upload(input, big);
    await waitFor(() =>
      expect(screen.getByRole("alert").textContent).toMatch(/20 MB/i),
    );

    expect(uploadRequests).toEqual([]);
    expect(sendFile).not.toHaveBeenCalled();
  });

  it("lists the newest 20 Uploads, and more on request", async () => {
    const { api } = fakeApi(PATIENT, {
      uploads: Array.from({ length: 25 }, () =>
        upload({ status: "processed" }),
      ),
    });
    const { user } = renderHome(api);

    const list = await screen.findByRole("list", { name: /your uploads/i });
    expect(within(list).getAllByRole("listitem")).toHaveLength(20);
    await user.click(screen.getByRole("button", { name: /show 5 more/i }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(25);
    expect(screen.queryByRole("button", { name: /show \d+ more/i })).toBeNull();
  });

  it("offers the camera for a photo of a report", async () => {
    const { api } = fakeApi(PATIENT);
    renderHome(api);

    const camera = await screen.findByLabelText(/take a photo/i);
    expect(camera.getAttribute("capture")).toBe("environment");
    expect(camera.getAttribute("accept")).toMatch(/image\/jpeg/);
    const files = screen.getByLabelText(/choose a file/i);
    expect(files.getAttribute("accept")).toBe(
      "application/pdf,image/jpeg,image/png",
    );
  });

  it("sends a Patient without current consent to the consent screen", async () => {
    const { api } = fakeApi(PATIENT, { consent: "none" });
    renderHome(api);

    await waitFor(() =>
      expect(router.replace).toHaveBeenCalledWith("/consent"),
    );
    expect(screen.queryByLabelText(/choose a file/i)).toBeNull();
  });

  it("sends a Doctor to the Doctor home", async () => {
    const { api } = fakeApi(DOCTOR);
    renderHome(api);

    await waitFor(() => expect(router.replace).toHaveBeenCalledWith("/doctor"));
  });
});
