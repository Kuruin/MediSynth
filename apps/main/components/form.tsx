import Link from "next/link";
import type { ReactNode } from "react";
import { buttonVariants } from "@/components/ui/button";
import { IconAlert } from "@/components/ui/icons";
import { LogoMark } from "@/components/ui/logo";
import { fieldClass, tileClass } from "@/components/ui/surface";
import { ThemeMenu } from "@/components/ui/theme-menu";
import { cn } from "@/lib/utils";

/*
 * Building blocks for the account screens: sign-in, onboarding, consent,
 * accepting an invite and the terms. They share the app's surfaces
 * (components/ui/surface.ts) and buttons, so these screens match the rest.
 */

export const inputClass = fieldClass;

/**
 * The frame around a screen that comes before the app (no tabs yet): the logo
 * back home, the theme switch, and the content centred in a reading column.
 */
export function AuthFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="mx-auto flex min-h-16 w-full max-w-app items-center justify-between px-4 sm:px-6">
        <Link
          href="/"
          className="inline-flex min-h-11 items-center gap-2 text-body-lg font-semibold tracking-tight text-ink"
        >
          <LogoMark />
          MediSynth
        </Link>
        <ThemeMenu />
      </header>
      <main
        id="main"
        className="flex flex-1 justify-center px-4 pt-6 pb-16 sm:items-center sm:px-6 sm:pt-0"
      >
        {children}
      </main>
    </div>
  );
}

export function Card({
  title,
  children,
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <div className={cn("w-full max-w-md self-start sm:self-auto", tileClass)}>
      <h1 className="text-title text-ink">{title}</h1>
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
    <label className="flex flex-col gap-2 text-label text-ink">
      {label}
      {children}
    </label>
  );
}

export function ErrorText({ error, id }: { error: string | null; id?: string }) {
  if (!error) return null;
  return (
    <p id={id} role="alert" className="flex items-start gap-2 text-label text-danger">
      <IconAlert size={16} className="mt-0.5" />
      <span>{error}</span>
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
  return (
    <button
      type={type}
      disabled={disabled}
      onClick={onClick}
      className={cn(buttonVariants({ variant, size: "lg" }), "w-full")}
    >
      {children}
    </button>
  );
}
