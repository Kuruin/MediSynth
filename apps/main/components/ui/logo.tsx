import { cn } from "@/lib/utils";

/**
 * The MediSynth mark, painted in `ink` through a CSS mask so it follows the
 * theme (the SVG file itself is black). Decorative: the word beside it names
 * the link.
 */
export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "inline-block size-6 shrink-0 bg-ink [mask:url(/assets/logo.svg)_center/contain_no-repeat]",
        className,
      )}
    />
  );
}
