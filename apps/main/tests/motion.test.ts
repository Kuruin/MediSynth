import { describe, expect, it } from "vitest";
import { heroEntrance } from "@/lib/motion";

describe("hero entrance", () => {
  it("staggers a rise and fade with the ADR 0009 easing and 500 ms", () => {
    const { container, item } = heroEntrance(false);

    expect(container.visible).toMatchObject({
      transition: { staggerChildren: expect.any(Number) },
    });
    expect(item.hidden).toEqual({ opacity: 0, y: 12 });
    expect(item.visible).toEqual({
      opacity: 1,
      y: 0,
      transition: { duration: 0.5, ease: [0.22, 1, 0.36, 1] },
    });
  });

  it("only fades, all at once, when the visitor prefers reduced motion", () => {
    const { container, item } = heroEntrance(true);

    expect(container.visible).toMatchObject({
      transition: { staggerChildren: 0 },
    });
    expect(Object.keys(item.hidden as object)).toEqual(["opacity"]);
    const visible = item.visible as Record<string, unknown>;
    expect(Object.keys(visible).sort()).toEqual(["opacity", "transition"]);
  });
});
