# Polis — Design System (MASTER)

Global source of truth for the Polis UI (local Site + PLU dossier and volume workshop, for the students and teachers of a
French design school). The interface is in French; this file describes what the app uses (last checked against it: 2026-12-27).
Build every screen/component against these tokens. Per-page deviations live in `design/pages/<page>.md`
and **override** this file; if no page file exists, use MASTER exclusively.

Pages with their own rules: [`pages/workshop.md`](./pages/workshop.md) (volume workshop, controls over a 3D view).

Visual reference: [`design/polis-design.html`](./polis-design.html) (tokens, provenance, components in use). Its "Key screens" are
the July 2026 concept: the feasibility screen is not shown in the app (capacity and GO / NO-GO are hidden).

---

## 0. Principles (what the UI must always do)
1. **One question at a time.** Progressive disclosure — e.g. the PLU confirm gate shows a single rule, never a wall of fields.
2. **Provenance is always visible.** Every value is *confirmed*, *not determined*, or an *assumption* — legible by shape + glyph + label, not colour alone (see §5).
3. **The map is the constant.** The parcel stays on screen across steps; panels are transient.
4. **Answer first, then evidence.** Each section starts with what was found; extracts, tables and sources open below it.
5. **Figures in one register.** All areas / € / ratios use the mono face with `tabular-nums`.
6. **Usable by keyboard.** Tab follows the visual order, Ctrl+K goes to the search, Ctrl+S / Ctrl+O save and open. After a redraw, focus stays
   where it was. After a rule is confirmed, focus goes to the next rule and **not** to its Confirm button: a second Enter must never
   confirm a rule nobody read.
7. **"Non récupéré" is not "none".** A service that did not answer has its own look (`.missing`, §5).

**Voice:** name things as an architect would (parcelle, zone, emprise, recul), never by system internals: no "Tier A / Tier B" on
screen. French decimals (`0,4`), and units keep their case (`m²`, never `M²`). Active voice; a control says exactly what happens.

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
| `--faint` | `#928B79` | field outlines, dashed marks. **Never text** (3.3:1) |
| `--hairline` | `#D9D3C4` | dividers, borders |
| `--hairline-2` | `#C8C1AE` | button borders (1.7:1: decorative only) |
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
Primary-button text is `--accent-btn-ink`: paper white in light, dark ink (`#10161c`) on the light-blue dark-mode accent.
`color-scheme` and `accent-color` follow the theme, so scrollbars, sliders and the date picker do too.
**Today `index.html` fixes `data-theme="light"` and the app has no theme switch:** dark is kept correct but users cannot reach it.

### Contrast (computed, WCAG 2)
| Pair | Light | Dark |
|---|---|---|
| `--ink` on `--surface` | 16.7 | 13.9 |
| `--muted` on `--surface` / `--surface-2` / `--accent-tint` | 6.5 / 5.5 / 5.4 | 6.5 / 6.0 / 5.1 |
| `--accent-ink` on `--accent-tint` (selected) | 8.2 | 8.5 |
| `--accent-btn-ink` on `--accent` | 8.0 | 8.2 |
| `--accent` on `--surface` (focus ring) | 8.0 | 7.7 |
| `--faint` on `--surface` (outlines, 3:1 needed) | 3.3 | 3.7 |
| `--go` / `--marginal` / `--nogo` on their tint | **4.0 / 3.7** / 4.6 | 5.8 / 6.3 / 5.4 |

So text on a tint is always `--ink`; the semantic colour is the border or the glyph.

---

## 2. Typography

Two roles + a "drawing register":
- **Grotesk (UI):** headings, body, labels. The system stack: `system-ui, -apple-system,
  "Segoe UI", Roboto, sans-serif` (Segoe UI on Windows). No web font.
- **Mono (data):** **all figures** — areas, €, ratios, coordinates, citations. Stack
  `ui-monospace, "SF Mono", "Cascadia Code", "Consolas", monospace` with `font-variant-numeric: tabular-nums`.
- **Drawing-register labels (`.eyebrow`):** uppercase, `letter-spacing:.16em`, 11px, mono, colour `--muted`. Field labels: 10.5px,
  `.08em`. Section labels are real headings (`h3.eyebrow` under an `h2`).
