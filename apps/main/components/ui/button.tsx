import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";
import { IconSpinner } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/*
 * Buttons (docs/design/brief.md §8): primary, secondary, ghost, destructive
 * and link, in sm 32, md 36 and lg 40 with a mouse and 44px on touch screens.
 * Hover only applies to a mouse (Tailwind 4's `hover:`), the press scale only
 * without reduced motion, and focus is the global 2px ring.
 */
export const buttonVariants = cva(
  [
    "relative inline-flex shrink-0 items-center justify-center gap-2 rounded-control text-base font-medium whitespace-nowrap select-none [&>svg]:size-4",
    // Emil: press feedback at 0.97 over 160ms on the strong ease-out.
    "transition-[scale,background-color,box-shadow,color,opacity] duration-160 ease-(--ease-out)",
    "motion-safe:active:scale-[0.97]",
    "disabled:cursor-not-allowed disabled:active:scale-100 aria-disabled:cursor-not-allowed",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-ink text-canvas shadow-[var(--shadow-btn-primary)] hover:bg-ink/88 disabled:bg-border-strong disabled:text-muted disabled:shadow-none",
        // better-ui: a shadow ring over a transparent border (forced colours
        // still draws the edge) instead of a flat grey border.
        secondary:
          "border border-transparent bg-canvas text-ink shadow-border hover:shadow-border-hover disabled:text-muted",
        ghost: "text-ink hover:bg-subtle disabled:text-muted",
        destructive:
          "bg-danger text-canvas hover:bg-danger/88 disabled:bg-border-strong disabled:text-muted",
        link: "px-0 text-ink underline decoration-1 underline-offset-4 hover:decoration-2 disabled:text-muted",
      },
      // 32, 36 and 40px with a mouse; never under 44px on a touch screen.
      size: {
        sm: "min-h-8 px-3 text-label pointer-coarse:min-h-11 has-[>svg:first-child]:ps-2.5 has-[>svg:last-child]:pe-2.5",
        md: "min-h-9 px-3.5 pointer-coarse:min-h-11 has-[>svg:first-child]:ps-3 has-[>svg:last-child]:pe-3",
        lg: "min-h-10 px-4 pointer-coarse:min-h-11 has-[>svg:first-child]:ps-3.5 has-[>svg:last-child]:pe-3.5",
      },
    },
    compoundVariants: [
      { variant: "link", className: "min-h-0 px-0 has-[>svg]:px-0" },
    ],
    defaultVariants: { variant: "primary", size: "md" },
  },
);

type Variants = VariantProps<typeof buttonVariants>;

export function Button({
  variant,
  size,
  loading = false,
  className,
  children,
  disabled,
  type = "button",
  ...props
}: ComponentProps<"button"> & Variants & { loading?: boolean }) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    >
      {loading ? <IconSpinner size={16} className="animate-spin" /> : null}
      {children}
    </button>
  );
}

/** A Next.js link that looks like a button. */
export function ButtonLink({
  variant,
  size,
  className,
  ...props
}: ComponentProps<typeof Link> & Variants) {
  return (
    <Link
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

/** A plain `<a>` (in-page anchors, external links) that looks like a button. */
export function ButtonAnchor({
  variant,
  size,
  className,
  ...props
}: ComponentProps<"a"> & Variants) {
  return (
    <a
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  );
}

/** An inline text link: ink, 1px underline, 2px on hover. */
export const linkClass =
  "font-medium text-ink underline decoration-1 underline-offset-4 hover:decoration-2";
