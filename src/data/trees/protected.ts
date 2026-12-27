/**
 * Trees and green spaces that the urban-planning document protects around a site, as the Géoportail de l'urbanisme publishes them.
 * Only the published label, its type and the link to the document: what it forbids or asks for is in the document, and is not said here.
 */

import { gpuFeatures, gpuFileUrl, prescriptionLabel, type Feature, type GpuZoneProps, type PrescriptionProps } from '../apicarto';
import { cached } from '../cache';
import { distanceToM } from '../geometry';
import type { LonLatBox } from './registers';

type Props = PrescriptionProps & Pick<GpuZoneProps, 'urlfic' | 'nomfic' | 'gpu_doc_id' | 'partition'> & { stypepsc?: string };

export interface Protection {
  label: string;
  /** CNIG type, as published: "07-04". */
  type: string;
  count: number;
  /** Metres from the parcel to the nearest one, about. 0: on it or touching it. */
  metres: number;
  /** The document's file, else its page on the Géoportail. Null when the record names neither. */
  link: string | null;
}
export interface Protections {
  items: Protection[];
  /** Layers that did not answer. */
  failed: string[];
}

const LAYERS = [['prescription-surf', 'surfaces'], ['prescription-lin', 'lignes'], ['prescription-pct', 'points']] as const;
const DAY = 24 * 60 * 60 * 1000;

/**
 * CNIG types (PLU standard): 01 wooded area to keep, 08 cultivated or unbuilt ground to protect in a town, 25 ecological continuity,
 * 43 open space and planting. 07 also holds buildings: read by its label. Under any type, a label that says "continuité écologique"
 * counts: Paris files its own under 42 (and writes "constinuités"); 42 as a whole is a surface ratio, not a protection.
 */
export function isGreen({ typepsc, libelle, txt }: PrescriptionProps): boolean {
  if (/^(01|08|25|43)$/.test(typepsc ?? '')) return true;
  if (/cons?tinuit[ée]s? [ée]cologique/i.test(`${libelle ?? ''} ${txt ?? ''}`)) return true;
  return typepsc === '07' && /arbre|arbor|\bbois|haie|espaces? verts?|v[ée]g[ée]ta|plantation|jardin|parc\b|traitement des espaces/i.test(`${libelle ?? ''} ${txt ?? ''}`);
}

/** Acronyms published alone, spelt out after the label. `of`: the only document that uses it in this sense. */
const ACRONYMS: { is: string; means: string; of?: string }[] = [
  { is: 'EBC', means: 'espace boisé classé' }, // CNIG type 01
  { is: 'EVV', means: 'espace végétalisé à valoriser', of: 'DU_200046977' }, // PLU-H of the Métropole de Lyon, modification no. 4 (16 December 2024)
];
export function spelt(label: string, partition?: string | null): string {
  const a = ACRONYMS.find((x) => x.is === label && (!x.of || x.of === partition));
  return a ? `${label} (${a.means})` : label;
}

type Geometry = Feature['geometry'];
type Spot = [number, number];
/** Every line of a shape; a point is a line of one. */
function linesOf(g: Geometry): Spot[][] {
  const out: Spot[][] = [];
  const walk = (c: unknown[]): void => {
    if (typeof c[0] === 'number') out.push([[c[0], c[1] as number]]);
    else if (Array.isArray(c[0]) && typeof c[0][0] === 'number' && String(g.type) !== 'MultiPoint') out.push(c as Spot[]);
    else (c as unknown[][]).forEach(walk);
  };
  walk((g as { coordinates: unknown[] }).coordinates);
  return out;
}
/** Metres from a point to a segment, on a local plane. */
function toSegment(p: Spot, a: Spot, b: Spot): number {
  const flat = ([x, y]: Spot): Spot => [(x - p[0]) * 111_320 * Math.cos((p[1] * Math.PI) / 180), (y - p[1]) * 111_320];
  const [[ax, ay], [bx, by]] = [flat(a), flat(b)];
  const long = (bx - ax) ** 2 + (by - ay) ** 2;
  const t = long ? Math.min(1, Math.max(0, -(ax * (bx - ax) + ay * (by - ay)) / long)) : 0;
  return Math.hypot(ax + t * (bx - ax), ay + t * (by - ay));
}
/** Between two shapes: from the corners of each to the other. */
function between(parcel: Geometry, g: Geometry): number {
  const solid = /Polygon/.test(g.type);
  const theirs = linesOf(g);
  let best = Infinity;
  for (const p of linesOf(parcel).flat()) {
    if (solid) best = Math.min(best, distanceToM(g, ...p));
    else for (const l of theirs) l.forEach((q, i) => { best = Math.min(best, toSegment(p, l[Math.max(0, i - 1)], q)); });
  }
  for (const q of theirs.flat()) best = Math.min(best, distanceToM(parcel, ...q));
  return best;
}

export function readProtections(features: Feature<Props>[], parcel: Geometry): Protection[] {
  const by = new Map<string, Protection>();
  for (const f of features) {
    const p = f.properties;
    if (!isGreen(p) || !f.geometry) continue;
    const label = spelt(prescriptionLabel(p), p.partition);
    const type = [p.typepsc, p.stypepsc].filter(Boolean).join('-');
    const metres = Math.round(between(parcel, f.geometry));
    const link = gpuFileUrl(p as GpuZoneProps) ?? (p.gpu_doc_id ? `https://www.geoportail-urbanisme.gouv.fr/document/by-id/${encodeURIComponent(p.gpu_doc_id)}` : null);
    const k = `${type}|${label}|${link}`;
    const same = by.get(k);
    if (same) { same.count++; same.metres = Math.min(same.metres, metres); } else by.set(k, { label, type, count: 1, metres, link });
  }
  return [...by.values()].sort((a, b) => a.metres - b.metres || a.label.localeCompare(b.label));
}

/** Each layer on its own: a failure is named and asked again next time, never read as "nothing protected". */
export async function loadProtections(box: LonLatBox, parcel: Geometry): Promise<Protections> {
  const { w, s, e, n } = box;
  const geom = { type: 'Polygon', coordinates: [[[w, s], [e, s], [e, n], [w, n], [w, s]]] } as Geometry;
  const key = [w, s, e, n].map((v) => v.toFixed(6)).join();
  const got = await Promise.allSettled(LAYERS.map(([layer]) => cached(`vert2:${layer}:${key}`, DAY, async () => readProtections(await gpuFeatures<Props>(layer, geom), parcel))));
  return {
    items: got.flatMap((r) => (r.status === 'fulfilled' ? r.value : [])).sort((a, b) => a.metres - b.metres || a.label.localeCompare(b.label)),
    failed: got.flatMap((r, i) => (r.status === 'rejected' ? [LAYERS[i][1]] : [])),
  };
}