- A **long value** (over 30 characters, or a list) is text: under its label, left-aligned, UI face (`.kv.long`).

**Scale (px):** 10 (rail labels only) · 10.5 (chips, field labels) · 11 · 12 (sources) · 13 · 14 (body) · 16 · 18 · 20 (section title).
Body `line-height:1.55`, measure ≤ ~65ch. Headings `font-weight:600`, `letter-spacing:-.01em`,
`text-wrap:balance`. Figures are 14px in rows, 16–18px for a rule, always mono/tabular.

---

## 3. Spacing, grid, radius, elevation
- **Spacing scale (px):** 4 · 6 · 8 · 10 · 14 · 16 · 18 · 22 · 26 · 34 · 52. Lay out with flex/grid `gap`, not per-element margins.
- **Heights:** button 40px (32px in the workshop), drawing tool 36px, chip 28px, rail step 48 × 46px. Never under 24px.
- **Radius:** `--r-input` 8px (fields, buttons), `--r-card` 12px (dialogs), `--r-chip` 5px (chips, map panels).
- **Border:** 1px `--hairline` default; `--hairline-2` for buttons; `--faint` for fields, whose outline must be seen (3:1).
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

A value is shown **only when it can be sourced**. Registers are distinguished by **left-border style +
glyph + uppercase label** — never colour alone:

| Register | Left border | Glyph | Label colour | Value | Meaning |
|---|---|---|---|---|---|
| **Confirmed** | `3px solid --ink` | check `✓` | `--ink` | mono, ink | a cited legal fact (Tier A, or user-confirmed Tier B) — shows source (doc · article · link) |
| **To confirm** (`.prov.pending`) | `3px double --accent` | `?` | `--accent-ink` | mono, ink | read in the règlement, waiting for the user; not yet a rule |
| **Typed by a person** (`.prov.typed`) | `7px double --ink` | pencil `✎` | `--ink` | mono, ink | typed with its proof where Polis gives no figure; always labelled "Saisie par une personne" |
| **Not determined** | `3px dashed --faint` | dash `—` | `--muted` | italic, `--muted`, *no number* | absent from the source; the tool refuses to guess |
| **Assumption** | `3px dotted --accent` | wave `≈` | `--accent-ink` | mono, dotted underline (editable) | an economic input you own (e.g. DVF-calibrated price) |

**Not retrieved** (`.missing`): `3px dashed --marginal`, `--marginal-tint` ground, `--ink` text. Says what is missing, which service did
not answer, and where to check. A real absence ("Aucun arrêt à proximité") is plain `--muted` text. In a row: `non récupéré`, never `—`.

**Hard rule for downstream logic:** the feasibility engine and capacity math read **only confirmed
rules**; `not determined` is excluded, never defaulted. Every PLU output shows the mandatory
line *« Aide à la décision, pas un avis juridique. Vérifiez chaque règle dans le document officiel. »* In the dossier it is
fixed at the foot of the panel (`.dock-legal`), always in sight.

---

## 6. Components

