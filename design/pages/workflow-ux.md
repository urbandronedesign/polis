# The path through Polis: page rules

Status: second version, 27 December 2026. Reviewed by an architect-designer ("build with changes"), changes included. The interface itself was built on 28 December 2026 from [`ui-rework-plan.md`](../ui-rework-plan.md), which wins where the two differ.
Overrides [`MASTER.md`](../MASTER.md) and [`workshop.md`](./workshop.md) slice by slice, as each is built (§9). Tokens do not change.
How data look (trees, roofs, simulations) is in [`data-representation.md`](./data-representation.md): this page only says where they go.
Based on a walk through the real app: 93 rue Sedaine, Paris 11e, and 12 rue des Tables Claudiennes, Lyon 1er, at 1600, 1366 and 1100 px.

## 1. Principles

1. **The parcel is always visible and always named.** By its address first, its cadastral number second.
2. **The site as it is, then the project.** Nothing is demolished or drawn until the student does it.
3. **The views belong to the student.** A theme or a task changes the panel and the tools. It may open a view; it never closes one.
4. **One of each.** One section line, one plan camera, one 3D camera, one date and hour, one legend, one place to print.
5. **On the map, not over it.** Data is drawn on the map. Controls go in strips around it.
6. **Each step says what is missing, in words.** Never a score, a percentage, a progress bar or "6 sur 8".
7. **A value keeps its scope and its source.** An unconfirmed value looks unconfirmed everywhere, and nothing is calculated from it.
8. **Nothing is locked.** The order is advice.

## 2. Structure

```
┌ Parcel bar 48: address · BL 0012 · 184 m² · zone UG ··················· Fichier · Réglages ┐
├ Rail 72 ─┬ Main view ────────────────────────────────────────────────┬ Panel 340 ─────────┤
│ Analyse  │ [Plan][3D][Coupe]  themes (Site only)                      │ question           │
│  Site    │ ┌ plan ───────────────┬ 3D ── ▶ 20 mars ──●── 12:00 ⋯ ┐    │ answer, figures    │
│  Règles  │ │                     │                               │    │ source, year, link │
│  Planches│ ├ coupe A-A' ─────────┴───────────────────────────────┤    │                    │
│ Projet   │ └─────────────────────────────────────────────────────┘    │────────────────────│
│  Brief   │ one line: key facts, hint of the tool, or legend of a map  │ next step          │
│  Volume  │                                                            │ legal line         │
├──────────┴────────────────────────────────────────────────────────────┴────────────────────┤
│ Assistant 44: model and where it runs · question ······························· Envoyer   │
└────────────────────────────────────────────────────────────────────────────────────────────┘
```

The frame is the same on every step. "Fermer l'atelier" goes away: the rail is how one leaves.
"Planches" stands where "Cartes" stood, to keep the user's order. It also holds the drawings of the project.

### State of each step (second line in the rail, full sentence in `title` and `aria-label`)

| Step | Words | Mark under the words |
|---|---|---|
| Site | `chargement`, `2 manques`, `reçu` | dashed `--marginal` when something was not retrieved |
| Règles | `pas lu`, `8 à lire`, `3 confirmées`, `à revoir`, `RNU` | double `--accent` to read, solid `--ink` confirmed |
| Planches | `au choix`, `2 faites` | none, then solid |
| Brief | `à écrire`, `commencé` | none, then solid |
| Volume | `site seul`, `1 volume` | none, then solid |

No step is ever "terminé". `2 manques` counts services that did not answer, not the student's work.

## 3. The views: one component, every step

