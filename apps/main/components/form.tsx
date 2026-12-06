import type { ReactNode } from "react";

/* Shared building blocks for the account screens (sign-in, onboarding, Medical ID). */

export const inputClass =
  "min-h-12 w-full rounded-xl border border-line-strong bg-surface px-4 text-base text-ink outline-none focus-visible:border-ink focus-visible:ring-2 focus-visible:ring-ink/20";

export function Card({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="w-full max-w-md rounded-2xl border border-line bg-surface p-6 sm:p-8">
      <h1 className="font-heading text-2xl font-semibold tracking-tight text-ink">
        {title}
      </h1>
      {children}
    </div>
  );
}

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="flex flex-col gap-2 text-sm font-medium text-ink">
      {label}
      {children}
    </label>
  );
}

export function ErrorText({ error }: { error: string | null }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-sm text-accent-strong">
      {error}
    </p>
  );
}

export function Button({
  children,
  variant = "primary",
  type = "submit",
  disabled,
  onClick,
}: {
  children: ReactNode;
  variant?: "primary" | "secondary";
  type?: "submit" | "button";
  disabled?: boolean;
  onClick?: () => void;
}) {
  const look =
    variant === "primary"
      ? "bg-ink text-white hover:bg-ink/90"
      : "border border-line-strong bg-surface text-ink hover:bg-surface-soft";
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={`min-h-12 w-full rounded-full px-6 text-base font-semibold transition-colors disabled:opacity-60 ${look}`}
    >
      {children}
    </button>
  );
}
