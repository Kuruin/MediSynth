// @vitest-environment node
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio } from "@/lib/contrast";

const css = readFileSync(
  fileURLToPath(new URL("../app/globals.css", import.meta.url)),
  "utf8",
);

function token(name: string): string {
  const match = css.match(new RegExp(`--${name}:\\s*(#[0-9a-fA-F]{6})`));
  if (!match?.[1]) throw new Error(`Token --${name} not found`);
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

describe("direction D accent tokens (WCAG 2.2 AA)", () => {
  const backgrounds = [
    "color-surface",
    "color-surface-soft",
    "color-accent-tint",
  ];

  it.each(backgrounds)(
    "small coral text (accent-strong) passes 4.5:1 on %s",
    (background) => {
      expect(
        contrastRatio(token("color-accent-strong"), token(background)),
      ).toBeGreaterThanOrEqual(4.5);
    },
  );

  it("large coral text (accent-text) passes 3:1 on white", () => {
    expect(
      contrastRatio(token("color-accent-text"), token("color-surface")),
    ).toBeGreaterThanOrEqual(3);
  });

  it("body and muted ink pass 4.5:1 on both surfaces", () => {
    for (const ink of ["color-ink", "color-ink-body", "color-ink-muted"]) {
      for (const bg of ["color-surface", "color-surface-soft"]) {
        expect(contrastRatio(token(ink), token(bg))).toBeGreaterThanOrEqual(
          4.5,
        );
      }
    }
  });
});