- **Plan, 3D, Coupe are three toggles** (`aria-pressed`) at the top left of the main view, always in the same place. At least one stays open.
- **Two memories:** one for Analyse, one for Projet. Analyse starts with the plan alone, Projet with plan and 3D. Changing step, theme or task keeps them.
- **What opens a view by itself:** the theme *Relief* and the task *Couper* open the section if it was closed. If the student closes it, it stays closed until they ask again.
- **Shared by all steps:** the section line A-A', the plan camera, the 3D camera, the date and hour.
- **Date and hour** are in the 3D header: play, date, slider with sunrise and sunset, hour. They drive the plan, the 3D and the section. Speed, day or year, and the look of the 3D (Étude, Maquette, Google) are behind "⋯". The full bar needs 520 px; below that, play, date, slider and hour only.
- **Splitters** between plan and 3D, above the section, and beside the panel. One position for all tasks. Drag; arrows 24 px; Home, End; double click for the first size.
- **Enlarge** a view with its button; `Échap` returns. **"Revenir à ma parcelle"** in each header.
- **Under 1280 px wide or 700 px high:** one upper view. *Plan* and *3D* become a switch, *Coupe* stays a toggle below it.
- **Smallest sizes:** plan and 3D 280 px wide, section 180 px high, panel 300 to 520 px.

### Assistant
One full-width row under everything, on every step: model and where it runs, question, Envoyer. No entry in the rail. Settings open from this row. `Ctrl+J` goes to the field, `Échap` closes the answer and focus returns to the field.

**Open point, to be decided.** This page asks for 44 px, and an answer that opens upward *over* the views, 40 % of the height at most, so the map and the 3D do not resize. The bar now written is 52 px and *pushes* the views up, up to 70 %, because its own brief says it must never cover a control, the section or a sheet. In both cases a full-height screen ends at `--chat-h`.

## 4. Screens

### First opening
Panel: "Quel site étudiez-vous ?", the last five parcels by address, "Ouvrir un fichier .polis…", the order in two lines.
The map opens at city scale, where no parcel can be clicked: the text says to zoom, and a click below zoom 16 zooms in instead of choosing.

### Site
- **Theme strip**, only here: Essentiel · Relief · Accès · Climat · Nature · Bâti · Règles · Risques · Histoire. One at a time. Under 800 px of view it becomes a list field. A theme with missing data carries the dashed mark.
- **A theme does three things together:** draws its layers, fills the key-fact line, opens its section in the panel.
- **The legend is the tick list.** It is on the map, once: tick, symbol, name. The panel does not repeat it. "Toutes les couches…" is its last line. Clicking the *name* of a class (a species, a roof slope) keeps those marked and dims the rest; the *tick* shows or hides the layer.
- **Key facts:** one line, 30 px, never wrapped, five at most. Missing ones share one cell.
- **The parcel** has a 3.5 px `--accent` line on an 8 px paper halo, above every other layer, its label outside on a leader line. It opens at least 80 px across. Wide prescriptions are not outlined: at rue Sedaine the block outline is mistaken for the parcel.
- **À retenir:** each line opens its theme. Under it: source, year, link. A calculated line says "Calcul".
- **Mes observations:** three "enjeux" (one line each) and notes pinned on the plan, numbered. They are the student's words: Polis never fills them in. They go to the brief and to the planches, and are saved in the `.polis` file. Since they sit under "À retenir", a link below the address says how many there are and leads to them.
- **Relief** opens plan and section: contours every 0.5 m (1 m, 5 m when steeper), main ones thicker with their height, spot levels at the corners and in the streets, slope arrow.
- **Nature:** species as in `data-representation.md` §1. An unpublished species is "non renseignée", never guessed.
- **Bâti:** place for "Lire un toit": the pointed building's shape, slope, ridge and gutter, or "toit non mesuré, dessiné plat".
- **Risques** also show what the PLU says. In Lyon the panel says "Risques : non récupérés" while the prescriptions list "Risque naturel" and "Risque d'inondation par ruissellement".

