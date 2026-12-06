"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import { UPLOADS, REPORT_TYPE, fmtDate, type Report } from "../_lib/corpus";
import { LANGS, summarize, type Lang } from "../_lib/summary";
import { Card, PageHead, PatientLine, Pill, StatusBadge } from "./ui";

const SummaryCard = ({
  report,
  lang,
  onLang,
}: {
  report: Report;
  lang: Lang;
  onLang: (l: Lang) => void;
}) => {
  const s = summarize(report, lang);
  const deva = lang !== "en";
  return (
    <Card>
      <div className={cn("mb-4 inline-flex gap-0.5 rounded-xl bg-zinc-100 p-1")} role="tablist">
        {LANGS.map(([k, label]) => (
          <button
            key={k}
            role="tab"
            aria-selected={lang === k}
            onClick={() => onLang(k)}
            className={cn(
              "cursor-pointer rounded-lg px-3.5 py-1.5 text-sm",
              lang === k && "bg-white font-semibold shadow-sm",
            )}
          >
            {label}
          </button>
        ))}
      </div>
      <div lang={lang} className={cn(deva ? "leading-[1.85]" : "leading-relaxed")}>
        <p className={cn("text-[17px] font-semibold")}>{s.intro}</p>
        {s.items.length > 0 && (
          <ul className={cn("my-2.5 list-disc pl-5 text-base marker:text-[#F17463]")}>
            {s.items.map((i) => (
              <li key={i}>{i}</li>
            ))}
          </ul>
        )}
        <p className={cn("mt-2.5 text-sm text-zinc-500")}>{s.close}</p>
      </div>
    </Card>
  );
};

