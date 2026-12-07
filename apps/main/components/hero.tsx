import type { CSSProperties } from "react";
import { FindingRow } from "@/components/ui/finding-row";
import { ButtonLink, Devanagari } from "./landing/ui";

/** Stagger index for the one hero entrance (globals.css .hero-enter). */
const step = (i: number) => ({ "--i": i }) as CSSProperties;

export const Hero = () => {
  return (
    <section
      data-section="hero"
      aria-labelledby="hero-title"
      className="w-full bg-canvas px-4 pt-16 pb-section sm:px-6 lg:pt-24"
    >
      <div className="mx-auto grid w-full max-w-landing items-center gap-12 lg:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] lg:gap-16">
        <div className="flex flex-col items-start gap-6">
          <h1 id="hero-title" className="hero-enter max-w-[16ch] text-display text-ink" style={step(0)}>
            Your medical reports, in one place and in plain words
          </h1>
          <p className="hero-enter max-w-reading text-body-lg text-body" style={step(1)}>
            Upload a lab report or prescription. MediSynth reads it, puts every
            result on one Timeline, and explains it in English,{" "}
            <Devanagari lang="hi" className="text-ink">
              हिन्दी
            </Devanagari>{" "}
            or{" "}
            <Devanagari lang="mr" className="text-ink">
              मराठी
            </Devanagari>
            .
          </p>
          <div
            className="hero-enter flex w-full flex-col gap-3 pt-2 sm:w-auto sm:flex-row"
            style={step(2)}
          >
            <ButtonLink href="/sign-in">Get started</ButtonLink>
            <ButtonLink href="#how-it-works" variant="secondary">
              See how it works
            </ButtonLink>
          </div>
        </div>
        <div className="hero-enter" style={step(3)}>
          <ReportPreview />
        </div>
      </div>
    </section>
  );
};

/** A real-looking Report, built with the real Finding row and synthetic data. */
function ReportPreview() {
  return (
    <figure
      aria-label="Example report: a blood test for Neha Verma, with MCV below its range"
      className="flex flex-col gap-6 rounded-tile border border-border bg-canvas p-5 sm:p-6"
    >
      <figcaption className="flex flex-col gap-1">
        <span className="text-heading text-ink">Blood test</span>
        <span className="text-label font-normal text-muted tabular-nums">
          10 Feb 2026 · Neha Verma, 65
        </span>
      </figcaption>
      <p className="rounded-control bg-subtle p-4 text-body">
        Most results are in the normal range. MCV (the average size of your red
        blood cells) is a little low. Ask your doctor what it means for you.
      </p>
      <ul className="flex flex-col divide-y divide-border border-t border-border">
        <li className="py-4">
          <FindingRow
            name="MCV"
            printedName="Mean corpuscular volume"
            value="78.7"
            unit="fL"
            numeric={78.7}
            range={{ low: 83, high: 101 }}
            rangeText="83.0–101.0 fL"
            status={{ tone: "below", label: "Below range" }}
          />
        </li>
        <li className="pt-4">
          <FindingRow
            name="Haemoglobin"
            printedName="Haemoglobin (Hb)"
            value="14.9"
            unit="g/dL"
            numeric={14.9}
            range={{ low: 12, high: 15.5 }}
            rangeText="12.0–15.5 g/dL"
            status={{ tone: "normal", label: "In range" }}
          />
        </li>
      </ul>
    </figure>
  );
}
