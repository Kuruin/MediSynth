import { QRCodeSVG } from "qrcode.react";
import type { ReactNode } from "react";
import { StatusTag } from "@/components/ui/status-tag";
import { cn } from "@/lib/utils";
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
        title="See how you’re doing, not just what the numbers say"
        description="Everything from your reports, in one calm place."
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

/*
 * Fasting glucose over five reports, a hand-drawn preview of the Timeline's
 * trend chart: the normal range shaded, values above it drawn as triangles.
 */
const POINTS = [
  { label: "Feb 2024", value: 98 },
  { label: "Aug 2024", value: 112 },
  { label: "Feb 2025", value: 126 },
  { label: "Aug 2025", value: 108 },
  { label: "Feb 2026", value: 96 },
];
const W = 520;
const H = 180;
const PAD = { top: 12, right: 12, bottom: 12, left: 12 };
const Y_MIN = 64;
const Y_MAX = 132;
const x = (i: number) => PAD.left + (i * (W - PAD.left - PAD.right)) / (POINTS.length - 1);
const y = (v: number) => PAD.top + ((Y_MAX - v) * (H - PAD.top - PAD.bottom)) / (Y_MAX - Y_MIN);

function TrendPreview() {
  const line = POINTS.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join(" ");
  return (
    <figure className="flex flex-col gap-3">
      <figcaption className="flex items-baseline justify-between gap-4">
        <span className="text-base font-semibold text-ink">Fasting glucose</span>
        <span className="text-label font-normal text-muted">mg/dL</span>
      </figcaption>
      <svg
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label="Example trend: fasting glucose 98, 112, 126, 108 and 96 mg/dL from February 2024 to February 2026. Three values are above the normal range of 70 to 100."
        className="h-auto w-full overflow-visible"
      >
        <rect
          x={PAD.left}
          y={y(100)}
          width={W - PAD.left - PAD.right}
          height={y(70) - y(100)}
          className="fill-success-bg stroke-success"
          strokeDasharray="3 3"
        />
        <path d={line} fill="none" className="stroke-ink" strokeWidth={1.75} />
        {POINTS.map((p, i) =>
          p.value > 100 ? (
            <path
              key={p.label}
              d={`M${x(i)},${y(p.value) - 7} l7,12 h-14 Z`}
              className="fill-danger stroke-canvas"
              strokeWidth={2}
            />
          ) : (
            <circle key={p.label} cx={x(i)} cy={y(p.value)} r={5} className="fill-ink stroke-canvas" strokeWidth={2} />
          ),
        )}
      </svg>
      <p aria-hidden="true" className="flex justify-between text-label font-normal text-muted">
        <span>{POINTS[0]!.label}</span>
        <span>{POINTS.at(-1)!.label}</span>
      </p>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-label font-normal text-muted">
        <span className="inline-flex items-center gap-2">
          <span aria-hidden="true" className="size-3 rounded-[3px] border border-success bg-success-bg" />
          Normal 70–100
        </span>
        <span className="inline-flex items-center gap-2">
          <svg aria-hidden="true" width="12" height="12" viewBox="0 0 12 12" className="fill-danger">
            <path d="M6 0l6 11H0Z" />
          </svg>
          Above range
        </span>
      </p>
    </figure>
  );
}
