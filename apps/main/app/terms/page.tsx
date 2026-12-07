import { Card } from "@/components/form";
import { TermsSummary } from "@/components/patient/consent";

export const metadata = { title: "Terms · MediSynth" };

/** The full text behind each terms version's `text_url` (spec #23 §6.1). */
export default function TermsPage() {
  return (
    <main id="main" className="flex min-h-dvh items-center justify-center bg-surface-soft px-5 py-12">
      <Card title="How MediSynth uses your data">
        <div className="mt-6">
          <TermsSummary />
        </div>
      </Card>
    </main>
  );
}
