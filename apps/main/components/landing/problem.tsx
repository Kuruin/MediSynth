import { Section, SectionHeading } from "./ui";

const PROBLEMS = [
  {
    title: "Reports live everywhere",
    body: "A folder at home, a lab’s email, a photo on WhatsApp. Finding last year’s sugar test takes an evening.",
  },
  {
    title: "Numbers without meaning",
    body: "A report lists forty values and a range for each. It rarely says, in plain words, which ones matter for you.",
  },
  {
    title: "Every visit starts from zero",
    body: "Your doctor asks for your history again, because the old reports aren’t in front of them.",
  },
];

export function Problem() {
  return (
    <Section name="problem" id="problem" tone="subtle" aria-labelledby="problem-title">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <SectionHeading
          id="problem-title"
          title="Your health history is scattered"
          description="Most families keep years of medical reports, and almost none of it is easy to use when it counts."
        />
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {PROBLEMS.map(({ title, body }) => (
            <li key={title} className="flex flex-col gap-1 py-6">
              <h3 className="text-heading text-ink">{title}</h3>
              <p className="max-w-reading text-body">{body}</p>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
