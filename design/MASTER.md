# Polis: design system (MASTER)

The written source of truth for whoever builds a screen (« L'Établi », approved by the user: not to be redesigned).
The interface is in French. **See it:** [`system/index.html`](./system/index.html), opened by double-click: it loads the app's
own style sheets. **Enforced by** `src/styles/system.test.ts`. A page file in `design/pages/` overrides this one
([workshop](./pages/workshop.md), [touch](./pages/touch.md), [table](./pages/multitouch-table.md)).
The July concept is kept in [`archive/polis-design.html`](./archive/polis-design.html): history, not a model.

## 0. Principles
1. **One question at a time.** The PLU confirm gate shows a single rule.
2. **Provenance is always visible**, by shape, glyph and word (§5).
3. **The map is the constant.** Panels and pages are transient.
4. **Answer first, then evidence.**
5. **Figures in one register:** mono, `tabular-nums`.
6. **Usable by keyboard and by finger.**
7. **"Non récupéré" is not "none".**

**Voice:** an architect's words (parcelle, zone, emprise, recul), never system internals (no "Tier A" on screen). French
decimals (`0,4`); units keep their case (`m²`). Active voice; a control says exactly what happens.

## 1. Colour tokens (`src/styles/tokens.css`)
Style through tokens, never raw hex. **Dark is the default**; « Réglages » switches and keeps the choice (`src/ui/theme.ts`).
The plan, the 3D model, prints and pictures stay on light paper in both themes (`.paper`).

| Token | Dark | Light | Use |
|---|---|---|---|
| `--paper` | `#111110` | `#e4e2dc` | bar, rail, ground |
| `--surface` | `#1b1b19` | `#f6f5f2` | list, details, cards |
| `--surface-2` | `#252522` | `#ebe9e4` | line of actions, group headings |
| `--raised` | `#32312d` | `#dedbd3` | hover in the frame |
| `--field` | `#0f0f0e` | `#ffffff` | fields |
| `--sunken` | `#0a0a09` | `#d3d0c8` | behind a sheet or the map |
| `--ink` | `#ebe9e2` | `#1c1b16` | text |
| `--muted` | `#a9a69a` | `#57534a` | secondary text |
| `--faint` | `#7d7a6e` | `#7f796b` | outlines, dashes. **Never text** |
| `--hairline` | `#302f2b` | `#d2cfc6` | dividers |
| `--hairline-2` | `#4a4841` | `#b5b0a3` | borders of buttons and panels |
| `--grid` | `rgba(235, 233, 226, 0.05)` | `rgba(28, 27, 22, 0.055)` | faint grid |
| `--accent` | `#8db2d8` | `#2f5170` | action and place |
| `--accent-ink` | `#b7d0e8` | `#274462` | accent text |
| `--accent-tint` | `#21303f` | `#dbe4ee` | chosen row, quote |
| `--accent-btn-ink` | `#10161c` | `#fcfbf8` | text on a filled button |
| `--go` | `#82ac86` | `#3f6b44` | verdict: fits |
| `--marginal` | `#cda059` | `#8a5d17` | tight; not retrieved |
| `--nogo` | `#d88a72` | `#9a4029` | does not fit; error |
| `--go-tint` | `#1f2a20` | `#e2ebdf` | ground of go |
| `--marginal-tint` | `#2e2717` | `#f2e8d2` | ground of marginal |
| `--nogo-tint` | `#331f18` | `#f3e0d9` | ground of nogo |
| `--shadow` | `0 1px 0 rgba(0, 0, 0, 0.3), 0 10px 28px -14px rgba(0, 0, 0, 0.75)` | `0 1px 0 rgba(28, 27, 22, 0.04), 0 8px 24px -14px rgba(28, 27, 22, 0.35)` | floating surfaces only |

`--go`, `--marginal`, `--nogo` signal state only, never navigation, always with a glyph and a word.

### Contrast pairs (WCAG 2, checked by the test)
| Front | Ground | Dark | Light | Minimum |
|---|---|---|---|---|
| `--ink` | `--paper` | 15.6 | 13.3 | 4.5 |
| `--ink` | `--surface` | 14.2 | 15.8 | 4.5 |
| `--ink` | `--surface-2` | 12.7 | 14.2 | 4.5 |
| `--ink` | `--accent-tint` | 11.1 | 13.4 | 4.5 |
| `--ink` | `--marginal-tint` | 12.2 | 14.2 | 4.5 |
| `--ink` | `--nogo-tint` | 12.8 | 13.5 | 4.5 |
| `--muted` | `--paper` | 7.7 | 5.9 | 4.5 |
| `--muted` | `--surface` | 7.1 | 7.0 | 4.5 |
| `--muted` | `--surface-2` | 6.3 | 6.3 | 4.5 |
| `--accent-ink` | `--surface` | 10.8 | 9.2 | 4.5 |
| `--accent-ink` | `--accent-tint` | 8.5 | 7.8 | 4.5 |
| `--accent-btn-ink` | `--accent` | 8.2 | 8.0 | 4.5 |
| `--go` | `--go-tint` | 5.8 | 5.1 | 4.5 |
| `--marginal` | `--marginal-tint` | 6.2 | 4.7 | 4.5 |
| `--nogo` | `--nogo-tint` | 5.8 | 5.2 | 4.5 |
| `--faint` | `--surface` | 4.0 | 4.0 | 3 |
| `--faint` | `--field` | 4.5 | 4.3 | 3 |
| `--accent` | `--surface` | 7.8 | 7.6 | 3 |
| `--accent` | `--paper` | 8.5 | 6.4 | 3 |
| `--marginal` | `--surface` | 7.2 | 5.3 | 3 |
| `--nogo` | `--surface` | 6.4 | 6.1 | 3 |

**Data colours** (map classes, trees, wind, climate and sun ramps) are not interface tokens: they stay in their modules and
in `--wr-*`, `--cl-h*`, `--sm-*`. The catalogue lists where.

## 2. Typography
IBM Plex, shipped with Polis (`src/styles/fonts/`). Sans for words, mono for **all figures**.

| Token | Value |
|---|---|
| `--font-ui` | `'IBM Plex Sans', system-ui, 'Segoe UI', sans-serif` |
| `--font-mono` | `'IBM Plex Mono', ui-monospace, 'Consolas', monospace` |

| Token | Value | Use |
|---|---|---|
| `--text-xs` | `11px` | rail status; the smallest on a screen |
| `--text-s` | `12px` | sources, chips |
| `--text-m` | `13px` | body, lists, quotes |
| `--text-l` | `14px` | step title |
| `--text-xl` | `15px` | hour, brief card titles |
| `--text-field` | `16px` | fields by touch |
| `--text-title` | `17px` | title of the details, of a window |
| `--text-page` | `20px` | page title of a sheet |
| `--text-figure` | `32px` | a large figure |

Weights 400, 500, 600. Line height 1.5 for text, 1.2 to 1.45 in controls; measure about 65ch. Table mode has its own larger sizes
(`table.css`). A size in px is allowed in three cases only: units of a drawing, a figure read from afar (each with a comment), and
`climate.css`, which is pasted into printed documents that do not have the tokens.

## 3. Space, radius, size, motion, layers
- **Space:** `--sp-` and the number of pixels, below. Lay out with `gap`, not per-element margins. Odd values (1, 3, 5, 7, 18 px…) of older
  sheets stay written as they are; new work takes the nearest token.
- **Borders:** 1px `--hairline`; `--hairline-2` for buttons; `--faint` for fields (their outline must be seen).
- **Heights:** `.btn` 38, `.tb` 30, list row `.it` 34. By touch 44 at least, 8 between targets.

| Token | Value | Use |
|---|---|---|
| `--r-input` | `5px` | fields, buttons |
| `--r-card` | `6px` | cards, windows |
| `--r-chip` | `4px` | chips, small boxes |
| `--sp-2` | `2px` | inside a line |
| `--sp-4` | `4px` | inside a line |
| `--sp-6` | `6px` | between controls, inside a control |
| `--sp-8` | `8px` | between controls, inside a control |
| `--sp-10` | `10px` | between controls, inside a control |
| `--sp-12` | `12px` | inside a card, between groups |
| `--sp-14` | `14px` | inside a card, between groups |
| `--sp-16` | `16px` | inside a card, between groups |
| `--sp-20` | `20px` | between sections |
| `--sp-24` | `24px` | between sections |
| `--sp-32` | `32px` | between sections |
| `--fast` | `150ms` | every transition |

**Motion:** `--fast`, `ease-out`, on colour, transform or opacity; no decoration; `prefers-reduced-motion` stops it.

**Layers** (`z-index`; inside one view use 1 to 7):

| z | What |
|---|---|
| 10 | Brief page |
| 12 | details drawer on a narrow screen |
| 19 | field survey panel |
| 20 | workshop (`.vw`) |
| 21 | page in place of the map (`dialog.page`) |
| 60, 61 | realistic view, then assistant |
| 62, 65 | number pad, search results |
| 70 | settings window |
| 80, 90 | toast and update card, then touch note and palm message |

## 4. Frame and order
**The site first, the project second.** Rail: **Analyse** (Site, Règles, Planches), **Projet** (Brief, Études, Volume; Bilan is hidden),
**Ressources** (Projets). Disabled until a parcel is chosen; after that the order is a guide. Alt + 1 to 6.

| Place | Size (px) | Under 1450 | Variable |
|---|---|---|---|
| Bar: menus, search, parcel | 44 | | `--bar` |
| Line of actions | 42 (52 by touch) | | `--act` |
| Rail | 76 | | `--rail` |
| List on the left | 272 | 248 | `--list` |
| Details on the right | 348 | 320 | `--details` |
| Assistant, closed | 72 | | `--chat-h` |

A screen reads these variables and never writes the sizes. A page in the place of the map goes through `openPage()` and
`pageHead()` (`src/ui/page.ts`). Under 820px the details lie over the view.

## 5. Provenance (the crown jewel)
A value is shown only when it can be sourced.

| Register | Class | Left border | Glyph | Value |
|---|---|---|---|---|
| Confirmed | `.prov.confirmed` | 3px solid ink | `✓` | mono |
| To confirm | `.prov.pending` | 3px double accent | `?` | mono; read, not yet a rule |
| Typed by a person | `.prov.typed` | 7px double ink | `✎` | mono; « Saisie par une personne » |
| Not determined | `.prov.undetermined` | 3px dashed faint | `—` | italic, muted, no number |
| Assumption | `.prov.assumption` | 3px dotted accent | `≈` | mono; an input the person owns. **Reserved:** no screen shows one today |

**Not retrieved** (`.missing`): 3px dashed marginal on `--marginal-tint`; says what, which service, where to check. A real
absence is plain muted text. In a row: `non récupéré`, never `—`.

**Rule:** capacity and feasibility read only confirmed rules. Every PLU output carries *« Aide à la décision, pas un avis
juridique. Vérifiez chaque règle dans le document officiel. »* On screen it is under the assistant (`.chat-foot`), always.

## 6. Components

| Component | Markup | Use | Avoid |
|---|---|---|---|
| Button | `button.btn` (or `a.btn`) | an action in a panel | a choice among several |
| Primary | `.btn.primary` | the next step, one per section | erasing |
| Tool | `.tb` | bar and line of actions | inside panel text |
| Workshop tool | `.vw-tool` in `.vw-row`, in the action line `.vw-bar` (30 px); in `.vw-tools` over the realistic view only (36 px) | drawing tools | elsewhere |
| Assistant answer | `.chat-q`, `.chat-a` (`.chat-main` + `.chat-aside`), `.chat-rule`, `.chat-by` (`src/ui/chatAnswer.ts`) | the assistant only: official extracts first, the model's words after | a text written by Polis |
| Assistant question | `.chat-ask` with `.actions` | what a person must allow before it happens | plain information |
| History row | `.ch-row`: `.chat-pick` + `.ch-act` (`src/ui/chatHistory.ts`) | conversations kept on this computer | the left list (`.it`) |
| Segmented group | `.seg-group > button.on` | 2 to 4 exclusive views | long words |
| Chip | `button.chip` | a filter or a jump | an action |
| Field | `.field > label[for] + .inp`; `aria-invalid` + `.field-error` | any entry; unit in the label | placeholder as label |
| List field | `select.inp` | more than four choices | two choices |
| Checkbox | `label > input` | yes or no | a risky immediate action |
| Slider | `input[type=range]`, value beside | live continuous value | an exact figure |
| List row | `button.it` (name, `small`, `.n`), `aria-current` | pick an object in the list | an action |
| Fold | `details.rule`, state in `.rstatus` | evidence under an answer | hiding what is asked |
| Data row | `.kv`; `.kv.long` over 30 characters | name and value | several columns |
| Source | `.srcline` | where grouped data comes from | a warning |
| Alert | `.vw-alert` | wrong, and the person can act | a silent service (`.missing`) |
| Window | `.modal`, with a visible « Fermer » | a setting or blocking question | showing data |
| Update card | `.up-card` (`src/ui/update.ts`), bottom right above the assistant | a new version of the installed app: offer, progress, restart, failure | anything else; a question that must stop the work (`.modal`) |
| Page head | `pageHead()` | every page over the map | panels |
| Search | `.bar .search` | the one address search | filtering a list |
| Map legend | `details.ml-item` + `ul.ml-rows` | a layer, its classes and source | a choice with no colour |
| Slide to confirm | `deliberate(button, what, act)` | what cannot be taken back, by finger or at the table | what one click undoes |

| State | Look |
|---|---|
| hover | `--raised` in the frame, `--surface-2` in panels |
| selected | `--accent-tint` and `--accent` border (segmented and basemap: filled), with `aria-pressed` or `aria-current` |
| focus | 2px `--accent`, offset 2; inside over a map or 3D view; 3px ink around a filled button |
| disabled | dimmed (.5 to .55), `not-allowed`; say why when not obvious. `.inp` has no disabled look yet |
| busy | disabled, and the label says what is happening (« Récupération… ») |

**The Polis icon** is a P that is a building with its courtyard, drawn in 3D. In colour on its dark square; `polis-noir` or `polis-blanc` in
one ink, never the colours without their square. Drawn by `design/icons/icon.mjs`, every version in `design/icons/polis.html`. At 24 pixels and below, use `-small`.

**Icons:** line drawings on a 24 grid, `fill: none`, stroke 1.7 (1.6 in the workshop's tools), `currentColor`. No emoji. An icon alone has `aria-label` and `title`.

## 7. Adding a component
1. Look in the catalogue: reuse before adding.
2. Real elements (`button`, `label`, `select`, `summary`), built with `el()` (`src/ui/dom.ts`).
3. Colours, radii and fonts from tokens; sizes from the scale of §2; `gap` from §3.
4. Every state of §6, both themes. Over a drawing, mind `.paper`.
5. By finger: 44px and 8px apart, nothing by hover only ([`pages/touch.md`](./pages/touch.md)). Cannot be undone: `deliberate()`.
6. At the table only text grows (`src/styles/table.css`: `font-size` declarations only).
7. A shared component goes in `app.css` or `shell.css`; a feature's own sheet sits beside its code.
8. Add it to the table of §6 and to the catalogue, then `npx vitest run src/styles src/ui`.

## 8. Accessibility
Text 4.5:1, outlines and marks 3:1, both themes. Never colour alone. Tab follows the visual order; focus survives a redraw.
After a rule is confirmed, focus goes to the next rule, never to its Confirm button.

## 9. Anti-patterns
A wall of PLU fields; a number without provenance; a guessed rule; the accent used as a verdict; gradients or shadows on data;
emoji icons; designing one theme and inverting it.
