import type { ReactNode } from "react";
import { IconAlert } from "@/components/ui/icons";
import { cn } from "@/lib/utils";

/* Loading, empty and error states (docs/design/brief.md §8). */

/** A grey block matching the final layout; calm pulse, static under reduced motion. */
export function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden="true" className={cn("skeleton", className)} />;
}

/** A labelled loading region: screen readers hear the label, sighted users see the shapes. */
export function Loading({
  label = "Loading",
  children,
  className,
}: {
  label?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role="status" aria-live="polite" className={className}>
      <span className="sr-only">{label}…</span>
      {children}
    </div>
  );
}

/**
 * One sentence on what this place is for, one action, and an optional small
 * line drawing (empty states are one of the two places illustration is allowed).
 */
export function EmptyState({
  title,
  children,
  action,
  illustration,
  className,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  illustration?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-start gap-4 rounded-tile bg-subtle p-5 sm:p-6",
        className,
      )}
    >
      {illustration}
      <div className="flex flex-col gap-2">
        <p className="text-heading text-ink">{title}</p>
        {children ? <p className="max-w-reading text-body">{children}</p> : null}
      </div>
      {action}
    </div>
  );
}

/** What happened, what to do next, and a retry. */
export function ErrorState({
  title,
  children,
  action,
  className,
}: {
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        "flex flex-col items-start gap-4 rounded-tile border border-border p-5 sm:p-6",
        className,
      )}
    >
      <div className="flex gap-3">
        <IconAlert size={24} className="mt-0.5 text-danger" />
        <div className="flex flex-col gap-1">
          <p className="text-heading text-ink">{title}</p>
          {children ? <p className="max-w-reading text-body">{children}</p> : null}
        </div>
      </div>
      {action}
    </div>
  );
}

/** Inline error text with an icon, for forms and actions (announced). */
export function InlineError({
  children,
  id,
}: {
  children: ReactNode;
  id?: string;
}) {
  if (!children) return null;
  return (
    <p id={id} role="alert" className="flex items-start gap-2 text-label text-danger">
      <IconAlert size={16} className="mt-0.5" />
      <span>{children}</span>
    </p>
  );
}
