# PLU Knowledge Base — process each PLU once

**Goal:** extract a commune's PLU règlement rules **once per zone**, store them in a
durable local knowledge base, and reuse them for every parcel — saving LLM compute
and making the tool fast and robust, without weakening the legal-trust contract.

## The reframing

PLU rules are **per-zone, not per-parcel**. Every parcel in Lyon zone `UCe1b` shares
the *same* règlement. So the atomic unit of extraction and storage is
**(document, zone)**, not the parcel. Pick 40 parcels in a commune → pay the LLM cost
at most once per distinct zone, then never again.

## Identity & versioning (real GPU fields)

From API Carto `gpu/zone-urba` (verified live):

| Field | Role |
|---|---|
| `gpu_doc_id` | **document identity** = the version boundary (changes on revision) |
| `partition` / `idurba` | document grouping (e.g. `DU_200046977` = Lyon PLU-H) |
| `libelle` | **zone code** (`UCe1b`) |
| `datappro` | approval date, human-facing version (**can be null**) |
| `gpu_timestamp` | change-detection fallback |

**Rule-set key = `${gpu_doc_id}::${zoneCode}`.** Because `datappro` is sometimes null,
`gpu_doc_id` is the real version boundary: a PLU revision changes the id → the key
changes → stale rules are surfaced, never silently reused.

## Storage — IndexedDB (durable), not localStorage

Three object stores:

- **documents** — `gpuDocId, partition, type, communes[], approvalDate, reglementUrl, cachedText, updatedAt`
- **zones** (the asset) — `key=gpuDocId::zoneCode, libelong, rules: PluRule[], confirmedCount, updatedAt`
- **parcels** (cheap lookup) — `parcelId → { gpuDocId, zoneCode }`

Why IndexedDB: a parsed règlement is ~500 KB of text *per document*; rule-sets across
many communes exceed localStorage's ~5 MB. The KB is **durable & versioned** — distinct
from the ephemeral TTL API cache (`src/data/cache.ts`), which stays as-is.

## Flow — before vs after

- **Before:** every parcel → fetch règlement → parse PDF → LLM extract → confirm.
- **After:** parcel → zone (cheap API Carto) → KB lookup on `gpuDocId::zone`:
  - **hit + confirmed** → instant, **zero LLM**, rules shown with their citations;
  - **hit + stale** (doc id changed) → "PLU révisé — à revérifier", re-extract;
  - **miss** → the one-time extract, then **write to KB** — shared forever after.

## Two multipliers

1. **Zone-chunk the règlement.** Règlements are organised by zone heading
   ("DISPOSITIONS APPLICABLES À LA ZONE UA…"). `findZoneChapter(text, zoneCode)` narrows
   the parsed text to that zone's chapter (with hierarchical fallback `UCe1b → UCe → UC`),
   so extraction sees ~10 pages that **fit a 4B model's context** — and that chapter is
   exactly the KB's unit. Chunking and caching are the same idea.
2. **Cache the parsed PDF text per document** — parse those 200+ pages once.

## Trust contract (non-negotiable, preserved)

- Reused rules keep their **verbatim citations + "not legal advice" disclaimer**; the KB
  records `updatedAt` (when confirmed). Reuse never weakens provenance.
- **Version pinning on `gpu_doc_id`** → automatic invalidation on revision.
- Only **confirmed** rules feed capacity/feasibility (unchanged). Undetermined stays
  undetermined, never guessed.

## Export / import

The KB serialises to JSON → backup, portability, and a **versioned studio asset** (a
studio's confirmed PLU rules are real IP; can be git-committed in the private repo or
shared via a folder). Later: a shared studio KB.

## Phasing

- **P1+P2 (this work):** IndexedDB KB + `gpuDocId::zone` keying + lookup-before-extract +
  save-after-confirm + document-text cache + zone-chunked extraction. The zone becomes the
  atomic unit. Pure keying/chunking logic is unit-tested; the store has a memory backend
  (tests) and an IndexedDB backend (browser).
- **P3:** batch "process this commune" mode; staleness banner on revision; export/import UI.
- **P4 (optional):** shared studio KB.

## Generalises

The same commune-keyed durable-cache pattern later fits DVF comps, risks, and taxe rates.
PLU is done first — it is the expensive, legally load-bearing one.

## Modules

```
src/kb/
  types.ts     KbDocument / KbZone / KbParcel records
  keys.ts      zoneKey(), version/staleness helpers
  chunk.ts     splitReglementByZone(), findZoneChapter() (+ hierarchical fallback)
  store.ts     KbBackend interface · MemoryBackend (tests) · idbBackend() · Kb facade
```

