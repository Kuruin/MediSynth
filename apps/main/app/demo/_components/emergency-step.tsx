"use client";

import type { ReactNode } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { QR, UPLOADS, patientReports, type Finding } from "../_lib/corpus";
import { PageHead, buttonLight } from "./ui";

const Missing = ({ children = "Not on reports. Add in app" }: { children?: string }) => (
  <span className={cn("font-normal text-zinc-400 italic")}>{children}</span>
);

export const EmergencyStep = ({ uploads, sel }: { uploads: string[]; sel: string }) => {
  const p = UPLOADS[sel]!.reports[0]!.patient;
  const reps = patientReports(uploads, p.name);
  const latest: Record<string, Finding> = {};
  for (const r of reps) for (const f of r.findings) latest[f.test] = f;
  const watch = Object.values(latest).filter((f) => f.status !== "normal");
  const meds = [...new Set(reps.flatMap((r) => r.meds.map((m) => m.name_as_printed)))];

  const rows: [string, ReactNode][] = [
    ["Name", <span key="n" className={cn("text-lg")}>{p.name}</span>],
    ["Age / sex", `${p.age} · ${p.sex === "F" ? "Female" : "Male"}`],
    ["Blood group", <Missing key="b" />],
    ["Allergies", <Missing key="a" />],
    [
      "Watch",
      watch.length ? (
        <span key="w" className={cn("flex flex-col")}>
          {watch.map((f) => (
            <span key={f.test}>
              {f.test}{" "}
              <span className={cn(f.status === "low" ? "text-blue-600" : "text-[#F17463]")}>
                {f.value} {f.unit} {f.status === "high" ? "↑" : "↓"}
              </span>
            </span>
          ))}
        </span>
      ) : (
        <Missing key="w">Nothing out of range</Missing>
      ),
    ],
    [
      "Medicines",
      meds.length ? (
        <span key="m" className={cn("flex flex-col")}>
          {meds.map((m) => (
            <span key={m}>{m}</span>
          ))}
        </span>
      ) : (
        <Missing key="m">None on file</Missing>
      ),
    ],
    ["Contact", <Missing key="c" />],
  ];

  return (
    <section>
      {/* Print only the card: hide the site NavBar too. */}
      <style>{`@media print { header { display: none !important; } }`}</style>
      <div className={cn("print:hidden")}>
        <PageHead
          eyebrow="Emergency card"
          title="The essentials, one tap away"
          right={
            <button className={cn(buttonLight, "px-4 py-2 text-sm")} onClick={() => window.print()}>
              Print card
            </button>
          }
        />
      </div>
      <div
        className={cn(
          "max-w-xl overflow-hidden rounded-3xl border border-zinc-200 shadow-[0_20px_40px_-20px_rgba(0,0,0,0.25)] print:shadow-none",
        )}
      >
        <div
          className={cn(
            "flex items-center justify-between bg-[#F17463] px-6 py-4 text-white [print-color-adjust:exact]",
          )}
        >
          <strong className={cn("text-[13px] tracking-[0.08em]")}>EMERGENCY · MEDICAL INFO</strong>
          <Image
            src="/assets/logo.svg"
            alt=""
            width={26}
            height={26}
            className={cn("brightness-0 invert")}
          />
        </div>
        <div className={cn("grid gap-5 p-6 sm:grid-cols-[1fr_140px]")}>
          <dl className={cn("grid grid-cols-[110px_1fr] gap-x-3 gap-y-2.5 font-secondary text-sm")}>
            {rows.map(([k, v]) => (
              <div key={k} className={cn("contents")}>
                <dt className={cn("text-zinc-500")}>{k}</dt>
                <dd className={cn("font-medium")}>{v}</dd>
              </div>
            ))}
          </dl>
          <div>
            <div
              className={cn("w-[140px] [&_svg]:block [&_svg]:h-auto [&_svg]:w-full")}
              dangerouslySetInnerHTML={{ __html: QR[p.name]!.emerSvg }}
            />
            <p className={cn("mt-2 text-center font-secondary text-xs text-zinc-500")}>
              Scan: works offline
            </p>
          </div>
        </div>
      </div>
      <p className={cn("mt-4 font-secondary text-sm text-zinc-500 print:hidden")}>
        Built only from the uploaded reports. Blood group, allergies and contact are filled in by
        the patient.
      </p>
    </section>
  );
};
