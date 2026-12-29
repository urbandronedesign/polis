/**
 * What an eye sees among the loaded buildings, trees and terrain: a panorama, how far it sees at eye level, and which
 * ground and which walls it sees. Nothing is said of what lies beyond the loaded square. Pure.
 */

import type { Breath } from '../../simulation/engine';
import { HALF } from '../../volume/site3d';
import { cut, type Cells } from '../facades/cells';
import { World, type Around, type Band, type Drawn, type Solid } from '../facades/world';
import { crownsBefore, groundAhead, leaves, met, nearest } from './cast';

/** `nu`: sight filtered by a tree without leaves. `loin`: leaves the loaded square near the horizon, nobody knows what is there. */
export const KINDS = ['ciel', 'bati', 'projet', 'arbre', 'sol', 'loin', 'nu'] as const;
export type Kind = (typeof KINDS)[number];
const [SKY, BUILT, OWN, TREE, SOIL, BEYOND, BARE] = KINDS.map((_, i) => i);

export type V3 = [number, number, number];
export interface Look { id: number; eye: V3; /** Standing against a façade: only this side is seen. */ n: [number, number] | null; leaf: boolean; project: boolean }

/** Up and down from the horizon (degrees). */
export const UP = 45;
/** Above this, a line of sight that leaves the loaded square is taken for sky: the same limit as the hours of sun. */
export const HORIZON = 5;
/** Through less than this share of a crown nothing is recognised. */
const CLEAR = 0.4;
const STEP = { coarse: 2, fine: 0.5 };
const SOIL_CELL = { coarse: 4, fine: 2 };

export interface Panorama { w: number; h: number; /** Row 0 = top, column 0 = `from`, clockwise. */ px: Uint8Array; from: number; span: number }
export interface Seen {
  id: number;
  coarse: boolean;
  shares: Record<Exclude<Kind, 'nu'>, number>;
  panorama: Panorama;
  /** At eye level, every `step` degrees from `from`, clockwise from north: distance, and what stops it. */
  level: { from: number; step: number; closed: boolean; far: Float32Array; end: Uint8Array };
  soil: { n: number; cell: number; seen: Uint8Array; area: number };
  /** Empty in the coarse answer. */
  walls: { key: string; cells: Cells | null; seen: Uint8Array };
  ms: number;
  rays: number;
}
export interface Hit { kind: 'sol' | 'projet' | 'bati' | 'toit'; at: V3; n: V3; bands: Band[]; band: number }

export class ViewEngine {
  world!: World;
  private version = 0;
  private own = 0;
  private cells = new Map<string, Cells>();
  private rays = 0;

  setAround(a: Around): void { this.world = new World(a); this.version++; this.cells.clear(); }
  setProject(d: Drawn): void { this.world.setProject(d); this.own++; this.cells.delete('projet'); }

