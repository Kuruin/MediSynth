import type { ComponentProps, ReactNode } from "react";
import { ButtonAnchor } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/*
 * Shared building blocks for the landing page, on the direction B tokens
 * (docs/design/brief.md). Every section is built from these.
 */

type SectionProps = ComponentProps<"section"> & {
  /** Stable name of the landing section, used for ordering and tests. */
  name: string;
  tone?: "plain" | "subtle";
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
        "w-full px-4 py-section sm:px-6",
        tone === "subtle" ? "bg-subtle" : "bg-canvas",
        className,
      )}
      {...props}
    >
      <div className="mx-auto w-full max-w-landing">{children}</div>
    </section>
  );
}

export function SectionHeading({
  title,
  description,
  id,
  className,
}: {
  title: ReactNode;
  description?: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <div className={cn("flex max-w-reading flex-col gap-3", className)}>
      <h2 id={id} className="text-title text-ink">
        {title}
      </h2>
      {description ? <p className="text-body-lg text-body">{description}</p> : null}
    </div>
  );
}

/** A link styled as a button (the landing page's in-page anchors and sign-in). */
export function ButtonLink({
  variant = "primary",
  ...props
}: ComponentProps<"a"> & { variant?: "primary" | "secondary" }) {
  return <ButtonAnchor variant={variant} size="lg" {...props} />;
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
