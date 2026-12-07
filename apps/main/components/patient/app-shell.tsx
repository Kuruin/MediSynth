"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { type ReactNode, useLayoutEffect, useRef } from "react";
import {
  IconEmergency,
  IconReport,
  IconShare,
  IconTimeline,
  IconQr,
  IconUser,
  IconUsers,
  type IconProps,
} from "@/components/ui/icons";
import { LogoMark } from "@/components/ui/logo";
import {
  DropdownMenu,
  MenuGroupLabel,
  MenuItem,
  MenuLink,
  MenuSeparator,
  Menu,
} from "@/components/ui/menu";
import { ThemeOptions } from "@/components/ui/theme-menu";
import { cn } from "@/lib/utils";

/*
 * The Patient app's frame (ui-pass-1 §2, Navigation): the logo goes home,
 * segmented tabs with a sliding pill (transitions-dev recipe 16) reach the
 * main places, and an account menu holds Medical ID, Doctor access, the
 * Access log, Settings and the theme. Every page is two taps away at most.
 * On phones the tabs scroll sideways, the next one peeking past the edge.
 */

type Tab = {
  href: string;
  label: string;
  Icon: (p: IconProps) => ReactNode;
  /** Other routes that light this tab. */
  also?: string[];
};

const TABS: Tab[] = [
  { href: "/home", label: "Reports", Icon: IconReport },
  { href: "/timeline", label: "Timeline", Icon: IconTimeline },
  {
    href: "/share-links",
    label: "Sharing",
    Icon: IconShare,
    also: ["/access"],
  },
  { href: "/emergency-card", label: "Emergency", Icon: IconEmergency },
];

const DOCTOR_TABS: Tab[] = [
  { href: "/doctor/patients", label: "Your patients", Icon: IconUsers },
  { href: "/doctor/request", label: "Request access", Icon: IconQr },
];

const DOCTOR_ACCOUNT_LINKS = [
  { href: "/doctor", label: "Your Doctor account" },
];

const ACCOUNT_LINKS = [
  { href: "/medical-id", label: "Medical ID" },
  { href: "/access", label: "Doctor access" },
  { href: "/access-log", label: "Access log" },
  { href: "/settings", label: "Settings" },
];

export function AppShell({
  children,
  variant = "patient",
}: {
  children: ReactNode;
  /** The Doctor app has its own, simpler tabs (ui-pass-1 §2). */
  variant?: "patient" | "doctor";
}) {
  const doctor = variant === "doctor";
  return (
    <div className="flex min-h-dvh flex-col bg-canvas">
      <header className="border-b border-border bg-canvas">
        <div className="mx-auto flex min-h-16 w-full max-w-app items-center gap-3 px-4 sm:px-6">
          <Link
            href={doctor ? "/doctor/patients" : "/home"}
            className="inline-flex min-h-11 items-center gap-2 text-body-lg font-semibold tracking-tight text-ink"
          >
            <LogoMark />
            <span>MediSynth</span>
          </Link>
          <div className="ms-auto">
            <AccountMenu
              links={doctor ? DOCTOR_ACCOUNT_LINKS : ACCOUNT_LINKS}
            />
          </div>
        </div>
        <div className="mx-auto w-full max-w-app px-4 pb-3 sm:px-6">
          <ShellTabs
            tabs={doctor ? DOCTOR_TABS : TABS}
            label={doctor ? "Doctor" : "Your record"}
          />
        </div>
      </header>
      {children}
    </div>
  );
}

/** The page body: the app container, 1040px, with the page's one h1 on top. */
export function AppPage({
  title,
  description,
  actions,
  children,
  className,
}: {
  title: string;
  description?: ReactNode;
  /** Beside the title on wide screens (one primary action at most). */
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <main
      id="main"
      className={cn(
        "mx-auto w-full max-w-app flex-1 px-4 pt-8 pb-16 sm:px-6 sm:pt-12",
        className,
      )}
    >
      <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-4">
        <div className="flex max-w-reading flex-col gap-2">
          <h1 className="text-title text-ink">{title}</h1>
          {description ? <p className="text-body">{description}</p> : null}
        </div>
        {actions}
      </div>
      <div className="mt-8 flex flex-col gap-12">{children}</div>
    </main>
  );
}

