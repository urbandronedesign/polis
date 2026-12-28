# Interface rework: plan

> **Construit le 28 décembre 2026**, sauf ce que dit la liste « Reste à faire » du §5.
>
> **Décision du 28 décembre 2026** (« i want this interface »). Elle remplace l’abandon du 27 décembre. Le tactile et le thème sombre sont déjà en place et restent.

**Decided by the user on 27 December 2026:** direction **A, « L'Établi »** (fixed panels, like Artlux) · Polis opens in **dark**, light one click away and remembered · Polis opens on the **project list**, address search at the top.
Direction B, a full-screen map with floating sheets, is dropped: the sheets hide the map and a student loses them. We keep its facts beside the parcel and its full-size view.

[`pages/workflow-ux.md`](./pages/workflow-ux.md) keeps its words, step states and trust rules; §8 lists what changes in it. Projects and files: [`data-and-assets-plan.md`](./data-and-assets-plan.md).

## 1. Shell

```
┌ Bar 44: Fichier · Affichage · Aide · address · parcel · zone ······ Liste · Détails · Table · Clair ┐
├ Rail 76 ───┬ Actions 42: tools of the step ······················ [Plan][3D][Coupe] ───────────────┤
│ Analyse    │ List 272 │ View: map, or plan 38 % + 3D 62 %, « Agrandir »  │ Details 348              │
│ Projet     │          ├ Strip 38: 5 facts then +n, or sun time ──────────┤                          │
│ Ressources │          │ Drawer 238, closed at opening                    │                          │
├────────────┴──────────┴──────────────────────────────────────────────────┴──────────────────────────┤
│ Assistant 52, then the full advisory sentence 20, on every screen                                   │
└─────────────────────────────────────────────────────────────────────────────────────────────────────┘
```

- Panels fold and resize, never move. Under 1500 px, the Volume list folds to a named tab.
- The assistant's answer and the drawer share one place; the last opened wins.
- Beside the parcel: only facts that have a place. The others stay in the strip and Details.
- One row per rule subject, one state. A condition stays attached to its value: "Retenir 15 m, dans ce cas seulement".
- **Ressources:** Projets, Bibliothèque, Sources.
- States drawn: no project, loading, missing source, règlement not read, no volume.

## 2. What moves where

| Today | Tomorrow |
|---|---|
| Search, gear, basemap over the map | Bar; basemap in Actions |
| « Couches », « Repères » over the map | List with legends; strip |
| Long dossier; climate charts, « Agrandir » | List + Details; drawer Climat |
| « Projets » dialog | First screen; rows, versions, trash unchanged |
| Cartes dialog | Planches: Analyse / Projet |
| Workshop over the app, its header, 13 sections | Step Volume: Actions, list of objects, Details |
| Section strip, time bar | Drawer Coupe; strip |

**Actions that must keep a place**

| Action | Place |
|---|---|
| Récupérer via le GPU, Ouvrir le doc, Chercher ce passage, Saisir une règle | Règles, Actions |
| Contrôler la preuve, Corriger, Annuler ce choix | Details, under the rule |
| Méthodes, Vérifier les outils (MCP) | Aide |
| PDF, Markdown, DXF, `.polis` | Fichier |
| Passé, Quartier, Transports, Revoir / Enlever les bâtiments | List, under their layer |
| Compter les arbres | Details, Arbres |
| Scan: scale, crop | Details of the scan |
| Vue réaliste, Vue face à la coupe | List, Étudier; drawer Coupe |
| Terminer, Annuler le tracé | On the view while drawing |
| Changer de modèle, Effacer la conversation, class sharing | Assistant; Réglages |
| New operations (`commands.ts`), handles, data themes | « Modifier » in Details; on the object; list, one theme at a time |

## 3. Colours

Same token names, plus `--raised` (hover) and `--field` (inputs).

| Token | Dark | Light |
|---|---|---|
| `--paper` `--surface` `--surface-2` | `#111110` `#1b1b19` `#252522` | `#e4e2dc` `#f6f5f2` `#ebe9e4` |
| `--raised` `--field` `--sunken` | `#32312d` `#0f0f0e` `#0a0a09` | `#dedbd3` `#ffffff` `#d3d0c8` |
| `--ink` `--muted` `--faint` | `#ebe9e2` `#a9a69a` `#7d7a6e` | `#1c1b16` `#57534a` `#7f796b` |
| `--hairline` `--hairline-2` | `#302f2b` `#4a4841` | `#d2cfc6` `#b5b0a3` |
| `--accent` `--accent-ink` | `#8db2d8` `#b7d0e8` | `#2f5170` `#274462` |
| `--accent-tint` `--accent-btn-ink` | `#21303f` `#10161c` | `#dbe4ee` `#fcfbf8` |
| `--go` `--marginal` `--nogo` | `#82ac86` `#cda059` `#d88a72` | `#3f6b44` `#8a5d17` `#9a4029` |
| their tints | `#1f2a20` `#2e2717` `#331f18` | `#e2ebdf` `#f2e8d2` `#f3e0d9` |