### Règles
- Before the règlement is read, a subject is **"pas encore lu"**. "Non déterminé" is kept for what was read and not found.
- One main action first: "Lire le règlement officiel". Web address, pasting and local AI are folded under "Autrement".
- **A value read on a plan** is written `? 31 m, à vérifier au plan` everywhere: map, key facts, panel, planches, assistant. Same for the street line (`? 20 m`).
- **Nothing is calculated from an unconfirmed value.** The open-space figure of 39 m² goes away until its inputs are confirmed; then it takes the *assumption* look (≈).
- **Every quote ends with a link** to the PDF at its page: "art. UG.3.1.2, p. 64 du règlement (PDF)".
- **One verb: "Confirmer".** Never "Retenir", "Valider" or "Garder".
- **Sector or special case** (built): the button works only after the tick "Cet extrait vise un secteur ou un cas particulier. J'ai vérifié que ma parcelle y est." The value is then marked "cas particulier, déclaré applicable par vous" wherever it appears, and never passes to another parcel.
- **Other confirmed values** (built) come back *à confirmer* on the next parcel of the zone.
- Plan prescriptions that give a figure (Lyon: "Hauteur Max-16", 28 % of the parcel, "Hauteur Max-7", 54 %) come first, with their share.

### Planches: the only place to print or export
A list of sheets with a tick each: analyse du site (enjeux, notes, à retenir) · maps, as many as wanted among the 29 · plan masse · section(s) · 3D view · **sources et règles confirmées**.
- The chosen sheet fills the main view, at scale. The panel holds paper, scale, shadows; DXF, SVG and text are folded under "Pour un autre logiciel".
- **The last sheet cannot be left out.** Confirmed rules with quote, article and page; special cases marked; "à vérifier au plan" apart; "non déterminé"; sources with year and link; what was not retrieved; the legal line.
- "Mettre cette coupe en planche", in the workshop, adds the sheet and opens this step.
- Imprimer, SVG and DXF leave the workshop, the maps dialog and the parcel bar.

### Brief
Order: the student's enjeux and notes, intention, main use, area wanted, what is expected of climate and ground, then what the site says. "Prix du terrain, budget, calendrier" are folded, marked *facultatif*. No default use and no default area: today "Logement (vente)" and 54 m² are filled in.

### Volume: four tasks

| Task | Panel | Under the views |
|---|---|---|
| **Site** | Existing building kept or removed, neighbours to remove, trees and their species, transport | – |
| **Dessiner** | Start (draw, rectangle, import), then sizes, floors, walls, import, setback exercise | Hint of the tool, "Mesure exacte" |
| **Couper** | Direction, side, what is written on the section | – |
| **Soleil et climat** | One map at a time, before / after / difference, figures, neighbours | Legend with units |

- **Opens on Site**, on the existing building, with no volume. Then on the last task used.
- **Drawing where a building stands** asks once: "L'enlever, poser le volume" or "Le garder, dessiner à la main". Removed buildings stay dashed on every drawing.
- **Tools** are a 78 px column at the left, icon, name and key, only in Dessiner. Nothing covers the 3D.
- **Leaving a task ends its mode.** Today "remove a building" stays armed while the bar shows Pousser-tirer.
- **Soleil et climat** holds all simulations: sun hours, visible sky, radiation, felt temperature. The coloured cells are on the ground **in plan and in 3D**, same colours, same limits. *Avant* is the site as it is, *Après* with the volume. The neighbours have their own line in the table, then their façades. Charts, weather, assumptions and errors stay in the panel. Wind stays a rose, in Site, Climat: no arrows in streets.

## 5. Drawing rules

| Subject | Rule | Found |
|---|---|---|
| Direction of the first section | Perpendicular to the street that touches the parcel, through its middle. Choices: *En travers de la rue*, *Le long de la rue*, *Libre* | `workshop.ts` aims at the first point of the first PLU colour line. At rue Sedaine that is 29° off. Without such a line, `firstCut` gives north-south |
| Street width | When the line is more than 5° off the perpendicular, the figure says "mesuré en biais" and the header gives the true width | Rue Sedaine, existing state: 13.7 m on the oblique line, 11.9 m across |
| Slope arrow | Fitted on the measured ground at the parcel's corners, with its value. No ground, or under 1 %: no arrow, and words | Here 3.3 %, down to the street |
| Exaggeration ×2, ×5 | Only for "Terrain seul", without buildings, written on the drawing | Buildings are stretched too |
| Framing | A, A', the highest roof and the lowest ground are always inside. Opening the section frames both ends in plan | A and A' cropped in the first prototype |
| North and scale | On every plan. Scale bar on every section | |
| Section line | Thick ends, thin between, arrows and letters outside. Lengths of the volume hide while cutting | Line runs over the figures |
| Roofs still loading | "Toits : chargement…" on the section and the 3D until measured roofs are in | Neighbours show flat for some seconds, with other heights (50.0 instead of 56.0 m), and nothing says so |