const ReportBlock = ({
  r,
  lang,
  onLang,
  onlyAbn,
  onOnlyAbn,
}: {
  r: Report;
  lang: Lang;
  onLang: (l: Lang) => void;
  onlyAbn: boolean;
  onOnlyAbn: (v: boolean) => void;
}) => {
  const abn = r.findings.filter((f) => f.status !== "normal").length;
  const rows = r.findings.filter((f) => !onlyAbn || f.status !== "normal");
  return (
    <div className={cn("mt-6 space-y-6")}>
      <div className={cn("grid gap-6 md:grid-cols-2")}>
        <Card>
          <PatientLine p={r.patient} />
          <div className={cn("mt-5 flex flex-wrap gap-8")}>
            <div>
              <div className={cn("font-secondary text-sm text-zinc-500")}>Report</div>
              <div className={cn("font-semibold")}>{REPORT_TYPE[r.type] ?? r.type}</div>
            </div>
            <div>
              <div className={cn("font-secondary text-sm text-zinc-500")}>Date</div>
              <div className={cn("font-semibold")}>{fmtDate(r.date)}</div>
            </div>
            {r.findings.length > 0 && (
              <div>
                <div className={cn("font-secondary text-sm text-zinc-500")}>Out of range</div>
                <div className={cn("text-3xl font-medium tracking-tight")}>
                  <span className={cn(abn > 0 && "text-[#F17463]")}>{abn}</span>
                  <span className={cn("text-lg text-zinc-500")}> / {r.findings.length}</span>
                </div>
              </div>
            )}
            {r.meds.length > 0 && (
              <div>
                <div className={cn("font-secondary text-sm text-zinc-500")}>Medicines</div>
                <div className={cn("text-3xl font-medium tracking-tight")}>{r.meds.length}</div>
              </div>
            )}
          </div>
        </Card>
        <SummaryCard report={r} lang={lang} onLang={onLang} />
      </div>

      {r.findings.length > 0 && (
        <Card>
          <div className={cn("mb-2 flex flex-wrap items-center justify-between gap-3")}>
            <h3 className={cn("font-semibold")}>Test results</h3>
            <label
              className={cn(
                "inline-flex cursor-pointer items-center gap-2 font-secondary text-sm select-none",
              )}
            >
              <input
                type="checkbox"
                checked={onlyAbn}
                onChange={(e) => onOnlyAbn(e.target.checked)}
              />
              Only out of range
            </label>
          </div>
          <table className={cn("w-full border-collapse font-secondary text-[15px]")}>
            <thead>
              <tr className={cn("border-b border-zinc-200 text-left text-[13px] text-zinc-500")}>
                <th className={cn("px-3 py-2.5 font-medium")}>Test</th>
                <th className={cn("px-3 py-2.5 font-medium")}>Result</th>
                <th className={cn("px-3 py-2.5 font-medium")}>Normal range</th>
                <th className={cn("px-3 py-2.5 font-medium")}>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((f) => (
                <tr
                  key={f.test}
                  className={cn(
                    "border-b border-zinc-100",
                    f.status === "high" && "bg-[#fff8f6] shadow-[inset_3px_0_0_#F17463]",
                    f.status === "low" && "bg-[#f6f9ff] shadow-[inset_3px_0_0_#2563eb]",
                  )}
                >
                  <td className={cn("px-3 py-3")}>
                    {f.test}
                    {f.printed !== f.test && (
                      <div className={cn("text-xs text-zinc-400")}>
                        printed as “{f.printed}”
                      </div>
                    )}
                  </td>
                  <td className={cn("px-3 py-3")}>
                    <span
                      className={cn(
                        "font-semibold tabular-nums",
                        f.status === "high" && "text-orange-700",
                        f.status === "low" && "text-blue-600",
                      )}
                    >
                      {f.value}
                    </span>{" "}
                    <span className={cn("text-sm text-zinc-500")}>{f.unit}</span>
                  </td>
                  <td className={cn("px-3 py-3 text-zinc-500")}>{f.range}</td>
                  <td className={cn("px-3 py-3")}>
                    <StatusBadge status={f.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      {r.meds.length > 0 && (
        <Card>
          <h3 className={cn("mb-2 font-semibold")}>Medicines</h3>
          <table className={cn("w-full border-collapse font-secondary text-[15px]")}>
            <thead>
              <tr className={cn("border-b border-zinc-200 text-left text-[13px] text-zinc-500")}>
                <th className={cn("px-3 py-2.5 font-medium")}>Medicine</th>
                <th className={cn("px-3 py-2.5 font-medium")}>When</th>
                <th className={cn("px-3 py-2.5 font-medium")}>For</th>
                <th className={cn("px-3 py-2.5 font-medium")}>How</th>
              </tr>
            </thead>
            <tbody>
              {r.meds.map((m) => (
                <tr key={m.name_as_printed} className={cn("border-b border-zinc-100")}>
                  <td className={cn("px-3 py-3 font-semibold")}>{m.name_as_printed}</td>
                  <td className={cn("px-3 py-3")}>{m.frequency}</td>
                  <td className={cn("px-3 py-3 text-zinc-500")}>{m.duration}</td>
                  <td className={cn("px-3 py-3 text-zinc-500")}>{m.instructions}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </div>
  );
};

export const ResultsStep = ({
  uploads,
  sel,
  onSelect,
  lang,
  onLang,
}: {
  uploads: string[];
  sel: string;
  onSelect: (id: string) => void;
  lang: Lang;
  onLang: (l: Lang) => void;
}) => {
  const [onlyAbn, setOnlyAbn] = useState(false);
  const u = UPLOADS[sel]!;
  return (
    <section>
      <PageHead
        eyebrow="Results"
        title={
          u.reports.length > 1
            ? `One upload, ${u.reports.length} documents found`
            : "Here's what your report says"
        }
        right={
          <div className={cn("flex flex-wrap gap-2")}>
            {uploads.map((id) => {
              const r = UPLOADS[id]!.reports[0]!;
              return (
                <Pill key={id} active={id === sel} onClick={() => onSelect(id)}>
                  {r.patient.name.split(" ")[0]} · {fmtDate(r.date)}
                </Pill>
              );
            })}
          </div>
        }
      />
      {u.reports.map((r, i) => (
        <ReportBlock
          key={i}
          r={r}
          lang={lang}
          onLang={onLang}
          onlyAbn={onlyAbn}
          onOnlyAbn={setOnlyAbn}
        />
      ))}
    </section>
  );
};
