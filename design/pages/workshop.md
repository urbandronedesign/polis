# Workshop (Atelier volume) and realistic view: page rules

Overrides [`MASTER.md`](../MASTER.md) for `.vw` (`src/volume/`) and `.rv` (`src/realistic/`).

## Density
A drawing screen: buttons in the header and in the right panel are 32px high, 13px text (`.vw-bar .btn`, `.vw-panel .btn`).
Drawing tools stay 36px high. Everywhere else a button is 40px.

## Header (`.vw-bar`)
Order: back · title · "Volume non vérifié au PLU" · space · project actions · view mode · undo/redo.
At 1366px it holds on one line with little room left: a new action goes in the panel, not here.
Messages (`.vw-notice`) take their own line below, so the buttons never move.

## Over the 3D view
1. **Only what acts on the view goes over the view**: tool bar and its hint, hover value, map credit. Figures, legends and
   explanations go in the panel or in a strip under the views.
2. **Fixed places.** Top left: tools, then the hint. Bottom left: scale and credits. Top right: north. The centre stays free.
   Two overlays never share a corner.
3. **Solid ground.** `--surface` with a 1px `--hairline` border; no transparency and no blur, as the image behind can be any colour.
4. **The focus ring is inside the control** (offset −3px): outside, its contrast would depend on the image.
5. **Text drawn on the plan** (sizes, scale, north) is `--ink` with a 3px `--sunken` outline, readable on every colour of the sun map.
6. A map credit (IGN, Google) is never covered, even for a moment.

## Reshaping the cut in the Google view (`.rv-cut`)
Its tool bar takes the place of the drawing tools. Handles are real buttons, 32px to aim at, in fixed black and white (not tokens:
the image behind can be any colour): a disc for a point, a square « + » for a side, hidden when the side is under 64px on screen.
Lines: dashed = hidden area, dotted = part kept inside it, solid `--nogo` with a message = refused. No handle in the bottom 48px (map credit).
The ground put back is plain, never textured: it must not pass for Google's image.

## Drawn setback (`.rc-*`, `src/volume/recul-layer.ts`, on trial)
Hatched strip on the ground (`--marginal`), what stands too near on the walls (`--nogo`, hatched), one label per chosen limit. The leaning
limit shows on one side only, when its label is touched. Dashed = an exercise; solid = a PLU rule the
user confirmed, along the limits they marked (`limits.ts`, `recul-panel.ts`). Only one of the two shows at a time. No confirmed rule: the
label says « Non déterminé » and nothing is drawn. « à lire » on a label: the quote holds more than the figure.
The labels may stand in the centre of the view, against rule 2 above: each belongs to its limit. They say « essai » or the article, never « conforme ». They stand clear of the ground levels (`.tr-level`), and hide while walls are marked.
A rule that names windows only measures the walls marked with them (`bays.ts`): while marking, large, small or no windows are drawn on the
walls, so the kind never rests on colour. Near and unmarked: « À préciser », never red.
- **Section** (`recul-cut.ts`, drawn by `drawings.ts`): distances square to the limit, never along the cut. Solid line confirmed, dashed exercise; volume too near
  hatched red, or only its wall when the rule is about windows. The figure says « sur cette coupe ». The sheet carries the quote, the article and the disclaimer.
- **Labels** take the nearest place clear of levels, section handles and line, tools, credit and the limit shown (`freeSpot`). Section open: figure alone, full text when
  pressed; none for a limit that is cut away. The limit that is pressed shows through the volumes.
- **Figures of a section** (height, altitude, platform marks, TN/TF) keep their place when clear; else the nearest free one, off the
  setback lines and red walls, with a thin leader when far (`figure-places.ts`). In the 3D view no ground level lies under the help message.

## Sun-hours legend (`.vw-legend`)
A strip under both views, colours from least to most sun, each with its hours and share of the parcel. It wraps when the
assistant is open.

## Exact values (`.vw-field`)
Label · 96px field · unit (14px). Date: 152px. List: 136px. Hour: the slider takes the width left.

