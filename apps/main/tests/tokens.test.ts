// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";

const css = readFileSync(
  fileURLToPath(new URL("../app/globals.css", import.meta.url)),
  "utf8",
);

/** The body of the first `selector { … }` block in globals.css. */
function block(selector: string): string {
  const start = css.indexOf(`${selector} {`);
  if (start === -1) throw new Error(`Block ${selector} not found`);
  return css.slice(start, css.indexOf("}", start));
}

const themes = { light: block(":root"), dark: block(".dark") };

function token(theme: keyof typeof themes, name: string): string {
  const match = themes[theme].match(
    new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`),
  );
  if (!match?.[1]) throw new Error(`Token --${name} not found in ${theme}`);
  return match[1];
}

describe("contrast ratio", () => {
  it("matches known WCAG values", () => {
    expect(contrastRatio("#000000", "#FFFFFF")).toBeCloseTo(21, 1);
    expect(contrastRatio("#FFFFFF", "#FFFFFF")).toBeCloseTo(1, 5);
    // #767676 on white is the classic 4.54:1 grey.
    expect(contrastRatio("#767676", "#FFFFFF")).toBeCloseTo(4.54, 2);
  });
});

/* The measured pairs in docs/design/brief.md §1, in both themes. */
describe.each(["light", "dark"] as const)(
  "direction B tokens, %s (WCAG 2.2 AA)",
  (theme) => {
    const ratio = (fg: string, bg: string) =>
      contrastRatio(token(theme, fg), token(theme, bg));

    it.each(["ink", "body", "muted"])(
      "%s text passes 4.5:1 on canvas and subtle",
      (text) => {
        expect(ratio(text, "canvas")).toBeGreaterThanOrEqual(4.5);
        expect(ratio(text, "subtle")).toBeGreaterThanOrEqual(4.5);
      },
    );

    it.each(["danger", "info", "success", "warning"])(
      "%s text passes 4.5:1 on its own background",
      (status) => {
        expect(ratio(status, `${status}-bg`)).toBeGreaterThanOrEqual(4.5);
      },
    );

    it("the primary button's text passes 4.5:1, hovered or not", () => {
      expect(ratio("canvas", "ink")).toBeGreaterThanOrEqual(4.5);
      expect(ratio("canvas", "body")).toBeGreaterThanOrEqual(4.5);
    });

    it.each(["border-input", "accent"])(
      "%s passes 3:1 on canvas and subtle (non-text, 1.4.11)",
      (mark) => {
        expect(ratio(mark, "canvas")).toBeGreaterThanOrEqual(3);
        expect(ratio(mark, "subtle")).toBeGreaterThanOrEqual(3);
      },
    );
  },
);
