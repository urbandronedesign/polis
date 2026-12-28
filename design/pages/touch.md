# Fingers: rules for every screen

*27 December 2026. Tried with simulated fingers only: the real table and the real Windows keyboard are still to be tried.*

The interface is today's. **With a mouse nothing changes, neither look nor behaviour.** With fingers the same screens get larger targets.
Equipment: 85-inch infrared screen (10 touches; sleeves and palms count as touches), and touch laptops at 1366 × 768 and 1920 × 1080. **No keyboard, no hover, no
right click, no double click and no wheel may be required.** The table itself: [`multitouch-table.md`](multitouch-table.md).

Code: `src/ui/touch.ts`, `src/ui/deliberate.ts`, `src/styles/touch.css` (all rules under `:root[data-input='touch']`), `src/volume/pad.ts`.

## For whoever adds a panel

**1. Targets.** Use real `button`, `select`, `summary`, `input`, and `label` around a checkbox or radio: `touch.css` already gives them 44 px. Then only check:
- 8 px between two neighbours: `gap: 8px` in your touch rule (your mouse gap stays as it is).
- A thing that acts but is none of these (a row, an SVG shape, a legend entry): make it a `button`. If it cannot be one, give it 44 px yourself.
- Erase and close are never against another button.
```css
:root[data-input='touch'] .my-panel .my-row { gap: 8px; }
```
**2. Nothing by hover only.** What a mouse reads by resting, a finger reads by a tap: `pointermove` for the mouse, `createPress()` for the tap, and ignore `pointerleave` when
`isTouch(e)`, or the text vanishes as the finger lifts. A `title` is shown by a long press without any code; it must never be the only place of something needed.
```ts
import { createPress, isTouch } from '../ui/touch';
const press = createPress();
node.addEventListener('pointerdown', (e) => press.down(e));
node.addEventListener('pointerup', (e) => { if (press.up(e)) read(e); });          // a click, or one finger that stayed in place
node.addEventListener('pointermove', (e) => { if (!isTouch(e)) read(e); });
node.addEventListener('pointerleave', (e) => { if (!isTouch(e)) hide(); });
```
**3. Words.** `usesFingers()` tells « Touchez » from « Cliquez ». Ask when the text is shown, not when the module loads.

**4. Sliders.** `input type="range"`, nothing home-made. It is 44 px high and does not scroll the panel. Give it at least 200 px of width, show its value beside it (not under the
finger), update on `input`. Two sliders are 8 px apart.

**5. Numbers.** In the workshop and the Google view, `input type="number"` opens the number pad by itself, beside the field. For a text field with figures, add
`data-pad="× ;"` (its extra keys). Read `change`. No other pad. Elsewhere, Windows' keyboard opens with figures (`type="number"` or `inputmode="decimal"`).

**6. Text.** The Windows touch keyboard. It opens when a field is *touched*. A field that the page focuses by itself does not open it (`touch.ts` sees to it): call `focus()` as usual.
Every field has a button that sends or closes: Entrée and Échap are shortcuts, never the only way.

**7. Dialogs and panels with the keyboard open.** `--kb` is the height it takes (0 without one). Full-height screens already end above it, because they use `--chat-h`, which contains it.
A box of your own:
```css
.my-dialog { max-height: calc(100vh - var(--kb, 0px) - 32px); overflow-y: auto; }
```
The field in use is scrolled into view for you. A dialog has a visible « Fermer »; touching beside it must not lose work.

**8. Dragging.** Pointer events with `setPointerCapture(e.pointerId)`, one owner by `pointerId`, also end on `pointercancel` **and** `lostpointercapture`. A drag starts after `slop(e)` pixels.
Ignore a jump: `leapt(from, path(e))`. The handle needs `touch-action: none`, written again for touch, because `touch.css` gives every button « manipulation »:
```css
.my-handle { touch-action: none; }
:root[data-input='touch'] .my-handle { width: 44px; height: 44px; touch-action: none; }
```
Show the value above the finger, never under it. One finger acts, two fingers move the view: a drag in progress is not taken over by a second finger.

A second finger or a palm must add nothing: ignore what is not the owner. A double tap may not be the only way to do something.

**9. Scrolling.** `overflow-y: auto` and nothing else: the browser gives the inertia. No `touch-action: none` on something large inside a scrolling panel (a chart uses `pan-y`).
The page itself neither scrolls nor zooms: a pinch only works on a map, the plan or the 3D.

**10. What cannot be taken back** (erase, send out, keep a PLU rule): `deliberate(button, what, act)`. A finger slides slowly, then touches « Confirmer »; the mouse acts at once.
A PLU rule is never kept any other way. Never call `.click()` for a finger.

**11. Answer within 100 ms.** Pressed look, busy label or disabled button before the work starts.

## When targets are large
`data-input="touch"` on the page. From the start when there is no mouse (`pointer: coarse`), when the last use was by finger, or when « Cet écran est une table tactile » is ticked. Otherwise
after the first touch, once every finger has lifted; what was touched keeps its place in its panel. A mouse click takes it back, except with « Écran tactile : garder les grands
boutons » (Réglages, shown only on a PC that has a touch screen). On the table, tick « table tactile »: only it makes a *mouse* click ask for the slide.

## Gestures

| Screen | One finger | Two fingers |
|---|---|---|
| Map | slide: move · tap: read, or choose the first parcel | zoom, turn (the north button puts it straight). It never lies down |
| Panels, lists, dialogs | slide: scroll | nothing: the page does not zoom |
| Charts, wind rose | tap or slide: read | – |
| Plan | tap: choose · slide a volume, a wall, an end of the section · slide the ground: move the plan | move and zoom |
| 3D | tap: choose · slide a handle or a roof: change · slide elsewhere: turn | move and zoom |
| Rectangle, polygon | slide, or tap each corner, then « Fermer la forme » | move and zoom |
| A button | tap · long press: its note | – |
| Keep a rule, erase, send out | slow slide of the round knob, lift, then « Confirmer » | cancels |
| Assistant | slide its short bar: height | – |

## What remains
- Real infrared: sleeves, parallax, lost contacts. Simulated fingers are cleaner.
- Windows' touch keyboard: only its place was simulated. Windows decides whether it opens (Settings > Time & language > Typing > Touch keyboard).
- A palm that rests on the map for two seconds is left out once a finger comes (`src/map/palm.ts`; written, not tested). In the 3D it can still disturb moving and zooming.
- A tap within 0.2 s of a gesture with several fingers could be lost: the page now makes the click if the browser gives none (`src/ui/touch.ts`; written, not tested). Links, file fields and the confirmation card are left to the browser.
- Workshop at 1366 × 768 in « 2D + 3D »: the tools take the top third of the 3D. Choose « 3D » to draw.
- Section line at 1366 × 768: its two ends can be outside the plan. Zoom out with two fingers, or drag the line itself.
- « Tourner la vue » can touch the gizmo's settings ball by a few pixels at 1366 × 768.
- 3D scans: « Enlever ce point » (touch a corner first) and « Enlever le dernier point » were checked on the drawing layer alone, not with a real scan.

## Check before you report
Real touches through the browser's tools (`Input.dispatchTouchEvent`), no mouse, at 1366 × 768 and 1920 × 1080: everything done once with fingers; nothing under 44 px or closer than 8 px;
nothing outside the screen; then the same screen with a mouse, unchanged.
