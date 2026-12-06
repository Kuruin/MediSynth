import { Section, SectionHeading } from "./ui";

const PROBLEMS = [
  {
    title: "Reports live everywhere",
    body: "A folder at home, a lab's email, a photo on WhatsApp. When you need last year's sugar test, it takes an evening to find.",
  },
  {
    title: "Numbers without meaning",
    body: "A report lists forty values and a range for each. It rarely says, in plain words, which ones matter for you.",
  },
  {
    title: "Every visit starts from zero",
    body: "Your doctor asks the same history again, because the old reports are not in front of them.",
  },
];

export function Problem() {
  return (
    <Section name="problem" id="problem" aria-labelledby="problem-title">
      <SectionHeading
        id="problem-title"
        eyebrow="The problem"
        title="Your health history is scattered"
        description="Most families keep years of medical reports, and almost none of it is easy to use when it counts."
      />
      <ul className="mt-12 grid gap-4 md:grid-cols-3">
        {PROBLEMS.map((problem) => (
          <li
            key={problem.title}
            className="rounded-card border border-line bg-surface p-6"
          >
            <h3 className="font-heading text-xl font-semibold text-ink">
              {problem.title}
            </h3>
            <p className="mt-2 font-body text-base leading-relaxed text-ink-body">
              {problem.body}
            </p>
          </li>
        ))}
      </ul>
    </Section>
  );
}
