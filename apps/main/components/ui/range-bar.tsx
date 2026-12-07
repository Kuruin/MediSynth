import type { Range } from "@/lib/trends";
import { cn } from "@/lib/utils";

/*
 * Range bar (docs/design/brief.md §8): an 8px track in subtle, the normal
 * zone in success-bg with a 1px success edge, and a 14px ink marker with a
 * 2px canvas ring. Decorative: the value, the status tag and the printed
 * range beside it say the same thing in words.
 *
 * The track shows the range in the middle half, so a value far outside it
 * still lands on the bar (pinned to the end) instead of off it.
 */
export function RangeBar({
  value,
  range,
  className,
}: {
  value: number;
  range: Range;
  className?: string;
}) {
  const { low, high } = range;
  // Map the range onto 25%–75% of the track; an open end gets a pretend edge.
  const span =
    low !== null && high !== null
      ? high - low || Math.abs(high) || 1
      : Math.abs((low ?? high)!) || 1;
  const lo = low ?? (high as number) - span;
  const hi = high ?? (low as number) + span;
  const toPct = (v: number) => 25 + ((v - lo) / (hi - lo || 1)) * 50;
  const zoneStart = low === null ? 0 : 25;
  const zoneEnd = high === null ? 100 : 75;
  const marker = Math.min(97, Math.max(3, toPct(value)));
  return (
    <div aria-hidden="true" className={cn("relative h-3.5 w-full", className)}>
      <div className="absolute inset-x-0 top-1/2 h-2 -translate-y-1/2 rounded-full bg-subtle" />
      <div
        className="absolute top-1/2 h-2 -translate-y-1/2 border border-success bg-success-bg data-[open=end]:border-e-0 data-[open=start]:border-s-0"
        data-open={low === null ? "start" : high === null ? "end" : undefined}
        style={{ insetInlineStart: `${zoneStart}%`, width: `${zoneEnd - zoneStart}%` }}
      />
      <div
        className="absolute top-1/2 size-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink ring-2 ring-canvas rtl:translate-x-1/2"
        style={{ insetInlineStart: `${marker}%` }}
      />
    </div>
  );
}
