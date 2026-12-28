# The guide (F1)

A guide in French and English, inside Polis, readable with no internet. Readers: design school students and teachers.
It is made of Markdown files, one per chapter and language, shown by a page of the app (`src/ui/page.ts`).

## Files
`src/help/guide/fr/NN-name.md` and `src/help/guide/en/NN-name.md`: same file names, same section ids, in the same order.

| File | Content |
|---|---|
| `01-start` | What Polis is for, the workflow (site first, project second), the frame of the screen, projects and `.polis` files, where data is kept, light and dark, touch table, updates |
| `02-site` | Choosing a parcel, everything the Site step shows, each analysis |
| `03-rules` | Reading the PLU: official text, quotes, confirming a rule, typed rules with proof, « non déterminé », limits |
| `04-maps` | Layers of the map, questions, past maps, particles, boards (Planches) |
| `05-field` | Observations: photos, sketches, counts, interviews, automatic placing |
| `06-brief` | The brief and its check against the site and the rules |
| `07-volume` | Drawing and editing volumes, gizmo, sections, sun, wind, simulations, roofs, data in 3D, imports (Rhino, Blender, DXF, scans), Google view |
| `08-write` | The assistant, attached files and folders, Claude by MCP, the analysis document and exports |
| `09-sources` | Every data source: producer, what Polis takes from it, licence, precision, limits, link |
| `10-methods` | How each result is computed: method, assumptions, what it is not |
| `11-connectors` | Private services with the user's own key, providers with a free tier |
| `12-help` | Problem → cause → what to do; glossary; keyboard; privacy |

## Markdown understood by the page (nothing else)
- First line `# Title`. Sections `## Title {#id}`, sub-sections `### Title {#id}`. Ids: lower case, digits, hyphens, unique in the
  whole guide, prefixed by the chapter (`site-sun`). French and English have the same ids in the same order.
- Paragraphs, `- ` lists (one level), `1. ` lists, tables with a header row, `> ` notes, `**bold**`, `` `code` ``,
  `[text](https://…)` and `[text](#id)` to another section. No HTML, no images, no nested lists.

## Writing
- From the code and the screen, never from memory. The button names are the exact French labels of the interface, in « » in
  both languages (the interface is in French); the English text adds a translation in brackets the first time.
- Say what to do, what is seen, and what the result is not. Name the usual mistake where there is one.
- Prices, quotas and versions only in `11-connectors`, dated.
- PLU: Polis never states a rule without its official source; without one it says « non déterminé ». The person confirms each
  rule. It is an aid to decision, not legal advice. Never write an example rule value as if it were real.
- Do not describe what is hidden (`SHOW_CAPACITY`), nor internal files, addresses of the school, or the development tools.
- No exclamation marks, no advertising. Write « Polis does not do X » plainly.

## The page
Contents on the left, text on the right (about 70 characters wide), search across the current language, « Français / English »
switch that stays at the same section, remembered. F1 opens it at the chapter of the current step; also in the « Aide » menu.
`src/help/guide.test.ts` checks: same files, ids and order in both languages; every `#id` link exists; only the Markdown above;
no table row with a missing cell.
