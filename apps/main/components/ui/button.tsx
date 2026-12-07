import { cva, type VariantProps } from "class-variance-authority";
import Link from "next/link";
import type { ComponentProps } from "react";
import { IconSpinner } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/*
 * Buttons (docs/design/brief.md §8): primary, secondary, ghost, destructive
 * and link, in sm 40, md 44 and lg 48. Every size keeps a 44px hit area on
 * touch. Hover only applies to a mouse (Tailwind 4's `hover:`), the press
 * scale only without reduced motion, and focus is the global 2px ring.
 */
export const buttonVariants = cva(
  [
    "inline-flex shrink-0 items-center justify-center gap-2 rounded-control text-base font-semibold whitespace-nowrap select-none",
    "transition-[transform,background-color,border-color,color] duration-150 ease-smooth",
    "motion-safe:active:scale-[0.98]",
    "disabled:cursor-not-allowed aria-disabled:cursor-not-allowed",
  ],
  {
    variants: {
      variant: {
        primary:
          "bg-ink text-canvas hover:bg-body disabled:bg-border-strong disabled:text-muted",
        secondary:
          "border border-border-strong bg-canvas text-ink hover:border-border-input disabled:text-muted",
        ghost: "text-ink hover:bg-subtle disabled:text-muted",
        destructive:
          "bg-danger text-canvas hover:opacity-90 disabled:bg-border-strong disabled:text-muted",
        link: "min-h-11 px-0 text-ink underline decoration-1 underline-offset-4 hover:decoration-2 disabled:text-muted",
      },
      size: {
        sm: "min-h-10 px-4 text-label font-semibold",
        md: "min-h-11 px-5",
        lg: "min-h-12 px-6",
      },
    },
    compoundVariants: [{ variant: "link", className: "px-0" }],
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
      className={cn(
        buttonVariants({ variant, size }),
        // Extend the 40px sm button to a 44px touch target.
        size === "sm" && "relative after:absolute after:-inset-y-0.5 after:inset-x-0",
        className,
      )}
      {...props}
    >
      {loading ? <IconSpinner size={20} className="animate-spin" /> : null}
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
    <Link className={cn(buttonVariants({ variant, size }), className)} {...props} />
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
    <a className={cn(buttonVariants({ variant, size }), className)} {...props} />
  );
}

/** An inline text link: ink, 1px underline, 2px on hover. */
export const linkClass =
  "font-medium text-ink underline decoration-1 underline-offset-4 hover:decoration-2";