## Nantes Métropole (27 December 2026)

One PLUm for 24 communes (`DU_244400404`): 238 pages, 24 MB, 680,000 characters. The file is named 3 December 2026 and its
text is dated 6 February 2026. The GPU gives no approval date, so Polis shows none.

- **Reader version 5.** Sector titles without a colon, sub-sectors that replace their sector, sentences cut at ";", running
  page titles kept out of quotes, zones A and N (one letter), zone 1AU read in the zone U of the same name. Tests:
  `src/plu/nantes.test.ts`, `src/kb/chunk.test.ts`.
- **On the plans, not in the text:** heights (4-2-3), parking per dwelling (4-2-5-1), offices (4-2-5-2), shops (4-2-5-3),
  runoff flooding (4-2-6). `src/data/nantesPlan.ts` quotes what the Métropole publishes for the parcel and links the exact
  sheet. Shown "à vérifier au plan", never a rule.
- **Another city:** add an entry to `src/data/cities.ts`.
- **General provisions:** `src/plu/generalProvisions.ts` names the article of a passage of the 1re partie, 4.2 (p. 32 to 55), and of
  part 2 of Paris (p. 21 to 36). Used by the search tool. A passage of the risk areas or of another town keeps no article.
- **Not read:** the PSMV of the old centre, the heritage part (3e partie), the general provisions beside each article, the OAP.
- **Reader version 6 (after an independent check).** Renvois to the general provisions for each sector and for parking; the
  biotope coefficient and small plots "à lire"; setback lines of the plan (15-01) quoted beside both setbacks; "<10" is the
  highest point, "9" the average; zone 2AU says it cannot be built on for now. Tests: `src/plu/review-nantes.test.ts`.
- **"Lecture non vérifiée"** is shown until a person has compared the readings with the document:
  `PLUM_CHECKED.readingChecked` in `src/data/cities.ts`. It holds for one GPU document id; a new one brings the warning back.
- **PSMV parcels, everywhere but the Marais (Paris 3e, 4e):** nothing is read, neither the PSMV nor the PLU, and values confirmed
  before no longer count. One function decides: `isUnreadPsmv` in `src/plu/psmv.ts` (fetch, read, local AI, restore, chat).
- **A download belongs to its parcel:** `src/plu/reglement.ts` stops and saves nothing when another parcel was opened meanwhile.
- **"Lecture non vérifiée"** is one sentence (`NOT_VERIFIED`), shown in every town but Paris, and in the Marais.
- **Reader version 7 (second independent check).** Tests on whole pages (`src/plu/review-pages.test.ts`, `__fixtures__/pages`),
  because shortened extracts had hidden errors. When a figure cannot be tied to its sector it is "à lire", never offered.
- **Zones A and N outside Nantes and Paris (zone N, checked p. 208 to 222):** figures are off (articles are named, "à lire"). The check found one sub-sector's figure given
  to another (Laval, Biarritz, Arcachon, Saint-Malo, Tours, Valence). A town comes back once its zones are checked, with a test.

## Towns without figures (reader version 8, 27 December 2026)

A check of 16 zones in 16 towns found 60 wrong figures in 166. So a figure, a formula or "non réglementé" is offered only in the
towns of `CHECKED_TOWNS` (`src/data/cities.ts`): Paris and Nantes Métropole. Elsewhere `articlesToRead` shows each article in its
own words, with article, page and link, marked "à lire"; the local AI is closed; values kept before are withdrawn when the parcel is
opened, with the reason. One door: `readFor` in `src/plu/unchecked.ts`.

### A rule typed by a person

In those towns, and only there, a person may type a rule: rule, value and unit, article, PDF page, exact quote. `src/plu/typed.ts`
checks it, `src/ui/typed.ts` shows it.

- **Text.** One way in, in every town: "Récupérer via le GPU", which reads the zone's chapter in the GPU's own file (`textVersion` marks its
  text in the knowledge base). There is no address field and no route that fetches an address. Pasted words are only looked for
  ("Retrouver un passage"): Polis says their page and zone, and reads no figure in them. The local AI gets the zone's chapter of that file and
  nothing else. A text without the mark is absent, Paris and Nantes included.
