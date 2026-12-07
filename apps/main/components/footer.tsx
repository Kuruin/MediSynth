import { LogoMark } from "@/components/ui/logo";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "#how-it-works", label: "How it works" },
      { href: "#features", label: "Features" },
      { href: "#for-doctors", label: "For doctors" },
      { href: "#faq", label: "Questions" },
    ],
  },
  {
    title: "Trust",
    links: [
      { href: "/privacy", label: "Privacy policy" },
      { href: "/terms", label: "Terms" },
    ],
  },
  {
    title: "Project",
    links: [
      { href: "https://github.com/Kuruin/MediSynth", label: "GitHub" },
      { href: "mailto:support@medisynth.health", label: "Contact" },
    ],
  },
];

export const Footer = () => {
  return (
    <footer data-section="footer" className="w-full border-t border-border bg-canvas px-4 pt-16 pb-12 sm:px-6">
      <div className="mx-auto flex w-full max-w-landing flex-col justify-between gap-12 md:flex-row">
        <div className="flex max-w-xs flex-col gap-2">
          <a
            href="#"
            className="inline-flex min-h-11 items-center gap-2 text-body-lg font-semibold tracking-tight text-ink"
          >
            <LogoMark />
            MediSynth
          </a>
          <p className="text-label font-normal text-muted">
            Your medical reports, organised and explained. MediSynth doesn’t give medical advice.
          </p>
        </div>
        <nav aria-label="Footer" className="grid grid-cols-2 gap-8 sm:grid-cols-3 sm:gap-12">
          {COLUMNS.map((column) => (
            <div key={column.title} className="flex flex-col gap-2">
              <p className="text-label font-semibold text-ink">{column.title}</p>
              <ul>
                {column.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="inline-flex min-h-11 items-center text-base text-body transition-colors duration-150 hover:text-ink"
                    >
                      {link.label}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>
      </div>
      <p className="mx-auto mt-12 w-full max-w-landing border-t border-border pt-6 text-label font-normal text-muted tabular-nums">
        © {new Date().getFullYear()} MediSynth
      </p>
    </footer>
  );
};
