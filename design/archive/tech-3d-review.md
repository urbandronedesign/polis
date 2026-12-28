# Polis: technical review, 2D and 3D

*26 December 2026. Based on the code as it stands today, including changes other sessions have not committed yet.*
*Marks: **[M]** = I tested it on this PC today. **[U]** = not verified, or seen only in a search extract. Speeds in this document are targets, never measurements.*

## 1. Verdict

**Go for a small 2D + 3D "volume workshop" inside Polis. No-go for a 3D platform.**

- **One project model in metres, two synchronised views.** A precise 2D plan and a real-time 3D view read the same geometry. Move a wall in one and the other follows.
- **Recommended 3D engine: three.js, in its own scene**, not inside the map. The 2D plan is a vector drawing (SVG). MapLibre stays as the map for finding the site.
- **Your PC should be enough** for a parcel and its neighbourhood. It is not enough for a photorealistic city. This has to be proven by the prototype.
- **Reading the PLU correctly stays first.** The view must never show a limit the rules do not support. A convincing 3D envelope built on a misread rule is worse than no envelope.

**What this displaces.** Each phase below takes time from phase 2 of `plan-pro.md` ("understand the rules"). That plan also says "no 3D studio", and `CLAUDE.md` and `plan.md` exclude a massing editor. Your new request overrides them, so those files should be updated. I advise building the prototype now, then stopping until rule reading passes its own tests.

**Parts I advise against:** wind simulation, regulatory noise, photorealistic rendering, and a general modelling tool. Forma, Rhino and Twinmotion already cover these.

## 2. The present stack