  /** Distance to where a line of sight leaves the loaded square. */
  private limit(x: number, y: number, dx: number, dy: number): number {
    const a = Math.abs(dx) < 1e-9 ? Infinity : ((dx > 0 ? HALF : -HALF) - x) / dx;
    const b = Math.abs(dy) < 1e-9 ? Infinity : ((dy > 0 ? HALF : -HALF) - y) / dy;
    return Math.max(0, Math.min(a, b, 4 * HALF));
  }
  /** What is met first, the trees apart (`leaves`). */
  private first(l: Look, dx: number, dy: number, dz: number): { kind: number; t: number } {
    const w = this.world;
    const [x, y, z] = l.eye;
    this.rays++;
    const far = this.limit(x, y, dx, dy);
    let t = nearest(w.around, x, y, z, dx, dy, dz, far);
    let kind = t < far ? BUILT : -1;
    if (!l.project || w.site.stands) { const u = nearest(w.existing, x, y, z, dx, dy, dz, t); if (u < t) [t, kind] = [u, BUILT]; }
    if (l.project) { const u = nearest(w.own, x, y, z, dx, dy, dz, t); if (u < t) [t, kind] = [u, OWN]; }
    const u = groundAhead(w, x, y, z, dx, dy, dz, t, l.project);
    if (u < t) [t, kind] = [u, SOIL];
    this.trees(l, x, y, z, dx, dy, dz, t);
    if (kind < 0) kind = dz >= Math.sin((HORIZON * Math.PI) / 180) ? SKY : BEYOND;
    return { kind, t };
  }
  private trees(l: Look, x: number, y: number, z: number, dx: number, dy: number, dz: number, far: number): void {
    leaves.at = Infinity;
    leaves.pass = 1;
    crownsBefore(this.world.crowns, x, y, z, dx, dy, dz, far, l.leaf);
    crownsBefore(l.project ? this.world.ownTrees : this.world.oldTrees, x, y, z, dx, dy, dz, far, l.leaf);
  }
  /** Is this point seen? */
  private sees(l: Look, px: number, py: number, pz: number): boolean {
    const [x, y, z] = l.eye;
    let [dx, dy, dz] = [px - x, py - y, pz - z];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 0.3) return true;
    dx /= d; dy /= d; dz /= d;
    if (l.n && l.n[0] * dx + l.n[1] * dy <= 0) return false;
    this.rays++;
    const w = this.world;
    const far = d - 0.1;
    if (nearest(w.around, x, y, z, dx, dy, dz, far) < far) return false;
    if ((!l.project || w.site.stands) && nearest(w.existing, x, y, z, dx, dy, dz, far) < far) return false;
    if (l.project && nearest(w.own, x, y, z, dx, dy, dz, far) < far) return false;
    this.trees(l, x, y, z, dx, dy, dz, far);
    return leaves.pass >= CLEAR && groundAhead(w, x, y, z, dx, dy, dz, d - Math.min(1.5, d / 2), l.project) >= d - Math.min(1.5, d / 2) - 1e-6;
  }

  /** Why nobody can stand there; empty when one can. */
  refuse(l: Look): string {
    const [x, y, z] = l.eye;
    const w = this.world;
    if (Math.max(Math.abs(x), Math.abs(y)) > HALF - 1) return 'Ce point est au bord du modèle.';
    if (w.around.inside(x, y, z) || ((!l.project || w.site.stands) && w.existing.inside(x, y, z))) return l.n ? 'Ce mur est collé à un autre bâtiment : pas de vue ici.' : 'Ce point est dans un bâtiment.';
    if (l.project && w.own.inside(x, y, z)) return 'Ce point est maintenant dans le projet.';
    if (l.n && l.project && !w.own.inside(x - 0.4 * l.n[0], y - 0.4 * l.n[1], z)) return 'Le projet a changé : ce mur n’est plus là.';
    if (z < w.groundZ([x, y], l.project) + 0.3) return 'Cet étage est sous le terrain à cet endroit.';
    return '';
  }

  private wallCells(l: Look): { key: string; cells: Cells } {
    const w = this.world;
    const o = { bay: 4, tile: 4, walls: true, roofs: true };
    let fixed = this.cells.get('site');
    if (!fixed) this.cells.set('site', (fixed = cut([...w.site.solids, ...w.site.existing], o)));
    let own = this.cells.get('projet');
    if (!own) this.cells.set('projet', (own = cut(w.drawn.solids, o)));
    const key = `${this.version}.${this.own}.${l.project}`;
    const keep = !l.project || w.site.stands;
    const known = this.cells.get(key);
    if (known) return { key, cells: known };
    for (const k of [...this.cells.keys()]) if (k !== 'site' && k !== 'projet') this.cells.delete(k);
    const parts = [keep ? fixed : cut(w.site.solids, o), ...(l.project ? [own] : [])];
    const all = parts.length === 1 ? parts[0] : join(parts[0], parts[1]);
    this.cells.set(key, all);
    return { key, cells: all };
  }

  async run(l: Look, coarse: boolean, breathe: Breath): Promise<Seen> {
    const t0 = performance.now();
    this.rays = 0;
    const step = coarse ? STEP.coarse : STEP.fine;
    const mid = l.n ? (Math.atan2(l.n[0], l.n[1]) * 180) / Math.PI : 0;
    const span = l.n ? 180 : 360;
    // The middle of the picture is the way the façade looks; without façade, north is on the left edge.
    const from = l.n ? mid - 90 : 0;
    const [w, h] = [span / step, (2 * UP) / step];
    const px = new Uint8Array(w * h);
    const sum = KINDS.map(() => 0);
    let all = 0;
    for (let r = 0; r < h; r++) {
      const el = ((UP - (r + 0.5) * step) * Math.PI) / 180;
      const [ce, se] = [Math.cos(el), Math.sin(el)];
      for (let c = 0; c < w; c++) {
        const a = ((from + (c + 0.5) * step) * Math.PI) / 180;
        const { kind } = this.first(l, Math.sin(a) * ce, Math.cos(a) * ce, se);
        const pass = leaves.pass;
        sum[kind] += ce * pass;
        sum[TREE] += ce * (1 - pass);
        all += ce;
        px[r * w + c] = pass > 0.9 ? kind : pass < 0.1 ? TREE : BARE;
      }
      await breathe();
    }
    const shares = Object.fromEntries(KINDS.slice(0, 6).map((k, i) => [k, sum[i] / all])) as Seen['shares'];

    const n = Math.round(span / step) + (l.n ? 1 : 0);
    const [far, end] = [new Float32Array(n), new Uint8Array(n)];
    for (let i = 0; i < n; i++) {
      // A hair inside the half turn: along the wall itself, everything is met at once.
      const a = ((from + Math.min(span - 0.2, Math.max(l.n ? 0.2 : 0, i * step))) * Math.PI) / 180;
      const { kind, t } = this.first(l, Math.sin(a), Math.cos(a), 0);
      const hidden = leaves.pass < CLEAR;
      far[i] = hidden ? Math.min(t, this.wood(l, Math.sin(a), Math.cos(a), t)) : t;
      end[i] = hidden ? TREE : kind;
    }

    const cell = coarse ? SOIL_CELL.coarse : SOIL_CELL.fine;
    const m = (2 * HALF) / cell;
    const seen = new Uint8Array(m * m);
    let spots = 0;
    for (let r = 0; r < m; r++) {
      for (let c = 0; c < m; c++) {
        const [x, y] = [-HALF + (c + 0.5) * cell, -HALF + (r + 0.5) * cell];
        if (this.sees(l, x, y, this.world.groundZ([x, y], l.project) + 0.12)) { seen[r * m + c] = 1; spots++; }
      }
      await breathe();
    }

    // Cutting the walls of the whole square is the longest part: only with the fine answer, which draws them.
    const { key, cells } = coarse ? { key: '', cells: null } : this.wallCells(l);
    const lit = new Uint8Array(cells?.area.length ?? 0);
    if (cells) for (let i = 0; i < lit.length; i++) {
      const [x, y, z] = [cells.pos[3 * i], cells.pos[3 * i + 1], cells.pos[3 * i + 2]];
      if ((x - l.eye[0]) * cells.nrm[3 * i] + (y - l.eye[1]) * cells.nrm[3 * i + 1] + (z - l.eye[2]) * cells.nrm[3 * i + 2] < 0) lit[i] = +this.sees(l, x, y, z);
      if ((i & 255) === 255) await breathe();
    }
    return {
      id: l.id, coarse, shares, panorama: { w, h, px, from, span }, level: { from, step, closed: !l.n, far, end },
      soil: { n: m, cell, seen, area: spots * cell * cell }, walls: { key, cells, seen: lit }, ms: performance.now() - t0, rays: this.rays,
    };
  }
  /** Where the crowns stop the sight: the first one that leaves too little of it. */
  private wood(l: Look, dx: number, dy: number, far: number): number {
    // The farther one looks, the less passes: halved until the place is known within 10 cm.
    let [open, shut] = [leaves.at, far];
    while (shut - open > 0.1) {
      const mid = (open + shut) / 2;
      this.trees(l, l.eye[0], l.eye[1], l.eye[2], dx, dy, 0, mid);
      if (leaves.pass < CLEAR) shut = mid; else open = mid;
    }
    return shut;
  }

  /** What is under the pointer: a line from the camera. */
  pick(o: V3, d: V3, project: boolean): Hit | null {
    const w = this.world;
    const far = 3000;
    let [t, hit]: [number, { s: Solid; tri: number; own: boolean } | null] = [far, null];
    const over = (m: World['own'], list: Solid[], own: boolean) => {
      const u = nearest(m, ...o, ...d, t);
      if (u < t) { hit = { s: list[m['owner'][met.tri]], tri: met.tri, own }; t = u; }
      return m;
    };
    over(w.around, w.site.solids, false);
    if (!project || w.site.stands) over(w.existing, w.site.existing, false);
    if (project) over(w.own, w.drawn.solids, true);
    const g = groundFrom(w, o, d, t, project);
    const at = (s: number): V3 => [o[0] + s * d[0], o[1] + s * d[1], o[2] + s * d[2]];
    if (g < t) return { kind: 'sol', at: at(g), n: [0, 0, 1], bands: [], band: -1 };
    const h = hit as { s: Solid; tri: number; own: boolean } | null;
    if (!h) return null;
    const mesh = (h.own ? w.own : w.site.solids.includes(h.s) ? w.around : w.existing)['t'];
    const k = 9 * h.tri;
    const [ux, uy, uz, vx, vy, vz] = mesh.subarray(k + 3, k + 9);
    const c = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    const len = Math.hypot(...c);
    const n = c.map((x) => x / len) as V3;
    const p = at(t);
    if (!h.own) return { kind: 'bati', at: p, n, bands: [], band: -1 };
    const band = h.s.bands.findIndex((b) => p[2] >= b.z0 - 0.01 && p[2] < b.z1 + 0.01);
    return { kind: n[2] > 0.5 ? 'toit' : 'projet', at: p, n, bands: h.s.bands, band: Math.max(0, band) };
  }
}

