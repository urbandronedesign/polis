# The volume

The « Volume » step is the 2D and 3D workshop. Everything there is « Volume non vérifié au PLU » (volume not checked against the planning rules): the workshop never says that a drawing complies.

## Opening the workshop {#volume-open}

Click « Volume » in the step bar. A parcel is needed, and a first volume is placed on it. The drawing saves itself on this computer.

Neighbours and terrain come from the IGN after a few seconds. While « Chargement des voisins et du terrain (IGN)… » (loading neighbours and terrain) is written, shadows and sections are incomplete. Neighbour heights are approximate: a gap of several metres is possible. The cadastre is indicative, it is not a survey of boundaries.

## The screen {#volume-screen}

| Area | Content |
|---|---|
| Top | Drawing tools, « Mesure » (measure), « Annuler » (undo), « Rétablir » (redo), « Enregistrer » (save), views « Plan », « 2D + 3D », « 3D », « Vue réaliste » (realistic view), « Coupe » (section) |
| List on the left | Subjects: volumes, variants, trees, models, scans, site, data, sun, analyses, section, drawings |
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

## The figures {#volume-figures}

Per volume: « Niveaux » (levels), « Hauteur d’étage » (storey height), « Murs » (walls, to the centimetre), « Décroché » (wall step), « Séparer le dernier étage » (separate the top storey). For the whole: « Hauteur », « Emprise dessinée » (drawn footprint), « Somme des planchers » (sum of floors), each storey and « Sol fini (NGF) » (ground level).

These are gross areas of the drawing: neither the regulatory floor area nor a capacity. Polis flags a building that goes beyond the parcel. « Repartir d’un rectangle » (start again from a rectangle) and « Tout effacer » (erase all) ask for confirmation.

« Cas d’essai de recul » (setback test case) applies a rule invented to try the tool. It is not the parcel’s PLU.

## Variants and trees {#volume-variants}

### Variants A and B {#volume-compare}

« Variantes » (variants): « Dupliquer en variante B » (duplicate as variant B) keeps A and lets you change the copy. Two variants at most. « Comparer » (compare) cuts the view in two with the same camera, date and hour, and a table of the B − A differences. Sun hours appear only if they were calculated for both, on the same day; otherwise « non calculé » (not calculated).

Finished ground level, removed buildings and rules are shared by both.

### Trees {#volume-trees}

« Planter »: a tap on the ground plants, a tap on a planted tree picks it, a drag moves it. An empty box for height or crown means « taille supposée » (assumed size): an order of magnitude, not data. Planted trees are blue.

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

There you can change the volume, choose « Voisins jusqu’à » (neighbours up to), « Qualité » (quality), « Mon volume » (my volume), « Vider la parcelle » (empty the parcel), « Marge autour » (margin around) and « Décalage vertical » (vertical offset), then « Retour à l’atelier » (back to the workshop). Outside mainland France, altitudes may not be matched: the parcel and volume are then not shown.
