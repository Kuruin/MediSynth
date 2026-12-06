import { Section, SectionHeading } from "./landing/ui";

const FAQ_ITEMS = [
  {
    question: "What is a Medical ID?",
    answer:
      "A short code, like MS-7K3Q-92XD, that a doctor uses to ask for access to your records. It is not your ABHA number.",
  },
  {
    question: "Who can see my records?",
    answer:
      "Only you, the doctors you grant access to, and anyone you give a Share link. Every view is recorded in your Access log.",
  },
  {
    question: "What can I upload?",
    answer:
      "PDFs and photos (JPG or PNG) of lab reports, prescriptions, discharge summaries and other medical reports, up to 20 MB each.",
  },
  {
    question: "What if MediSynth reads a value wrongly?",
    answer:
      "You can correct any Finding. The original value is kept, and the Finding shows that you corrected it.",
  },
  {
    question: "Does MediSynth replace my doctor?",
    answer:
      "No. It organises your reports and explains them in plain words. Decisions about your health stay with you and your doctor.",
  },
];

export const FAQ = () => {
  return (
    <Section name="faq" id="faq" tone="soft" aria-labelledby="faq-title">
      <div className="grid items-start gap-10 lg:grid-cols-12 lg:gap-16">
        <SectionHeading
          id="faq-title"
          eyebrow="FAQ"
          title="Questions and answers"
          className="lg:col-span-4"
        />
        <div className="divide-y divide-line rounded-panel border border-line bg-surface lg:col-span-8">
          {FAQ_ITEMS.map((item) => (
            <details key={item.question} className="group px-5 sm:px-6">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 font-heading text-lg font-semibold text-ink [&::-webkit-details-marker]:hidden">
                {item.question}
                <span
                  aria-hidden="true"
                  className="text-xl text-ink-muted transition-transform duration-250 ease-smooth group-open:rotate-45 motion-reduce:transition-none"
                >
                  +
                </span>
              </summary>
              <p className="pb-5 font-body text-base leading-relaxed text-ink-body">
                {item.answer}
              </p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
};
