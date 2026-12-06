# Direction D for the look, provisional until after Avishkar

**Status: provisional.** This is the look for the Avishkar demo on 8 Dec 2026, not the final design. Revisit it after the demo.

The landing page and app use direction D: the live site, refined. That means a white page with charcoal ink (`#202020`), one coral accent (`#F17463`), Manrope for headings and Inter for body text, plus Noto Sans Devanagari for Hindi and Marathi. The current line-art illustration stays, as does the floating pill nav. Coral goes only on what needs attention: the main word of the headline, a value outside its range, a range marker. Small coral text uses the darker `#B4432F`, so it passes contrast. The tokens live in `apps/main/app/globals.css`.

The landing page follows ten sections, top to bottom:

1. Nav
2. Hero
3. The problem
4. How it works
5. Features (bento)
6. For doctors
7. Privacy
8. FAQ
9. Final call to action
10. Footer

It shows no pricing, star ratings, testimonials or user counts: we have none yet, and fake ones hurt trust in a health product.

Motion follows the D+ board, built on Emil Kowalski's and Jakub Antalik's (transitions.dev) rules:

- One staggered hero entrance, and nothing else moves on its own.
- Buttons shrink to `scale(0.97)` when pressed.
- Hover effects only for a mouse.
- Easing `cubic-bezier(0.22, 1, 0.36, 1)`, with 150 / 250 / 400 / 500 ms durations.
- A `prefers-reduced-motion` fallback that only fades.

Decided in [UI/UX direction and design references](https://github.com/Kuruin/MediSynth/issues/24). All boards are on the design canvas, under `.claude/design-canvas/` locally.

## Considered Options

- **A · Quiet Chart** (teal, clinical): calm, but felt like a hospital form.
- **B · Report File** (marigold and leaf, Baloo 2) and **C · Signal** (cobalt and coral, Bricolage Grotesque): liked, kept as references.
- **E · Bento** (flat vector spots) and **F · Isometric** (one green 3D scene): bolder, further from the live site.
- **D2–D4**: editorial serif, product-screens only, soft hand-noted. Parked.
- **D+ v2** (dark Clerk-style bento) and **G** (calm workspace with pixel art, after cofounder.co): good candidates for the final design after the demo.
