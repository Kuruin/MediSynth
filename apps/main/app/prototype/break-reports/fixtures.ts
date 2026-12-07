"use client";

import type { Me, Upload, UploadMimeType, UploadStatus } from "@/lib/api/client";

/*
 * Data for the break-reports page (dev only): the Reports list with kind demo
 * data, and with the worst a real Patient produces. Shaped exactly like
 * GET /uploads (newest first) and GET /me.
 */

let n = 0;
function upload(
  status: UploadStatus,
  created_at: string,
  mime_type: UploadMimeType = "application/pdf",
  error: string | null = null,
): Upload {
  n += 1;
  return {
    id: `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`,
    status,
    mime_type,
    size_bytes: 1_048_576,
    error,
    created_at,
    processed_at: status === "processed" ? created_at : null,
  };
}

export const PATIENT_ME: Me = {
  user_id: "6f1c2a7e-4d1b-4c55-9a8e-0b3a2f9d1e77",
  email: "bartholomew.fitzgerald@northwind-industries-holdings.example.com",
  role: "patient",
  onboarded: true,
  patient: {
    medical_id: "MS-7K3Q-92XD",
    full_name: "Aleksandra Wiśniewska-Kowalczyk",
    date_of_birth: "1984-03-17",
    sex: "female",
    preferred_language: "mr",
  },
  doctor: null,
};

/** What the screens were designed against: three tidy, finished uploads. */
export function demoUploads(): Upload[] {
  return [
    upload("processed", "2026-12-06T10:00:00+05:30"),
    upload("processed", "2026-11-20T09:30:00+05:30", "image/jpeg"),
    upload("processed", "2026-10-02T17:15:00+05:30", "image/png"),
  ];
}

/** Every status at once, spread over the first rows, plus the dates that trip people up. */
export function worstUploads(): Upload[] {
  return [
    // Failed a moment ago: Try again and Delete side by side.
    upload("failed", "2026-12-07T11:58:00+05:30", "application/pdf", "extraction_failed"),
    // ("deleting" is in the enum, but GET /uploads never returns it: db/uploads.py:74.)
    upload("processing", "2026-12-07T11:39:00+05:30", "image/jpeg"),
    // The tab closed between "start" and "complete".
    upload("awaiting_file", "2026-12-07T09:12:00+05:30", "image/jpeg"),
    // Exactly midnight IST, sent by the API in UTC.
    upload("queued", "2026-12-06T18:30:00Z"),
    // The front and back of one report, photographed in the same minute.
    upload("processed", "2026-12-05T08:04:10+05:30", "image/jpeg"),
    upload("processed", "2026-12-05T08:04:40+05:30", "image/jpeg"),
    // A second failure, so two Try again buttons share one retry.
    upload("failed", "2026-12-01T14:00:00+05:30", "image/png", "unreadable"),
    // New Year's Eve, a second before midnight.
    upload("processed", "2025-12-31T23:59:59+05:30", "image/png"),
    upload("processed", "2019-02-28T06:00:00+05:30"),
  ];
}

export function oneUpload(): Upload[] {
  return [upload("processing", "2026-12-07T11:59:00+05:30")];
}

/** Years of reports for a Patient with a chronic condition: GET /uploads isn't paginated. */
export function hugeUploads(): Upload[] {
  const start = Date.parse("2026-12-07T09:00:00+05:30");
  const types: UploadMimeType[] = ["application/pdf", "image/jpeg", "image/png"];
  return Array.from({ length: 1000 }, (_, i) =>
    upload(
      i === 0 ? "processing" : i % 97 === 0 ? "failed" : "processed",
      new Date(start - i * 2.6 * 86_400_000).toISOString(),
      types[i % 3],
    ),
  );
}