| Contrast (computed) | Dark | Light |
|---|---|---|
| ink / muted on surface ("?", « non déterminé » included) | 14.2 / 7.1 | 15.8 / 7.0 |
| muted on surface-2 | 6.3 | 6.3 |
| accent ink on tint, filled button | 8.5, 8.2 | 7.8, 8.0 |
| go, marginal, nogo on their tint | 5.8, 6.2, 5.8 | 5.1, 4.7, 5.2 |

`--faint` is for lines, never text.

**Dark map.** The IGN plan is inverted in grey: saturation −1, brightness min .82, max .10. Photo: saturation −.15, brightness max .72. Parcel `#b7d0e8`, casing `#111110`; map ink `#ebe9e2`; prescriptions `#ff6b8f`.
**Trees in dark**, app order: `#9cc94f #e0ae45 #b79cff #d98bb0 #ff7d9f #5fa8f0 #8f7bff #3cc4d4 #c2baa4`, unknown hollow. On parcels 4.2 to 7.1; on public buildings 2.8 to 4.7. Their code (« Pla.his ») stays beside the dot.
**Plan, section, 3D, sheets: matt paper.** Light tokens in both themes, dimmed to 82 % in dark (white becomes `#d1d1d1`, ink 11.3:1). The step between paper and panels falls from 17 to 11: no glare, no second drawing palette. **Print and export are always on white.**

**Type:** IBM Plex Sans and Mono, shipped (open licence). 13 px lists, 14 quotes, 11 minimum. **Shape:** radius 4 to 6.

## 4. Keyboard and table

`Ctrl+K` address, `Alt+1–5` steps, `Alt+T` drawer, `F6` next zone, `Échap` undoes one thing. A toolbar is one Tab stop; arrows move inside. Filled buttons get a 3 px ink ring outside.

**Table**, a button and not a guess:
- The view fills the screen; first picture is the plan, or the 3D almost from above.
- Near edge: steps, Plan, 3D, Coupe, date and hour, tools, 72 px or more. Opposite edge: turn, panel, Coupe, Annuler, ± étage, Calque, theme.
- Panel at the reader's right corner, within 45 cm, tabs along the edge; « Panneau ici » sends it across, turned.
- « Retenir ici »: that side gets the slow slide, the other a copy to read. **Leaving the table layout never removes the slide.**
- **Light reads better face to face** under classroom lamps: a dark glossy screen reflects them. A « Clair » button sits on both edges; opening stays dark.

## 5. Build order

Every slice: checked in **dark, then light**, at 1366, 1600 and 1920; 44 px by touch; slow slide still asked; tests pass. Plain TypeScript and CSS.

| | Slice | Done when |
|---|---|---|
| 0 | Commit today's work | Clean tree |
| 1 | Tokens, fonts, focus, both themes | §6 |
| 2 | Shell with chat, opening on Projets | §7 |
| 3 | Site | Only notes, scale and credits over the map |
| 4 | Règles | Test: no value without quote, article, `#page` link; Paris and Nantes |
| 5a | Volume moved into the shell | Same behaviour, new place |
| 5b | List, Details, drawer | Every action of §2 found |
| 5c | Garder / Surélever / Démolir, variants A B C | Opens on the existing building, kept |
| 6 | Operations, themes, models | One theme, one legend |
| 7 | Planches; Brief in five parts | A1 with cartouche, 1:200 and 1:500; teacher's one-page review |
| 8 | Projets and Bibliothèque in full | Thumbnails, filters, duplicate |
| 9 | Table layout, Calque (tracing layer) | Tried by two people at the table |

**Reste à faire (28 December 2026):** Garder / Surélever / Démolir (5c); A1 sheets at 1:200 and 1:500 and the teacher's one-page review (7); pages Bibliothèque and Sources, filters and duplicate in Projets (8); Calque, and the trial by two people at the real table (9). The drawings of the project are still in Volume → Dessins; Planches only leads there.

Brief order: enjeux from Site, intention, usagers, surfaces, constraints with their "?". Drawings always show north, scale, both neighbours and the street; width is measured from the parcel limit, the setback apart. Date shortcuts: solstices, equinoxes, today.

## 6. Slice 1: tokens, fonts, focus

