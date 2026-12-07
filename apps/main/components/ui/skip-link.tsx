/**
 * The first focusable thing on every page (WCAG 2.4.1). Hidden until it gets
 * keyboard focus, then it sits above the sticky header. Every page puts
 * `id="main"` on its <main>.
 */
export function SkipLink() {
  return (
    <a
      href="#main"
      className="fixed start-4 top-4 z-50 -translate-y-24 rounded-control bg-ink px-4 py-3 text-base font-semibold text-canvas shadow-float-sm focus-visible:translate-y-0 motion-safe:transition-transform motion-safe:duration-150"
    >
      Skip to content
    </a>
  );
}
