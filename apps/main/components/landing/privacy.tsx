import { Section, SectionHeading } from "./ui";

const PROMISES = [
  {
    title: "Stored in India",
    body: "Your reports and records are kept on servers in Mumbai.",
  },
  {
    title: "Only who you allow",
    body: "No doctor sees anything until you grant access, and you can revoke it at any moment.",
  },
  {
    title: "See every view",
    body: "The Access log shows who opened your record, and when.",
  },
  {
    title: "Delete everything",
    body: "Delete a report or your whole account. It is gone, not hidden.",
  },
];

export function Privacy() {
  return (
    <Section name="privacy" id="privacy" aria-labelledby="privacy-title">
      <SectionHeading
        id="privacy-title"
        eyebrow="Privacy"
        title="Your records stay yours"
        description="Health data is personal. MediSynth is built so you decide who sees it."
      />
      <ul className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {PROMISES.map((promise) => (
          <li
            key={promise.title}
            className="rounded-card border border-line bg-surface p-6"
          >
            <h3 className="font-heading text-lg font-semibold text-ink">
              {promise.title}
            </h3>
            <p className="mt-2 font-body text-base leading-relaxed text-ink-body">
              {promise.body}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
