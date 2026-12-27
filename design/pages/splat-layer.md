# Scan layer (Gaussian splats) in the volume workshop

Students scan the real site, train a splat in another tool, and see their volume in it. It is **something to look at, never to
measure**: rules, capacity, sun, plan, section, sheets and DXF ignore it. Code: `src/splat/`. Checked on 27 December 2026.

## Choice: Spark 2.5.0 (`@sparkjsdev/spark`, MIT, WebGL 2)

| | Licence, state | With our three.js scene | PLY / compressed PLY / SOG | Detail levels |
|---|---|---|---|---|
| **Spark 2.5.0** | MIT, 25 Dec 2026, active | yes, three ≥ 0.180 | yes / yes / yes (v1 to v3) | tree built on the PC, or `.rad` |
| GaussianSplats3D 0.4.7 (mkkellogg) | MIT, Jan 2025, author points to Spark | yes | yes / yes / no | no |
| PlayCanvas 2.25.0, SuperSplat | MIT, active | no: its own engine, no shared depth | yes / yes / yes | Streamed SOG |
| three.js 0.188 `GaussianSplat` | MIT | needs `WebGPURenderer`; our view is WebGL | no SOG loader | no |
| 3D Tiles `KHR_gaussian_splatting` (CesiumJS) | Apache-2.0 | no: kept for Google's view | no, tiles only | tiles; we found no open tool that makes them |

Measured before building (3.9 M splats, 1600 × 950, no smoothing, ms per moving frame): Spark 82, GaussianSplats3D 103, PlayCanvas 88.
JavaScript memory: 186, 798 and 634 MB. Nothing in the layer needs WebGPU.
Cost: one pinned dependency, 0.97 MB compressed, downloaded only when a scan is opened. **2.5.0 was two days old when chosen**; it is
the first version that reads SOG v3, which today's SuperSplat tools write. Its shaders are patched for the crops: `shader.test.ts`
fails if an update changes the lines concerned, so never update it without running the tests and looking at a crop.

## How it is drawn

- The scan has its own image, without the 4× smoothing of the view (it doubled the cost), smaller while the view moves. The volumes'
  depth goes into it first: blocks hide splats and splats hide blocks. IGN's ground is lowered by 1 m for this, so that a scan a few
  centimetres too low is not swallowed.
- **True detail levels**: above 150,000 splats a tree is built when the file opens; distant splats are merged into larger ones, chosen
  for each view. Léger, Moyen and Fin share this tree and differ by their number of splats and image size. Below 150,000 there is none.
- Auto measures the graphics card's time and changes step (13 to 26 ms aimed at). The view is drawn only when something changes.
- After the view stops, the image is sharp at once; the finest splats follow up to about 3 s later on a 4 M scan.

## Numbers

Intel i5-1235U, Iris Xe, 16 GB, 1600 × 950, headless Edge, **other programs running**: compare lines, do not trust the last digit.
"Move" is the median time between images / the card's time for the scan.

| Scan | Load, tree included | JS memory | Move: Auto | Léger | Moyen | Fin |
|---|---|---|---|---|---|---|
| Villas, 0.5 M, SOG v2 | 6 to 10 s | 66 MB | 22 / 18 ms | 17 / 8 | 22 / 17 | 25 / 22 |
| Façade, 0.64 M, SOG v3 | 3 to 10 s | 50 MB | 16 / 10 | 17 / 4 | 16 / 8 | 15 / 10 |
| Monument, 1.0 M, compressed PLY | 8 to 18 s | 132 MB | 23 / 22 | 16 / 7 | 21 / 18 | 32 / 28 |
| Hall, 1.9 M, SOG v2 | 19 s | 127 MB | 20 / 15 | 17 / 6 | 21 / 13 | 33 / 27 |
| Courtyard, 3.9 M, PLY | 29 to 51 s | 242 MB | 25 / 21 | see below | 21 / 15 | 41 / 34 |
| Courtyard repeated to 5.9 M | 65 s | 336 MB | not measured | | | |

On the 3.9 M scan, changing level takes seconds: Léger was measured before it had taken effect. JS memory leaves out the graphics
card's and the workers' memory. At the limit (2.95 M splats, 3 bands, 696 MB PLY) the whole browser peaked at 2.5 GB and opening took 49 s. A 1.9 M SOG weighs far less than a PLY: advise SOG.

Crops, villas scan, card time: none 20 ms; the parcel 24; one large "garder" 23; four crops 35; twelve crops of 20 points 65.

**How clean a cut is.** Each pixel is tested, not only the splat's centre. Seen from straight above, 0 % of the parcel remained covered
more than 10 cm inside its edge (90 % before the crop), and 1 % counting the edge itself. A splat is treated as a flat piece: thick,
blurred ones keep a soft edge. Cutting a house open shows the blurred splats inside its walls: that is in the scan.

## Formats and limits