function isActive(tab: Tab, pathname: string | null) {
  return [tab.href, ...(tab.also ?? [])].some(
    (href) => pathname === href || pathname?.startsWith(`${href}/`),
  );
}

function ShellTabs({ tabs, label }: { tabs: Tab[]; label: string }) {
  const pathname = usePathname();
  const bar = useRef<HTMLDivElement>(null);
  const pill = useRef<HTMLSpanElement>(null);
  const activeIndex = tabs.findIndex((t) => isActive(t, pathname));

  // Recipe 16: write the active tab's offset and width onto the pill. The
  // first placement and resizes snap without a transition.
  useLayoutEffect(() => {
    const el = bar.current;
    const p = pill.current;
    if (!el || !p) return;
    const place = (animate: boolean) => {
      const tab = el.querySelector<HTMLElement>('[aria-current="page"]');
      if (!tab) {
        p.style.opacity = "0";
        return;
      }
      p.style.opacity = "1";
      const prev = p.style.transition;
      if (!animate) p.style.transition = "none";
      p.style.transform = `translateX(${tab.offsetLeft}px)`;
      p.style.width = `${tab.offsetWidth}px`;
      if (!animate) {
        void p.offsetWidth;
        p.style.transition = prev;
      }
    };
    place(p.dataset.placed === "1");
    p.dataset.placed = "1";
    el.querySelector<HTMLElement>('[aria-current="page"]')?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
    });
    const onResize = () => place(false);
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [activeIndex]);

  return (
    <nav
      aria-label={label}
      className="-mx-4 flex overflow-x-auto px-4 [scrollbar-width:none] sm:mx-0 sm:px-0"
    >
      <div ref={bar} className="t-tabs w-max shrink-0">
        <span ref={pill} aria-hidden="true" className="t-tabs-pill" />
        {tabs.map((tab) => {
          const active = isActive(tab, pathname);
          return (
            <Link
              key={tab.href}
              href={tab.href}
              aria-current={active ? "page" : undefined}
              className={cn(
                "t-tab inline-flex min-h-11 items-center gap-2 rounded-tag px-4 text-base font-medium whitespace-nowrap",
                active ? "text-ink" : "text-muted hover:text-ink",
              )}
            >
              <tab.Icon size={20} filled={active} />
              {tab.label}
            </Link>
          );
        })}
      </div>
      {/* Room after the last tab so it can scroll fully into view, peeking 24px. */}
      <span aria-hidden="true" className="w-6 shrink-0 sm:hidden" />
    </nav>
  );
}

/** Signs out, then reloads at sign-in so no cached record stays in memory. */
async function signOut() {
  const { supabase } = await import("@/lib/supabase");
  await supabase.auth.signOut();
  window.location.assign("/sign-in");
}

function AccountMenu({ links }: { links: { href: string; label: string }[] }) {
  return (
    <DropdownMenu
      triggerClassName="inline-flex min-h-11 items-center gap-2 rounded-control border border-border-strong px-3 text-base font-medium text-ink transition-colors duration-150 hover:border-border-input data-popup-open:border-border-input"
      trigger={
        <>
          <IconUser size={20} />
          Account
        </>
      }
    >
      {links.map((l) => (
        <MenuLink key={l.href} href={l.href}>
          {l.label}
        </MenuLink>
      ))}
      <MenuSeparator />
      <Menu.Group>
        <MenuGroupLabel>Theme</MenuGroupLabel>
        <ThemeOptions />
      </Menu.Group>
      <MenuSeparator />
      <MenuItem onClick={signOut}>Sign out</MenuItem>
    </DropdownMenu>
  );
}