- **Rules kept in Paris and Nantes.** `checkRetained` (`src/plu/reread.ts`) compares them with the official chapter at each opening. The quote
  must stand in it; quote, page and link then come from the new reading. Without the text they wait in `held`: not used, not lost, and they
  return when their quote is found. A figure of the local AI has no page; it stays only with official words that hold it.
- **Import.** A knowledge-base file brings no text, no reading, no choice of a parcel and no confirmation, and replaces nothing.
- **Proof.** The quote must stand on that page (line breaks, hyphenation, spaces and typographic signs do not count) and hold the figure,
  directly followed by its unit. "1 place pour 60 m²" cannot be typed (note it in the brief): only "par logement" and "pour 100 m²" exist.
- **Refused.** A page without text; a page in another zone's chapter; a figure of another sector, of a condition ("lorsque…"), of a fence,
  a stream, stored or moved soil or an annexe, of another rule; the figure of another column of a table; a minimum for a footprint, height, storeys or floor area; a maximum for a setback or pleine terre.
- **To tick before confirming**, only when it applies: exception in, before or after the quote (next page too), or "porté à",
  "majoré", "usage exclusif", "peut être" near the figure, with its own words; point of measure of a
  height; sector named or in a title above (kept as `special`); page outside the zone's chapter, or chapter not found; plan rule; OAP;
  several zones; several figures, unless a sector, a level or a column tells them apart; the column of a table; article number not found. What was ticked is kept word for word: when the fact changes, Polis asks again.
  Notes and ticked facts travel in `rule.note`: every output of a rule must show it.
- **Scanned document.** Kept as a note "à vérifier avec l'enseignant". It is never a rule.
- **Not checked.** The meaning. Polis looks for signs of error; a wrong rule without such a sign passes.
- **Place.** Kept by parcel in the browser (`polis.saisie.<parcel>`), never in the zone's rules. `dossier.rules` never holds one:
  read the rules through `rulesOf(dossier)`, which lays over them those that a person confirmed and that pass the checks now.
  Another document or zone: "à vérifier", not used.
- **Name.** "Saisie par une personne" wherever it appears (`typedMark`). New consumers of rules must write it.
- **Way in.** The form only. No chat or MCP tool writes one. A `.polis` file carries them without any confirmation: they are checked
  again, then wait for a person.

### To open a town

Correct its faults, then compare every figure of every zone with the PDF, line by line, and add whole-page tests. Only then add it
to the list and raise `READER_VERSION`. Faults seen in one zone per town by reading the extracts of version 7 again. The list is not
complete: other zones were not looked at.

| Town, zone | Fault of the reader | Page |
|---|---|---|
| Quimper UEi | setbacks from the RN 165, the bypass and the RD 365 (50, 35, 25, 10 m) offered as the street rule; 10.50 and 14 m of UEc, UEt, UEe, UEs given to UEi; 6 m along the boundaries offered as the height | 112, 117, 118 |
| Pau UD | cells "non réglementé" of the parking table offered without their use | 111 |
| Troyes 1AUAA | articles of zones NE, NJ and NP; the zone itself sends to UAA (chapter end corrected in version 8) | 238, 252 to 277 |
| Angoulême UM | railway distances (5 m) and an extra storey (3 m) offered as street setback; boundary rule filed under the street | 137, 138 |
| Laval UB | UB-1 (2 m) and UB-2 (3 m) not told apart; permeable ground (30 %) offered as pleine terre; parking table without its uses | 48, 55, 56 |
| Colmar 1AUc | 4 m without its sector; 6 m from a ditch offered as a boundary rule; articles of 1AUY (chapter end corrected in version 8) | 108, 110, 120, 121 |
| Ajaccio UIa | footprint "non réglementée" although the same sentence sets 50 %; 20 m from the boulevard left out of the setbacks | 124, 125 |
| Vannes UCb | 3.50 m beyond the 20 m strip offered as the height | 63 |
| La Rochelle UQ | 27 m of UQ+ given to UQ; 10 % of large operations offered as a formula | 146, 148 |
| Arcachon UM2 | place of annexes and pools offered as a street formula; minimum footprint 60 % offered as a maximum; heights of roof conversions and social housing offered as the rule | 74, 76, 78, 79 |
| Bourg UX1 | tree planting per parking space offered as a green-ground formula | 140 |
| Reims UAd | boundary formulas of UAa, UAb and UAc; envelope on the street of other sectors; distance between two buildings offered as a height | 28 to 31 |
| Versailles USPa | parking per classroom and per dwelling mixed; the setback next to zone UG without its condition | 315, 318, 319 |
| Valence UEb | "non réglementé" of several uses offered for parking without the use | 87, 88 |
| Saint-Malo UM2 | figures of sectors ZA2 and ZA3 without telling which sub-sector | 401, 402 |
| Tours UC | 66 % holds only for plots under 180 m²; parking table read across uses | 43, 57 |
| Aix US20 | parking of shops: two norms offered side by side without their condition | 411 |

