import { IconCheck } from "@/components/ui/icons";
import { StatusTag } from "@/components/ui/status-tag";
import { ButtonLink, Section, SectionHeading } from "./ui";

const POINTS = [
  "Ask for access with the patient’s Medical ID, or scan their QR code.",
  "See their Timeline, Findings and original reports, read-only.",
  "Access ends on the date the patient chose, or when they take it back.",
];

export function ForDoctors() {
  return (
    <Section name="for-doctors" id="for-doctors" aria-labelledby="for-doctors-title">
      <div className="grid items-center gap-12 lg:grid-cols-2 lg:gap-16">
        <div className="flex flex-col items-start gap-8">
          <SectionHeading
            id="for-doctors-title"
            title="For doctors: the history, before the patient sits down"
            description="Spend the consultation on the patient, not on sorting through a bag of old reports."
          />
          <ul className="flex flex-col gap-3">
            {POINTS.map((point) => (
              <li key={point} className="flex gap-3 text-body">
                <IconCheck size={20} className="mt-1 text-success" />
                {point}
              </li>
            ))}
          </ul>
          <ButtonLink href="/sign-in" variant="secondary">
            Sign up as a doctor
          </ButtonLink>
        </div>
        <DoctorPreview />
      </div>
    </Section>
  );
}

/** The Doctor's list of patients, as the app shows it. */
function DoctorPreview() {
  const rows = [
    { name: "Neha Verma, 65", meta: "3 reports · access until 31 Dec 2026", flagged: 2 },
    { name: "Ramesh Kulkarni, 58", meta: "5 reports · access until 15 Jan 2027", flagged: 0 },
  ];
  return (
    <figure
      aria-label="Example: a doctor’s list of patients who gave access"
      className="rounded-tile border border-border bg-canvas p-5 sm:p-6"
    >
      <figcaption className="text-heading text-ink">Your patients</figcaption>
      <ul className="mt-4 flex flex-col divide-y divide-border">
        {rows.map((r) => (
          <li key={r.name} className="flex flex-col gap-2 py-4 last:pb-0">
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-base font-semibold text-ink">{r.name}</span>
              {r.flagged ? (
                <StatusTag tone="flagged">{`${r.flagged} flagged`}</StatusTag>
              ) : (
                <StatusTag tone="normal">All normal</StatusTag>
              )}
            </span>
            <span className="text-label font-normal text-muted tabular-nums">{r.meta}</span>
          </li>
        ))}
      </ul>
    </figure>
  );
}