## 6. Components and states

| Component | Rule |
|---|---|
| Parcel bar | 48 px, `--surface`, bottom `--hairline`. The address field is the search. "volume non vérifié au PLU" follows the number once a volume exists |
| Rail | 72 px. Icon 19 px, name 12 px, state 10.5 px |
| View toggles | `role="group"`, 28 px, open = `--accent` with `--accent-btn-ink` |
| Theme buttons | 30 px, 13 px, sentence case. Selected: `--accent-tint` and `--accent` border |
| Task tabs | `role="tablist"`, 3 px `--accent` line under the open one, arrow keys |
| View header | 36 px. Icon buttons 28 px with a name |
| Splitter | 7 px, `role="separator"`, `aria-valuenow` |
| Fold | `details` as in MASTER |
| Map inks | Fixed, like paper, in both themes |

Uppercase mono chips stay for data labels only, not for navigation.

| State | Looks like | Says |
|---|---|---|
| Loading | Muted italic, the place is kept | "Chargement…", after 8 s "Le service met du temps à répondre" |
| Not retrieved | `.missing` | What, which service, where to check, "Réessayer" beside it |
| Not covered | 1 px `--hairline-2`, `--surface-2` | "Non couvert. L'INSEE ne publie pas…" |
| Nothing here | Plain text | "Rien ici. La source a répondu." |
| Not read yet | Plain text | "Pas encore lu" |
| Read, not found | `.prov.undetermined` | "— Non déterminé" |
| Read on a plan | `.prov.pending` | "? 31 m, à vérifier au plan" |
| To confirm | `.prov.pending` | "? À confirmer" |
| Confirmed special case | `.prov.confirmed` and its words | "✓ Confirmé par vous · cas particulier, déclaré applicable par vous" |

Messages appear where the action was, not in a browser `alert()` (24 calls: 19 in `main.ts`, 3 in `workshop.ts`, 2 in `settings.ts`).
Two sources that disagree are reconciled or both named. Site says "40 m, pente de 8 %" and the workshop "38,2 à 38,9 m" for the same parcel.

## 7. Keyboard and focus

- Order: bar, rail, main view, splitter, panel, assistant. "Aller au panneau" as first hidden link.
- `Ctrl+K` address, `Ctrl+J` assistant, `Ctrl+S` save, `Ctrl+O` open, `Alt+1` to `Alt+5` steps.
- `Échap`, one thing at a time: menu, answer, pinning, enlarged view, mode of the task.
- Changing step or theme from the panel moves focus to the panel; from the strip, focus stays on the strip.
- Search results become a real `listbox` with `aria-activedescendant`.
- The direction list is the keyboard way to move the section. A and A' themselves are for the mouse, for now.
- The removal of a building is announced and undone with Ctrl+Z, whatever the task.

## 8. Words

"Brief" and "Volume" stay.

