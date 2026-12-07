import type { ReactNode } from "react";
import {
  AttentionScene,
  CorrectionScene,
  EmergencyScene,
  LanguageScene,
  ShareScene,
  TrendScene,
} from "./feature-scenes";
import { Section, SectionHeading } from "./ui";

/*
 * Features as six equal cards (docs/design/brief.md §7): each opens on a small
 * scene from the real app (components/landing/feature-scenes.tsx), then a
 * heading and one line. Three columns on wide screens, two on tablets, one on
 * phones, in reading order.
 */

function Card({ title, body, scene }: { title: string; body: string; scene: ReactNode }) {
  return (
    <li className="flex flex-col rounded-tile border border-border bg-canvas">
      {scene}
      <div className="flex flex-col gap-2 px-5 pt-2 pb-5 sm:px-6 sm:pb-6">
        <h3 className="text-heading text-ink">{title}</h3>
        <p className="max-w-reading text-body">{body}</p>
      </div>
    </li>
  );
}

export function Features() {
  return (
    <Section name="features" id="features" tone="subtle" aria-labelledby="features-title">
      <SectionHeading id="features-title" title="See what your results mean over time" />
      <ul className="mt-12 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card
          title="Every result over time"
          body="A test on two or more reports becomes a trend, with the normal range shaded."
          scene={<TrendScene />}
        />
        <Card
          title="What needs attention stands out"
          body="Values outside their range are marked with words and an icon, never colour alone."
          scene={<AttentionScene />}
        />
        <Card
          title="Explained in your language"
          body="A short summary of each report in English, Hindi or Marathi."
          scene={<LanguageScene />}
        />
        <Card
          title="An Emergency card on your phone"
          body="Blood group, allergies, medicines and contacts behind a QR code a first responder can scan."
          scene={<EmergencyScene />}
        />
        <Card
          title="Fix a value that was read wrongly"
          body="Correct any Finding. The value printed on the report stays visible, marked as corrected by you."
          scene={<CorrectionScene />}
        />
        <Card
          title="Share with your doctor"
          body="Give a doctor access until a date you choose, or send a Share link that expires on its own."
          scene={<ShareScene />}
        />
      </ul>
    </Section>
  );
}
