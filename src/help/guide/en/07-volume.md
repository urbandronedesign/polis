# The volume

The « Volume » step is the 2D and 3D workshop. Everything there is « Volume non vérifié au PLU » (volume not checked against the planning rules): the workshop never says that a drawing complies.

## Opening the workshop {#volume-open}

Click « Volume » in the step bar. A parcel is needed, and a first volume is placed on it. The drawing saves itself on this computer.

Neighbours and terrain come from the IGN after a few seconds. While « Chargement des voisins et du terrain (IGN)… » (loading neighbours and terrain) is written, shadows and sections are incomplete. Neighbour heights are approximate: a gap of several metres is possible. The cadastre is indicative, it is not a survey of boundaries.

## The screen {#volume-screen}

| Area | Content |
|---|---|
| Top | Drawing tools, « Mesure » (measure), « Annuler » (undo), « Rétablir » (redo), « Enregistrer » (save), views « Plan », « 2D + 3D », « 3D », « Vue réaliste » (realistic view), « Coupe » (section) |
| List on the left | Subjects: volumes, proposals, trees, models, scans, site, data, sun, analyses, section, drawings |
| Centre | The plan and the 3D view |
| Right | Detail of the chosen subject |

The « Vue réaliste » button is described [further down](#volume-google).

## Drawing {#volume-draw}

| Tool | Key | Action |
|---|---|---|
| « Pousser-tirer » (push-pull) | `P` | Pull a roof to add storeys, push a wall |
| « Rectangle » | `R` | One corner, then the opposite corner |
| « Polygone » (polygon) | `L` | Corner after corner; close on the first one, with `Enter` or « Fermer la forme » (close the shape) |
| « Déplacer » (move) | `M` | Grab a volume and carry it |
| « Scinder » (split) | `C` | Two points of a line crossing the volume |
| « Mesurer » (measure) | `D` | Distance between two points; angle and flat area from three |
| « Planter » (plant) | `A` | See [trees](#volume-trees) |
| « Étage seul » (one storey only) | `E` | Pushing a wall changes only the storey aimed at |

You draw on the ground or on a roof, not on a wall. For an exact size, type the numbers: they go to the « Mesure » box. For a rectangle, write width and depth, for example « 12,50 × 8 », then `Enter`. `Esc` cancels the drawing in progress.

« Plusieurs » (several), or `Shift` + click, picks several volumes. « Supprimer » (delete) or the `Delete` key removes what is picked. `Ctrl + Z` undoes, `Ctrl + Y` redoes.

With fingers, use « Fermer la forme », « Annuler le tracé » (cancel the drawing) and « Tourner la vue » (turn the view).

## The volume handles {#volume-gizmo}

With « Pousser-tirer » or « Déplacer », a picked volume shows handles: red and green arrows to move, squares to stretch, a blue handle to raise, an arc to turn, a white dot on a corner.

- Pull a handle. The exact value is written beside the hand, with what it caught.
- Click a handle, or press `Enter` on it, to type a value. The number is read whole or refused.
- The three-dot button opens « Réglages du gizmo » (gizmo settings): « Axes » (« Volume », « Limite » boundary, « Rue » street, « Nord » north), « Pivot », « En tirant » (while pulling: « Déplacer » move or « Copier » copy), « En étirant » (while stretching: « Un sens » one direction or « Proportions gardées » keep proportions), « Accrochage » (snapping).

On the keyboard, `Alt` copies and `Shift` keeps proportions. The words « Hors de la parcelle » (outside the parcel) or « Limite » near the hand are facts about the drawing, not a judgement of compliance.

## The « Modifier » commands {#volume-commands}

Pick a volume: the commands are on the right, under « Modifier » (modify, key `O`). A command is a single step to undo. A greyed button says on hover what it needs.

- « + étage », « − étage » (storey more, less): `Page Up`, `Page Down`
- « Retrait en haut » (set back the top), « Toit en pente » (pitched roof, « Plat » removes it), « Cour » (courtyard)
- « Décaler le contour » (offset outline), « Coller à la limite » (stick to the boundary)
- « Dupliquer » (`Ctrl + D`), « Répéter » (repeat), « Miroir » (mirror)
- « Unir » (unite), « Creuser les autres » (cut the others), « Aligner » (align), « Espacer » (space out)
- « Tout choisir » (select all, `Ctrl + A`), « Grouper » (`Ctrl + G`), « Dégrouper » (`Ctrl + Shift + G`)

The sum of floors ignores attics. A volume on top flattens a pitched roof.

## Editing the shape {#volume-shape}

« Forme » (shape, key `Tab`) edits a volume by its vertices, edges and faces, as in Blender. The tool is on trial: « Réglages » (settings), « Essais » (trials) can hide it. Pick a volume in the « 3D » or « 2D + 3D » view, then click « Forme ». It also works in the [realistic view](#volume-google), with the same tools and keys. `?`, or « Touches du mode » (keys of the mode) at the bottom of the panel, lists every key.

| Tool | Key | Gesture |
|---|---|---|
| « Sommets », « Arêtes », « Faces » (vertices, edges, faces) | `1`, `2`, `3` | What you pick; `N` goes to the next one |
| « Déplacer » (move) | `G` | Then `X`, `Y` or `Z` for the axis, a number, and `Enter`. Or pull an arrow |
| « Tourner » (turn) | `R` | Then `X`, `Y` or `Z`, degrees, and `Enter`. Or pull a ring |
| « Échelle » (scale) | `S` | Then a number (`2` doubles, `0,5` halves) and `Enter`. `X`, `Y` or `Z` for one direction only. Or pull a square |
| « Extruder » (extrude) | `E` | Pulls a face, or digs it with a negative value. A flat roof snaps to whole storeys |
| « Décaler » (inset) | `I` | Draws a smaller face inside the picked face |
| « Couper » (cut) | `Ctrl + R` | Adds edges all around the volume |
| « Chanfrein » (bevel) | `Ctrl + B` | Replaces one or several edges with a flat strip. « Facettes » (facets, `↑`, `↓`) makes several: the corner becomes almost round |
| « Glisser » (slide) | `G` `G` | Slides a vertex or an edge along the edges beside it, without bending the façades. `−` or « Autre sens » (other way) changes side |
| « Couteau » (knife) | `K` | Draws a line on the faces, from one edge to another. Closed on its first point, it draws a window |
| « Couper par un plan » (cut by a plane) | button | Cuts the whole volume, « En travers » (across, `X`), « En long » (along, `Y`) or « De niveau » (level, `Z`) |
| « Séparer » (separate) | `P` | After a cut, each piece becomes a volume with at least one storey: an attic cut off alone then counts in the floor area |
| « Relier » (connect) | `J` | Draws an edge between two vertices of one face |
| « Fusionner » (merge) | `M` | Joins the vertices onto the last one picked, ringed |
| « Supprimer » (remove) | `X` or `Delete` | Removes vertices or edges; the neighbouring faces close up. Several touching faces become one |
| « Boucle » (loop) | `Alt` + click | Picks the edges that go around |
| « Cadre » (box) | `B` | Picks inside a rectangle |

A greyed tool says what to pick first: point at it, or touch it.

In the panel on the right:

- « Dernière action » (last action) keeps the value of the last gesture. Change it: Polis does the gesture again with the new value. It stays empty after a gesture without a value, such as « Relier » or « Supprimer ».
- « Plusieurs », « Cadre », « Boucle », « Même hauteur » and « À travers » (several, box, loop, same height, see through) help you pick.
- « Point sur l’arête » (point on the edge) adds a vertex in the middle of an edge. « Dernière action » then gives its distance from the end marked « 0 ».
- « Compter un étage de plus » (count one more storey) appears when a storey that is not counted has its full height over at least half of the plan.

- « Est », « Nord » and « Hauteur » (east, north, height) give the place of the middle of what is picked. Type a value to put it there.
- « Mettre de niveau » (level) puts all that is picked at one height, the mean.
- « Changer le pli » (change the fold) folds a face with four corners along its other diagonal. Polis adds a fold when a face can no longer stay flat, and removes it once the face is flat again.
- « Glisser », « Couteau », « Couper par un plan » and « Séparer » are in this panel, not in the line of tools.

A volume standing on a flat roof follows it. When it can no longer stand there, Polis says so.

For a leaning plane, pick three vertices first: « Couper par un plan » goes through all three.

« ‹ Volumes », `Tab` or `Esc` goes back to the volumes. Examples:

- **A ridge**: cut the roof in the middle, then raise the new edge.
- **A leaning façade**: pick its top edge, then move it across.
- **A single-pitch roof**: pick the top edge on one side, then raise it.
- **A sunken terrace**: « Décaler » the roof by `1`, then « Extruder » by `-1`.
- **A cut corner**: pick the upright edge of the corner, then « Chanfrein ».
- **A rounded corner**: the same bevel, with 6 « Facettes ».
- **A recessed window**: « Couteau », four points on the façade, then the first one again. Pick its face (`3`), then « Extruder » by `-0,3`.
- **One building as two volumes**: « Couper par un plan », click, then « Séparer ».

A volume with a pitched roof opens with its ridge and slopes. At the first change, the roof becomes part of the shape: its slope settings no longer apply.

**The shape is part of the project.** It is saved with it, in the `.polis` file and in each proposal. Undo and redo work as elsewhere. An older version of Polis refuses to open a project that holds a shape, and asks for the update.

- The plan, sections, shadows, DXF and areas read the true shape. The areas count the storeys of the volume, cut inside the shape; what rises above the last storey is not counted.
- Wind and water see it as a straight block. The ground follows the outline of the simple volume.
- A shape can be moved, turned, stretched, copied and mirrored. The other commands (storeys, courtyard, split, unite, pitched roof) are refused, with the reason.
- « Revenir au volume simple » (back to the simple volume) restores the straight storeys, with a flat roof. « Annuler » (undo) gives back the shape, and before it the pitched roof.

## The figures {#volume-figures}

Per volume: « Niveaux » (levels), « Hauteur d’étage » (storey height), « Murs » (walls, to the centimetre), « Décroché » (wall step), « Séparer le dernier étage » (separate the top storey). For the whole: « Hauteur », « Emprise dessinée » (drawn footprint), « Somme des planchers » (sum of floors), each storey and « Sol fini (NGF) » (ground level). With [several platforms](#volume-levels), the height starts from the lowest one.

These are gross areas of the drawing: neither the regulatory floor area nor a capacity. Polis flags a building that goes beyond the parcel. « Repartir d’un rectangle » (start again from a rectangle) and « Tout effacer » (erase all) ask for confirmation.

« Cas d’essai de recul » (setback test case) applies a rule invented to try the tool. It is not the parcel’s PLU.

**On trial: the drawn setback.** « Réglages » (settings), « Essais » (trials), « Volume : recul dessiné au sol et sur le bâtiment ». Show the test case, then click on the plan the boundaries it applies to. In the 3D view, a hatched strip on the ground shows the distance asked for, and whatever stands too close is coloured on the building. Each boundary has its label, for example « Manque 2,00 m » (2.00 m missing). Touch it to see the leaning limit on that side; touch it again to hide it.

**« Recul du PLU » (PLU setback): the rules you confirmed.** In the same trial, open « Recul du PLU ». Choose « Limites sur voie » (street boundaries) or « Limites séparatives » (neighbour boundaries), then click those boundaries on the plan. Polis draws the distance you confirmed in « Règles » with a solid line, with its article and quote. Dashes are kept for the test case; only one of the two shows at a time.

**The setback in « Coupe » (section).** The section under the views, and the sheet from « Dessins à l’échelle » (scale drawings), show the limit asked for, its article and what is missing « sur cette coupe » (on this section). That figure can be smaller than the one in the 3D view, which is for the whole building. Whatever stands too close is hatched in red; when the rule depends on windows, only the wall concerned is red. The distance is measured square to the boundary, so on a slanted section the line looks farther away. In the 3D view the labels are shortened: touch one to read it in full. Labels of boundaries that the section removes disappear.

- With no confirmed rule, the label says « Non déterminé » (not determined) and nothing is drawn.
- Polis draws one fixed distance. A rule such as « H/2 » is not calculated: read the quote when the label says « à lire » (to be read).
- If the rule depends on windows, « Baies des murs » (windows) appears. Choose « Baies de pièces principales » (main-room windows), « Autres baies » (other windows) or « Sans baie » (no window), then touch the walls in the 3D view; touch again to undo. Only the walls the rule speaks of are compared, along their whole length. A near wall with no mark gives « À préciser » (to be specified). Marks stay with the volume; after cutting a volume, set them again.
- If the article allows building on the boundary, a wall standing on it may be allowed even if the label says « Manque ».
- Decision support, not legal advice.

## The building and the slope {#volume-terrain}

« Terrain · essai » (ground, on trial) is in the detail of the project, on the right, above « Modifier ». It shows how much earth your building moves, and which walls it needs. It is a trial: « Réglages » (settings), « Essais » (trials) can hide it.

1. Under « Comment le bâtiment rencontre-t-il la pente ? » (how does the building meet the slope), choose « Terrasser » (earthworks). « Aucun » (none) leaves the natural ground.
2. Choose the « Sol (hypothèse) » (soil, an assumption). It limits how steep the banks can be. « Inconnu » (unknown) limits nothing, and no bank is judged then.
3. Move the building: the ground, the banks and the cubic metres follow.

Polis makes the ground flat under and around the building, then joins the natural ground with banks. Where a bank has no room to end before the parcel boundary, a wall appears. On the model, earth dug (« Déblai ») is yellow and earth brought in (« Remblai ») is red, hatched in opposite directions.

| Setting | Effect |
|---|---|
| « Plat autour du bâtiment » (flat around the building) | Width of flat ground at the foot of the walls |
| « Talus de remblai », « Talus de déblai » (fill bank, cut bank) | Length of the bank for 1 m of height: the larger the number, the gentler the slope |
| « D’un seul tenant » (in one piece), « En paliers » (in steps) | One slope, or small banks with flat parts between them, which take more room |
| « Fixe » (fixed), « Au milieu » (in the middle) | The level does not change, or follows the middle of the ground under the building |
| « Sol fini (NGF) » (finished ground) | The level, typed by hand |

### One level per volume {#volume-levels}

A building made of several volumes can step down the slope. Under « Niveaux » (levels), « Un par volume » (one per volume) gives each volume its own platform, at the middle of its ground. « Un seul » (only one) puts them all back on the same level.

- **Reading the levels**: the altitude of each platform is written on the model and in the list of volumes, with its distance from the project’s ±0,00, for example « −1,50 ».
- **« Caler les étages »** (line up the storeys): between two volumes that touch and have the same storey height, the difference becomes a whole number of storeys or half storeys. « Libre » (free) leaves each platform exactly in the middle.
- **Setting one volume**: pick it, then « Au milieu », « Au sol, fixe » (on the ground, fixed) or « En l’air » (in the air, on columns), or type « Son sol (NGF) » (its ground). A typed height no longer follows the slope.
- **Grouped volumes**, or volumes that carry the same one: they keep a single level.

With different levels less earth moves, but walls appear between the platforms. Always look at both.

### Asking for solutions {#volume-propose}

« Proposer des solutions » (propose solutions) looks for levels for the drawing as it is. Each card gives the earth dug and brought in, the walls and the number of points to justify. Tap a card to see the solution on the model, then « Garder » (keep) or « Revenir » (go back). A solution you keep is undone in one step, and its level becomes fixed.

| Card | What it looks for |
|---|---|
| « Équilibré » (balanced) | As much earth dug as brought in |
| « Sans mur en limite » (no wall on the boundary), or « Mur le plus bas en limite » (lowest wall) | No wall at the edge of the parcel, or else the lowest one |
| « Le moins de terre » (least earth) | The smallest volume moved |
| « En paliers » (in steps) | Balance, with banks broken by flat parts |
| « En gradins » (stepped platforms) | Each volume at the middle of its ground, then the whole adjusted |
| « En bougeant : moins de terre », « En bougeant : moins de mur » (by moving: less earth, less wall) | Another place, if you ticked « Le bâtiment peut glisser » (may slide) or « Le bâtiment peut tourner » (may turn) |

Two cards that come to the same are merged, and a card with nothing to offer does not appear. The order of the cards is not a ranking. They compare earth and walls only: not daylight, use, or the PLU rules.

### Cutting a volume into steps {#volume-slices}

A long building in one piece needs a lot of earth. Pick it, then « Couper un volume en gradins » (cut a volume into steps): Polis shows the volume in 2, 3 or 4 equal pieces, cut square, each on its own level. The cards work like the others, and the sentence above them gives the earth for the volume left whole.

- A piece is at least 6 m long: this is an assumption by Polis. For another cut, use « Scinder ».
- The other volumes do not move. The pieces leave their group.
- A volume with a courtyard, a pitched roof or another volume on top is not cut: Polis says why.
- If the slope is too gentle for lined-up storeys, try « Libre » in « Caler les étages ».

### Checking that it is believable {#volume-earth-check}

« Vraisemblance du terrassement » (is the earthwork believable) goes through banks, walls, parcel boundaries and the known risks of the site. Tap a line: it says why, names its source and shows the place on the model.

| Word | Meaning |
|---|---|
| « plausible » | Within the limits Polis knows, if the soil really is the one you chose |
| « à justifier » (to justify) | To be studied before going further; it is not a ban |
| « non déterminé » (not determined) | Something is missing, often the soil |

« Plausible » does not mean stable. Polis checks neither stability, nor water in the ground at the exact place, nor the neighbours’ foundations, nor stairs and wheelchair access between levels. A wall or a high bank needs a soil study. The [method](#methods-earth) says what is counted.

> The usual mistake: reading the height of the building from ±0,00 and comparing it with the PLU. With several platforms, the height of the whole starts from the lowest one. Regulations may start elsewhere, for example from the natural ground: read how they define height.

## Proposals and trees {#volume-variants}

### Several proposals {#volume-compare}

The step **« Études »** (studies) shows all your proposals side by side. The step « Volume » keeps one drawing, the one you develop.

- **Three pictures, one choice for all the cards.** « Plan masse » (site plan): from above, north up, with shadows. « Coupe » (section): all cut on the same line, at the same level. « Vue piéton » (pedestrian view): all seen from the same place, at eye level. Frame, scale, day and hour are the same for all. « 21 mars », « 21 juin » and « 21 déc. » (March, June, December) change the day of the shadows.
- **« Nouvelle »** (new) starts from the empty site. **« Dupliquer »** (duplicate) copies the proposal you picked: do it before you take another direction.
- **« Idée » and « Critique »**: what the form is after, and what was said about it. These texts are saved with the project.
- **« Ouvrir »** (open) shows the proposal in the workshop, with all its tools. « Études », in the column of steps, brings you back to the wall. The idea is also shown on the card.
- **« Changer de point de vue »** (change viewpoint): touch the place where the pedestrian stands, then slide towards what they look at. **« Déplacer la ligne »** (move the line) opens the section.
- **« Tableau »** (table): the same measures for all, one line per proposal, in the order they were made. At the top, « À lire à côté » (to read beside) recalls the brief and the rules you retained; their quote and link are under the table. Polis ticks nothing, ranks nothing and does not say whether a proposal complies with a rule.
- **« Calculer le soleil pour toutes »** (calculate the sun for all): hours of sun on the ground, on the parcel and within 20 m around it, for the day chosen at the bottom. « Arrêter » (stop) keeps what is already calculated. Results are saved with the project, for four days at most. If the drawing or the site has changed since, the figure is marked « à recalculer » (to recalculate). « Incomplet » (incomplete): the trees or the far relief did not arrive, calculate again later. It is a mean over the ground left free: read it with « Sol laissé libre » (ground left open).
- **Compare in 3D**: tick two cards, then « Comparer ».
- **« Vos critères »** (your criteria): six at most, in your own words, for example « La cour est calme » (the courtyard is quiet). For each one, the proposal you picked gets « Atout » (strength), « Réserve » (doubt) or nothing, and a few words. « Tableau » shows them all together. Polis does not count them.
- **« Retenir… »** (keep): say why this one, what it does less well, and what to take from another. Tick « Copier dans « Volume » » (copy into Volume) to develop it; the proposal stays as it was judged. If « Volume » already has its own drawing, the box is not ticked; if you tick it, the old drawing goes to the bin. « Modifier les raisons » (change the reasons) and « Retirer le choix » (withdraw the choice) stay possible. Reasons you began wait for you if you go and read a rule, as long as the window stays open. « Rétablir » (restore) brings back what was just erased. To delete the proposal you kept, withdraw the choice first.

The choice and the reasons go into the [analysis file](#write-document), part « Études formelles » (formal studies).

**Two people at the touch table.** Turn on « Table ». « Demi-tour » (half turn) turns the whole wall, pictures and words, towards the person opposite; touch it again to come back. The panel on the right stays on the same side. One way to work:

1. Each person looks at the wall and says, without touching, what they notice in each proposal.
2. Write three or four criteria together, before you judge.
3. Judge the proposals one by one. One reads and speaks, the other writes; swap halfway. Only one person touches the screen at a time.
4. Look at « Tableau » (table), then keep one proposal and write why.

> The common mistake: choosing first, then writing criteria that prove the choice right.

The pictures are drawn again from the drawings: they are never out of date. They come from Polis's own model, never from the Google view.

> The common mistake: comparing « Planchers bruts dessinés » (gross floors as drawn) directly with the floor area in the brief. The second is counted inside the façades, with deductions. In the same way, « Sol laissé libre » (ground left open) is not open soil.

In the workshop, the list on the left gives the same proposals:

Before you develop one volume, try several forms. « Propositions » (proposals), in the list on the left, shows the drawing « Volume » and your numbered proposals, with their height and the sum of their floors.

- **« Dupliquer »** (duplicate): a copy of the drawing shown. Do it before you take another direction: the original is kept.
- **« Partir de rien »** (start from nothing): the same site, without a volume.
- **Touch a proposal** to show it. What you draw is saved in that one. Its name stays at the top of the workshop.
- **« Comparer »** (compare): the view is cut in two with the same camera, date and hour, and a table of the differences. Choose the other drawing with « Comparer avec » (compare with). Sun hours appear only if they were calculated for both, on the same day; otherwise « non calculé » (not calculated).
- **« Reprendre dans « Volume » »** (take into Volume): « Volume » becomes a copy of the proposal shown, which does not change. The drawing « Volume » had goes to the bin.
- **« Supprimer »** (delete): the proposal goes to the project's « Corbeille » (bin). « Reprendre » puts it back in the list. « Vider la corbeille » (empty the bin) erases for good.

A project keeps 12 proposals, fewer if they are very detailed. Undo does not go back beyond the last change of drawing. Polis does not rank the proposals and does not say which is best.

Variants A and B of an older project become proposals 1 and 2. An older version of Polis cannot open a project that has proposals: it asks for the update.

Each drawing has its own volumes, trees, finished ground level and platforms. Removed buildings, rules, imported models and the way earth is worked are shared by all.

### Trees {#volume-trees}

« Planter »: a tap on the ground plants, a tap on a planted tree picks it, a drag moves it. Once a tree is planted, « Planter » is not needed: with « Pousser-tirer » or « Déplacer », or on the plan, tap it to pick it. A coloured ring surrounds it and the panel opens to change its species, height and crown. Drag it to move it; « Supprimer » (or `Suppr`, the Delete key) removes it. « Annuler » goes back. Existing trees cannot be changed. An empty box for height or crown means « taille supposée » (assumed size): an order of magnitude, not data. Planted trees are blue.

« Arbres existants » (existing trees) shows the known trees, their species and the published protections. Private trees are often missing. What each protection requires is in the document: read it.

## The site around {#volume-site}

In « Bâtiments et terrain » (buildings and terrain), choose « Au clic » (on click): « Lire son toit » (read its roof), « Enlever ce bâtiment » (remove this building), « Enlever ceux de sa parcelle » (remove those of its parcel) or « Enlever ceux qui se touchent » (remove those that touch), then « Choisir sur le plan ou la 3D » (choose on the plan or in 3D). The existing building on the parcel is removed from the start; « Revoir » (show again) puts it back. A second click on a removed building restores it.

« Transports » adds lines and stops. « Données sur la maquette » (data on the model) shows one theme at a time. Hatched grey means missing data, never zero; white does not mean « no risk ». « Rendu et images » picks « Étude » or « Maquette », then « Enregistrer l’image » or « Ajouter au dossier d’analyse » (add to the analysis file).

## Sun, wind and climate {#volume-sun}

« Soleil, vent et climat » sets the date and hour, in legal time, and offers under « Carte sur le site » (map on the site):

| Map | What it says |
|---|---|
| « Heures de soleil possibles, ce jour » (possible sun hours, this day) or « saison ou année » (season or year) | Direct sun if the sky is clear |
| « Part de ciel visible » (share of sky seen) | What a point sees; not the daylight of a room |
| « Rayonnement reçu (kWh/m²) » (radiation received) | Without light reflected by ground and façades |
| « Confort : soleil ou ombre (heure choisie) » (comfort, sun or shade) | A daytime estimate, to compare two places at one hour |

« Montrer » (show) compares « Avec le projet » (with the project), « État actuel » (as today) and « Parcelle vide » (empty parcel), or their difference. « Compter les arbres » (count trees) adds them. Read « Méthode, hypothèses et sources » (method, assumptions and sources).

These are calculations by Polis, not a regulatory study or a photovoltaic yield. Weather is a station’s or a model’s. No comfort map at night or when wind weighs as much as sun.

## Site analyses {#volume-analyses}

« Analyses du site », « Choisir une analyse… »: wind, water, sun, views, shade, district, streets, walking, keep or demolish, ground and plants, field survey. One colours the model at a time. They are approximate, not studies.

## Section and drawings at scale {#volume-section}

« Coupe » (or « Couper le site », cut the site) opens the section from A to A’. Drag A, A’ or the line, on the plan or on the model, or type « Longueur » (length) and « Direction ». `Alt` stops it from snapping to the boundaries. « Coupe précédente » (previous section) goes back one gesture; `Ctrl + Z` does not touch it. « Regarder de l’autre côté » (look from the other side), « Face à la rue » (facing the street) and « Hauteurs » (heights, multiplied) change how you read it.

« Dessins à l’échelle » (drawings at scale) produces « Plan masse » (site plan) or « Coupe » on an A4 or A3 sheet, at the chosen scale, with a title block and « Une seule encre » (one ink only) if wanted. « Imprimer ou PDF » (print or PDF) or « SVG ». When printing, keep 100 %. « Exporter en DXF » gives parcel, neighbours, terrain and volume in metres for Rhino or AutoCAD.

## Importing a model {#volume-import}

Under « Modèles importés » (imported models), « Importer un modèle… » (import a model) or drop the file on the 3D view: `.3dm` (Rhino), `.blend`, `.glb`, `.gltf` or `.obj`, 100 MB at most, ten models at most per parcel. For a `.blend`, Blender must be installed on the computer; otherwise export to `.glb`.

With Lambert-93 coordinates or Polis’s DXF frame, the model places itself. Otherwise set « Vers l’est » (to the east), « Vers le nord » (to the north), « Rotation », « Hauteur du pied » (foot height), « Unité du fichier » (file unit) and « Axe vertical » (vertical axis). Check the dimensions: an `.obj` states neither its unit nor its axis. In Rhino, save in Shaded mode, without « Save small ». « Supprimer ce modèle » (remove this model) does not touch your file.

## 3D scans {#volume-scan}

« Scan 3D », « Ouvrir un scan… » (open a scan): Gaussian splats, `.ply` or `.sog`. Point clouds and meshes are refused. The `.polis` file keeps only the scan’s name, placement and crops, so put no person’s name in the file name.

The scan is to look at, never to measure: rules, sun, plan, section and exports ignore it. Place it with « Vers l’est », « Vers le nord », « Pied du scan » (foot of the scan) and « Rotation », and scale it with « Échelle par une distance… » (scale by a distance) by giving a known length. « Découper le scan » (crop the scan) removes what is in the way without changing the file. « Hauteur incertaine, vérifiez » (height uncertain, check) asks you to compare the foot of the walls with the blocks.

## The Google realistic view {#volume-google}

« Vue réaliste » shows your volume in Google’s 3D city, through CesiumJS. You need your own Cesium ion key: « Réglages » (settings), « Clé Cesium ion », with access to « Google Photorealistic 3D Tiles ». The key is sent only to Cesium, when the view opens. Each opening counts; the button shows the count for the month and you set a limit. An opening lasts about three hours.

It is for looking only. Google’s terms forbid measuring, copying or tracing the image, putting it in a document, or showing it beside another map. No screenshots for your boards. Measures apply only to your volumes, the parcel and the IGN buildings.

There you can change the volume, also by its vertices, edges and faces with [« Forme »](#volume-shape), choose « Voisins jusqu’à » (neighbours up to), « Qualité » (quality), « Mon volume » (my volume), « Vider la parcelle » (empty the parcel), « Marge autour » (margin around) and « Décalage vertical » (vertical offset), then « Retour à l’atelier » (back to the workshop). Outside mainland France, altitudes may not be matched: the parcel and volume are then not shown.