| Now | Proposed |
|---|---|
| Adresse, puis choisir dans la liste (Ctrl K) | Adresse (Ctrl K) |
| 75111 BL 0012 (title) | 93 rue Sedaine, then "Paris 11e · parcelle BL 0012" |
| Retenir, retenue | Confirmer, confirmée |
| Récupérer via le GPU | Lire le règlement officiel |
| Essayer avec l'IA locale (lent) | Retiré le 27 décembre 2026 : elle pouvait proposer de faux chiffres |
| NON DÉTERMINÉ (12) — NON DEVINÉ, before reading | Pas encore lu |
| Autres mesures citées, qui ne donnent pas la règle | Autres mesures citées |
| Cartes de contexte ; Plan masse et coupe à l'échelle | Planches |
| Ortho / OSM / Passé | Photo / OpenStreetMap (in "Toutes les couches") / Ancien |
| Fermer l'atelier | removed |
| Cas d'essai de recul | Essayer un recul (exercice) |
| Règle inventée pour tester l'outil | Règle d'exercice : ce n'est pas le PLU de cette parcelle |
| Le bâtiment existant de la parcelle est enlevé d'office | Rien n'est enlevé tant que vous ne le décidez pas |
| Revoir les bâtiments enlevés (1) | Le garder / L'enlever |
| Choisir sur le plan ou la 3D | Enlever un bâtiment voisin… |
| Couper le site / Refermer le site | the toggle "Coupe" |
| Rendu du plan et de la 3D | Étude / Maquette, behind "⋯" in the 3D header |
| Vue Google (0/100) | Google, pour regarder (0 ouverture sur 100 ce mois) |
| Export DXF | Exporter en DXF (Rhino, AutoCAD) |
| Triangles, Axe vertical, Y (glTF) | folded under "Réglages du fichier" |
| BD TOPO, RGE ALTI, OSM in titles | in "Source et limites" |
| SHAB, Charge foncière | Surface habitable ; Prix du terrain (facultatif) |
| Analyser le brief | Relire le brief avec l'assistant |

## 9. Building it: eight slices

Each slice leaves the app working and can be shown to the user. "Held" is what is known on 27 December at 13:45: said by the agent (✓), or guessed from the time a file last changed (?). Check again before releasing a slice.