| File | Change |
|---|---|
| `src/styles/tokens.css` | Values of §3. Selectors become `:root, :root[data-theme='dark']` and `:root[data-theme='light'], .paper`. `.paper` also sets `color: var(--ink)`. **Delete** the `prefers-color-scheme` block. Add `--mat: brightness(.82)` in dark, `none` in light, `@font-face`, fonts first in `--font-ui` and `--font-mono`, radii 5 / 6 / 4 |
| `src/styles/fonts/` (new) | Five woff2 files and their licence, from the prototype |
| `public/theme.js` (new) | Reads `polis.theme`, sets `data-theme` before first paint. A file, because the CSP in `server/serve.ts` refuses inline scripts |
| `index.html` | `data-theme="dark"`; load `theme.js` first |
| `src/ui/theme.ts` (new) | `theme()`, `setTheme()`, event `polis:theme`; temporary « Clair / Sombre » button in the rail |
| `app.css` 6–8, 475; `climate.css` 4; `simulation.css` 50 | **Delete** the `prefers-color-scheme` rules; dark becomes the default |
| `app.css` 310–312 | Ring as in §4 on `.btn.primary, .chip.on, .dl-knob` |
| `src/map/map.ts` | `QUIET`, `LIVELY` and `parcel-*` colours by theme; repaint on `polis:theme` |
| `context/classes.ts`, `map-layers/plu.ts`, `tree-style.ts` | Screen colours by theme. Printed sheets keep today's constants |
| `volume/scene3d.ts` `colour()` | Reads from a `.paper` element, not the root |
| `volume/workshop.ts` | `.paper` on `.vw-plan`, `.vw-scene`, `.vw-strip`; `filter: var(--mat)` on their `svg` and `canvas` only, never on labels |

**Checks:** a test computes every pair of §3 from `tokens.css` (≥ 4.5) and fails on `prefers-color-scheme`; switch theme with a parcel and the workshop open, nothing reloads; plan dimensions are dark on light (today in dark they are white on white); PDF, SVG and PNG identical in both themes; no web request for fonts.

## 7. Slice 2: shell with chat

| File | Change |
|---|---|
| `src/ui/shell.ts`, `src/styles/shell.css` (new) | Grid areas `bar rail actions list view strip drawer details`; `setStep()`, `slot(name)`, `fold(name)`; folds kept in `polis.shell` |
| `index.html` | `#app` holds those areas. `#search` and `#gear` move to the bar, `.baselayer` to Actions. `#map` and `#dock` keep their ids, so `main.ts` and `render.ts` still work |
| `src/main.ts` | Rail through `setStep()`; second line gives the step's state. After start: show Projets, with « Reprendre » for `readPlace()`, instead of reopening it |
| `src/library/screens.ts` | `fill()` renders in the view as well as in the dialog; « À qui est ce projet ? » stays a dialog. Search on top. With no library: search and « Ouvrir un fichier .polis… » |
| `src/ui/chat.ts`, `chat-dock.css` | `CLOSED` and `--chat-h` 52 → 72; `.chat-legal` leaves `.chat-head` for its own last row, always shown. Open panel spans the view column only. Attached files: chips with state |
| `src/ui/notice.ts` (new) | Replaces the `alert()` calls of `main.ts` (11) and `workshop.ts` (3), using `.pj-toast` |

**Deleted:** `.chat-open` rules (`app.css` 327–328, 359–362); the older column `.chat` layout (`app.css` 318–326) once its text styles move to `chat-dock.css`; `.gear`; absolute positions of `.search` and `.baselayer`; the 1100 px rule that rewrites the advisory sentence. `.rail-chat` **stays**: « Projets » uses it. `.vw` stays an overlay inside the view until slice 5a.

**Checks:** first screen is Projets, dark, with and without a library, and at 0 projects; address → Site in one action; `.polis` opens; the advisory sentence is whole at 1366 on the six screens and in the workshop; open the chat at 1366 × 768, the parcel stays visible; map and 3D resize once per fold; keyboard alone goes from search to a rule; `desktop-smoke` passes.

## 8. Changes in `workflow-ux.md`

Left list instead of theme strip and tasks; tools in Actions; section in the drawer; projects first; its §9 order is replaced by §5 here; "Tokens do not change" is removed.

## 9. Risks

- **Several agents edit `workshop.ts`.** Commit first; in 5a move code only.
- **Dark map:** IGN labels are inverted, not redrawn. Check Nantes and dense centres.
- **Layer colours** other than trees and PLU still need their dark values, screen by screen.
- **1366 × 768** is tight: folding must be one click.
- **Habit:** try slice 3 with two students before slice 4.
