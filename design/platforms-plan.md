# Buildings on several levels (« gradins »): detailed plan

*29 December 2026. **Steps D1 to D7 are built.** It is step D of [intelligent terracing](./smart-terracing-plan.md) and starts from the method of the [adaptive ground plan](./adaptive-ground-plan.md), section 4. Reviewed against the code; its ten findings are included.*

**Goal.** Volumes can stand at different levels, each on its own flat ground, following the slope.

**Why it is worth it.** Same slope of 20 %, same 432 m² of building, 2 m of flat ground around, banks at 2 for 1 (worked out by Polis since step D2, even slope, far from the limit):

| | Dug | Brought | Wall between platforms |
|---|---|---|---|
| One building 36 m long, one level | 1,480 m³ | 1,480 m³ | none |
| Three volumes that touch, each at its own middle | 318 m³ | 324 m³ | up to 2.4 m high |
| Three volumes 3 m apart | 405 m³ | 378 m³ | up to 3 m high |

On an even slope, dug and brought should be equal: the difference is the grid of 0.5 m beside the walls, up to 4 %.

Less earth, but walls appear between the platforms: the tool must show both.

## 1. The idea that keeps it small

« Sol fini » (`baseZ`) is read in some 40 files. It stays what it is: the project's ±0,00. Each volume already has a height above it (`Block.from`). The plan adds one optional mark:

    Block.ground?: true    this volume stands on the ground, at baseZ + from

- A volume at `from` = 0 stands on the ground without the mark, as today. **Old projects give exactly the same result.**
- A marked volume may have a **negative** height: −1,50 is a platform a metre and a half under the ±0,00, as on an architect's drawing. Unmarked volumes still stop at 0. Limit: 50 m down.
- One function, `grounded(blocks)`, answers for everyone: at 0, or marked. One exception: a volume that ends up at 0 on the roof of a lower one stands on that roof.
  Settled in D4: a volume held in the air on purpose has its own mark, `air`, also at 0; `fixed` marks a platform whose height was set by hand. The answer depends neither on the trial nor on « Aucun / Terrasser ». Without earthworks a marked volume is drawn as one at 0 is today, natural ground around it.
- What draws a volume at `baseZ + from` (3D, section, sun, Google view, DXF) places it right without a change. What reads « higher than 0 » as « in the air », or « 0 » as « the lowest », must change: section 5.

**Rejected:**
- *Lowering ±0,00 with the lowest platform.* Every other height would be rewritten, and imported models, which are kept outside the undo and shared by both variants, would move.
- *An altitude for each volume.* All 40 files change.

## 2. The ground between platforms

Volumes on the ground that touch, at the same level, are one platform. Platform i has level Pᵢ, and dᵢ is the distance to it. Margin, banks and steps are those of today:

    low  = max( Pᵢ − climb(dᵢ) ), reached for platform a
    high = min( Pᵢ + climb(dᵢ) ), reached for platform b
    under a volume:   F = its level (the lower one, where two overlap on plan)
    low ≤ high:       F = clamp( N, low, high )
    low > high:       F = low if d_a ≤ d_b, else high, but never beyond the banks of the nearest platform

In the last case there is no room for a bank: a **wall** stands where the two sides meet.

Tried: three platforms with the highest in the middle, an L around another, one inside a courtyard, one 4 m lower inside a courtyard, with banks in one piece and in steps, then 600 random layouts of 2 to 4 platforms. No jump over 45 cm outside a conflict or the foot of a building, and « Équilibré » still works by halving when all platforms rise together (brought minus dug never fell).

- With one platform, `grade` must return today's numbers, to the bit.
- Between two platforms, a bank that goes up may be made of brought earth, and one that goes down cut in the ground. Each then keeps the gentler of the two slopes (found by the review of D2).
- The last words of the rule were added in D2: without them, a volume caught between a high platform and a low one could have the high one's ground against its wall.
- Near the parcel's limit and round the neighbour's land (`reach`, worked out for each platform): tested in D2.
- Walls between platforms are counted apart from walls on the limit. Where two volumes touch, the wall is inside the building: named apart, « mur enterré entre deux volumes ».
- **Time**, measured in D2, four platforms: 3 ms on 50 × 40 m, 12 to 17 ms on 116 × 116 m (one platform: 1 and 6 ms). Cells of 1 m during the movement are not needed. « Proposer » tries some 50 levels, sliding up to 80 places.

## 3. What the student does

In « Terrain », once « Terrasser » is chosen: **Niveaux :** « Un seul » / « Un par volume ». The choice is saved with the ground settings. A project that has marked volumes opens on « Un par volume », whatever was saved.

| | Un seul (today) | Un par volume |
|---|---|---|
| **Fixe** | nothing moves by itself | nothing moves by itself; each platform is set by hand |
| **Au milieu** | ±0,00 follows the middle of the whole building | ±0,00 stays; each platform follows the middle of its own ground |
| A volume slides | the level follows, or not | only its own platform follows, or not |
| A height is set by hand | the volume leaves the ground | that platform is « fixe » from then on; the others still follow |
| « Sol fini » is typed | the building moves, the choice becomes « Fixe » | everything moves together, and all become « fixe » |
| Undo | level and volumes come back | the same |

