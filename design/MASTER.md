# Polis — Design System (MASTER)

Global source of truth for the Polis UI (local Site + PLU feasibility tool for French architects).
Build every screen/component against these tokens. Per-page deviations live in `design/pages/<page>.md`
and **override** this file; if no page file exists, use MASTER exclusively.

Live reference: [`design/polis-design.html`](./polis-design.html) (tokens + provenance system + 4 annotated screens).

---

## 0. Principles (what the UI must always do)
1. **One question at a time.** Progressive disclosure — e.g. the PLU confirm gate shows a single rule, never a wall of fields.
2. **Provenance is always visible.** Every value is *confirmed*, *not determined*, or an *assumption* — legible by shape + glyph + label, not colour alone (see §5).
3. **The map is the constant.** The parcel stays on screen across steps; panels are transient.
4. **Answer first, then evidence.** Feasibility leads with the verdict + single binding constraint; bilan/sensitivity sit below.
5. **Figures in one register.** All areas / € / ratios use the mono face with `tabular-nums`.
6. **Fast by keyboard.** Enter confirms, arrows move between rules, ⌘K jumps to a parcel.

**Voice:** name things as an architect would (parcel, zone, emprise, marge) — not by system internals. Active voice; a control says exactly what happens.

---

## 1. Colour tokens

Register: **warm survey paper + ink**, a single **blueprint-indigo** accent for action/place, and
**semantic verdict** colours kept clear of the accent. Neutrals are warm (hue-biased), not pure grey.
Design both themes — do not invert. Style components through tokens, never raw hex.

### Light (`:root`, `:root[data-theme="light"]`)
| Token | Hex | Use |
|---|---|---|
| `--paper` | `#F4F1E9` | app ground (with faint survey grid) |
| `--surface` | `#FCFBF8` | cards, panels, inputs |
| `--surface-2` | `#EDE9DE` | rails, chips, subtle fills |
| `--sunken` | `#EAE5D8` | map canvas well |
| `--ink` | `#1C1B16` | primary text |
| `--muted` | `#615C4D` | secondary text |
| `--faint` | `#928B79` | meta, captions, disabled |
| `--hairline` | `#D9D3C4` | dividers, borders |
| `--hairline-2` | `#C8C1AE` | stronger borders, input outline |
| `--grid` | `rgba(28,27,22,.055)` | background survey grid |
| `--accent` | `#2F5170` | primary action, active step, selected parcel |
| `--accent-ink` | `#274462` | accent text/links (AA on paper) |
| `--accent-tint` | `#E3E8EE` | accent fills (selected parcel, quote block) |
| `--go` | `#4E7B52` | verdict GO (sage) |
| `--marginal` | `#9C6E23` | verdict MARGINAL (amber) |
| `--nogo` | `#A24A32` | verdict NO-GO (terracotta) |
| `--go-tint` `--marginal-tint` `--nogo-tint` | `#E4EBE1` `#F0E8D6` `#F1E1DA` | verdict banner grounds |

### Dark (`@media (prefers-color-scheme: dark)`, `:root[data-theme="dark"]`)
| Token | Hex |
|---|---|
| `--paper` | `#16150F` |
| `--surface` | `#1E1C14` |
| `--surface-2` | `#262318` |
| `--sunken` | `#131209` |
| `--ink` | `#ECE8DB` |
| `--muted` | `#A79F89` |
| `--faint` | `#7A745F` |
| `--hairline` | `#332F22` |
| `--hairline-2` | `#413C2C` |
| `--grid` | `rgba(236,232,219,.05)` |
| `--accent` | `#8DB2D8` |
| `--accent-ink` | `#B7D0E8` |
| `--accent-tint` | `#22303F` |
| `--go` / `--marginal` / `--nogo` | `#82AC86` / `#CDA059` / `#CE8069` |
| `--go-tint` / `--marginal-tint` / `--nogo-tint` | `#1F2A20` / `#2C2515` / `#2C1B15` |

**Theme rule:** define the palette on `:root`; redefine tokens under the dark media query **and** under
`:root[data-theme="dark"]` / `:root[data-theme="light"]` so the viewer toggle wins in both directions.
Primary-button text flips to a dark ink (`#10161c`) on the light-blue dark-mode accent.

---

## 2. Typography

Two roles + a "drawing register":
- **Grotesk (UI):** headings, body, labels. Production face **Inter** (or equivalent grotesk); fallback
  stack `system-ui, -apple-system, "Segoe UI", Roboto, sans-serif`. (The sandbox HTML uses the system
  stack because the Artifact CSP blocks web-fonts; self-host/inline Inter in the real app.)
- **Mono (data):** **all figures** — areas, €, ratios, coordinates, citations. Stack
  `ui-monospace, "SF Mono", "Cascadia Code", "Consolas", monospace` with `font-variant-numeric: tabular-nums`.
- **Drawing-register labels:** uppercase, `letter-spacing:.16em`, 11px, mono, colour `--faint`
  (eyebrows / field labels — evokes survey/legal annotation).

**Scale (px):** 11 · 12 · 13 · 14 · 16 (body) · 20 · 24 · 32 · 40 (display).
Body `line-height:1.55`, measure ≤ ~65ch. Headings `font-weight:600`, `letter-spacing:-.01em`,
`text-wrap:balance`. Figures render 20–26px in cards, always mono/tabular.

---

