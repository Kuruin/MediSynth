import { IconEye, IconLock, IconMapPin, IconTrash } from "@/components/ui/icons";
import { Section, SectionHeading } from "./ui";

const PROMISES = [
  {
    Icon: IconMapPin,
    title: "Stored in India",
    body: "Your reports and records are kept on servers in Mumbai.",
  },
  {
    Icon: IconLock,
    title: "Only who you allow",
    body: "No doctor sees anything until you say yes, and you can take access back at any time.",
  },
  {
    Icon: IconEye,
    title: "See every view",
    body: "The Access log shows who opened your record, and when.",
  },
  {
    Icon: IconTrash,
    title: "Delete everything",
    body: "Delete a report or your whole account. It’s gone, not hidden.",
  },
];

export function Privacy() {
  return (
    <Section name="privacy" id="privacy" tone="subtle" aria-labelledby="privacy-title">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        <SectionHeading
          id="privacy-title"
          title="Your records stay yours"
          description="Health data is personal. MediSynth is built so you decide who sees it."
        />
        <ul className="grid gap-x-8 gap-y-8 sm:grid-cols-2">
          {PROMISES.map(({ Icon, title, body }) => (
            <li key={title} className="flex flex-col gap-2">
              <Icon size={24} className="text-ink" />
              <h3 className="text-heading text-ink">{title}</h3>
              <p className="text-body">{body}</p>
            </li>
          ))}
        </ul>
      </div>
    </Section>
  );
}
