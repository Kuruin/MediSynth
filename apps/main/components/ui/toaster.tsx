"use client";

import { useTheme } from "next-themes";
import { Toaster as Sonner } from "sonner";

/**
 * Sonner, styled with the tokens (docs/design/brief.md §4, §8). Toasts float,
 * so they get the small float shadow (a light ring in dark mode). Call
 * `toast("Access for Dr. Mehta removed")` from `sonner` anywhere.
 */
export function Toaster() {
  const { resolvedTheme } = useTheme();
  return (
    <Sonner
      theme={resolvedTheme === "dark" ? "dark" : "light"}
      position="bottom-center"
      offset={24}
      mobileOffset={16}
      gap={8}
      toastOptions={{
        unstyled: true,
        classNames: {
          toast:
            "flex w-full items-start gap-3 rounded-tile border border-transparent bg-canvas p-4 text-base text-ink shadow-float-sm",
          title: "font-semibold text-ink",
          description: "text-label text-muted",
          actionButton:
            "ms-auto shrink-0 rounded-control px-3 py-2 text-label font-semibold text-ink underline underline-offset-4",
          cancelButton:
            "shrink-0 rounded-control px-3 py-2 text-label text-muted",
          error: "[&_[data-icon]]:text-danger",
          success: "[&_[data-icon]]:text-success",
        },
      }}
    />
  );
}
