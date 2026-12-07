import { notFound } from "next/navigation";
import { BreakReports } from "./break-reports";

/* Dev-only: the Reports screen and sign-in fed worst-case data. Never ships. */
export default function Page() {
  if (process.env.NODE_ENV === "production") notFound();
  return <BreakReports />;
}
