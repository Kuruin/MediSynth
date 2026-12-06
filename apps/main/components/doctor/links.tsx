import Link from "next/link";

/** Navigation between the Doctor screens. */
export function DoctorLinks() {
  return (
    <nav className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
      <Link href="/doctor/patients" className="font-medium text-ink underline">
        Your Patients
      </Link>
      <Link href="/doctor/request" className="font-medium text-ink underline">
        Request access
      </Link>
      <Link href="/doctor" className="font-medium text-ink underline">
        Your account
      </Link>
    </nav>
  );
}
