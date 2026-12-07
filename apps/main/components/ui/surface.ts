/*
 * The four surfaces every screen is built from (docs/design/brief.md §8),
 * defined once so a tile looks the same on every page.
 *
 * - tile: a group of related content, a 1px border on the page canvas.
 * - linkTile: a tile that is one big link. Its border darkens on hover (mouse
 *   only) and it presses in slightly, like a button, without reduced motion.
 * - inset: quiet supporting content (notices, statuses), a subtle fill and no
 *   border.
 * - field: text inputs, selects and textareas. The border stays: an input's
 *   edge needs 3:1 contrast to be found.
 */

export const tileClass = "rounded-tile border border-border p-5 sm:p-6";

export const linkTileClass =
  "rounded-tile border border-border p-5 transition-[border-color,scale] duration-150 ease-smooth hover:border-border-strong motion-safe:active:scale-[0.99]";

export const insetClass = "rounded-tile bg-subtle p-5 sm:p-6";

export const fieldClass =
  "min-h-10 w-full rounded-control border border-border-input bg-canvas px-4 text-base text-ink transition-[border-color] duration-150 placeholder:text-muted hover:border-ink focus-visible:border-ink aria-invalid:border-danger pointer-coarse:min-h-11 disabled:cursor-not-allowed disabled:opacity-60";
