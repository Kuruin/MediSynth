import { QRCodeSVG } from "qrcode.react";
import type { ReactNode } from "react";
import { StatusTag } from "@/components/ui/status-tag";
import { cn } from "@/lib/utils";
import { TrendPreview } from "./trend-preview";
import { Devanagari, Section, SectionHeading } from "./ui";

/*
 * Features as an asymmetric bento (docs/design/brief.md §7): tiles sized by
 * importance, the Timeline trend the largest, each with a heading, one line
 * and a real-looking UI preview. One column on phones, in reading order.
 */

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
        "flex flex-col gap-6 rounded-tile border border-border bg-canvas p-5 sm:p-6",
        className,
      )}
    >
      <div className="flex flex-col gap-2">
        <h3 className="text-heading text-ink">{title}</h3>
        <p className="max-w-reading text-body">{body}</p>
      </div>
      {children ? <div className="mt-auto">{children}</div> : null}
    </li>
  );
}

export function Features() {
  return (
    <Section name="features" id="features" tone="subtle" aria-labelledby="features-title">
      <SectionHeading
        id="features-title"
        title="See what your results mean over time"
      />
      <ul className="mt-12 grid gap-4 lg:grid-cols-12">
        <Tile
          className="lg:col-span-7 lg:row-span-2"
          title="Every result over time"
          body="A test on two or more reports becomes a trend, with the normal range shaded."
        >
          <TrendPreview />
        </Tile>
        <Tile
          className="lg:col-span-5"
          title="What needs attention stands out"
          body="Values outside their range are marked with words and an icon, never colour alone."
        >
          <div className="flex flex-wrap gap-2">
            <StatusTag tone="above">Above range</StatusTag>
            <StatusTag tone="below">Below range</StatusTag>
            <StatusTag tone="normal">In range</StatusTag>
          </div>
        </Tile>
        <Tile
          className="lg:col-span-5"
          title="Explained in your language"
          body="A short summary of each report in English, Hindi or Marathi."
        >
          <p className="flex flex-col gap-1 text-body-lg text-ink">
            <Devanagari lang="hi">आपकी रिपोर्ट, आसान भाषा में</Devanagari>
            <Devanagari lang="mr">तुमचा रिपोर्ट, सोप्या भाषेत</Devanagari>
          </p>
        </Tile>
        <Tile
          className="lg:col-span-5"
          title="An Emergency card on your phone"
          body="Blood group, allergies, medicines and contacts behind a QR code a first responder can scan."
        >
          <div className="flex items-center gap-4">
            {/* A QR stays dark on white in both themes so every scanner reads it. */}
            <div className="rounded-control border border-border bg-white p-2">
              <QRCodeSVG
                value="https://medisynth.health/emergency#example"
                size={88}
                bgColor="#ffffff"
                fgColor="#111110"
                role="img"
                aria-label="Example Emergency card QR code"
              />
            </div>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-label">
              <dt className="font-normal text-muted">Blood group</dt>
              <dd className="font-semibold text-ink">B+</dd>
              <dt className="font-normal text-muted">Allergies</dt>
              <dd className="font-semibold text-ink">Penicillin</dd>
            </dl>
          </div>
        </Tile>
        <Tile
          className="lg:col-span-7"
          title="Fix a value that was read wrongly"
          body="Correct any Finding. The value printed on the report stays visible, marked as corrected by you."
        >
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-control bg-subtle p-4">
            <span className="text-base font-semibold text-ink">Vitamin D</span>
            <span className="text-base text-ink tabular-nums">24.6&nbsp;ng/mL</span>
            <span className="text-label font-normal text-muted tabular-nums">
              On the report: 2.46
            </span>
            <StatusTag tone="info">Corrected by you</StatusTag>
          </div>
        </Tile>
      </ul>
    </Section>
  );
}
