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

## Sun-hours legend (`.vw-legend`)
A strip under both views, colours from least to most sun, each with its hours and share of the parcel. It wraps when the
assistant is open.

## Exact values (`.vw-field`)
Label · 96px field · unit (14px). Date: 152px. List: 136px. Hour: the slider takes the width left.