/** From a camera that may be outside the loaded square: starts where the line enters it. */
function groundFrom(w: World, o: V3, d: V3, far: number, project: boolean): number {
  if (d[2] >= 0) return far;
  const start = Math.max(0, (w.top + 1 - o[2]) / d[2]);
  if (start >= far) return far;
  const p = [0, 1, 2].map((i) => o[i] + start * d[i]);
  const t = start + groundAhead(w, p[0], p[1], p[2], d[0], d[1], d[2], far - start, project);
  return t < far && Math.max(Math.abs(o[0] + t * d[0]), Math.abs(o[1] + t * d[1])) <= HALF ? t : far;
}

function join(a: Cells, b: Cells): Cells {
  const put = <T extends Float32Array | Int32Array | Int16Array>(x: T, y: T, shift = 0): T => {
    const out = new (x.constructor as new (n: number) => T)(x.length + y.length);
    out.set(x as never);
    for (let i = 0; i < y.length; i++) out[x.length + i] = y[i] + shift;
    return out;
  };
  return {
    pos: put(a.pos, b.pos), nrm: put(a.nrm, b.nrm), area: put(a.area, b.area), face: put(a.face, b.face, a.faces.length), band: put(a.band, b.band),
    faces: [...a.faces, ...b.faces], tri: put(a.tri, b.tri), of: put(a.of, b.of, a.area.length),
  };
}
