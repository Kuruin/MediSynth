# MediSynth design brief: pass 1

Direction **B (D+ v2, refined)** from wayfinder #24, rebuilt properly for `apps/main`. It replaces direction D (Manrope, Inter, coral) from ADR 0009.

**Calm, trustworthy, clear.** It should feel like a well-run clinic's paperwork redone by a top product studio. White space does the organising, there is one sans family, hairline borders do the work shadows would, the palette is warm monochrome, and colour appears only where it means something. Each screen has one obvious action.

Sources: only `.agents/skills/` (owner rule, 6 Dec 2026). The order for resolving conflicts is accessibility, then typography and layout, then `minimalist-ui`, then `redesign-existing-projects` and `better-ui`. Every conflict is listed in §9.

---

## 1. Palette

Tokens live in `globals.css`. Semantic tokens are the only colour names components may use. Light and dark switch at the semantic layer through a `.dark` class on `<html>` (`better-colors`: one switching mechanism). Values are written in hex, the notation the project already uses.

| Token | Role | Light | Dark |
|---|---|---|---|
| `canvas` | page background | `#FFFFFF` | `#111110` |
| `subtle` | alternate sections, quiet blocks, range track | `#F7F7F5` | `#181817` |
| `border` | tile borders, dividers | `#EAEAE7` | `#2A2A28` |
| `border-strong` | hover border on clickable tiles, secondary button | `#D4D4CF` | `#3A3A37` |
| **`border-input`** *(new)* | input and checkbox borders | **`#8C8C86`** | **`#6B6B66`** |
| `ink` | headings, primary button, selected border, focus ring | `#111110` | `#EDEDEA` |
| `body` | body text, primary button hover | `#3F3F3C` | `#C2C2BD` |
| `muted` | meta, captions, helper text | `#6B6B66` | `#9A9A94` |
| `accent` | coral: active indicator, latest chart point. **Never text, never status.** | **`#E5604E`** *(was `#F17463`)* | `#F17463` |
| `danger` / `danger-bg` | above range, errors, destructive | `#9F2F2D` / `#FDEBEC` | `#FF9D8F` / `#3A201C` |
| `info` / `info-bg` | below range | `#1F6C9F` / `#E1F3FE` | `#8DC4F0` / `#16283A` |
| `success` / `success-bg` | normal, confirmations | `#346538` / `#EDF3EC` | `#8FD19A` / `#18291B` |
| `warning` / `warning-bg` | caution, unverified Finding | `#956400` / `#FBF3DB` | `#E8C46A` / `#2E2610` |

### Measured contrast (WCAG 2.x)

| Pair | Light | Dark | Needs |
|---|---|---|---|
| ink on canvas / subtle | 18.89 / 17.61 | 16.11 / 15.15 | 4.5 |
| body on canvas / subtle | 10.57 / 9.85 | 10.57 / 9.94 | 4.5 |
| muted on canvas / subtle | 5.36 / 4.99 | 6.68 / 6.28 | 4.5 |
| danger text on its bg | 6.26 | 7.46 | 4.5 |
| info text on its bg | 4.98 | 8.07 | 4.5 |
| success text on its bg | 6.08 | 8.57 | 4.5 |
| warning text on its bg | 4.62 | 8.95 | 4.5 |
| canvas on ink (primary button) | 18.89 | 16.11 | 4.5 |
| canvas on body (primary hover) | 10.57 | 10.57 | 4.5 |
| **border-input** on canvas / subtle | 3.38 / 3.15 | 3.53 / 3.32 | 3 (1.4.11) |
| **accent** on canvas / subtle | 3.43 / 3.20 | 6.67 / 6.28 | 3 (1.4.11) |
| success edge on success-bg (range zone) | 6.08 | 8.57 | 3 |

**Two changes from the prompt's table, both forced by 1.4.11:**

1. **Inputs need their own border token.** `border-strong` (`#D4D4CF`) measures 1.49:1 on white, but an input's edge must reach 3:1 (`better-accessibility`, `better-ui`). The new `border-input` token passes in both themes. `border-strong` stays for things that don't need 3:1, like the hover shift on a tile.
2. **Light coral moves from `#F17463` to `#E5604E`.** The original measures 2.83:1 on white, too faint for a chart point or an active indicator that carries meaning. `#E5604E` is the same coral, slightly deeper. Dark mode keeps `#F17463` (6.67:1).

### Colour rules