- `.ply` 3DGS, compressed `.ply` (SuperSplat), `.sog`, or `meta.json` with its `.webp` files selected together. At most 750 MB, and
  6 million splats without harmonics (SH), 5 with 1 band, 3 with 2 or 3 (4 million with 2 bands did not fit in this PC's memory); a SOG's images
  are capped one by one, in pixels and in weight (5 bytes a splat + 100 kB), and in all. Checked before anything is decoded. Refused with a reason: meshes, point clouds, text PLY, cut or damaged files, zip
  archives with odd names or sizes, impossible value tables, a PLY where more
  than 5 % of some 1,500 splats read along the file have a position, size (over 100 m) or rotation that cannot exist. Fewer are let
  through and may leave a streak. An infinite opacity is accepted: real files hold some. The sizes inside a SOG's images are not checked. When the decoder itself stops, the message names both causes: damaged or
  too heavy. Above 2 million splats the panel says that opening takes about a minute.
- Ready-made detail levels are **not** read: Spark cannot read Streamed SOG (`lod-meta.json`), and its own `.rad` is not wired.
- The browser reads the file; nothing is sent. Only name, size, SHA-256, placement, crops, source and date are kept, in the browser and
  in the `.polis` file. Reopening asks for the file and compares its SHA-256. **The file's name
  is therefore in every `.polis` that is handed in or shared**: do not put a person's name or an address in it.
- Coordinates are centred on the parcel at first, even for a georeferenced file.
- The sun neither lights the scan nor casts its shadows. A block hidden because the scan shows it loses its shadow in the 3D view only.
- "Masquer les blocs IGN" goes by squares of 2 m and leaves out a block when a third of its squares hold something high: trees count.
- Trees drawn without leaves (mid-November to end of March) are partly transparent: they do not hide the splats behind them.
- In a section, the first 15 cm of scan behind the cut are left out.

## In the workshop

- **Pointing** ("Échelle par une distance") and **drawing a crop**: the drawing tools and "Enlever ce bâtiment" wait, until both are
  over. One finger still turns the view, two zoom.
- **Height**: set from IGN's ground when the scan is opened, only if its own ground is clear: at least 12 squares of 2 m, half of them
  within 1 m. Otherwise "Hauteur incertaine, vérifiez". The threshold comes from five scans (clear ones 0.1 to 0.95 m, a façade alone
  1.4 to 1.6 m), so a good scan on the wrong slope can also be called uncertain: the courtyard was, on the Paris test parcel (1.05 m).
- **Removing** a scan takes a slide and "Confirmer" with a finger; "Rétablir le scan retiré" brings it back until the workshop closes.
  "Repartir de zéro", or another scan opened over the first, leaves "Rétablir le placement d'avant" in the same way.
- **Opening a `.polis` without a scan** on a parcel that has one here: this PC's scan is set aside, with a message, so that it does not
  go into the other person's file. "Remettre ce scan" in the panel brings it back (the last five are kept). A damaged scan part is said.
- **Ctrl+Z** undoes the last thing changed, scan or drawing. The buttons "Annuler" of the panel and of the top bar each keep to their own.
- **Image**: waits for the finest detail (10 s at most), and prints source and date.
- **Without a scan** Spark is not downloaded. Opening the workshop: 560 ms, against 559 ms with the layer taken out (median of 9).

## Preparing a scan (for students)

1. **Shoot**: many sharp, overlapping photos, same exposure, all around, at two heights; an overcast day avoids baked-in shadows. Lay a
   tape or note one length (door, façade). People and number plates: ask, or avoid them. A drone needs its own authorisations.
2. **Camera positions**: COLMAP (BSD). With GPS in the photos, `model_aligner` can place the model; GPS alone is metres off.
3. **Train**: Brush (Apache-2.0; Windows, macOS, Linux; Intel, AMD and NVIDIA cards), or LichtFeld Studio (GPL-3.0; recent NVIDIA only;
   ready-made Windows program sold, building it is free). Postshot's free version is reported not to export splats: check first.
4. **Clean and scale** in SuperSplat (MIT, in the browser): remove stray splats, set the floor level, then *Measure*: two points, type
   the real length, the scan is rescaled. Export as SOG; one or no band of harmonics (SH) is enough and much lighter.
   splat-transform (MIT) does it on the command line; its SOG export of a 1 M scan with 3 bands had not finished after 5 min here.
5. **In Polis**: open, read the size in metres. If it looks wrong, "Échelle par une distance". "Poser sur le sol IGN", then turn and move
   until façades match the blocks. North: compare with the blocks' edges, not with a phone's compass. "Retirer sur la parcelle" makes
   room for the project. Fill in source and date: they are printed under the image.

Test samples (never in the repository): GSPB, L. Barazzetti, CC BY 4.0 (Zenodo 25119097, 25116531, 25119105); "Saint-Germain villas",
S. Agullo, CC BY-NC 4.0; "Knock community hall", scbenoit, CC BY 4.0.

## What remains

- A palm resting on the table before the finger: pointing listens to the first contact only (`isPrimary`), so the finger may be ignored.
- Trial with students, on the 85-inch table and with two people; a real phone scan of a real parcel.
- Shown in Electron only in a hidden window; the desktop build itself was not made.
- Screen reader; a graphics card without a timer (Auto then uses the delay between images).