For Valence, Biarritz, Saint-Malo and Aix see also `src/plu/review-pages.test.ts`. Zones A and N of every town: see above.

## Learning from a misreading

`skills/lire-un-plu/lectures.md` holds one line per misreading of the reader, each with its regression test
(`src/plu/lessons.test.ts` checks that the test exists). A model may propose a line; a person accepts it. Nothing learned
confirms a rule or replaces a quote. `src/plu/readingNotes.ts` is the short method given to a model, without any figure.

## What a shared database could hold

| Shared | Why |
|---|---|
| Text of a document by `gpu_doc_id`, page breaks kept | same for everybody; saves 24 MB and the PDF reading |
| Readings by zone and `READER_VERSION` | computed from that text, can be redone |
| List of misreadings | common, reviewed by a person |

Never shared as a fact: what someone retained. It holds for one parcel and one project; each person confirms it.
City open data stays out: it is read live, with its date.

## Specialist's fault list, reader version 7 (27 December 2026)

Fresh sample of 16 zones in 16 towns: 60 of 166 offered figures were wrong. This is why figures are off outside the checked towns. To open a town, fix its lines here first, then compare its zones line by line with the PDF.

| Zone | Wrong / total | Main error |
|---|---|---|
| Troyes 1AUAA | 15/15 | Chapter ran on into N zones (p. 252–277); UAA's rules apply (p. 237). Chapter end fixed in version 8 |
| Laval UB | 8/15 | Parking table loses its row names (p. 55–56) |
| Arcachon UM2 | 7/23 | 15 / 12,50 m and 14 / 11,50 m are exceptions; the rule is 11,50 / 9 m (p. 78–79). "0,5 place" also read as 5 (p. 81). The 60 % is a minimum |
| Colmar 1AUc | 6/17 | 12 m comes from 1AUY (p. 121); its own is 9 m eaves, 15 m ridge (p. 111). 4 m is 1AUr's. Chapter end fixed in version 8 |
| Reims UAd | 4/12 | L ≥ H − 5 is for UAa, UAb, UAc (p. 28–29); UAd needs L ≥ H, minimum 5 m |
| Saint-Malo UM2 | 4/4 | Sub-sector columns (p. 402); 6,30 m is a slab height |
| La Rochelle UQ | 2/3 | 27 m is UQ+'s; UQ is 21 m (p. 146) |
| Ajaccio UIa | 1/5 | Footprint "non réglementé", but the quote says 50 % (p. 125) |
| Versailles USPa | 1/8 | 7 m offered; USPa may not exceed existing buildings (p. 316) |
| Pau UD | 4/10 | Parking cells lose their use and area (p. 111) |
| Angoulême UM | 4/6 | Extra 3 m storey (p. 138), side rule and railway distances (p. 137) shown as street setbacks; the 15 m height is missing (p. 138) |
| Quimper UEi | 3/24 | 10,50 and 14 m are other sectors' (p. 118); UEi is not limited (p. 117) |
| Bourg UX1 | 1/7 | A tree-planting ratio under open ground |
| Vannes UCb, Tours UC, Aix US20 | 0/4, 0/7, 0/6 | – |

Found outside the sample:
- **Versailles:** UAa, UAe, UAf get 15 m, their limit is 9 m (p. 26); UAb1 gets 75 % and 15 m, its limits are 60 % (p. 23) and 10 m (p. 27).
- **Biarritz:** UA, UAa, UAb get heights of UAc's zone B (p. 24–25). UC, UD, UG, UH: 4 m from watercourses taken for the street setback (p. 55, 69, 81, 92). UDti is taken for UDt; its rule is R+2 and NGF levels (p. 71). UD's own 50 % footprint is filed under other sectors (p. 70).
- **Valence:** UEQ loses its 15 m (p. 100). Parking "non réglementé" is a table cell for restaurants and services (p. 50, 76); housing in UC needs one place per 60 m² (p. 75).

Causes to fix once, for every town: sectors named after the figure; "non réglementé" beside a figure in one quote; a sector code that covers a longer one; a sector heading lost at a page break; parking tables without their uses; street setbacks that take in watercourses, lakes and railways.
