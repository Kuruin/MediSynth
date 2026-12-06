import { ButtonLink, Section, SectionHeading } from "./ui";

const POINTS = [
  "Request access with the patient's Medical ID, or scan their QR code.",
  "See their Timeline, Findings and original reports, read-only.",
  "Access ends on the date the patient chose, or when they revoke it.",
];

export function ForDoctors() {
  return (
    <Section
      name="for-doctors"
      id="for-doctors"
      tone="soft"
      aria-labelledby="for-doctors-title"
    >
      <div className="grid items-start gap-10 lg:grid-cols-2 lg:gap-16">
        <div>
          <SectionHeading
            id="for-doctors-title"
            eyebrow="For doctors"
            title="The history, before the patient sits down"
            description="Spend the consultation on the patient, not on sorting through a bag of old reports."
          />
          <ButtonLink href="/sign-in" variant="secondary" className="mt-8">
            Sign up as a doctor
          </ButtonLink>
        </div>
        <ul className="grid gap-3">
          {POINTS.map((point) => (
            <li
              key={point}
              className="flex gap-3 rounded-card border border-line bg-surface p-5 font-body text-base leading-relaxed text-ink"
            >
              <span
                aria-hidden="true"
                className="mt-2 size-2 shrink-0 rounded-full bg-ink"
              />
              {point}
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
