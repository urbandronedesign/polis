/** Single trees of OpenStreetMap: what volunteers noted, often copied from a city's register years ago. */

import type { LeafCycle, LeafType, RawTree } from './model';
import { between, dayOf, yearOf, type LonLatBox } from './registers';

export interface OsmNode { type: string; id?: number; lat?: number; lon?: number; timestamp?: string; tags?: Record<string, string> }

const LEAF: Record<string, LeafType> = { broadleaved: 'feuillu', needleleaved: 'conifere' };
const CYCLE: Record<string, LeafCycle> = { deciduous: 'caduc', evergreen: 'persistant' };
/** A length in metres, with or without its unit; null for anything else ("grand", "12-15"). */
const metres = (v: string | undefined, low: number, high: number): number | null => between(/^(\d+(?:[.,]\d+)?)\s*m?$/.exec(v?.trim() ?? '')?.[1], low, high);
/** `circumference` is in metres; "95 cm" is said. */
function girth(t: Record<string, string>): number | null {
  const cm = between(/^(\d+(?:[.,]\d+)?)\s*cm$/.exec(t.circumference?.trim() ?? '')?.[1], 1, 1500);
  const m = metres(t.circumference, 0.01, 15);
  return cm ?? (m === null ? null : Math.round(m * 100));
}

export function readOsm(j: unknown): (RawTree & { node: number; tags: Record<string, string> })[] {
  const all = (j as { elements?: OsmNode[]; remark?: string } | null)?.elements;
  if (!Array.isArray(all)) throw new Error('OpenStreetMap : réponse inattendue');
  return all.filter((e) => e.type === 'node' && e.tags?.natural === 'tree' && e.lat !== undefined && e.lon !== undefined).map((e) => {
    const t = e.tags!;
    const h = metres(t.height, 1, 60);
    // Some write only the genus under `species`, or a species under `taxon`.
    const latin = [t.species, t.taxon, t.genus].find((x) => x?.trim()) ?? null;
    return {
      id: `osm:${e.id ?? `${e.lat},${e.lon}`}`, node: e.id ?? 0, tags: t, lonLat: [e.lon!, e.lat!] as [number, number], latin,
      // "arbre de Judée, à 3 troncs": the name ends at the comma.
      french: (t['species:fr'] ?? t['genus:fr'])?.split(',')[0].trim() || null,
      height: h === null ? null : { min: h, max: h }, girth: girth(t), crown: metres(t.diameter_crown, 0.5, 40),
      leaf: LEAF[t.leaf_type] ?? null, cycle: CYCLE[t.leaf_cycle] ?? null, planted: yearOf(t.planted_date ?? t.start_date),
      remarkable: t.denotation === 'natural_monument', edited: dayOf(e.timestamp),
    };
  });
}

/** For Overpass: only the trees. `meta` gives the day of the last edit (42 KB instead of 23 for 156 trees). */
export const treeQuery = (b: LonLatBox): string => `[out:json][timeout:60][bbox:${[b.s, b.w, b.n, b.e].map((v) => v.toFixed(6)).join(',')}];node[natural=tree];out meta;`;
