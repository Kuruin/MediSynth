"use client";

import { Dialog } from "@base-ui/react/dialog";
import { useEffect, useRef, useState } from "react";
import { buttonVariants } from "@/components/ui/button";
import { IconClose, IconMenu } from "@/components/ui/icons";
import { ThemeMenu } from "@/components/ui/theme-menu";
import { LogoMark } from "@/components/ui/logo";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#for-doctors", label: "For doctors" },
  { href: "#privacy", label: "Privacy" },
  { href: "#faq", label: "Questions" },
];

const navLinkClass =
  "inline-flex min-h-11 items-center rounded-control px-3 text-base text-body transition-colors duration-150 hover:bg-subtle hover:text-ink";

/**
 * The sticky landing header: canvas at 85% with a 12px blur (the one blur in
 * the product), and the small float shadow once the page has scrolled. On
 * phones the links move into a sheet.
 */
export const NavBar = () => {
  const sentinel = useRef<HTMLSpanElement>(null);
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) =>
      setScrolled(!entry!.isIntersecting),
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <span ref={sentinel} aria-hidden="true" className="absolute top-0 h-px w-px" />
      <header
        data-section="nav"
        data-scrolled={scrolled || undefined}
        className="sticky top-0 z-40 border-b border-transparent bg-(--header-bg) backdrop-blur-md transition-shadow duration-150 data-scrolled:shadow-float-sm"
      >
        <nav
          aria-label="Main"
          className="mx-auto flex min-h-16 w-full max-w-landing items-center gap-2 px-4 sm:px-6"
        >
          <a
            href="#"
            className="me-auto inline-flex min-h-11 items-center gap-2 text-body-lg font-semibold tracking-tight text-ink"
          >
            <LogoMark />
            MediSynth
          </a>
          <ul className="hidden items-center gap-1 lg:flex">
            {NAV_LINKS.map((link) => (
              <li key={link.href}>
                <a href={link.href} className={navLinkClass}>
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <ThemeMenu />
          <a
            href="/sign-in"
            className={cn(buttonVariants({ variant: "primary", size: "sm" }), "hidden sm:inline-flex")}
          >
            Sign in
          </a>
          <MobileMenu />
        </nav>
      </header>
    </>
  );
};

function MobileMenu() {
  const [open, setOpen] = useState(false);
  return (
    <Dialog.Root open={open} onOpenChange={setOpen}>
      <Dialog.Trigger
        aria-label="Open menu"
        className="inline-flex size-11 items-center justify-center rounded-control text-ink hover:bg-subtle lg:hidden"
      >
        <IconMenu size={24} />
      </Dialog.Trigger>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-ink/20 transition-opacity duration-250 data-ending-style:opacity-0 data-ending-style:duration-150 data-starting-style:opacity-0" />
        <Dialog.Popup
          className={cn(
            "fixed inset-x-0 top-0 z-50 flex flex-col gap-6 rounded-b-tile border border-transparent bg-canvas px-4 pt-3 pb-6 shadow-float-md overscroll-contain sm:px-6",
            "transition-[opacity,transform] duration-400 ease-smooth data-ending-style:duration-150",
            "data-starting-style:opacity-0 data-ending-style:opacity-0",
            "motion-safe:data-starting-style:-translate-y-4 motion-safe:data-ending-style:-translate-y-2",
          )}
        >
          <div className="flex min-h-11 items-center justify-between">
            <Dialog.Title className="text-body-lg font-semibold text-ink">Menu</Dialog.Title>
            <Dialog.Close
              aria-label="Close menu"
              className="inline-flex size-11 items-center justify-center rounded-control text-ink hover:bg-subtle"
            >
              <IconClose size={24} />
            </Dialog.Close>
          </div>
          <ul className="flex flex-col">
            {NAV_LINKS.map((link) => (
              <li key={link.href} className="border-b border-border last:border-b-0">
                <a
                  href={link.href}
                  onClick={() => setOpen(false)}
                  className="flex min-h-12 items-center text-body-lg text-ink"
                >
                  {link.label}
                </a>
              </li>
            ))}
          </ul>
          <a href="/sign-in" className={buttonVariants({ variant: "primary", size: "lg" })}>
            Sign in
          </a>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
