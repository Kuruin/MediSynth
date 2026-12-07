import Link from "next/link";
import { IconChevronLeft } from "@/components/ui/icons";
import { StatusTag } from "@/components/ui/status-tag";

export const metadata = { title: "Privacy policy · MediSynth" };

const FACTS = [
  {
    title: "Your data is stored in India",
    body: "Reports, Findings and your account are kept on servers in Mumbai.",
  },
  {
    title: "Nothing is shared without your consent",
    body: "No doctor sees your record until you give them access, and you can take it back at any time. A Share link works only until the date you pick.",
  },
  {
    title: "You can see every view",
    body: "Your Access log lists who opened your record, and when.",
  },
  {
    title: "You can delete it",
    body: "Delete any report, or your whole account, and the data is removed. Ask us at support@medisynth.health and we’ll do it for you.",
  },
];

/** A placeholder until the full policy is written (marked as one). */
export default function PrivacyPage() {
  return (
    <main id="main" className="min-h-dvh bg-canvas px-4 py-16 sm:px-6">
      <div className="mx-auto flex w-full max-w-reading flex-col gap-8">
        <Link
          href="/"
          className="-ms-1 inline-flex min-h-11 w-fit items-center gap-1 text-base font-medium text-ink"
        >
          <IconChevronLeft size={20} />
          Home
        </Link>
        <div className="flex flex-col gap-4">
          <StatusTag tone="flagged">Placeholder</StatusTag>
          <h1 className="text-title text-ink">Privacy policy</h1>
          <p className="text-body-lg">
            The full policy is coming soon. Until then, here is what is already
            true about how MediSynth handles your data.
          </p>
        </div>
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {FACTS.map((f) => (
            <li key={f.title} className="flex flex-col gap-1 py-6">
              <h2 className="text-heading text-ink">{f.title}</h2>
              <p>{f.body}</p>
            </li>
          ))}
        </ul>
      </div>
    </main>
  );
}
