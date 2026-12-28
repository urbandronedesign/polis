# Data on the 3D model (`src/dataviz3d`)

Overrides [`MASTER.md`](../MASTER.md) and follows [`data-representation.md`](./data-representation.md). One theme at a time on the
workshop's own model, never on Google's tiles. Transport lines and trees are the only context added to it.

## Forms, and why
| Datum | Form | Why |
|---|---|---|
| Use, height, date | Colour on the building | The value is known building by building |
| Built share (100 m), population (200 m) | Flat squares on the ground, white joints | A column among buildings would read as a building; a coloured roof as a value of that building |
| Noise, NO₂, slope, floods, quarries, parks, heights written in the plan, walking time | Painted ground, edges of the source kept | They are values of the ground outside. No value by façade or floor exists |
| Sale price of flats (cadastral section), type of urban form | Flat areas on the ground, value or code written on them | A section or a zone is not a building. The word on the ground carries what the colour cannot |
| Transport | Ribbons and stops (`src/volume/transit*`) | Width = vehicles an hour; fixed width where the frequency is not published |

## Rules
1. **Height means height.** Nothing is extruded that is not a building.
2. **Two extents.** Site: 400 m, only for layers that bear 1:1000 or closer. Quartier: 1 km. The camera goes there and comes back.
3. **Colours are those of the main map**, at 80 % or 100 %. Read the roof: it is the legend within 5 %, and a wall or a shaded face never goes under 91 % of it (`SHADE` in `scene.ts`), so that shade does not turn one class into the next. Measured on 27/12/2026 in Nantes: 0 to 3.7 % of pixels nearer another class, 9 to 23 % before. The panel says it in one sentence.
4. **Missing is hatched grey**, never a pale value and never zero. Failed, not covered, nothing here: three different messages in the panel. While a theme loads the model is white and has no legend. A request gives up after 20 s, is forgotten, and "Réessayer" asks again.
5. **Reading:** hover or tap. A street value is not read through a roof; a square or a zone is. The project and the trees give no value.
6. **Figures say what ground they count**, since the layers cover more than the model shows.
7. **PLU and flood plan** carry the advisory line in the legend and in the exported picture.
8. **One warning sentence in sight per theme** (`warn`), about the likeliest wrong reading, and the year of the data in the subtitle. Nothing points to a closed section.
9. **Heights of the plan** are ordered: storeys first, then metres; the motif tells R+n, R+n+C, R+n+A. Storeys are never turned into metres. Only an unreadable text is "unknown". Written marks stand on the model.
10. **Transport over a theme:** lines at reduced width with a white edge, station names only, key on one row.
11. Exported picture: title, unit, classes, warning, precision, source and date under the image; north and scale on the ground; no handles, no picked roof.
12. **Sale prices** are called "Prix de vente des appartements", never a land price: median per section, 11 sales or more over three full years, hatched under that. No sale, address or building. Paris and Nantes have their own limits.
13. **Urban form** (local climate zones) is never called heat or temperature without "type de forme urbaine". The figures stand beside the class; a class its built share contradicts by more than 15 points gets "?".

## Files
`themes.ts` list and precision · `blocks.ts`, `paint.ts`, `slope.ts` what is drawn · `scene.ts` three.js · `legend.ts` words of the legend ·
`panel.ts` and `dataviz3d.css` the look only · `export.ts` picture · `index.ts` `attach()`, the one entry point.
A new theme: one entry in `themes.ts`, and `volume: 'same'` in `src/map-layers/catalog.ts` (a test checks both).

## Not drawn
Clay and groundwater (1:25 000), housing tenure and income, polluted soils, registered installations, zoning: main map only. Heat hazard of the Institut Paris Region: no open licence found. Cool places of Nantes: not studied.