## 3. Spacing, grid, radius, elevation
- **Spacing scale (px):** 4 · 6 · 8 · 10 · 14 · 16 · 18 · 22 · 26 · 34 · 52. Lay out with flex/grid `gap`, not per-element margins.
- **Survey grid:** 26px background grid at `--grid` on the app ground; hairline rules elsewhere.
- **Radius:** inputs/buttons `7–8px`, cards `10–14px`, chips `4–6px`, pills `999px`.
- **Border:** 1px `--hairline` default; `--hairline-2` for inputs and emphasis.
- **Shadow (sparingly, floating surfaces only):**
  light `0 1px 0 rgba(28,27,22,.04), 0 8px 28px -18px rgba(28,27,22,.28)`;
  dark `0 1px 0 rgba(0,0,0,.3), 0 12px 34px -20px rgba(0,0,0,.7)`.
- Wide content (tables, tornado, map) scrolls inside its own `overflow-x:auto`; the page never scrolls sideways.

---

## 4. Semantic colour (verdict) — usage
`--go` / `--marginal` / `--nogo` signal state **only** (feasibility verdict, capacity warnings). They are
**not** the accent and never used for navigation/branding. Always pair the colour with a **glyph + word**
(GO / MARGINAL / NO-GO) so meaning survives colour-blindness and greyscale.

---

## 5. The provenance system (the crown jewel)

A value is shown **only when it can be sourced**. Three registers, distinguished by **left-border style +
glyph + uppercase label** — never colour alone:

| Register | Left border | Glyph | Label colour | Value | Meaning |
|---|---|---|---|---|---|
| **Confirmed** | `3px solid --ink` | check `✓` | `--ink` | mono, ink | a cited legal fact (Tier A, or user-confirmed Tier B) — shows source (doc · article · link) |
| **Not determined** | `3px dashed --faint` | dash `–` | `--faint` | italic, faint, *no number* | absent from the source; the tool refuses to guess |
| **Assumption** | `3px dotted --accent` | wave `≈` | `--accent-ink` | mono, dotted underline (editable) | an economic input you own (e.g. DVF-calibrated price) |

**Hard rule for downstream logic:** the feasibility engine and capacity math read **only confirmed
rules**; `not determined` is excluded, never defaulted. Every PLU output shows the mandatory
*"advisory decision-support — not legal advice"* line.

---

## 6. Components

- **Stepper rail (left, 52px):** icons for Parcel → Dossier → Brief → Feasibility; states `done` (muted),
  `on` (accent-tint bg + accent-ink), default (faint). Mono step number under the active icon.
- **Buttons:** `.btn` (surface + hairline-2), `.btn.primary` (accent bg, white/dark-ink text). One
  primary CTA per screen; secondary actions subordinate. Icon 15px, `cursor:pointer`, 150–300ms hover.
- **Chip / tag:** mono 10.5px uppercase, `--surface-2` bg, hairline border (e.g. `Tier B · extracted`).
- **Data row (`kv`):** label `--muted` left, value mono/tabular right, dashed hairline divider; a `srcline`
  (12px, faint, leading glyph) sits under grouped rows to cite the source.
- **Rule confirm card:** question counter (`RULE 4/7`) + tier chip; the **quote block** (`3px solid --accent`
  left border, `--accent-tint` bg) carries the verbatim règlement text + `art. · p.` citation; extracted
  value in big mono; actions **Confirm / Correct… / Not determined**; a 7-segment progress strip
  (`ok`=ink, `cur`=accent, `und`=dashed).
- **Verdict banner:** big mono uppercase stamp + circled glyph in the verdict colour; **binding constraint**
  right-aligned; two-column body (bilan | sensitivity) divided by hairline. Ground = the verdict tint.
- **Bilan table:** rows `label` / mono figure; negatives `--nogo`, positives `--go`; total row with a
  `1.5px solid --ink` top border.
- **Tornado:** 92px label + track (`--surface-2`), centre baseline, two bars (`--nogo` left / `--go` right).
- **Form field:** mono uppercase label, `.inp` (surface + hairline-2, mono value), placeholder `--faint`,
  persistent helper text; auto-save drafts; nothing leaves the machine.
- **Map dock (right, ~340px):** transient; shows only the current step's facts + one primary action; hidden
  under ~820px (map goes full width).
- **Map canvas:** `--sunken` well, SVG survey grid, parcel polygon = `--accent-tint` fill + `2.2px --accent`
  stroke + vertex dots; overlay scale bar + N control, all mono `--faint`.

---

## 7. Motion
- 150–300ms micro-interactions; `transform`/`opacity` only. Entrance `ease-out`, exit faster.
- One load reveal (`fade-up` 8px) on hero; avoid decorative motion (reads as AI-generated).
- Always honour `prefers-reduced-motion: reduce` (disable animation).

---

## 8. Accessibility (non-negotiable)
- Text contrast ≥ 4.5:1 (AA); large/secondary ≥ 3:1 — verified in **both** themes.
- Never convey meaning by colour alone (provenance + verdict both add glyph + word).
- Visible `:focus-visible` ring (`2px solid --accent`, offset 2px). Full keyboard operation; tab order = visual order.
- Icons are SVG (Lucide/Heroicons class), one stroke width (~1.7–2). **No emoji as icons.**
- `tabular-nums` on every column of figures to prevent layout shift.

---

## 9. Anti-patterns (avoid)
- A wall of PLU fields at once (breaks §0.1) · showing a number without provenance (breaks §5) ·
  guessing an undetermined rule · using the blueprint accent to signal verdict state ·
  ornate styling / heavy gradients/shadows on data · emoji icons · pure grey neutrals ·
  the AI-default "cream + serif + terracotta" look · designing one theme and inverting for the other.

---

## 10. Stack notes
TypeScript + Vite local web app; **MapLibre GL** for the map (IGN Géoplateforme + OSM tiles). Tokens as
CSS custom properties (or a Tailwind theme mapped 1:1 to §1). Inline the grotesk face as a self-hosted
`@font-face` (do not rely on a CDN). Light + dark shipped together.
