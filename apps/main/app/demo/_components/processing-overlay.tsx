import { cn } from "@/lib/utils";
import { Card } from "./ui";

export const PROCESSING_STEPS = [
  "Detecting report type",
  "Reading test values",
  "Checking against normal ranges",
  "Writing summary in 3 languages",
];

export const ProcessingOverlay = ({ count, done }: { count: number; done: number }) => (
  <div
    className={cn(
      "fixed inset-0 z-60 flex items-center justify-center bg-white/90 backdrop-blur-sm",
    )}
    role="status"
  >
    <Card className={cn("w-[min(420px,90vw)]")}>
      <h3 className={cn("mb-3 font-semibold")}>
        {count > 1 ? `Reading ${count} reports` : "Reading report"}
      </h3>
      {PROCESSING_STEPS.map((s, i) => (
        <div
          key={s}
          className={cn(
            "flex items-center gap-2.5 py-2 font-secondary transition-colors duration-200",
            i < done ? "text-black" : "text-zinc-400",
          )}
        >
          <span
            className={cn(
              "grid h-5 w-5 place-items-center rounded-full border-[1.5px] text-xs",
              i < done ? "border-charcoal-900 bg-charcoal-900 text-white" : "border-current",
            )}
          >
            ✓
          </span>
          {s}
        </div>
      ))}
    </Card>
  </div>
);