| Part | Verdict | Why |
|---|---|---|
| TypeScript + Vite | **Keep, update** | Good fit. But the installed Vite 5.4 [no longer receives fixes](https://vite.dev/releases); the current version is 8.4 |
| MapLibre 4.7.1 | **Keep for the map** | Good for search, zoning and parcel choice. Version 6 is current, and [the move requires code changes](https://github.com/maplibre/maplibre-gl-js/blob/main/docs/guides/v5-to-v6-migration-guide.md). 3D does not need it, so do it separately |
| No interface framework | **Keep** | Enough for this size. The workshop needs one shared project state with undo, not a framework |
| Browser storage | **Change** | IGN answers are cached in `localStorage`, which is small. 3D site data must go in IndexedDB. Workshop projects also need a "save to file", because clearing the browser would erase them |
| Python engine | **Keep for finance only** | See below |
| Development server as the only backend | **Risk** | Règlement retrieval exists only while `npm run dev` is running; a built version loses it. `/api/fetch` also fetches any address and may let any web page you have open read the answer. Accept only requests from Polis itself, and only public addresses |

**How the app and the Python engine connect today: by hand.** The app exports a settings file and you run the engine in a terminal. No result comes back.

Capacity is also calculated twice, with different answers when a rule is missing:

| Missing rule | App | Python engine |
|---|---|---|
| Emprise | No result | Uses the **whole plot** |
| Height | No result | 0 levels |
| Setbacks, even if confirmed | Ignored | Removed from the export |

**Fix:** calculate geometry once, in the app, and send the resulting areas to Python for the bilan. Python should refuse to run when they are missing.

**This PC [M]:** Intel Core i5-1235U, integrated Intel Iris Xe graphics, 1920 × 1080 screen, 16 GB of memory with about 4 GB free. The graphics chip shares that memory. A "Parsec" virtual display is also installed; it is not a graphics card.

## 3. 2D and 3D together

| View | Tool | Role |
|---|---|---|
| **Map** | MapLibre (exists) | Find the address, pick the parcel, see zoning |
| **2D plan** | SVG, in metres | Parcel, side types, setbacks, bandes, footprint, dimensions |
| **3D** | three.js | Volumes, envelope, terrain, neighbours, sun |

The plan and the 3D view sit side by side, or either one fills the screen.

**How they stay in step.** Neither view owns the geometry. The model holds the parcel sides, the volumes (outline, base level, storeys) and links to the rules. Every edit changes the model, then both views redraw. There is one selection, one undo and one calculation.

**Why not one engine with a camera switch?** A top view in three.js would work for a quick look. But dimensions, line weights, hatching and text are laborious there. SVG gives sharp lines, typed dimensions and a vector PDF at 1:200 for the dossier. The cost is a second drawing layer, kept honest by automatic tests.

**Why not draw the plan in MapLibre?** It is a web map: its projection stretches lengths by a factor of about 1.3 to 1.6 in mainland France and Corsica, and it has no dimensioning tools. An IGN photo or cadastre image can still sit under the SVG plan.

## 4. The 3D options

| Option | Editing volumes | Sun and shadows | Terrain and French data | Licence | Effort | Verdict |
|---|---|---|---|---|---|---|
| MapLibre extrusions | Weak: vertical blocks only | Building shadows are [still an open request](https://github.com/maplibre/maplibre-gl-js/issues/8830) | Terrain yes; BD TOPO after conversion | BSD-3 | S | Context only |
| three.js **inside** MapLibre | Good | Possible, but the map receives no shadows unless we add a ground | Tied to map projection and camera | MIT + BSD-3 | M–L | Second choice |
| **three.js, own scene** | **Good; we build the tools** | **Shadow maps, plus exact ray tests for sun hours** | **We load IGN data in local metres** | [MIT](https://www.npmjs.com/package/three) | **M** | **Recommended** |
| deck.gl | Weak: made for data display | [Shadows supported](https://deck.gl/docs/developer-guide/using-effects) | Good for large datasets | MIT | M | No |
| CesiumJS | Possible, laborious | [Built in](https://cesium.com/learn/cesiumjs/ref-doc/ShadowMap.html) | Global terrain; French data must be converted | Apache-2.0 | L | Too heavy for one parcel |
| Babylon.js | Good | Good | Same loading work as three.js | Apache-2.0 | M | Valid, but fewer geospatial add-ons |
| [iTowns](https://github.com/iTowns/itowns) (IGN, CIRIL) | We build it | Via three.js | Strong | MIT or CeCILL-B | M–L | Good viewer, more than we need |
| Rhino, Forma, Twinmotion | Excellent | Excellent | Varies | Commercial | – | Use them after Polis |

All the libraries above had a release in December 2026 (npm, checked today).

**Why three.js wins:** the difficult part is not the picture. It is precise geometry linked to rules, at the scale of one parcel. A separate scene gives true metres, full control of sun and shadows, and no dependency on the map's camera.

**Keep in reserve:** [Giro3D](https://www.npmjs.com/package/@giro3d/giro3d) (MIT, built on three.js) loads French terrain and LiDAR and includes a sun-exposure tool. It accepts only certain three.js versions, and today's latest is not one of them. Consider it only if loading terrain ourselves proves costly.

**The commercial alternative.** Forma Site Design already offers [sun hours, daylight, wind and noise](https://www.autodesk.com/products/forma-site-design/environmental-impact-analysis) [U]. Its data coverage in France is not verified. If you already have the AEC Collection, test Forma on one project before funding phase 3. Polis's advantage is the link between each limit and its PLU article, not the 3D itself.

## 5. French data for the 3D context

| Data | Use | What I found |
|---|---|---|
| **BD TOPO buildings** | Neighbouring volumes | 682 buildings in a 600 × 600 m area of Lyon: 1.1 MB, half a second, readable directly by the browser **[M]**. [Quarterly updates, metre-level accuracy](https://www.data.gouv.fr/datasets/bd-topo-r) |
| **LiDAR HD** height models | Terrain, roofs, trees | [50 cm grid](https://www.data.gouv.fr/datasets/mns-lidar-hd). A 200 × 200 m tile loads in about 1 s, readable by the browser **[M]** |
| **LiDAR HD** point clouds | Checking a roof or tree | Compressed 1 km tiles (COPC). Leave for later |
| **RGE ALTI** | Fallback terrain | 1 m and 5 m grids, but [updates stopped in 2024](https://www.data.gouv.fr/datasets/rge-alti-r). Polis uses it today, sampling only five points |
| **Cadastre** | Parcel outline | Available in Lambert-93 metres **[M]** |
| **Ready-made 3D city service** | – | I found no national IGN 3D Tiles buildings service. Some towns publish their own models |

**Licence:** BD TOPO, RGE ALTI and LiDAR HD use the Licence Ouverte 2.0: free reuse with attribution.

**Coverage:** a third-party count of 6 September 2026 gives published LiDAR HD over [78 % of communal area](https://www.data.gouv.fr/datasets/carte-du-lidar-hd-de-lign-par-commune-date-du-vol-et-couverture-en-france), with 3,054 communes without any. Polis must say when it falls back to older data.

### Precision traps

1. **Neighbour heights are approximate.** I compared 52 Lyon buildings between BD TOPO and LiDAR **[M]**. The typical gap was 1.2 m, 10 differed by more than 3 m, and the worst by 19 m. The two sources do not measure exactly the same thing: BD TOPO's height reportedly stops at the [gutter](https://wiki.openstreetmap.org/wiki/Organised_Editing/Activities/TomTom/Global_-_Building_Height_Imports/France_-_IGN_BD_TOPO_Building_Heights_Import) [U]. Show the source, and use LiDAR for neighbours that matter.
2. **Neighbour outlines can be off by about 3 m.** That is the accuracy BD TOPO declared for almost every building in the sample **[M]**.
3. **The cadastre is not a boundary survey.** It [serves tax purposes](https://www.assemblee-nationale.fr/dyn/12/questions/QANR5L12QE72292.pdf) [U]. Allow a géomètre's plan to replace it, and label which one is used.
4. **Lambert-93 is not exactly true length.** By my calculation, 40 m is off by about 3 cm in Lyon and 7 cm in Lille. Correct it with the local scale.
5. **Lambert north is not true north.** The angle reaches about 5° in Brest and 4° in Corsica. Ignoring it turns every shadow.
6. **Large coordinates make graphics jump.** At Lambert-93 values, the graphics card can only place points to about 0.5 m. Subtract a local origin first.
7. **Heights need one reference.** Keep everything in the French levelling system (NGF) and never mix in GPS heights.

A dimension displayed to the centimetre is not accurate to the centimetre. The screen must say so.

## 6. Which analyses are credible

| Analysis | In the browser? | Label |
|---|---|---|
| Shadows for a date and hour | **Yes, live** | Indicative: depends on neighbour heights and trees |
| Sun hours on ground and façades | **Yes**, a few seconds after an edit | Indicative; state date, time step and obstacles |
| Slope, sections, cut and fill | **Yes** | Indicative without a survey |
| View corridors | **Yes** | Indicative; not a regulatory view protection check |
| Sky view | **Yes**, on demand | Indicative; not a daylight compliance study |
| Setbacks, height, envelope | **Yes, live** | Only from confirmed rules |
| Wind | **No** | Results [are easily compromised](https://lirias.kuleuven.be/handle/123456789/346036) by the method. Show a wind rose at most; use Forma or a specialist |
| Regulatory noise | **No** | Show official noise maps and classifications; use an acoustician |

**The current sun code cannot drive shadows.** It gives noon height and day length, but no sun direction and no clock time. Its simplified formula is also wrong by up to 1°, by my calculation. With the sun at 10°, 1° changes the shadow of an 18 m building by about 9 m. Replace it with a standard astronomical calculation, including summer time.

## 7. From PLU rules to a volume

**Inputs required**

- **Parcel:** outline and its source. You mark each side as street, side or rear boundary; Polis may suggest but not decide.
- **Ground:** the level heights are measured from: natural ground, finished ground or street.
- **Rules:** confirmed by you, for this parcel, with quote, article, secteur and bande.
- **Height meaning:** up to égout, acrotère or faîtage.
- **Your design choices:** outline, storeys, floor heights. These are project decisions, never presented as rules.

**How the envelope is built**

1. Cut the parcel by setbacks, bandes and protected areas.
2. For each level, apply the setback required at the height of the *top* of that level. A rule "L ≥ H/2, minimum 3 m" gives a smaller outline as you go up.
3. Apply gabarits on streets, then the height limits.
4. Check emprise, pleine terre and parking separately. They limit quantities, not shape.

**What stays undetermined**

| Situation | What Polis shows |
|---|---|
| A confirmed rule | A solid surface; one click opens quote and article |
| "Not regulated", quoted and confirmed | No limit from that rule, stated in words |
| Rule missing, unread or unconfirmed | **No surface.** A dashed "not determined" note, and no capacity total |
| "See the plan" | Asks you to read the plan and enter the value with its reference |
| Street width or reference ground unknown | Asks for it; the rule stays open |
| ABF, PPRI, OAP, servitudes | A visible reservation, even when the volume fits |

You can still draw a volume freely when rules are missing. Polis then says **"not checked"**, never "compliant". Even with every rule confirmed, it says "fits the confirmed rules", not "authorised".

## 8. Plan

| Phase | Content | Size | Accepted when |
|---|---|---|---|
| **0. Clean base** | Replace the sun calculation; one shared capacity calculation; safer local server | S | Sun position within 0.1° of a published reference; missing rules give no number anywhere |
| **1. Prototype** | See below | M | All checks below pass |
| **Gate** | Phase 2 of `plan-pro.md` | – | Rule reading reaches its "Go" thresholds |
| **2. Rule envelope** | Confirmed rules drive setbacks, bandes, gabarits; areas per level; link to Python | L | 10 past projects checked by hand; no surface without a confirmed source |
| **3. Site analysis** | LiDAR terrain and roofs, sun hours, views, sections | M | Matches Rhino or Forma on 3 sites, with gaps explained |
| **4. Outputs** | Vector plan at scale, images, export to Rhino and Twinmotion | S–M | Correct size and position after import |

Update Vite and MapLibre separately, never in the same step as 3D work.

### Build this first: one parcel, one volume, two views

One real parcel, its neighbours and terrain from saved IGN files; one editable building; a date and hour slider. Rules come from a clearly labelled **test case**, not from the PLU reader. It shows no capacity verdict.

**It must be correct**

- [ ] Typing 12.00 m in the plan gives 12.00 m in both views.
- [ ] Moving a wall in 2D updates 3D; changing height or moving a wall in 3D updates the plan. One undo reverses both.
- [ ] After 100 automatic random edits, both views have identical coordinates.
- [ ] Known lengths match Lambert-93 values, corrected for scale, within 1 cm.
- [ ] Test plot 15 × 40 m, "L ≥ H/2, minimum 3 m" on the two long sides, four levels of 3 m: widths of **9, 9, 6 and 3 m**, or 1,080 m² of floor outlines in total. (This is not SdP; no other rule is applied.)
- [ ] A 10 m block casts a shadow of the calculated length within 0.25 m, at three dates, with the correct north.
- [ ] Removing one rule removes its surface and shows "not determined".

**It must be quick on this PC** (1920 × 1080, about 700 neighbouring buildings, on mains and on battery)

| Measure | Target |
|---|---|
| Dragging a wall or the hour slider | At least 30 images per second for 95 % of the time |
| Edit in one view visible in the other | Under 0.1 s |
| Opening a saved site | Under 2 s |
| Sun hours, 5,000 points, one day, hourly | Under 3 s, without freezing the screen |
| Extra memory | Under 500 MB |
| Nothing moving | No continuous redrawing |

**Stop rule:** if dragging stays below 20 images per second after reducing shadow quality and the number of neighbours, stop. Keep the 2D plan with a simple 3D preview, and use Forma or Rhino for the rest.

## 9. Main risks

1. **False confidence.** 3D looks authoritative. Open rules must be as visible as the volume.
2. **Lost priority.** 3D is more enjoyable to build than PLU reading. The gate in section 8 protects it.
3. **Weak neighbour data.** Shadows are only as good as heights and trees.
4. **Scope growth.** Curved shapes, complex roofs and materials belong in Rhino.
5. **Shared memory.** Pause the map while the workshop is open, and do not run the local AI at the same time.

## 10. Decisions for you

1. **Accept the gate?** Prototype now, then rule reading before phase 2. I recommend yes.
2. **Lift the "no massing editor" exclusion** in `CLAUDE.md`, `plan.md` and `plan-pro.md`, for this limited scope only?
3. **Do you have Forma through the AEC Collection?** If yes, compare it before phase 3.
4. **Which real parcel for the prototype?** Ideally a past project with a géomètre's plan and a shadow study.
5. **First volume types?** I recommend straight-walled blocks, stepped levels and flat roofs. Pitched roofs come later.

## 11. Not verified

- Any speed on this PC. The targets still have to be measured.
- Forma's data coverage and price for France.
- The official BD TOPO definition of building height, and official LiDAR HD vertical accuracy.
- IGN service behaviour beyond a few requests in one part of Lyon. Limits and availability can change.
- The legal text and current article numbers of the national distance rules. Légifrance could not be opened.
- Which export format works best with your versions of Rhino and Twinmotion.
