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

Register (« L'Établi », 28 December 2026): **neutral greys**, warm by a hair, a single **steel-blue** accent for action and place, and
**semantic verdict** colours kept clear of the accent. Style components through tokens, never raw hex. The file is the source: `src/styles/tokens.css`.

| Token | Dark (default) | Light | Use |
|---|---|---|---|
| `--paper` | `#111110` | `#e4e2dc` | bar, rail, ground |
| `--surface` | `#1b1b19` | `#f6f5f2` | list, details, cards |
| `--surface-2` | `#252522` | `#ebe9e4` | line of actions, group headings |
| `--raised` | `#32312d` | `#dedbd3` | hover |
| `--field` | `#0f0f0e` | `#ffffff` | fields |
| `--sunken` | `#0a0a09` | `#d3d0c8` | behind a sheet or the map |
| `--ink` | `#ebe9e2` | `#1c1b16` | text |
| `--muted` | `#a9a69a` | `#57534a` | secondary text |
| `--faint` | `#7d7a6e` | `#7f796b` | outlines, dashes. **Never text** |
| `--hairline` `--hairline-2` | `#302f2b` `#4a4841` | `#d2cfc6` `#b5b0a3` | dividers; borders of buttons and panels |
| `--accent` `--accent-ink` | `#8db2d8` `#b7d0e8` | `#2f5170` `#274462` | action; accent text |
| `--accent-tint` `--accent-btn-ink` | `#21303f` `#10161c` | `#dbe4ee` `#fcfbf8` | chosen row; text on a filled button |
| `--go` `--marginal` `--nogo` | `#82ac86` `#cda059` `#d88a72` | `#3f6b44` `#8a5d17` `#9a4029` | verdicts |
| `--go-tint` `--marginal-tint` `--nogo-tint` | `#1f2a20` `#2e2717` `#331f18` | `#e2ebdf` `#f2e8d2` `#f3e0d9` | their grounds |

`color-scheme` and `accent-color` follow the theme, so scrollbars, sliders and the date picker do too.
**Dark is the default** (user's decision, 28 December 2026); « Réglages → Apparence » switches to light and keeps the choice on this computer (`src/ui/theme.ts`).
The plan, the 3D model, prints and pictures stay on light paper in both themes (`.paper` in `tokens.css`).

### Contrast (computed, WCAG 2)
| Pair | Dark | Light |
|---|---|---|
| ink / muted on surface | 14.2 / 7.1 | 15.8 / 7.0 |
| muted on surface-2 | 6.3 | 6.3 |
| accent ink on tint, filled button | 8.5, 8.2 | 7.8, 8.0 |
| go, marginal, nogo on their tint | 5.8, 6.2, 5.8 | 5.1, 4.7, 5.2 |

So text on a tint is always `--ink`; the semantic colour is the border or the glyph.

---

## 2. Typography

Two faces, shipped with Polis (IBM Plex, open licence, `src/styles/fonts/`):
- **Sans (UI):** headings, body, labels, what the student writes.
- **Mono (data):** **all figures**: areas, €, ratios, coordinates, citations, with `font-variant-numeric: tabular-nums`.
- Section labels (`.eyebrow`) are real headings, 13px, 600, in sentence case.
- A **long value** (over 30 characters, or a list) is text: under its label, left-aligned, UI face (`.kv.long`).

**Scale (px):** 11 (rail status, minimum) · 12 (sources) · 13 (lists, body) · 14 (quotes, step title) · 17 (title of the details). At the table: 17 for text, 14 at least.
Body `line-height:1.5`, measure ≤ ~65ch. Headings `font-weight:600`, `text-wrap:balance`. Figures always mono/tabular.

---

## 3. Spacing, grid, radius, elevation
- **Spacing scale (px):** 4 · 6 · 8 · 10 · 14 · 16 · 18 · 22 · 26 · 34 · 52. Lay out with flex/grid `gap`, not per-element margins.
- **Frame** (`shell.css`): bar 44 · actions 42 · rail 76 · list 272 (248 under 1450) · details 348 (320) · assistant 72. Every screen reads `--bar --act --rail --list --details --chat-h`; none writes these sizes itself. A page in the place of the map goes through `openPage()` (`src/ui/page.ts`).
- **Heights:** button 38px, button of the bar or of the actions (`.tb`) 30px, row of a list (`.it`) 34px. By touch 44px, at the table 72px.
- **Radius:** `--r-input` 5px, `--r-card` 6px, `--r-chip` 4px.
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
- **Synthesis (`dl.synth`, « À retenir »):** nine lines (heritage protections and the ABF included) that open the Site panel, are recalled above the brief, and open the export. They only repeat data shown in full elsewhere; missing data says so.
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
