import Image from "next/image";
import { cn } from "@/lib/utils";

const NAV_LINKS = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#for-doctors", label: "For doctors" },
  { href: "#privacy", label: "Privacy" },
  { href: "#faq", label: "FAQ" },
];

/** The floating pill nav, kept from the live site. */
export const NavBar = () => {
  return (
    <header
      data-section="nav"
      className="fixed inset-x-0 top-4 z-50 flex justify-center px-4"
    >
      <nav
        aria-label="Main"
        className="flex items-center gap-1 rounded-full border border-line bg-white/90 p-1.5 pl-4 shadow-lg shadow-neutral-900/5 backdrop-blur-md"
      >
        <a
          href="#"
          className="flex min-h-11 items-center gap-2 pr-2 font-heading text-base font-bold tracking-tight text-ink"
        >
          <Image
            src="/assets/logo.svg"
            alt=""
            width={22}
            height={22}
            className="h-5.5 w-5.5 object-contain select-none"
          />
          <span>MediSynth</span>
        </a>
        <span
          aria-hidden="true"
          className="mx-1 hidden h-4 w-px bg-line md:block"
        />
        <ul className="hidden items-center gap-0.5 font-body text-sm md:flex">
          {NAV_LINKS.map((link) => (
            <li key={link.href}>
              <a
                href={link.href}
                className={cn(
                  "inline-flex min-h-11 items-center rounded-full px-3.5 text-ink-body",
                  "transition-colors duration-150 ease-smooth hover:bg-surface-soft hover:text-ink",
                )}
              >
                {link.label}
              </a>
            </li>
          ))}
        </ul>
        <a
          href="/sign-in"
          className={cn(
            "ml-1 inline-flex min-h-11 items-center rounded-full bg-ink px-5 font-body text-sm font-semibold text-white",
            "transition-[transform,background-color] duration-150 ease-press hover:bg-neutral-800 motion-safe:active:scale-[0.97]",
          )}
        >
          Sign in
        </a>
      </nav>
    </header>
  );
};
