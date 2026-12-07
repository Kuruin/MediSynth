"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ThemeProvider } from "next-themes";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { Toaster } from "@/components/ui/toaster";

/**
 * Every app screen is on direction B and follows the theme. Only the old
 * demo and prototype pages, which keep hard-coded white surfaces, stay light.
 */
function darkReady(pathname: string) {
  return !pathname.startsWith("/demo") && !pathname.startsWith("/prototype");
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
