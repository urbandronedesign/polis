/**
 * An object forgotten far away (often at the origin, in a file drawn in Lambert-93) would put the middle of the model
 * hundreds of kilometres from the building and round its corners to half a metre. It is left out, and said.
 */

import type { Part, Raw } from './raw';

/** Metres between groups of objects. */
const APART = 2000;
/** And this many times the size of the group that is kept: a large site in pieces is not a mistake. */
const TIMES = 50;
const MAX_GROUPS = 200;

type Group = { min: number[]; max: number[]; parts: Part[]; triangles: number };

function boxOf(p: Part): Group {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  const m = p.matrix;
  for (let i = 0; i < p.position.length; i += 3) {
    const [x, y, z] = [p.position[i], p.position[i + 1], p.position[i + 2]];
    for (let k = 0; k < 3; k++) {
      const v = m ? m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k] : p.position[i + k];
      if (v < min[k]) min[k] = v;
      if (v > max[k]) max[k] = v;
    }
  }
  return { min, max, parts: [p], triangles: (p.index?.length ?? p.position.length / 3) / 3 };
}
const gap = (a: Group, b: Group): number => Math.hypot(...[0, 1, 2].map((k) => Math.max(0, a.min[k] - b.max[k], b.min[k] - a.max[k])));

/** `site`: where the parcel is in Lambert-93 (E, N), so that the group standing there is the one kept. */
export function dropStray(raw: Raw, site?: [number, number]): Raw {
  if (!raw.unit || raw.parts.length < 2) return raw;
  const near = APART / raw.unit;
  let groups: Group[] = [];
  for (const p of raw.parts) {
    if (!p.position.length) continue;
    const one = boxOf(p);
    const touching = groups.filter((g) => gap(g, one) < near);
    if (touching.length === 1 && groups.length === 1) {
      merge(touching[0], one);
      continue;
    }
    for (const g of touching) merge(one, g);
    groups = [...groups.filter((g) => !touching.includes(g)), one];
    if (groups.length > MAX_GROUPS) return raw; // not a stray object: the unit is wrong, and the size will show it
  }
  if (groups.length < 2) return raw;
  const here: Group | null = site ? (() => {
    const [e, n] = [site[0] / raw.unit!, site[1] / raw.unit!];
    const at = raw.up === 'z' ? [e, n, null] : [e, null, -n];
    const flat = (b: Group): Group => ({ ...b, min: b.min.map((v, k) => (at[k] === null ? 0 : v)), max: b.max.map((v, k) => (at[k] === null ? 0 : v)) });
    const point: Group = { min: at.map((v) => v ?? 0), max: at.map((v) => v ?? 0), parts: [], triangles: 0 };
    return groups.find((g) => gap(flat(g), point) < near) ?? null;
  })() : null;
  const main = here ?? groups.reduce((a, b) => (b.triangles > a.triangles ? b : a));
  const size = Math.hypot(...[0, 1, 2].map((k) => main.max[k] - main.min[k]));
  const far = groups.filter((g) => g !== main && gap(g, main) > TIMES * size);
  if (!far.length) return raw;
  const lost = new Set(far.flatMap((g) => g.parts));
  const km = Math.round((Math.min(...far.map((g) => gap(g, main))) * raw.unit) / 1000);
  const n = lost.size;
  return {
    ...raw, parts: raw.parts.filter((p) => !lost.has(p)),
    notes: [...raw.notes, `${n} objet${n > 1 ? 's' : ''} à ${km.toLocaleString('fr-FR')} km du reste : non repris. Supprimez-${n > 1 ? 'les' : 'le'} du fichier s’il${n > 1 ? 's sont' : ' est'} là par erreur.`],
  };
}

function merge(into: Group, g: Group): void {
  for (let k = 0; k < 3; k++) {
    into.min[k] = Math.min(into.min[k], g.min[k]);
    into.max[k] = Math.max(into.max[k], g.max[k]);
  }
  for (const p of g.parts) into.parts.push(p);
  into.triangles += g.triangles;
}