- **Abnormal values are never shown by colour alone.** Every status carries an icon, the words ("Above range", "Below range", "Normal") and a marker on the range bar.
- **Coral and danger red are almost the same hue** (`better-colors` flags anything within 15°). So coral never marks a status. It marks only "you are here" (the active tab, the latest point on a chart). Status always comes from the tag.
- **Separation order:** space first, then a `subtle` background, then a hairline `border` (`better-layout`).
- **No `dark:` utilities in components.** Components use semantic tokens only. Dark mode is purely a token swap.

## 2. Type

**Geist** at 400, 500 and 600 for everything, with **Noto Sans Devanagari** in every stack, loaded with `next/font` (`display: swap`, only those weights). Manrope and Inter are dropped, and there is no monospace font.

Sizes are in `rem` so the reader's browser font size still applies (`better-typography`).

| Role | Size | Line height | Weight | Tracking | Use |
|---|---|---|---|---|---|
| `display` | `clamp(2.5rem, 2.13rem + 1.52vw, 3.5rem)` (40→56px from 390→1440px) | 1.08 | 600 | −0.03em | landing hero only |
| `title` | 1.75rem (28px) | 1.2 | 600 | −0.02em | screen h1 |
| `heading` | 1.25rem (20px) | 1.3 | 600 | −0.01em | section h2 |
| `body-lg` | 1.125rem (18px) | 1.6 | 400 | 0 | landing copy, summaries, Finding name (600) |
| `body` | 1.0625rem (17px) | 1.6 | 400 | 0 | app default, inputs |
| `label` | 0.9375rem (15px) | 1.45 | 500 | 0 | tags, meta, captions, buttons are body at 600 |
| `value` | 1.75rem (28px) | 1 | 600 | −0.01em | Finding values |

- **Floor:** nothing below 15px, and weight 400 or heavier below 18px.
- **Case:** sentence case, stored in natural case. No small uppercase labels.
- **Devanagari** (`:lang(hi)`, `:lang(mr)`): line height 1.7, no letter-spacing.
- **Measure:** paragraphs capped at **60ch** (see §9). Headings get `text-wrap: balance`, paragraphs `pretty`.
- **Numbers:** `tabular-nums` on every value, date and number column. No monospace.
- **Punctuation:** curly quotes and apostrophes, en-dash ranges (13.0–17.0), the × sign, and a non-breaking space between a value and its unit (11.2 g/dL).
- **Inputs:** 17px (above the 16px iOS zoom threshold).
- `antialiased` once on the root. Underlines `from-font`, with a 4px offset on links.

## 3. Spacing and layout

**One scale on a 4px base:** 4, 8, 12, 16, 24, 32, 48, 64, 96, 128. No other values. Tailwind's default spacing already lands on these steps, so the rule is "only these classes", enforced in review.

| Use | Value |
|---|---|
| Inside a group | 8 |
| Between groups | 24 |
| Between sections | 96 desktop, 64 mobile: one `clamp()` token, `--space-section` |
| Tile padding | 24 mobile, 32 desktop |
| Between bordered controls | 12 |
| Between borderless text links | 24 |
| Page gutters | 16 on phones, 24 on tablets and up |

- **Containers:** landing 1120px, app 1040px, reading 60ch.
- **Alignment:** a few shared edges. Logical properties throughout (`ps-`, `me-`, `mbs-`), for future RTL safety (`good-css`, `better-layout`).
- **Responsive:** fluid layouts, with container queries on components (the bento grid, the Finding row, the Doctor split). Breakpoints come from the content. The pass is checked at 320, 390, 768, 1024 and 1440px, with no horizontal scroll at any width.
- **Translation:** no fixed widths or heights on text, rows wrap, and `minmax(0, 1fr)` on grid tracks.
- **Sticky header:** `scroll-padding-block-start` is set to its height, so focus never hides under it.
- **App shells** use `100dvh` and heroes use `100svh` (`mobile-native`).

## 4. Radius, borders and elevation

| Element | Radius |
|---|---|
| Tiles, dialogs, sheets | 12px |
| Controls, inner blocks, segmented-tab track | 8px |
| Tags, sliding pill | 6px (concentric: 8 track − 2 inset) |

- No pill shapes anywhere. The "sliding pill" is a 6px rounded rectangle.
- **Borders:** 1px `border`. The selected state is a 1.5px `ink` border. Inputs use 1px `border-input`.
- **Elevation rule: only things that float get a shadow.**
  - Tiles: none.
  - Sticky header once scrolled, menus, popovers and toasts: `beautiful-shadows` **sm**.
  - Dialogs and sheets: `beautiful-shadows` **md**.
  - Dark mode: these become one ring, `0 0 0 1px` white at 8%.
  - A transparent 1px border sits under every shadow so forced-colours mode still draws an edge (`better-ui`).
  - No Tailwind default shadows.
