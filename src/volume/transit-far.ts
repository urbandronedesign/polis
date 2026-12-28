/** The district beyond the workshop's own neighbours: simple blocks and ground, loaded only for the transport view. */

import * as THREE from 'three';
import type { Geometry } from '../data/apicarto';
import { wfs } from '../context/data';
import { polygons, type Frame, type Pt } from './frame';
import { fetchGround, groundAt, type Ground } from './site3d';
import { BOX, REACH } from './transit-data';

/** Compact: read once, then kept as plain numbers while the workshop is open. Heights are altitudes. */
export interface Blocks { ids: string[]; /** First index of each building, plus the end. */ from: number[]; position: Float32Array; index: Uint32Array; flat: number }

const GRID = 151; // one altitude every 10 m
export const farGround = (frame: Frame): Promise<Ground | null> => fetchGround(frame, REACH + 50, GRID);

/** Every building of the disc, or an error: a hole would read as an open space. */
export async function farBlocks(frame: Frame, ground: Ground | null): Promise<Blocks> {
  const raw = await wfs('batiment', 'hauteur,altitude_minimale_sol,etat_de_l_objet', frame, BOX);
  const pos: number[] = [];
  const idx: number[] = [];
  const out: Blocks = { ids: [], from: [], position: new Float32Array(), index: new Uint32Array(), flat: 0 };
  let since = performance.now();
  for (const { geometry, properties: p } of raw) {
    if (!geometry || p.etat_de_l_objet === 'En projet') continue;
    for (const { ring, holes } of polygons(geometry as Geometry, frame)) {
      if (Math.hypot(...ring[0]) > REACH) continue;
      const height = typeof p.hauteur === 'number' ? p.hauteur : null;
      if (height === null) out.flat++;
      const base = ground ? (typeof p.altitude_minimale_sol === 'number' ? p.altitude_minimale_sol : groundAt(ground, ring[0])) : 0;
      out.ids.push(String(p.cleabs));
      out.from.push(idx.length);
      block([ring, ...holes], base - 2, base + (height ?? 0.2), pos, idx);
    }
    if (performance.now() - since > 12) {
      await new Promise((r) => setTimeout(r));
      since = performance.now();
    }
  }
  out.from.push(idx.length);
  out.position = new Float32Array(pos);
  out.index = new Uint32Array(idx);
  return out;
}

/** Walls and roof with shared corners: a third of the memory of separate faces. */
export function block(rings: Pt[][], z0: number, z1: number, pos: number[], idx: number[]): void {
  const start = pos.length / 3;
  const all = rings.flat();
  const n = all.length;
  for (const z of [z0, z1]) for (const [x, y] of all) pos.push(x, z, -y);
  let k = start;
  for (const r of rings) {
    for (let i = 0; i < r.length; i++) {
      const [a, b] = [k + i, k + ((i + 1) % r.length)];
      idx.push(a, b, b + n, a, b + n, a + n);
    }
    k += r.length;
  }
  const v = (r: Pt[]) => r.map(([x, y]) => new THREE.Vector2(x, y));
  for (const t of THREE.ShapeUtils.triangulateShape(v(rings[0]), rings.slice(1).map(v))) idx.push(start + n + t[0], start + n + t[1], start + n + t[2]);
}

/** Leaves out the buildings drawn elsewhere: by the workshop (`known`), or in the middle square (half side `hole`, m) by a theme. */
export function without(b: Blocks, known: Set<string>, hole = 0): Uint32Array {
  const out = new Uint32Array(b.index.length);
  let n = 0;
  b.ids.forEach((id, i) => {
    if (known.has(id)) return;
    const k = 3 * b.index[b.from[i]];
    if (hole && Math.max(Math.abs(b.position[k]), Math.abs(b.position[k + 2])) < hole) return;
    const part = b.index.subarray(b.from[i], b.from[i + 1]);
    out.set(part, n);
    n += part.length;
  });
  return out.slice(0, n);
}

/** Ground of the disc, open in the middle (half side `hole`, m) where a finer one is drawn. */
export function groundRing(g: Ground | null, hole: number): { position: Float32Array; index: Uint32Array } {
  const n = GRID;
  const half = REACH + 50;
  const step = (2 * half) / (n - 1);
  const pos = new Float32Array(n * n * 3);
  const idx: number[] = [];
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      const [x, y] = [-half + i * step, half - j * step];
      const k = j * n + i;
      // Its edge slips under the finer ground, so that no gap shows.
      const under = Math.max(Math.abs(x), Math.abs(y)) < hole - 1 ? 2 : 0;
      pos.set([x, (g ? g.z[k] : 0) - under, -y], k * 3);
      const [cx, cy] = [x + step / 2, y - step / 2];
      if (i === n - 1 || j === n - 1 || Math.hypot(cx, cy) > REACH + 5) continue;
      if (Math.max(Math.abs(cx), Math.abs(cy)) < hole - 1.5 * step) continue;
      idx.push(k, k + n, k + 1, k + 1, k + n, k + n + 1);
    }
  }
  return { position: pos, index: new Uint32Array(idx) };
}
