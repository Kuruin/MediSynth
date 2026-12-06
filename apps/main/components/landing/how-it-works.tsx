import { Section, SectionHeading } from "./ui";

const STEPS = [
  {
    title: "Upload a report",
    body: "Add a PDF or a photo of a lab report or prescription, straight from your phone's camera.",
  },
  {
    title: "MediSynth reads it",
    body: "Each test, value and medication becomes a Finding on your Timeline, with values outside their range clearly marked.",
  },
  {
    title: "Share when you choose",
    body: "Give a doctor access for as long as you decide, or show a Share link that expires on its own.",
  },
];

export function HowItWorks() {
  return (
    <Section
      name="how-it-works"
      id="how-it-works"
      tone="soft"
      aria-labelledby="how-it-works-title"
    >
      <SectionHeading
        id="how-it-works-title"
        eyebrow="How it works"
        title="Three steps, no paperwork"
      />
      <ol className="mt-12 grid gap-4 md:grid-cols-3">
        {STEPS.map((step, index) => (
          <li
            key={step.title}
            className="rounded-card border border-line bg-surface p-6"
          >
            <span
              aria-hidden="true"
              className="inline-flex size-9 items-center justify-center rounded-full bg-ink font-heading text-base font-bold text-white"
            >
              {index + 1}
            </span>
            <h3 className="mt-5 font-heading text-xl font-semibold text-ink">
              {step.title}
            </h3>
            <p className="mt-2 font-body text-base leading-relaxed text-ink-body">
              {step.body}
            </p>
          </li>
        ))}
      </ol>
    </Section>
  );
}
