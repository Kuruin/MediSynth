import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Devanagari, Section, SectionHeading } from "./ui";

function Tile({
  title,
  body,
  className,
  children,
}: {
  title: string;
  body: string;
  className?: string;
  children?: ReactNode;
}) {
  return (
    <li
      className={cn(
        "flex flex-col rounded-panel border border-line bg-surface p-6 sm:p-7",
        className,
      )}
    >
      <h3 className="font-heading text-xl font-semibold text-ink">{title}</h3>
      <p className="mt-2 font-body text-base leading-relaxed text-ink-body">
        {body}
      </p>
      {children ? <div className="mt-6">{children}</div> : null}
    </li>
  );
}

/** A sample Finding. Out of range is shown by words and a marker, not colour alone. */
function SampleFinding() {
  return (
    <div
      role="img"
      aria-label="Example: HbA1c 7.2 percent, above the range of 4.0 to 5.6 percent"
      className="rounded-card border border-line bg-surface-soft p-4"
    >
      <div className="flex items-baseline justify-between gap-4">
        <span className="font-body text-base font-semibold text-ink">
          HbA1c
        </span>
        <span className="font-heading text-2xl font-bold text-ink">7.2 %</span>
      </div>
      <div className="relative mt-4 h-2 rounded-full bg-line">
        <div className="absolute inset-y-0 left-[20%] w-[40%] rounded-full bg-ok-tint" />
        <div className="absolute top-1/2 left-[78%] size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-accent" />
      </div>
      <div className="mt-3 flex items-center justify-between font-body text-sm">
        <span className="text-ink-muted">Range 4.0–5.6 %</span>
        <span className="rounded-full bg-accent-tint px-2.5 py-0.5 font-semibold text-accent-strong">
          ▲ Above range
        </span>
      </div>
    </div>
  );
}

export function Features() {
  return (
    <Section name="features" id="features" aria-labelledby="features-title">
      <SectionHeading
        id="features-title"
        eyebrow="Features"
        title="Everything in one calm place"
      />
      <ul className="mt-12 grid gap-4 md:grid-cols-6">
        <Tile
          className="md:col-span-4"
          title="Values that need attention stand out"
          body="Every test keeps its value, unit and reference range. Anything outside its range is marked in words, so it never depends on colour."
        >
          <SampleFinding />
        </Tile>
        <Tile
          className="md:col-span-2"
          title="One Timeline"
          body="Reports are ordered by the date of the test, not the date you uploaded them."
        />
        <Tile
          className="md:col-span-2"
          title="Emergency card"
          body="Allergies, blood group, medications and contacts, behind a QR code a first responder can scan."
        />
        <Tile
          className="md:col-span-2"
          title="You can correct it"
          body="If a value was read wrongly, fix it. The original stays visible and is marked as corrected by you."
        />
        <Tile
          className="md:col-span-2"
          title="Your language"
          body="Explanations of your reports in English, Hindi or Marathi."
        >
          <p className="font-body text-lg text-ink">
            <Devanagari lang="hi">आपकी रिपोर्ट, आसान भाषा में</Devanagari>
            <br />
            <Devanagari lang="mr">तुमचा अहवाल, सोप्या भाषेत</Devanagari>
          </p>
        </Tile>
      </ul>
    </Section>
  );
}
