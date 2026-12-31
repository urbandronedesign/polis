# Editing vertices, edges and faces: plan

*29 December 2026. Step 1 is built as a trial (Réglages, « Essais »), and since 30 December the shape is saved with the project and read by the drawings (step 2, see « Saved files »). Steps 3 to 6 are built on 31 December (see « Step 3 as built » and the three after it), except that the switch stays until students have tried the mode. The screens are drawn in [`shape-editing/index.html`](./shape-editing/index.html) (double-click). Checked against
the code by an independent reviewer (Blender and solid geometry); their corrections are in.*

**Goal.** A student who knows Blender edits a Polis volume by its vertices, edges and faces with the gestures they already have. A student who does not
know it manages with visible buttons, a mouse or a finger. The volume keeps its floors, areas, shadows and sections.

## 1. Today, and what is in the way

A volume is an outline repeated on identical floors (`Block` in `src/volume/blocks.ts`), with an optional roof of one or two slopes.

| Already there | Not possible |
|---|---|
| Move an upright corner, push a wall, raise the top by whole floors | Lift one corner or one edge of a roof |
| Move, turn, stretch, exact typed values, snapping, one undo per gesture | Lean a wall, add an edge, cut a face, bevel |
| The same handles in the workshop and over Google's view, by mouse and finger | Pick several corners, walls or edges at once |

Two facts decide the plan:
- **The shape itself must change**, not only the tools: an outline cannot hold a lifted corner. About 45 files read that outline.
- **The line of tools is full** (`.vw-bar`). The new tools need a mode, as in Blender, not more buttons.

## 2. The experience

### Two modes, one screen
| | **Volumes** (today, unchanged) | **Forme** (new) |
|---|---|---|
| What is picked | whole volumes, a wall, an upright corner | vertices, edges or faces of the picked volume |
| Way in | Échap, Tab, « ‹ Volumes » | « Forme » in the line of tools, or Tab |
| Line of tools | today's | the tools of the mode |
| The other volumes | normal | dimmed, still caught by snapping |

Nothing opens over the model. The list, the panel, the sun and the assistant stay where they are.

- **Tab** changes mode only when the 3D view has the focus; elsewhere it still walks through the controls. Échap leaves the mode, so nobody is trapped.
- **Échap goes back one step at a time:** the gesture, then the selection, then the mode.
- **No double click to enter:** a second click on a wall already means « the whole volume » today.

### Picking
- `1` « Sommets », `2` « Arêtes », `3` « Faces », one segmented group, always visible. A picked face becomes its edges, then its vertices. The other way, only what is complete stays picked, as in Blender.
- **What will be picked is shown first**, under the pointer, before any click. The target is 14 px around the pointer, 44 px for a finger.
- Click: one. Maj + click or « Plusieurs »: add or remove. Alt + click or « Boucle »: the loop. `A`: all. `B` or « Cadre »: a box.
- **A drag turns the view, wherever it starts, except on a handle or while « Cadre » is on.** In « Volumes » a drag on a face still pulls it at once, as today. In « Forme » that would move things by
  accident, above all when zoomed in, where no empty space is left.
- What is hidden behind the volume cannot be picked by accident. « À travers » (`Alt+Z`) allows it.
- Several things under one finger: a « Suivant (1/3) » button appears beside them.
- « Même hauteur » and « Même plan » pick "all the eaves" or "this whole façade". « Cadrer » (keypad `.`) brings the selection to the middle.

**Looks.** Always a shape or a thickness, never colour alone. All have a white halo, because the picture behind can be any colour.

| | At rest | Under the pointer | Picked |
|---|---|---|---|
| Vertex | 6 px dot, ink | 12 px ring | 12 px full dot, amber |
| Edge | 1 px line | 3 px line | 4 px line, amber, with its length |
| Face | nothing | light tint | amber tint and thick outline |

### Acting: three equal ways
1. **The handles.** Today's gizmo, placed on the selection.
2. **The key, as in Blender:** `G`, move, `Z` to lock the axis, type `1,5`, Entrée. A click also ends; Échap or right click gives up.
3. **The button,** then a value in the « Mesure » box.

They share snapping, the value beside the hand, one undo step and refusals in words. The second way is new for Polis: today an operation gets its axis when it starts and cannot change
it, and digits go to « Mesure » after the gesture. This "held by key" gesture is a piece of work of its own (step 1).

