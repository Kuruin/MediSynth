import { cn } from "@/lib/utils";
import { QR, UPLOADS } from "../_lib/corpus";
import { Card, PageHead, PatientLine } from "./ui";

export const ShareStep = ({ sel }: { uploads: string[]; sel: string }) => {
  const p = UPLOADS[sel]!.reports[0]!.patient;
  const q = QR[p.name]!;
  return (
    <section>
      <PageHead eyebrow="Doctor share" title="Show this to your doctor" right={<PatientLine p={p} />} />
      <div className={cn("grid items-start gap-6 md:grid-cols-[auto_1fr]")}>
        <Card className={cn("text-center")}>
          {/* SVG generated at build time by scripts/build-demo-data.py from our own corpus. */}
          <div
            className={cn("mx-auto w-60 [&_svg]:block [&_svg]:h-auto [&_svg]:w-full")}
            dangerouslySetInnerHTML={{ __html: q.shareSvg }}
          />
          <p className={cn("mx-auto mt-4 max-w-60 font-secondary text-sm text-zinc-500")}>
            Scan with any phone camera. The summary is inside the code, so it opens without
            internet.
          </p>
        </Card>
        <Card>
          <h3 className={cn("mb-3 font-semibold")}>What the doctor sees</h3>
          <pre
            className={cn(
              "rounded-xl bg-zinc-50 p-4 font-mono text-[13px] leading-relaxed whitespace-pre-wrap",
            )}
          >
            {q.shareText}
          </pre>
          <p className={cn("mt-3 font-secondary text-sm text-zinc-500")}>
            In the full product this is a time-limited, read-only link the patient can revoke.
          </p>
        </Card>
      </div>
    </section>
  );
};