- The sticky landing header is canvas at 85% with `backdrop-filter: blur(12px)`. That is the only blur.

## 5. Motion

| Token | Value | Use |
|---|---|---|
| `--duration-quick` | 150ms | colour and hover, closes, exits |
| `--duration-fast` | 250ms | opens, tabs, accordion |
| `--duration-slow` | 400ms | panels, sheets, skeleton reveal |
| `--duration-very-slow` | 500ms | landing hero entrance only |
| `--ease-smooth-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | everything that moves |
| `--stagger` | 60ms | landing hero only |

- **Press:** `scale(0.98)` on `:active` for every pressable element.
- **Segmented tabs:** the pill slides (`transitions-dev` recipe 16): 250ms, transform plus width.
- **Landing hero:** one fade-up entrance (12px, 500ms, 60ms stagger). There is **no** scroll-triggered or looping motion anywhere, and the shimmer is static under reduced motion.
- Animate only `transform` and `opacity`. The one exception is the pill's `width`, from recipe 16 (see §9).
- Exits are faster than entrances: a 250ms open becomes a 150ms close.
- Hover styles go inside `@media (hover: hover) and (pointer: fine)`, which Tailwind 4's `hover:` already does.
- **Reduced motion:** movement and scale sit inside `prefers-reduced-motion: no-preference`. Otherwise they become an opacity fade or nothing. The brief press scale stays (`better-accessibility` allows it).
- Global: `-webkit-tap-highlight-color: transparent` and `touch-action: manipulation` on pressables (`mobile-native`).

## 6. Icons

**A small inline SVG set, written in-repo** (`components/icons.tsx`).

- **Why:**
  - `pick-ui-library` lists no icon library.
  - `minimalist-ui` and `redesign-existing-projects` both reject Lucide and Feather.
  - None of the sets they suggest offers a 1.75px stroke.
  - We need about 25 icons, which is not worth a dependency.
- **Spec:**
  - 24px grid, rendered at 16, 20 or 24px.
  - **1.75px stroke**, kept at that width at every size with `vector-effect: non-scaling-stroke`.
  - Round caps and joins, `currentColor`.
  - Outline by default, filled when active (the active tab).
- **First set:** upload, file/report, timeline, share, emergency/medical, QR, user, users (patients), shield (privacy), lock, check-circle (normal), arrow-up-circle (above range), arrow-down-circle (below range), alert (warning/error), info, chevron-left (back), chevron-right, chevron-down, plus, minus, x (close), menu, camera, download, trash, external, sun-moon (inside the theme menu only), spinner.
- Every navigation icon has a visible label. Icon-only buttons get an `aria-label`. No emojis or symbol glyphs anywhere.
- Directional icons (back, chevrons) flip under `dir="rtl"`. The rest don't.

## 7. Illustration

- **Allowed only** on the landing page and in empty states. **Never** on Report, Timeline, Emergency or Doctor screens.
- **One style:** monochrome continuous-line drawings in `ink`, each with at most one offset shape in `subtle` or a status-bg pastel (`minimalist-ui` §6). They are inline SVG, drawn by us.
- **Not allowed:**
  - isometric scenes, 3D or stock photography;
  - grain or noise;
  - ambient or radial gradients;
  - glass;
  - spotlight borders;
  - parallax.
- **Prefer real UI over pictures.** The hero and the bento tiles show real components with realistic synthetic data: a Finding row with a range bar, the trend chart, a QR tile.
- **Accessibility:** a meaningful drawing gets `role="img"` and a `<title>`. A decorative one gets `aria-hidden="true"`.

## 8. Components and dependencies for pass 1a

- **Components to build:**
  - Button (primary, secondary, ghost, destructive, link; sm 40, md 44, lg 48; every state including loading)
  - Field (label, helper, error)
  - Input, Textarea, Select, Checkbox
  - Upload area
  - Tile
  - Status tag
  - Range bar
  - Finding row
  - Segmented tabs
  - Toasts
  - Skeleton
  - Empty state, Error state
  - Dialog, Sheet
  - Theme menu
  - Skip link
  - Back link
  - Icons
- **New dependencies** (each one checked against `pick-ui-library`):
  - **shadcn/ui on the Base UI base** (its default, and `pick-ui-library`'s pick for primitives). This brings in `@base-ui-components/react` and `class-variance-authority` (cva is on the list for variant styling). `clsx` and `tailwind-merge` are already installed.
  - **next-themes** for Light / Dark / Match device with no flash on load.
  - **sonner** for toasts.
- **Charts:** the bento trend preview is a hand-drawn SVG for now. recharts (`pick-ui-library`'s pick) waits until a real chart needs interaction, which is pass 1b's Timeline.
- **Leave alone:** `app/demo/` and `app/prototype/` stay untouched.

## 9. Skill conflicts and what I chose

| # | Conflict | Choice |
|---|---|---|
| 1 | Input border 1.49:1 (prompt table) vs 3:1 for component boundaries (`better-accessibility`, `better-ui`) | Add `border-input` (accessibility wins) |
| 2 | Light coral 2.83:1 vs 3:1 for meaningful graphics | Deepen light accent to `#E5604E` |
| 3 | `minimalist-ui` tags: pill, `text-xs`, uppercase vs `better-typography` floors | 6px radius, 15px, sentence case (typography wins) |
| 4 | `minimalist-ui` serif hero + mono meta vs prompt's one sans family, no mono | Geist only (prompt; `better-typography` "fewer fonts") |
| 5 | Measure: prompt and `redesign-existing-projects` say 65ch; `better-typography` says 65ch holds 80+ characters, aim for 45–60ch | **60ch** (≈72 characters in Geist) |
| 6 | `minimalist-ui` and `redesign-existing-projects` add grain, ambient gradients, background photos, scroll-entry reveals, glassmorphism | Refused: no decoration on health data (prompt §0.3) |
| 7 | `minimalist-ui` CTA radius 4–6px vs prompt's 8px controls | 8px (one control radius; `better-ui` consistency) |
| 8 | Dark mode: `good-css` says `light-dark()` + `color-scheme`; prompt says `.dark` class | `.dark` class redefining semantic tokens. `light-dark()` needs Safari 17.5+, and older iPhones are common among our users |
| 9 | Display size `clamp(40px, 5vw, 56px)` vs `good-css`: `rem + vw`, never bare `vw` | `clamp(2.5rem, 2.13rem + 1.52vw, 3.5rem)`, same 40–56px range |
| 10 | Colours in `oklch()` (`good-css`) vs match project notation (`better-colors`) | Hex: the existing notation and the prompt's measured values |
| 11 | Tab indicator: `good-css` uses CSS anchor positioning; `transitions-dev` uses JS measuring | Recipe 16 (prompt names it; anchor positioning isn't in Firefox or older Safari) |
| 12 | Prompt: animate only transform and opacity vs recipe 16 tweening `width` | Keep recipe 16 verbatim (its own rule); it is the one exception |
| 13 | Press scale 0.97 (`emil-design-eng`, `mobile-native`) vs 0.98 (prompt, `minimalist-ui`, `redesign-existing-projects`) | 0.98 (inside emil's 0.95–0.98 range) |
| 14 | Icon stroke: `better-ui` says 1.5px beside 400 text and 2px beside 500–600; prompt says 1.75px | 1.75px everywhere (prompt; one stroke width). The 0.25px difference is noted for review |
| 15 | Toasts: `shadcn` (Base UI) suggests its `toast`; `pick-ui-library` and the prompt say Sonner | Sonner |
| 16 | `mobile-native` suggests `overscroll-behavior: none` on `html` | Not on the site. Elderly users rely on pull-to-refresh. Only overlays get `contain` (`better-ui`) |
| 17 | `redesign-existing-projects` "accordion FAQ is generic" vs `minimalist-ui`'s borderless accordion | Side-by-side questions on desktop (as refined B did), a borderless disclosure list on phones |
| 18 | Refined B prototype has "one dark hero tile per screen" vs prompt's "no dark hero tiles" | No dark tiles (prompt and ROUND3 are newer) |

## 10. Copy and health safety (summary)

- **Voice:** warm, plain and confident, talking to the Patient as "you". Explain jargon in brackets the first time.
- **No** pricing, ratings, testimonials or user counts (ADR 0009). No exclamation marks, no "Oops" and none of the banned clichés.
- **On every results surface,** quietly: "This isn't a diagnosis. Talk to your doctor about your results."
- **Words:** `GLOSSARY.md` terms exactly: Upload, Report, Finding, Timeline, Access grant, Share link, Emergency card, Medical ID.
- **Translations:** every Hindi or Marathi string is flagged for a native speaker's check.
