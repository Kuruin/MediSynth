import { IconSpinner } from "@/components/ui/icons";
import { StatusTag } from "@/components/ui/status-tag";
import { Section, SectionHeading } from "./ui";

const STEPS = [
  {
    title: "Upload a report",
    body: "Add a PDF, or take a photo of a lab report or prescription with your phone.",
  },
  {
    title: "MediSynth reads it",
    body: "Each test, value and medicine becomes a Finding (one line of your report) on your Timeline. Values outside their range are marked in words.",
  },
  {
    title: "Share when you choose",
    body: "Give a doctor access for as long as you decide, or show a Share link that expires on its own.",
  },
];

export function HowItWorks() {
  return (
    <Section name="how-it-works" id="how-it-works" aria-labelledby="how-it-works-title">
      <div className="grid items-center gap-12 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:gap-16">
        <div className="flex flex-col gap-12">
          <SectionHeading id="how-it-works-title" title="Three steps, and no paperwork" />
          <ol className="flex flex-col gap-8">
            {STEPS.map((s, i) => (
              <li key={s.title} className="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-4">
                <span
                  aria-hidden="true"
                  className="text-heading text-muted tabular-nums"
                >
                  {i + 1}
                </span>
                <div className="flex flex-col gap-1">
                  <h3 className="text-heading text-ink">{s.title}</h3>
                  <p className="max-w-reading text-body">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
        <UploadPreview />
      </div>
    </Section>
  );
}

/** Three Uploads in their real statuses: the same tags the app shows. */
function UploadPreview() {
  const rows = [
    { name: "Blood test, Feb 2026", meta: "PDF · just now", tag: (
      <StatusTag tone="neutral" icon={<IconSpinner size={16} />}>Processing</StatusTag>
    ) },
    { name: "Prescription", meta: "Photo · 2 days ago", tag: <StatusTag tone="normal">Processed</StatusTag> },
    { name: "Lipid profile, Feb 2025", meta: "PDF · last week", tag: <StatusTag tone="normal">Processed</StatusTag> },
  ];
  return (
    <figure
      aria-label="Example: three uploads, one still processing and two processed"
      className="rounded-tile border border-border bg-canvas p-5 sm:p-6"
    >
      <figcaption className="text-heading text-ink">Your uploads</figcaption>
      <ul className="mt-4 flex flex-col divide-y divide-border">
        {rows.map((r) => (
          <li key={r.name} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-4 last:pb-0">
            <span className="flex flex-col">
              <span className="text-base font-medium text-ink">{r.name}</span>
              <span className="text-label font-normal text-muted">{r.meta}</span>
            </span>
            {r.tag}
          </li>
        ))}
      </ul>
    </figure>
  );
}