| | Slice | Files | Held today by | Done when |
|---|---|---|---|---|
| **1** | **PLU words and looks.** `? … à vérifier au plan`, no calculation from unconfirmed values, PDF links, "Confirmer", "pas encore lu", one main action | `src/ui/render.ts`, `src/map-layers/plu.ts`, `facts.ts`, `control.ts` (words only), `src/site/synthesis.ts`, `src/report/dossier.ts`, `src/plu/parisRules.ts`, `src/chat/tools.ts`, `tooldefs.ts`, `loop.ts` (words only), tests; then `src/skills/generated.ts` is rebuilt | Coordinator (`render`, `rules`, `dossier`) ? · dataviz and trees (`map-layers`) ? · chat ✓ (`src/chat`) · skills (`src/skills`) ? | No "31 m" or "20 m" without its "?". No "Retenir" left. 39 m² gone |
| **2** | **Frame.** Bar, rail with states, "Planches" in the rail, end of page at `--chat-h`, messages in place of `alert()` | `index.html`, `src/main.ts`, new `src/ui/frame.ts`, new `src/ui/notice.ts`, `src/styles/app.css`, `src/ui/settings.ts` | `app.css` changed at 13:43, probably by the tree or roof agent ? · `settings.ts`, `chat-dock.css` chat ✓ · `index.html`, `main.ts` free since 13:15 | Same frame on five steps. No `alert(` in `src` |
| **3** | **Site.** Parcel visible, theme strip, legend that ticks, key facts on 30 px, sources under "À retenir", relief reconciled, PLU risks | `src/map/map.ts`, `src/map-layers/control.ts`, `registry.ts`, `themes.ts`, `facts.ts`, `model.ts`, `render.ts`, `src/styles/map-layers.css`, `src/ui/render.ts`, `site.ts`, `climate.ts`, `wind.ts`, `src/site/synthesis.ts`, `wording.ts`, `src/data/topography.ts` | Dataviz, trees, roofs (`map-layers`) ? · the rest free | Controls cover under 15 % of the map at 1366 px (39 % today) |
| **4** | **Observations and brief.** Three enjeux, pinned notes, brief reordered, first opening with recent parcels | new `src/site/notes.ts`, `src/ui/site.ts`, `src/ui/brief.ts`, `src/brief/brief.ts`, `src/map/map.ts` (pins), `src/project/file.ts`, `project.ts`, `src/main.ts`, tests | Free | A note is still there after saving and opening the `.polis` file |
| **5** | **Workshop by task.** Opens on the existing building, no volume; four panels; tools at the left; modes end with the task | `src/volume/workshop.ts` cut into new `src/volume/tasks/{site,draw,cut,sun}.ts`, `model.ts`, `toolbar.ts`, `tree-panel.ts`, `src/import/section.ts`, `src/project/file.ts`, `src/styles/app.css`, tests | Trees or roofs (`workshop.ts`, `tree-panel.ts`, changed at 13:43) ? · import (`section.ts`) ? | Every action in two clicks, no scroll at 1366 × 768 when a task opens |
| **6** | **Views and drawing.** Toggles, splitters, enlarge, one upper view when small, date and hour in the 3D header; §5 | new `src/volume/views.ts`, new `src/ui/split.ts`, `src/volume/workshop.ts`, `scene3d.ts`, `plan2d.ts`, `section.ts`, `drawings.ts`, new `src/volume/slope.ts`, `src/simulation/timebar.ts` (mounted, not edited), `src/styles/app.css`, tests | Roofs and trees (`scene3d`, `plan2d`, `drawings`, changed at 13:40 to 13:43) ? · simulations ✓ (`src/simulation`, `simulation.css`) | Rue Sedaine opens at 11.9 m. Views stay through the four tasks |
| **7** | **Same views in Site, and sun.** The component of slice 6 in Site and Règles, Relief opens the section, shared line and cameras; simulations in the task and on the plan, before and after | `src/main.ts`, `src/volume/views.ts`, `src/volume/handle.ts`, `src/map/map.ts`, `src/map-layers/registry.ts`, `src/volume/tasks/sun.ts`, `plan2d.ts`, `src/volume/sunhours.ts` or `src/simulation/simulation.ts`, `layer3d.ts` | Simulations ✓ · dataviz (`registry`) ? | A line moved in Relief is the same in Couper |
| **8** | **Planches.** One list of sheets, last page of sources and rules, old print buttons removed | `src/context/view.ts`, `sheet.ts`, `output.ts`, `context.css`, new `src/ui/sheets.ts`, new `src/report/sources.ts`, `src/report/dossier.ts`, `export.ts`, `src/volume/drawings.ts`, `src/dxf/`, `src/main.ts` | `drawings.ts` as in 6 · the rest free | A PDF with a map, plan, section and the source page comes out of one button |

**Order.** 1 first: it touches the trust rule. 2 before 3, 4 and 5. Then 3 and 4, or 5, in parallel if two people work. 6 after 5, 7 after 6. 8 can start after 2, and gets the notes from 4.
**Alone, today, if wanted:** the direction of the first section (`section.ts`, one line in `workshop.ts`) is a small fix and corrects a wrong figure on the students' drawings.
**The hard part is 7.** The map is MapLibre and the workshop's plan is SVG. Slice 7 keeps both and shares the camera, the line and the hour; it does not merge them. The 3D and section load only when opened, so Site stays quick.

**How we know it works.** A student who has never seen Polis finds the parcel, the section and the print without help. To be tried with two students after slices 3 and 6.

## 10. Left out for now

Splitter positions per task · marks at the map's edge with the distance of things out of view · moving A and A' with arrow keys.

## 11. Prototype

A static page with the real tokens and real data for rue Sedaine. Plan, section, plan masse and coupe sheets, contours, sun hours before and after, and 3D pictures were produced by the app on 27 December; species come from "Les arbres" (Ville de Paris).
It does not show: a moving 3D or changing shadows (pictures of 20 March, 12:00), dragging A and A', the final look of trees and of the simulations, "Histoire", real printing. The assistant's answer is a written example.
