import { IconPlus } from "@/components/ui/icons";
import { Section, SectionHeading } from "./landing/ui";

const FAQ_ITEMS = [
  {
    question: "What is a Medical ID?",
    answer:
      "A short code, like MS-7K3Q-92XD, that a doctor uses to ask for access to your records. It isn’t your ABHA number.",
  },
  {
    question: "Who can see my records?",
    answer:
      "Only you, the doctors you give access to, and anyone you give a Share link. Every view is recorded in your Access log.",
  },
  {
    question: "What can I upload?",
    answer:
      "PDFs and photos (JPG or PNG) of lab reports, prescriptions, discharge summaries and other medical reports, up to 20 MB each.",
  },
  {
    question: "What if MediSynth reads a value wrongly?",
    answer:
      "You can correct any Finding. The value printed on the report is kept, and the Finding shows that you corrected it.",
  },
  {
    question: "Does MediSynth replace my doctor?",
    answer:
      "No. It organises your reports and explains them in plain words. Decisions about your health stay with you and your doctor.",
  },
];

/**
 * Questions: side by side on desktop, a borderless disclosure list on phones
 * (brief §9, conflict 17).
 */
export const FAQ = () => {
  return (
    <Section name="faq" id="faq" aria-labelledby="faq-title">
      <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,4fr)_minmax(0,8fr)] lg:gap-16">
        <SectionHeading id="faq-title" title="Questions, answered" />
        <dl className="hidden gap-x-12 gap-y-8 md:grid md:grid-cols-2">
          {FAQ_ITEMS.map((item) => (
            <div key={item.question} className="flex flex-col gap-2">
              <dt className="text-heading text-ink">{item.question}</dt>
              <dd className="text-body">{item.answer}</dd>
            </div>
          ))}
        </dl>
        <div className="flex flex-col border-b border-border md:hidden">
          {FAQ_ITEMS.map((item) => (
            <details key={item.question} className="group border-t border-border">
              <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-4 py-4 text-body-lg font-semibold text-ink [&::-webkit-details-marker]:hidden">
                {item.question}
                <IconPlus
                  size={20}
                  className="text-muted group-open:rotate-45 motion-safe:transition-transform motion-safe:duration-250 motion-safe:ease-smooth"
                />
              </summary>
              <p className="pb-6 text-body">{item.answer}</p>
            </details>
          ))}
        </div>
      </div>
    </Section>
  );
};
