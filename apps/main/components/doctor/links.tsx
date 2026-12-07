import Link from "next/link";
import { IconChevronRight } from "@/components/ui/icons";

const LINKS = [
  { href: "/doctor/patients", label: "Your Patients", body: "Everyone who gave you access, and until when." },
  { href: "/doctor/request", label: "Request access", body: "Use a Patient’s Medical ID or scan their QR code." },
  { href: "/doctor", label: "Your account", body: "Your registration, as Patients see it." },
];

/** Navigation between the Doctor screens, as quiet link tiles. */
export function DoctorLinks() {
  return (
    <nav aria-label="Doctor screens" className="grid gap-3 sm:grid-cols-3">
      {LINKS.map((l) => (
        <Link
          key={l.href}
          href={l.href}
          className="group flex flex-col gap-1 rounded-tile border border-border p-6 transition-colors duration-150 hover:border-border-strong"
        >
          <span className="flex items-center justify-between gap-2 text-body-lg font-semibold text-ink">
            {l.label}
            <IconChevronRight size={20} className="text-muted rtl:-scale-x-100" />
          </span>
          <span className="text-body">{l.body}</span>
        </Link>
      ))}
    </nav>
  );
}
