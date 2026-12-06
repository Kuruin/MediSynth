import Image from "next/image";

const COLUMNS = [
  {
    title: "Product",
    links: [
      { href: "#how-it-works", label: "How it works" },
      { href: "#features", label: "Features" },
      { href: "#for-doctors", label: "For doctors" },
      { href: "#faq", label: "FAQ" },
    ],
  },
  {
    title: "Trust",
    links: [
      { href: "#privacy", label: "Privacy" },
      { href: "#", label: "Privacy policy" },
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
    <footer
      data-section="footer"
      className="w-full border-t border-line bg-surface px-5 pt-16 pb-10 font-body sm:px-6 lg:px-8"
    >
      <div className="mx-auto flex w-full max-w-6xl flex-col justify-between gap-12 md:flex-row">
        <div className="max-w-xs">
          <a
            href="#"
            className="inline-flex min-h-11 items-center gap-2 font-heading text-lg font-bold tracking-tight text-ink"
          >
            <Image
              src="/assets/logo.svg"
              alt=""
              width={24}
              height={24}
              className="size-6 object-contain select-none"
            />
            MediSynth
          </a>
          <p className="mt-3 text-sm leading-relaxed text-ink-muted">
            Your medical reports, organised and explained. MediSynth does not
            give medical advice.
          </p>
        </div>

        <nav
          aria-label="Footer"
          className="grid grid-cols-2 gap-8 sm:grid-cols-3 sm:gap-12"
        >
          {COLUMNS.map((column) => (
            <div key={column.title}>
              <p className="text-sm font-semibold text-ink">{column.title}</p>
              <ul className="mt-3">
                {column.links.map((link) => (
                  <li key={link.label}>
                    <a
                      href={link.href}
                      className="inline-flex min-h-11 items-center text-sm text-ink-body transition-colors duration-150 ease-smooth hover:text-ink"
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
      <p className="mx-auto mt-12 w-full max-w-6xl border-t border-line pt-6 text-sm text-ink-muted">
        © {new Date().getFullYear()} MediSynth
      </p>
    </footer>
  );
};
