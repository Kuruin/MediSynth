"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";

/**
 * Routes restyled for direction B, where dark mode is complete. Every other
 * route still has direction D markup with hard-coded white surfaces, so it
 * stays light until passes 1b and 1c restyle it. Remove this list then.
 */
const DARK_READY = new Set([
  "/",
  "/privacy",
  "/home",
  "/timeline",
  "/share-links",
  "/access",
  "/access-log",
  "/share",
  "/emergency-card",
  "/emergency",
  "/doctor",
  "/doctor/patients",
  "/doctor/request",
]);

function darkReady(pathname: string) {
  return DARK_READY.has(pathname) || pathname.startsWith("/doctor/patients/");
}

/**
 * TanStack Query for every screen. API data is fetched in the browser by
 * client components (ADR 0003), so the cache lives here, per browser tab.
 */
export function Providers({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { staleTime: 30_000 } },
      }),
  );
  return (
    <ThemeProvider
      attribute="class"
      defaultTheme="light"
      enableSystem
      disableTransitionOnChange
      forcedTheme={darkReady(pathname ?? "") ? undefined : "light"}
    >
      <QueryClientProvider client={queryClient}>
        {children}
        <Toaster />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
