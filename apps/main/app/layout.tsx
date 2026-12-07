import type { Metadata, Viewport } from "next";
import { Geist, Noto_Sans_Devanagari } from "next/font/google";
import { SkipLink } from "@/components/ui/skip-link";
import { cn } from "@/lib/utils";
import { Providers } from "./providers";
import "./globals.css";

/* One family for everything (docs/design/brief.md §2), only the weights used. */
const geist = Geist({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-geist",
});

const notoDevanagari = Noto_Sans_Devanagari({
  subsets: ["devanagari"],
  weight: ["400", "500", "600"],
  display: "swap",
  variable: "--font-noto-devanagari",
});

export const metadata: Metadata = {
  // Each route's layout names its page; the template adds the product (WCAG 2.4.2).
  title: {
    default: "MediSynth: your medical reports, organised and explained",
    template: "%s · MediSynth",
  },
  description:
    "MediSynth turns scattered lab reports and prescriptions into one Timeline you and your doctor can understand, in English, Hindi or Marathi.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#111110" },
  ],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // next-themes sets the theme class on <html> before hydration.
    <html lang="en" suppressHydrationWarning>
      <body
        className={cn(
          geist.variable,
          notoDevanagari.variable,
          "bg-canvas font-sans text-body antialiased",
        )}
      >
        <SkipLink />
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