- **Beside the hand:** operation, axis, value, what was caught: « Déplacer · Z · +1,50 m · égout du voisin ».
- **`X` and `Y`** follow the red and green arrows on screen (volume, limit, street or north, as chosen today); pressed twice, east and north. The tip names the axis used.
- **`Ctrl`** frees the snapping while held, as today and as in Blender when snapping is on. **`Maj`** gives precision. No copy with Alt in this mode.
- **« Dernière action »** at the top of the panel keeps the last values editable (depth, number of cuts, width) until the next one: Blender's "Adjust Last Operation", without a floating window.
- **Exact place:** the panel shows the height and position of the selection, and both can be typed.
- **A greyed tool says what it needs** (« Choisissez une face »).

### The volume stays a building
- **Floors are kept.** Every shape is closed, so each floor is the section of the shape **just above** its level (at the level itself, a terrace would be read as both floor and roof).
- **Pulling a level face up adds whole storeys,** as push-pull does today. **Lifting an edge or a vertex does not:** what is above the last floor is an attic, not counted, as with today's sloped
  roofs. When there is room for one more, the panel offers « Compter un étage de plus ». A storey whose section becomes empty disappears.
- **Floor lines are guides, not edges.** Thin, never picked, they attract a cut: « Couper en boucle » at R+2 is one click.
- **Free shape, with no question asked.** The first action that a simple volume cannot hold says so on one line: « Forme libre : les étages sont calculés par tranches. ».
- **The way back is asked for,** by « Revenir à un volume simple », offered when the shape allows it. Never automatic: a cut just made on a box is still a box, and the cut would vanish before it is used.
- **Faces stay flat.** Lifting one corner of a roof folds it along a visible line instead of twisting it. Folds made by Polis are kept apart from edges drawn by the student: they go when the
  faces are level again. On a face with four sides, « Changer le pli » takes the other diagonal.
- **Closed, always.** « Supprimer » dissolves: the neighbours close the gap. When that is impossible, it is refused, in words. A courtyard is allowed: a face may have openings inside it.
- **The setback check** uses everything between a storey's floor and its ceiling, seen from above, and the attic up to its top. A leaning wall cannot slip through.

## 3. The tools

**First** = needed for the mode to be useful. **Then** = the full set. **Place:** line of tools, or panel.

| Tool (French label) | Blender | Key | Works on | When | Place |
|---|---|---|---|---|---|
| Déplacer, Tourner, Échelle | Move, Rotate, Scale | `G`, `R`, `S` | all | First | line |
| Extruder | Extrude | `E` | faces | First | line |
| Décaler dans la face | Inset | `I` | faces | First | line |
| Couper en boucle | Loop Cut | `Ctrl+R` | edges | First | line |
| Chanfrein, one edge, one cut | Bevel | `Ctrl+B` | edges | First | line |
| Relier | Connect | `J` | 2 vertices | First | line |
| Fusionner | Merge | `M` | vertices | First | line |
| Supprimer | Dissolve | `X`, Suppr | all | First | line |
| Point sur l'arête | Subdivide edge | button | edges | First | panel |
| Même niveau | Scale Z to 0 | button | vertices, edges | First | panel |
| Glisser le long | Edge/vertex slide | `G` `G` | vertices, edges | Then | panel |
| Chanfrein, several edges and cuts | Bevel | `Ctrl+B` | edges | Then | line |
| Couteau | Knife | `K` | faces | Then | panel |
| Couper par un plan | Bisect | button | whole shape | Then | panel |
| Séparer | Separate | button | part of the shape | Then | panel |

- **« Couper en boucle » where Blender's stops.** Blender's loop only crosses faces with four sides. An L-shaped roof has six, and a roof around a courtyard has an opening. There, Polis cuts the
  whole shape by an upright or level plane and says so.
- **The line holds about ten buttons.** Under 1450 px, and by finger, Tourner and Échelle show their icon alone. Tools for picking are in the panel.

**On purpose, not in Polis:** sculpting, subdivision and curved surfaces, proportional editing, modifiers, materials, open meshes. Blender and Rhino do this better, and Polis imports their files.

### Keys that need care
- **French keyboards** type `&é"` on the 1, 2, 3 keys and `-` on the 6 key. Outside a gesture, 1, 2, 3 are read by position. During a gesture, the typed character counts, so that « −1,5 » works.
- **A loss to accept:** in « Volumes », a digit typed after a gesture corrects it. In « Forme », 1, 2, 3 change what is picked; the correction is in « Dernière action » or « Mesure ».
- **The keypad** is for figures in a gesture. Outside one it is left free: in Blender it turns the view.
- **`M`, `R` and `P`** mean move, rectangle and push-pull in « Volumes ». In « Forme », `M` merges, `R` turns and `P` does nothing, because it separates in Blender. `?` lists the keys of the mode.
- **`Ctrl+R` reloads the page** in a browser. It is taken only when the view has the focus; the button always works, and the drawing is saved at each change.