## Transports (`.vt-*`, `src/volume/transit*.ts`)
Ribbons lying on the ground, width proportional to vehicles an hour in one direction (0,55 m each); it never uses height, which belongs to
buildings. Rails keep their official colour; all buses of a street make one `--muted` ribbon with their total. A part hidden by a building shows
through, lighter. Masts are all 42 m high and only carry names. Not counted or not running: a thin ribbon and words, never a guessed width.
Names are placed one by one and left out when there is no room; the lists in the panel hold every value. The key is a strip under the views.

## Gizmo (`.gz-*`, `src/volume/gizmo.ts`)
Lines drawn in SVG over the view, with real buttons on their ends: the same in the workshop and in the Google view. Behaviour in `ops.ts` and
`gesture.ts`, commands in `commands.ts`: none of them knows what the tool bar looks like.
- **Fixed colours, white halo** (the image behind can be any colour): red and green for the two flat axes, blue for up and for turning, ink for the
  centre, amber while held. Colour is never alone: arrow = move, square = stretch, ball = height, arc = turn, ring = move flat, white dot = corner.
- **Constant size on screen.** Arm 96px, 140px for fingers, 160px on a table. Target 30px, 48px for fingers, 56px on a table.
- **Only the handles that can be used**: none for an axis seen end on, a plane seen from the side, or one that would lie on another (the most used stays).
  The upright arm shortens to stay below the tool bar.
- **Words beside the hand** (`.gz-tip`): exact value, what was caught (amber bar), then what it does to the limit of the parcel. A fact, never « conforme ».
  Above a finger, beside a mouse. « Dépasse » is decided by the area outside every part of the parcel (other people's land inside it is outside),
  with the function and the threshold of the panel's alert: the two cannot disagree. « Limite » alone means the whole wall is on it, to the centimetre;
  otherwise « aligné : … » or « un angle du mur sur : … ». A quarter turn says « perpendiculaire à … ».
- **A typed number is read whole or refused**, and belongs to what is picked now. A drawing that could not be opened again is refused, in words.
- **Everything by finger.** What a key does has a visible twin: Alt « Copier », Maj « Proportions gardées », Ctrl « Accrochage : Non », double click
  « Pivot : Déplacer » (all in the gizmo's menu); Maj + click « Plusieurs » (3D, plan and list); right button « Tourner la vue » (`.vw-turn`, bottom
  right, fingers only, keeps the drawing begun); Entrée and Échap `.vw-ends`; the keyboard: `.pad`, beside any number field that is touched.
- `touch-action: none` on a handle must win over `touch.css`, or Windows takes the finger back after a few pixels.
- **On Google's image** only our own data is caught or measured: parcel, volumes, IGN's buildings.

## Paris filets on the plan (`.p-filet`)
The kind of line is the rule (UG.3.2.4, p. 73-74), so each has the proportions of the City's own « plan détaillé » (`src/volume/filets.ts`, no DOM,
for the map and the boards too), in the map's `#a8003c`, 5px wide, name always written. A gap under 1.6px, or a line too short for three repeats, is drawn
as a thin 2px line: half a pattern reads as another kind, and a full solid line is « continu ». Unknown code: a hollow line and « ? ».
(The map draws them all solid, see [`data-representation.md`](data-representation.md) §5.)

## The section line in the 3D view (`.vc-*`, `src/volume/cut-handles.ts`)
One line, held from three places: the plan, the 3D view, the two fields of the panel. The geometry and its limits are in `section.ts`, for all three.
- **Four buttons of 44px** on the ground, in `--nogo`: slide (arrow turned the way the line moves), turn, A and A'. Slide and turn stand off the middle of the line, where the volume has its gizmo.
- **Caught** within 2.5° of a side of the parcel, or square to one; Alt frees it. The value is said at the top of the view while held.
- **Keys** on each button; Escape puts the line back where the gesture began. « Coupe précédente » goes back one gesture: the line is no part of the drawing, so Ctrl+Z leaves it.
- Refused: under 5 m, or off the loaded site. Hidden while two variants are compared.

