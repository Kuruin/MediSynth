import type { Variants } from "motion/react";

/** Motion scale from ADR 0009 (transitions.dev). */
export const EASE_SMOOTH = [0.22, 1, 0.36, 1] as const;
export const DURATION = {
  quick: 0.15,
  fast: 0.25,
  slow: 0.4,
  verySlow: 0.5,
} as const;

const STAGGER = 0.08;

/**
 * The one staggered hero entrance. With reduced motion it only fades.
 * Returns variants for the container and for each item.
 */
export function heroEntrance(reducedMotion: boolean): {
  container: Variants;
  item: Variants;
} {
  return {
    container: {
      hidden: {},
      visible: {
        transition: { staggerChildren: reducedMotion ? 0 : STAGGER },
      },
    },
    item: reducedMotion
      ? {
          hidden: { opacity: 0 },
          visible: {
            opacity: 1,
            transition: { duration: DURATION.fast, ease: "linear" },
          },
        }
      : {
          hidden: { opacity: 0, y: 12 },
          visible: {
            opacity: 1,
            y: 0,
            transition: { duration: DURATION.verySlow, ease: EASE_SMOOTH },
          },
        },
  };
}
