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
