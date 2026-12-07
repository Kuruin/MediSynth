import type { Metadata } from "next";
import { Demo } from "./_components/demo";

// Throwaway Avishkar (Dec 8) demo. Synthetic reports only; delete after the event.
export const metadata: Metadata = {
  title: "Avishkar demo · MediSynth",
  robots: { index: false },
};

export default function DemoPage() {
  return <Demo />;
}
