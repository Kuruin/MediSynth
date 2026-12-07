import { ClassValue, clsx } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

/*
 * tailwind-merge has to know the type roles in globals.css: otherwise it
 * reads `text-label` as a colour and drops the real colour beside it.
 */
const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      text: ["display", "title", "heading", "body-lg", "base", "label", "value"],
      color: [
        "canvas",
        "subtle",
        "border",
        "border-strong",
        "border-input",
        "ink",
        "body",
        "muted",
        "accent",
        "danger",
        "danger-bg",
        "info",
        "info-bg",
        "success",
        "success-bg",
        "warning",
        "warning-bg",
      ],
      radius: ["tile", "control", "tag", "card", "panel"],
    },
  },
});

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