## 4. Under the hood

**Two kinds of volume.** `Block` becomes a union: the simple one of today, and the free one (vertices; flat faces as rings of vertex numbers, with openings; which edges are folds). Number, group, base,
floor height, undo and variants are common. It is a union, not an added field, because many edits copy a volume and change its outline: with an extra field the outline would move and the shape stay behind,
with no error. With a union, the compiler lists every place to deal with.

**Today's commands on a free shape**

| Works | Refused, in words, or offered through « Revenir à un volume simple » |
|---|---|
| Move, turn, stretch, Miroir, Dupliquer, Répéter, Aligner, Espacer, Coller, Grouper, delete, Scinder | Retrait en haut, Toit en pente, Cour, Décaler le contour, Étage seul, ± étage (use Extruder), pushing a wall on the plan |
| Unir and Creuser: step 7 only | |

A volume with today's sloped roof enters « Forme » with its ridge and slopes as real edges, at its first change.

**Kernel** (`src/volume/form/`, pure functions, no screen). Each operation takes a shape and returns a new one, or the reason it cannot. After each one: closed, connected, flat within 1 mm, no crossing, no
sliver. Folding is a new triangulation of the touched faces only, always from the shape as it was when the gesture began. At most 2,000 vertices in one volume. A library only for uniting and cutting free
shapes, in the last step: `manifold-3d` (Apache 2.0) is the candidate, to be tried first.

**Those who read a volume**

| Reader | Work |
|---|---|
| 3D, Google view | draw the faces |
| Shadows, sun hours | extend the exact way of today's sloped roofs (each face projected). **Not** the way of imported models, which cuts slopes into steps |
| Plan, drawings, DXF | true footprint and roof edges. The shade *received* by a sloping face stays drawn as if level: written on the drawing |
| Vertical section | the way of imported models, which is exact |
| Wind, simulations, façades | real triangles, or « simplifié » written beside the result |
| Floors, areas, setback | sections and projections, as in section 2 |
| Assistant | reads free shapes; does not change them at first |

**Saved files.** A project with a free shape, **in either variant**, is written as version 3 of `.polis` (2 was taken by imported models). An older Polis then says « mettez Polis à jour » instead of silently showing a plain box. At most 600 corners.

**Built on 30 December 2026** (`src/volume/shaped.ts`). The shape is an optional field of the volume, with the outline and storeys it was made on. Moving, turning, stretching and copying the volume carry it along;
a mirror writes it anew; every other change is refused with the reason, so a shape is never lost or squeezed without a word. « Revenir au volume simple » drops it, as one step to undo. A damaged shape in a file gives the simple volume back, and Polis says so.
Still simplified: wind and water (a straight block) and the ground (the simple outline).

## 5. Steps

Each step is finished, tested and shown before the next. S, M, L compare their sizes.

| Step | What you can do at the end | Size | By |
|---|---|---|---|
| **1. A trial of the gesture** | In the 3D workshop, behind a switch, on simple volumes, never saved: enter « Forme », pick, `G Z 1,5`, one loop cut, lift a ridge. With mouse, keys and fingers | M | Opus for the shape, builder for the screen, then UX review |
| **2. The shape** | Nothing new to see: free shapes give right floors, shadows, sections, drawings and files; the table of commands holds | L+ | Opus |
| **3. Lift and lean** | The switch goes. Déplacer, Tourner, Échelle, Même niveau, folds, « Revenir à un volume simple », typed positions | M | Opus, then builder |
| **4. Build** | All the other « First » tools, and « Dernière action » | L | Opus, then builder |
| **5. Refine** | The « Then » tools | M | Opus, then builder |
| **6. Everywhere** | Google view, table for two, guide FR/EN, list of keys | M | builder |
| **7. Open** | Unite and cut free shapes; simple Rhino and Blender models become editable (step 4e of the [current plan](./plan-2026-12-28.md)) | M | Opus |

**Step 3 as built** (31 December 2026). `forme/solid.ts`: `change` moves corners by any rule and folds what would twist; `turner`, `scaler`; `tidy` joins faces again once
their fold folds nothing; `turnFold`. `forme/start.ts`: a sloped roof opens with its ridge as an edge. Choices made on the way:
- « Tourner » and « Échelle » change the handles (rings, squares); `R` and `S` start at once, as in Blender. Turning goes by 5°, by 1° with Maj, freely with Ctrl.
- « Même niveau » is called « Mettre de niveau »: beside « Même hauteur », which picks, the two were too alike.
- A scale is never negative: a mirror is a command of « Volumes ».