- **Order of work (user's decision, 27 December 2026): the site first, the project second.** Everything follows it: rail, panels, export.
- **Rail (left, 52px):** two titled groups, **Analyse** (Site · Règles · Cartes) then **Projet** (Brief · Volume), and Assistant at the foot. A 19px line icon **and** a 10px label. Disabled until a parcel is chosen; after that nothing is locked, the order is a guide.
- **Synthesis (`dl.synth`, « À retenir »):** eight lines that open the Site panel, are recalled above the brief, and open the export. They only repeat data shown in full elsewhere; missing data says so.
- **States, the same for every control:**

  | State | Look |
  |---|---|
  | hover | `--surface-2` ground (chip: `--ink` text, `--faint` border) |
  | selected (`.on`) | `--accent-tint` ground **and** `--accent` border, with `aria-pressed` |
  | focus | `2px solid --accent`, offset 2px; inside (−3px) in the rail and over a map or 3D view |
  | disabled | opacity .55, `not-allowed`; nearby text says why when it is not obvious |
  | busy | disabled, and the label says what is happening (« Récupération… ») |

- **Buttons:** `.btn` (surface + hairline-2), `.btn.primary` (accent). One primary per section. A link may be an `a.btn`.
- **Chip:** mono 10.5px uppercase, `--surface-2`: one choice among a few (basemap, season, view mode) or a jump to a section.
- **Dossier panel (`.dock`):** one panel per step. `.dock-jump` fixed at the top (Site: À retenir · Climat · Risques · Export; Règles: Zonage · Règlement · Export), the next step as the primary button at the end, legal line fixed at the foot. When it
  is redrawn for the same parcel, open rules, scroll, focus and pasted text are kept.
- **Fold (`details.rule`):** chevron · name · short status on the right (`.rstatus`).
- **Alert (`.vw-alert`):** `3px solid --nogo`, `--nogo-tint`: something is wrong and the user can act. A missing service is `.missing`.
- **List field (`select.inp`):** always with its arrow.
- **Data row (`kv`):** label `--muted` left, value mono/tabular right, dashed hairline divider; a `srcline`
  (12px, faint, leading glyph) sits under grouped rows to cite the source.
- **Rule confirm card:** question counter (`RULE 4/7`) + tier chip; the **quote block** (`3px solid --accent`
  left border, `--accent-tint` bg) carries the verbatim règlement text + `art. · p.` citation; extracted
  value in big mono (`.prov.pending`); actions **Confirmer / Non déterminé**; a progress strip
  (`ok`=ink, `cur`=accent, `und`=dashed).
- *Verdict banner, bilan table and tornado below are hidden in the app (`SHOW_CAPACITY`).*
- **Verdict banner:** big mono uppercase stamp + circled glyph in the verdict colour; **binding constraint**
  right-aligned; two-column body (bilan | sensitivity) divided by hairline. Ground = the verdict tint.
- **Bilan table:** rows `label` / mono figure; negatives `--nogo`, positives `--go`; total row with a
  `1.5px solid --ink` top border.
- **Tornado:** 92px label + track (`--surface-2`), centre baseline, two bars (`--nogo` left / `--go` right).
- **Form field:** mono uppercase label tied to its field (`for`), unit in the label, `.inp` (surface + `--faint` outline, mono value),
  placeholder `--muted` and never the only label, persistent helper text; auto-save drafts; nothing leaves the machine.
- **Map dock (right, ~340px):** shows the current step; laid over the map under 820px.
- **Map controls:** search top left; settings then zoom and north top right; basemaps bottom right with the « Passé » panel above;
  scale bottom left. Two controls never share a place, and the map credit stays visible.

---

## 7. Motion
- 150–300ms micro-interactions; `transform`/`opacity` only. Entrance `ease-out`, exit faster.
- No decorative motion.
- Always honour `prefers-reduced-motion: reduce` (disable animation).

---

## 8. Accessibility (non-negotiable)
- Text contrast ≥ 4.5:1 (AA), secondary text included; field outlines and marks ≥ 3:1. Compute it (§1), in **both** themes.
- Never convey meaning by colour alone (provenance + verdict both add glyph + word).
- Visible `:focus-visible` ring (§6, states). Full keyboard operation; tab order = visual order.
- Icons are SVG (Lucide/Heroicons class), one stroke width (~1.7–2). **No emoji or text glyph as icons.**
- `tabular-nums` on every column of figures to prevent layout shift.

---

## 9. Anti-patterns (avoid)
- A wall of PLU fields at once (breaks §0.1) · showing a number without provenance (breaks §5) ·
  guessing an undetermined rule · using the blueprint accent to signal verdict state ·
  ornate styling / heavy gradients/shadows on data · emoji icons · pure grey neutrals ·
  the AI-default "cream + serif + terracotta" look · designing one theme and inverting for the other.

---

## 10. Stack notes
TypeScript + Vite local web app; **MapLibre GL** for the map (IGN Géoplateforme + OSM tiles). Tokens are
CSS custom properties in `src/styles/tokens.css` (1:1 with §1); components are in `src/styles/app.css`. No framework.