- **Choosing « Un par volume »** marks every volume on the ground and puts each at its middle.
- **Going back to « Un seul »** removes the marks and puts them all, with what they carry, at ±0,00. One undo brings the platforms back.
- **On the ground or in the air:** the list of volumes has « Au sol / En l'air » for each one that rests on no other. Without it a volume on pilotis could not be drawn. A volume lifted by hand keeps what it was.
- **The list says** « au sol à 87,40 m (−1,50) », « sur le volume 1 », « en l'air ».
- **« Caler les étages »**, for volumes that touch and have equal storey heights: free / half a storey / one storey. Departure: half a storey, so that floors meet or are half a flight apart. Free during the movement, snapped on release, with the figure written.
- **Grouped volumes** stay at one level. So do volumes that carry the same upper one: it cannot rest on two levels. Changed in D4: when one of them is raised or lowered, Polis takes the others along instead of refusing, and the panel says that they share a level.
- **3D:** an altitude at each platform, under its nearest corner. No separate outline: the foot of the volume already draws it.
- Touch sizes, tokens and keyboard as elsewhere.

**One long building.** Platforms need several volumes, and most projects begin with one. « Couper en gradins » proposes 2 to 4 slices across the slope, along the building's own direction, as a preview. The slices leave the group they were in. A volume with a courtyard, a sloped roof or something on top is left alone, with the reason.

**Settled while building D7** (`terrain/slice.ts`, 30 December 2026, reviewed; seven findings, all fixed with tests in `terrain/slice.test.ts`, except the selection and the message after « Libre », checked in the browser):

- A second button beside « Proposer des solutions »: « Couper un volume en gradins », for the volume that is picked, or the only one. Its answers are cards like the others: preview, keep, one undo.
- Equal pieces of 6 m at least (an assumption, said on screen), square to the building's longest wall, on the side along which the ground changes most.
- One volume in the drawing: the whole is then raised or lowered until as much is dug as brought. Several: ±0,00 and the others stay, each piece is at its own middle.
- A cut is not shown when two neighbours would stay on one level, when a piece would be in several parts, off the parcel or beyond the known ground, or when it saves less than 5 % of this volume's own earth.
- Pieces are placed one after another, each lined up with the one before. This changed « Un par volume » and « En gradins » too. Where a volume between two others can be lined up with one only, the card says « là où c’est possible ».
- « Caler les étages » shows as soon as a cut was asked for, even with one level.
- Measured at 12 rue Cortot, one volume of 24 × 8 m: 730 m³ dug in one piece; about 270 in two, 200 in three, 180 in four, with 10 to 25 m of wall between platforms.

## 4. « Proposer »

One more card, « En gradins », when two volumes at least stand on the ground: each at its own middle, snapped, then all moved together until balanced. It gives dug, brought, walls on the limit **and walls between platforms**.
The other cards, sliding and turning keep the differences between platforms and move the whole drawing.

**Settled while building D6** (30 December 2026, reviewed; seven of eight findings fixed, with tests in `terrain/tiers.test.ts`):

- Only volumes on the parcel count, and two different levels at least: else no card. A volume off the parcel keeps its height from ±0,00.
- A volume set by hand is not put back at its middle; it moves with the whole, and the card says so.
- A volume in the air stays: when another goes up into it, the card names both.
- « Le moins de terre » and « Mur le plus bas » say what was searched: « avec un seul niveau », or « en gardant les écarts entre plateformes ».
- While a solution is only shown, the settings of one volume are hidden: they would change the drawing under it.
- Measured at 12 rue Cortot, three volumes of 8 × 8 m: 730 m³ dug on one level, 200 m³ « En gradins », with 22 m of wall between platforms.
- **Left as it is:** with six platforms on 116 × 116 m, the search takes some 3 s, in steps of 73 ms at most, and « Arrêter » acts only once the sliding begins.

## 5. What must change around it

**Editing**

| Where | Change for a volume on its own platform |
|---|---|
| `refusal` (`blocks.ts`) | negative height allowed with the mark |
| `moveBy` (`edits.ts`), vertical arrow (`ops.ts`) | the stop at 0 goes, for it and what it carries. A volume in the air stops at the lowest one of the drawing |
| `carriedBy`, `settle`, `pullTop` (`blocks.ts`) | never carried by a neighbour whose top happens to be at its floor: today deleting that neighbour would move it, its roof would go, and pulling it down would carve the neighbour |
| `unite` | refused across platforms, and with a volume in the air no higher than the platform: a piece could rest half on a volume, half on the ground |
| `settle` (after each change) | as soon as one volume has the mark, all those on the ground take it, those at 0 too: otherwise a neighbour whose roof comes to 0 would carry them |
| `carve`, `isolate`, cut by a line, « Forme » | the piece with the original floor keeps the mark, those above lose it |
| Copy, duplicate, « A / B » | the mark follows |
| `middle`, `followed` (`terrain/panel.ts`), the level rule of `model.ts` | today the rule gives one number for the project: it must also give heights, during a drag and at its end |

