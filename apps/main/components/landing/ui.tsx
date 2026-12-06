import type { ComponentProps, ReactNode } from "react";
import { cn } from "@/lib/utils";

/*
 * Shared building blocks for the landing page. Direction D is provisional
 * (docs/adr/0009), so every section is built from these and the design
 * tokens in app/globals.css: a later redesign restyles them here.
 */

type SectionProps = ComponentProps<"section"> & {
  /** Stable name of the landing section, used for ordering and tests. */
  name: string;
  tone?: "plain" | "soft";
};

export function Section({
  name,
  tone = "plain",
  className,
  children,
  ...props
}: SectionProps) {
  return (
    <section
      data-section={name}
      className={cn(
        "w-full scroll-mt-24 px-5 py-16 sm:px-6 md:py-section lg:px-8",
        tone === "soft" ? "bg-surface-soft" : "bg-surface",
        className,
      )}
      {...props}
    >
      <div className="mx-auto w-full max-w-6xl">{children}</div>
    </section>
  );
}

/** Small coral label above a heading. Uses the darker accent for contrast. */
export function Eyebrow({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <p
      className={cn(
        "font-body text-sm font-semibold tracking-wide text-accent-strong uppercase",
        className,
      )}
    >
      {children}
    </p>
  );
}

export function SectionHeading({
  eyebrow,
  title,
  description,
  id,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <div className={cn("max-w-2xl", className)}>
      {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
      <h2
        id={id}
        className="mt-3 font-heading text-3xl font-semibold tracking-tight text-balance text-ink sm:text-4xl"
      >
        {title}
      </h2>
      {description ? (
        <p className="mt-4 font-body text-base leading-relaxed text-pretty text-ink-body sm:text-lg">
          {description}
        </p>
      ) : null}
    </div>
  );
}

type ButtonLinkProps = ComponentProps<"a"> & {
  variant?: "primary" | "secondary";
};

/**
 * A link styled as a button. Presses to scale(0.97) (only when the visitor
 * has not asked for reduced motion), hover styles apply only to a mouse
 * (Tailwind's `hover:` is wrapped in `@media (hover: hover)`).
 */
export function ButtonLink({
  variant = "primary",
  className,
  ...props
}: ButtonLinkProps) {
  return (
    <a
      className={cn(
        "inline-flex min-h-12 items-center justify-center rounded-control px-6 font-body text-base font-semibold",
        "transition-[transform,background-color,border-color] duration-150 ease-press",
        "motion-safe:active:scale-[0.97]",
        "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        variant === "primary"
          ? "bg-ink text-white hover:bg-neutral-800"
          : "border border-line-strong bg-surface text-ink hover:border-ink-muted",
        className,
      )}
      {...props}
    />
  );
}

/** Text in Hindi or Marathi, set in Noto Sans Devanagari. */
export function Devanagari({
  lang,
  children,
  className,
}: {
  lang: "hi" | "mr";
  children: ReactNode;
  className?: string;
}) {
  return (
    <span lang={lang} className={cn("font-devanagari", className)}>
      {children}
    </span>
  );
}