**Step 4 as built** (31 December 2026). `forme/build.ts` holds the operations; each returns the new shape and what stays picked, or a reason in words. Choices made on the way:
- « Extruder », « Décaler » and « Chanfrein » have one arrow each. Their key starts the gesture at once; their button shows the arrow.
- A negative « Extruder » digs. A flat roof snaps to whole storeys, and the storeys follow it. A typed value is kept as typed.
- « Fusionner » goes to the last vertex picked. A single face cannot be removed: several touching faces become one.
- Pushed in, a face slides along its neighbours, whatever their angle. The bottom of a terrace that comes back to the top closes it. Walls that turn a corner each go by the whole distance.
- A last storey under 1.80 m, once its flat roof is pushed down, is no longer counted. « Compter un étage de plus » asks for full height over half of the plan.
- What stands on a flat roof follows it. When it no longer stands on one, Polis says so.
- « Dernière action » undoes the last step and does it again, so it stays one step to undo. It ends with any other change.
- The tools for picking are all in the panel. Under 1400 px the line shows icons only, with their names under the pointer.

**Step 5 as built** (31 December 2026). `forme/refine.ts` holds the operations, `pieceOf` (`shaped.ts`) makes a volume of a piece. Choices made on the way:
- « Glisser » follows the hand: of all the edges it could follow, the one the hand goes along. Edges stay parallel, level ones stay level. It stops 1 cm before the next vertex.
- « Chanfrein » takes several edges. Where two strips meet they are mitred; where three rounds meet, a small dome of triangles closes. « Facettes »: 1 to 8, along an arc.
- « Couteau » cuts as soon as the line goes from an edge to an edge, and goes on from there: no key to end it. A line closed on its first point is a window. It passes from face to face by their edge.
- « Couper par un plan »: across, along or level, or through three vertices picked before. It only adds edges.
- « Séparer » works along what a cut leaves picked, or around picked faces. `P`, as in Blender. A piece with whole storeys and upright walls is a simple volume again; every piece has at least one storey, so an attic cut off alone now counts. When the sum of floors changes, Polis says so.
- All five are in the panel, except « Chanfrein »: the line of tools is full.

**Step 6 as built** (31 December 2026). `realistic/form-stage.ts` gives the mode what it needs of Cesium's view: a camera that three can read, set again at each image, and a switch that holds it still. The mode itself has no second version.
- The panel takes the place of the settings of the view while the mode is on; the line of tools takes the place of the drawing tools.
- Google's buildings are never caught, and do not count as hiding a corner: nothing may be read from them. The other volumes do what they do in the workshop. So do IGN's buildings, as plain blocks and only where the picture shows a building; the ground hides nothing here.
- Going to Google's view, or back, closes the mode: it opens again with one click, on the same volume.
- **Table for two:** handles of 56 px, longer arrows, a wider catch. One pulls while the other rests a finger on the view: the camera does not move. « Demi-tour » turns Google's view too. One hand edits at a time: the shared view and the single « Annuler » stay the rule.
- **Keys:** « Raccourcis du clavier » lists them by part. `?` or « Touches du mode » opens it at « Forme ».

**Two stops to decide**
- **After step 1:** if two students, one who knows Blender and one who does not, hesitate over the mode or the picking, it is corrected before the large work of step 2.
- **After step 2:** if areas or shadows of a free shape are not right to the centimetre on the test shapes, the work stops there and today's volumes are untouched.

Fingers are part of every step. The Google view shares its tools with the workshop: « Forme » works in both since step 6.

## 6. How we know it works

- **By use.** From a simple volume, without help: a pitched roof (cut, pick the ridge, lift), the same on an L, a hipped roof, a setback terrace, a leaning façade, a cut corner. With mouse and keys, with
  the mouse only, with fingers only.
- **By geometry.** Random series of operations: the shape stays closed and flat, and undo gives back the same one. A simple volume written as a free shape must give the same area, shadow and section as today.
- **By speed.** A gesture on 2,000 vertices stays under 16 ms per image; heavy checks wait for the release of the hand.
- **By eye.** Both themes, 1366 × 768, 1920 × 1080, table mode, over Google's picture.

## 7. Risks

| Risk | Answer |
|---|---|
| A wrong area or shadow that looks right | Comparison with today's results at each step; what is simplified says so on screen |
| Shapes that cross themselves | Refused at the end of the gesture, in words; the last good shape stays |
| Too much for a beginner | « Volumes » does not change; « Forme » shows only the tools of what is picked |
| Two sets of keys | The label of each button carries its key; every action can be undone |
| A volume standing on a free roof | It is carried only by a level face; otherwise it stays in place and Polis says so |