## Streets in the section
A distance and what it is measured between (« entre façade et limite », « entre façades »); a garden may be part of it, so it is never called the width of
the street. None when another street, named or not, lies between. At more than 5° from square: « le long de la coupe ». Never from the project. « Retrait » (or « Débord ») is the
project's own distance to that limit. Limit not met: no distance.

## Proposals and sloped roofs
**Proposals** (`src/studies/`, 31 December 2026; they replace variants A and B). `shelf.ts` holds « Volume » and up to 12 proposals; the model shows one of them, and
`model.load` starts a new « Annuler ». `kept.ts` works out what must be in each place of the browser, for the browser and for the saved project alike. `list.ts` is the page « Propositions ».
The name of the one shown is the title of the bar. Volumes, trees and ground level are its own; buildings taken away, rules and soil are the site's. Deleted: « Corbeille ».
With « Au milieu », a proposal opened at another level keeps its level, and the ground becomes « Fixe »: it was judged there.
**« Comparer »** (`compare.ts`): one 3D view cut in two halves, one camera, one date and hour; a table with the difference; the other drawing is chosen in the card. Nothing is drawn meanwhile. Sun hours
only when both were worked out for the same day; « non calculé » otherwise.
**The wall of « Études »** (`wall.ts`, `pictures.ts`, `eye.ts`): over the views of the open workshop, the day and hour bar stays under it. One switch changes all the pictures; they are drawn
again from the drawings, never stored, never from Google's view. Same frame (plan), same line, scale and level (section), same place at 1.60 m (pedestrian). That place is first chosen in a street with a clear sight,
about 28 m from the parcel; the student moves it by a press and a slide. Name, idea, critique and actions are in the panel on the right. No score and no order of merit.
**Judging** (`judge.ts`, same panel): the students' criteria with « Atout » / « Réserve » and a note, then « Retenir… » with three questions. The one kept has a badge with its word, never a colour alone. `report.ts` makes the part « Études formelles » of the document.
**Sloped roof** (`pitch.ts`, `pitch-geo.ts`; Modifier, « Toit en pente »): one or two planes over the last floor, by angle or height. `topOf` stays the eaves, `summitOf` is the ridge.
A volume put on top makes the roof flat again. Not counted in floor areas, wind and particles; the shade it receives is drawn level on the plan. No hips, valleys or overhangs.

**« Tableau »** (`table.ts`, `suns.ts`): the wall's fourth button. Lines in the order of creation, first column fixed, figures in mono and right-aligned. The line « À lire à côté » stands under the head, in muted text, so a rule
or a brief is never taken for a proposal. An old sun figure is muted and says « à recalculer »: never by colour alone. No green, no red, no tick, no sorting: any of them would read as a verdict on a rule or as a ranking.

## Trees planted by the student (not tried in a browser yet)
- « Planter » (toolbar, key A; also in the panel, for the plan alone): a tap on the ground plants, a tap on a planted tree picks it, a drag moves it, « Supprimer » removes it. One undo step each. Two fingers move the view.
- Also with « Pousser-tirer », « Déplacer » and on the plan: a tap picks a planted tree (ring in `--marginal`), opens « Arbres plantés », a drag moves it. A volume or a tree is chosen, never both. Not while several volumes are picked or limits marked.
- Told apart by shape and colour: double ring and cross on plans, blue crown and a ring on the ground in 3D, « planté par vous » in words. Codes, counts and sources of existing trees never include them.
- An empty size box means « taille supposée »: an order of size chosen by Polis, never shown as a fact.
- Each proposal has its own list (`Project.plants`). Under a volume a tree is kept, dashed on the plan, neither drawn in 3D nor counted. Outside the parcel: allowed and said.
- Nothing is said about planting duties of the PLU.
- Saved as the optional project part `plantations`, checked when read (`src/volume/plant.ts`).