**Reading**

| Where | Today | Change |
|---|---|---|
| `standing()` (`grade.ts`) | volumes at 0 | platforms: rings and level |
| Wind (`windfield/around.ts`) | from 0.5 m up, **air passes under** | closed to the ground. The calculation itself is flat: said on screen when platforms differ |
| Water (`analysis/water`) | from 0.5 m up, **water passes under** | the same |
| Sun (`shapes.ts`), `pitch-geo.ts`, picking (`tools3d.ts:98`) | underside above 0 only | as at 0. The last two together, or picking a roof goes wrong |
| Floors (`floorsOf`) | « RDC », « R+1 » from ±0,00 | when platforms differ, floors are named by their height, and each volume has its own RDC |
| Height of the project, section's dimension | from ±0,00 | from the lowest platform, and said; the height of each volume from its own ground beside it |
| Test rule L ≥ H/2 | from ±0,00 | from the lowest platform: stricter, and said |
| Check list (`rules.ts`) | one level | banks measured from their own platform; « Murs entre plateformes » |
| Section, plan, DXF, chat | one level mark | one per platform |
| Compare A and B | « Sol fini » | ±0,00, lowest platform, number of platforms |

**Never said:** that a height respects the PLU. Each règlement measures it in its own way; Polis shows its figures and the ground they start from.

**Settled while building D5** (30 December 2026, reviewed; seven findings, all fixed with tests in `reading.test.ts`):

- **Wind and water** are flat calculations: each volume counts from its own ground (`src/volume/clear.ts`), what it carries from the same foot, all the layers of an imported model from one ground. Walls and steps between platforms are not in the wind, and the screen says so. A volume carried by two platforms goes down to the lower roof, so no false passage opens under it.
- **Sun, water, contour lines and DXF** still read a wall between platforms as a slope half a metre wide; the DXF says it.
- **The section** measures from the lowest platform under the volumes that are cut, even when the line passes beside that platform.
- **No height is called « the strictest case »**: a règlement may count from the natural ground, lower than any platform.
- **A floor seen from one volume** (façades, views) has its height only; « (RDC du volume 2) » is for lists of the whole project.

## 6. Files

- Two readers copy a volume field by field and drop what they do not know: `project/file.ts` and `volume/variants-part.ts`. Both learn `ground`.
- An older Polis refuses a file with a negative height. So the file is written with the lowest platform at 0, and one more figure says where the ±0,00 is; reading puts it back.
- An older Polis then opens it with each volume at the right altitude, but earthworks only for the lowest ones, models placed « from the project » too low by that figure, and so is the other variant when it has no level of its own. A variant with a platform under ±0,00 is set aside there, unread and unharmed. **If it saves, the platforms are lost.** Said in the change list.

## 7. What it will not do

- **No opinion on stability.** Walls between platforms load each other: from two platforms, the check list says « à justifier », or « non déterminé » when the soil is unknown, never « plausible ».
- **No basements:** a volume partly in the ground is drawn, its buried walls are not studied.
- **Access:** steps between levels raise questions of stairs and wheelchair access. Polis does not check them, and says so in one line.
- No ramps, no stairs outside.

## 8. Steps

| | Content | Size | Done when |
|---|---|---|---|
| D1 | The mark, `grounded`, all the editing table except the level rule, files | **large** | old projects unchanged; 1,000 random series of actions leave no volume moved that was not asked to |
| D2 | `grade` with several platforms: ground, volumes of earth, walls counted, check list | **large** | one platform: same numbers to the bit; the table above found again |
| D3 | Walls between platforms in 3D: each cell of the grid that a wall crosses is cut along it (`terrain/faces.ts`), so the face is upright, in the 3D view and in section | medium | a clean face, closed, on the parcel only |
| D4 | « Niveaux » (read from the marks of the volumes, not saved apart: an undo, a variant and a file bring it back), the level rule, « Au sol / En l'air », « Caler les étages » | **large** | each cell of the table of section 3 tried, mouse and touch |
| D5 | The reading table | medium | one test for each line |
| D6 | « En gradins » in « Proposer » | small | same site, same card |
| D7 | « Couper en gradins » (built) | medium | preview, keep, one undo |

**D1 to D5 reach students together**: a platform that the wind or the water passes under must not go out. D2 and the wind and water lines of D5 are for Opus, with a review; the rest suits `polis-builder`.

## 9. Decisions for the user

1. **« Caler les étages »**: half a storey as departure (recommended), or free?
2. **D7, cutting a long building**: with the first version (recommended, since most projects begin with one volume), or later?

## 10. Risks

- **The largest change to the volumes since the workshop was built.** Hence D1 alone first, with nothing new on screen.
- **Many small platforms** make a landscape of walls. The card gives their number and length.
- **The grid of 0.5 m** gave a wall half a metre of slope: solved in D3 for the 3D view and the section. The sun, the water, contour lines and the DXF still read the plain grid: accepted in D5. A cell where three platforms meet can keep a slope.
- **Time** for « Proposer », see section 2.
