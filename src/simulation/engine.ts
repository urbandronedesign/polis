/**
 * The calculation itself, away from the page (simulation.worker.ts) but usable anywhere. For every cell and every
 * direction (sun of a day, sun of the year, sky) it notes what stands in the way: a building, the terrain, or how many
 * crowns. All maps are then weightings of these notes. The surroundings are noted once; the project alone is redone
 * while it is drawn.
 */

import type { Pt } from '../volume/frame';
import { groundAt, groundNear, highestOf, type Ground, type Patch } from '../volume/site3d';
import { sunPosition, sunVector } from '../volume/sunpos';
import { Crowns, Mesh, meshOf } from './bvh';
import { earthHides, workedOf, type Worked } from './earth';
import { felt, radiant, type GroundKind, type Hour } from './comfort';
import { daySun, daysOf, inLeaf, LOWEST, monthsOf, solarHour, STEP, yearSun, type DaySun, type PeriodId, type YearStep } from './days';
import { boxAround, faceReceivers, groundReceivers, slopeAt, surfaceOf, type Receivers } from './receivers';
import type { SimSolid, SimTree } from './shapes';
import { dayOfYear, skyDirections, SKY } from './sky';

export interface Surroundings {
  parcel: Pt[];
  lon: number;
  lat: number;
  solids: SimSolid[];
  /** Buildings of the parcel, or taken away: they stand in the present state, and beside the project only when `stands`. */
  existing: SimSolid[];
  stands: boolean;
  ground: Ground | null;
  flatZ: number;
  trees: SimTree[];
  /** Height (degrees) of the far relief every 5° from north, clockwise. Null: not known. */
  horizon: Float32Array | null;
}
export interface ProjectShape {
  solids: SimSolid[];
  /** Trees of the parcel left standing beside the project. */
  trees: SimTree[];
  /** All of them, as they stand without it. */
  treesBefore: SimTree[];
  /** The ground once the earth is moved, laid over the natural one (terrain/); absent when it is left as it is. */
  finished?: Patch | null;
}

export type MapKind = 'jour' | 'saison' | 'ciel' | 'rayonnement' | 'ressenti';
/** Beam and even light of an average day, by month and UTC hour: [month * 24 + hour], W/m². */
export interface MeanSky { beam: Float32Array; even: Float32Array }
export interface Job {
  id: number;
  map: MapKind;
  day: string;
  period: PeriodId;
  sky: MeanSky | null;
  hour: (Omit<Hour, 'altitude' | 'noon' | 'sunrise' | 'solar' | 'day'> & { t: number }) | null;
  ground: GroundKind;
  /** While something is being dragged: coarse, at once. */
  live: boolean;
}

export type Group = 'sol' | 'voisins' | 'existant' | 'projet';
export interface Layer {
  group: Group;
  /** Changes when the cells are others: the picture must then be built again. */
  key: string;
  receivers: Receivers;
  /** NaN = inside a building. */
  values: Float32Array;
  /** The same on the empty parcel, with its trees; null for faces that are not there then. */
  before: Float32Array | null;
  /** The same in the present state: the parcel's buildings and trees standing, no project. */
  current: Float32Array | null;
  /** Felt temperature only: the three again, in a sheltered place's wind. */
  calm: Pick<Layer, 'values' | 'before' | 'current'> | null;
  /** The ground cells once the earth is moved: where `values` were read. Same cells, other heights. */
  moved: { pos: Float32Array; nrm: Float32Array; position: Float32Array } | null;
}
export interface Result { id: number; coarse: boolean; layers: Layer[]; ms: number; rays: number }

/** Share of the sun passing a crown: Konarska et al. 2014 measured 1.3 to 5.3 % in leaf, 40 to 52 % bare; SOLWEIG's usual values. */
export const THROUGH = { leaf: 0.03, bare: 0.5 };
const BLOCKED = 255;
/** Added to the crowns of a note when a building of the parcel is in the way: the present state is then noted once, like the rest around. */
const EXISTING = 128;
/** Cells of each size of calculation. */
const FINE = { ground: 7000, faces: 9000, own: 5000 };
const COARSER = 3;
/** Buildings whose walls and roofs are read: this close to the parcel (m). */
export const READ_WITHIN = 20;
const SLICE = 14;
/** Height of a person's middle (m), as in SOLWEIG. */
const PERSON = 1.1;

/** Many directions. */
interface Rays { key: string; n: number; d: Float32Array }
const raysOf = (key: string, list: [number, number, number][]): Rays => ({ key, n: list.length, d: Float32Array.from(list.flat()) });
const SKY_RAYS: Rays = { key: 'ciel', n: SKY, d: skyDirections() };

/** With the project, on the empty parcel, in the present state. */
type Three = [Float32Array, Float32Array, Float32Array];
/** The notes of one set of cells; `within`: inside a building of the parcel. */
interface Field { key: string; group: Group; r: Receivers; inside: Uint8Array | null; within: Uint8Array; notes: Map<string, Uint8Array> }
/** The same cells once the earth is moved. `of`: those that are elsewhere, the only ones whose notes are others. */
interface Moved { f: Field; of: number[]; /** For each cell, how high (tangent) the parcel's ground may hide the sky: before, after. */ up: Float32Array | null }
export class Stopped extends Error {}
/** Gives the thread back now and then, and stops when nobody wants the answer any more. */
export type Breath = () => Promise<void>;

export class Engine {
  private s: Surroundings | null = null;
  private around = meshOf([]);
  private existing = meshOf([]);
  private crowns = new Crowns([]);
  private own = meshOf([]);
  private ownTrees = new Crowns([]);
  private oldTrees = new Crowns([]);
  private worked: Worked | null = null;
  private moved = new Map<string, Moved>();
  private project: ProjectShape = { solids: [], trees: [], treesBefore: [] };
  private fields = new Map<string, Field>();
  private version = 0;
  private ownVersion = 0;
  private top = 0;
  private year: YearStep[] = [];
  private yearRays = raysOf('annee', []);
  private days = new Map<string, DaySun>();
  rays = 0;

  setSurroundings(s: Surroundings): void {
    this.s = s;
    this.version++;
    this.fields.clear();
    this.moved.clear();
    this.days.clear();
    this.around = meshOf(s.solids);
    this.existing = meshOf(s.existing);
    this.crowns = new Crowns(s.trees);
    this.top = s.ground ? highestOf(s.ground) : s.flatZ;
    this.year = yearSun(s.lon, s.lat);
    this.yearRays = raysOf('annee', this.year.map((y) => y.dir));
    this.worked = s.ground && this.project.finished ? workedOf(s.ground, this.project.finished) : null;
  }

  setProject(p: ProjectShape): void {
    this.project = p;
    this.ownVersion++;
    this.own = meshOf(p.solids);
    this.ownTrees = new Crowns(p.trees);
    this.worked = this.s?.ground && p.finished ? workedOf(this.s.ground, p.finished) : null;
    this.moved.clear();
    // Same trees, but their foot is not at the same height once the earth is moved.
    this.oldTrees = !p.finished && p.treesBefore.length === p.trees.length ? this.ownTrees : new Crowns(p.treesBefore);
    for (const k of this.fields.keys()) if (k.startsWith('projet')) this.fields.delete(k);
  }

  day(d: string): DaySun {
    let got = this.days.get(d);
    if (!got) this.days.set(d, (got = daySun(d, this.s!.lon, this.s!.lat)));
    return got;
  }

  /** Is the worked piece of ground in the way, as it was or as it becomes? */
  private parcel(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, after: boolean, was = oz): boolean {
    return earthHides(this.worked!, this.s!.ground!, ox, oy, oz, dx, dy, dz, after, was);
  }

  /** Is the terrain, near or far, in the way? The worked piece is left to `parcel`. `was`: height of the same cell before the earth moved. */
  private relief(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, was = oz): boolean {
    const { ground, horizon } = this.s!;
    const { worked } = this;
    const flat = Math.hypot(dx, dy);
    if (horizon) {
      const a = ((Math.atan2(dx, dy) * 180) / Math.PI + 360) % 360;
      const k = Math.floor(a / 5) % 72;
      const f = a / 5 - Math.floor(a / 5);
      if ((Math.atan2(dz, flat) * 180) / Math.PI < horizon[k] * (1 - f) + horizon[(k + 1) % 72] * f) return true;
    }
    if (!ground || flat < 1e-6) return false;
    const rise = dz / flat;
    const reach = Math.min((this.top - oz) / Math.max(rise, 1e-6), 2 * ground.half);
    const ux = dx / flat;
    const uy = dy / flat;
    // One altitude every 2.5 m: a longer stride far away, where small bumps no longer matter.
    // Dug beside the limit: the neighbour's ground is close, and hides what it did not hide before.
    if (oz < was - 1e-3) for (let t = 0.4; t < Math.min(reach, 12); t += 0.4) {
      const [x, y] = [ox + ux * t, oy + uy * t];
      const z = groundAt(ground, [x, y]) - rise * t - 0.15;
      if (z > oz && z <= was && !worked!.on(x, y)) return true;
    }
    for (let t = 3; t < reach; t += t < 40 ? 2.5 : 6) {
      const x = ox + ux * t;
      const y = oy + uy * t;
      if (x > ground.half || x < -ground.half || y > ground.half || y < -ground.half) return false;
      if (groundNear(ground, x, y) > oz + rise * t + 0.15 && !worked?.on(x, y)) return true;
    }
    return false;
  }

  /** Triangle met last: the next cell is most often behind the same one. */
  private last = -1;
  /** What stands between a point and a direction, the project left out. */
  private note(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, was = oz): number {
    this.rays++;
    if (this.last >= 0 && this.around.hits(this.last, ox, oy, oz, dx, dy, dz)) return BLOCKED;
    const hit = this.around.any(ox, oy, oz, dx, dy, dz);
    if (hit >= 0) { this.last = hit; return BLOCKED; }
    if (this.relief(ox, oy, oz, dx, dy, dz, was)) return BLOCKED;
    const crowns = this.crowns.through(ox, oy, oz, dx, dy, dz);
    return this.s!.existing.length && this.existing.any(ox, oy, oz, dx, dy, dz) >= 0 ? EXISTING + Math.min(126, crowns) : crowns;
  }

  /** Notes for every cell and direction: [direction * cells + cell]. */
  private async trace(f: Field, rays: Rays, breathe: Breath): Promise<Uint8Array> {
    const key = this.noteKey(rays);
    const known = f.notes.get(key);
    if (known) return known;
    const { pos, nrm } = f.r;
    const n = pos.length / 3;
    const out = new Uint8Array(n * rays.n);
    for (let k = 0; k < rays.n; k++) {
      const dx = rays.d[3 * k];
      const dy = rays.d[3 * k + 1];
      const dz = rays.d[3 * k + 2];
      this.last = -1;
      for (let i = 0; i < n; i++) {
        const j = 3 * i;
        // Behind the face, or inside a building: nothing to look for.
        if ((f.inside && f.inside[i]) || nrm[j] * dx + nrm[j + 1] * dy + nrm[j + 2] * dz <= 0) { out[k * n + i] = BLOCKED; continue; }
        out[k * n + i] = this.note(pos[j], pos[j + 1], pos[j + 2], dx, dy, dz);
        if ((i & 1023) === 1023) await breathe();
      }
      await breathe();
    }
    // Two days are kept besides the year and the sky: going back and forth between solstices is then immediate.
    const days = [...f.notes.keys()].filter((x) => x.startsWith('jour'));
    if (rays.key.startsWith('jour') && days.length > 1) f.notes.delete(days[0]);
    f.notes.set(key, out);
    return out;
  }
  /** Notes taken without the worked piece of ground are others. */
  private noteKey = (rays: Rays): string => (this.worked ? `${rays.key} sans ${this.worked.key}` : rays.key);

  /** The notes of the cells once the earth is moved: those that did not move keep theirs. */
  private async traceMoved({ f, of }: Moved, was: Float32Array, rays: Rays, base: Uint8Array, breathe: Breath): Promise<Uint8Array> {
    if (!of.length) return base;
    const known = f.notes.get(rays.key);
    if (known) return known;
    const { pos, nrm } = f.r;
    const n = pos.length / 3;
    const out = base.slice();
    for (let k = 0; k < rays.n; k++) {
      const [dx, dy, dz] = [rays.d[3 * k], rays.d[3 * k + 1], rays.d[3 * k + 2]];
      this.last = -1;
      for (const i of of) {
        const j = 3 * i;
        out[k * n + i] = f.inside![i] || nrm[j] * dx + nrm[j + 1] * dy + nrm[j + 2] * dz <= 0 ? BLOCKED : this.note(pos[j], pos[j + 1], pos[j + 2], dx, dy, dz, was[j + 2]);
      }
      await breathe();
    }
    if (rays.key.startsWith('heure')) for (const k of f.notes.keys()) if (k.startsWith('heure')) f.notes.delete(k);
    const days = [...f.notes.keys()].filter((x) => x.startsWith('jour'));
    if (rays.key.startsWith('jour') && days.length > 1) f.notes.delete(days[0]);
    f.notes.set(rays.key, out);
    return out;
  }

  /** Null when the earth is left as it is. Walls and roofs do not move with it. */
  private movedOf(f: Field, person: boolean): Moved | null {
    if (!this.worked) return null;
    if (f.group !== 'sol') return this.moved.get(f.key) ?? this.remember({ f, of: [], up: null });
    const had = this.moved.get(f.key);
    if (had) return had;
    const s = this.s!;
    const r = groundReceivers(boxAround(s.parcel, READ_WITHIN), this.worked.ground, s.flatZ, f.r.cell, person ? PERSON : 0.1);
    const of: number[] = [];
    const [inside, within] = [f.inside!.slice(), f.within.slice()];
    for (let i = 0; i < inside.length; i++) {
      if ([0, 1, 2].every((a) => Math.abs(r.pos[3 * i + a] - f.r.pos[3 * i + a]) < 1e-3 && Math.abs(r.nrm[3 * i + a] - f.r.nrm[3 * i + a]) < 1e-3)) continue;
      of.push(i);
      const [x, y, z] = [r.pos[3 * i], r.pos[3 * i + 1], r.pos[3 * i + 2]];
      inside[i] = +this.around.inside(x, y, z);
      within[i] = +this.existing.inside(x, y, z);
    }
    const m: Moved = { f: { key: f.key, group: 'sol', r, inside, within, notes: new Map() }, of, up: null };
    return this.remember(m);
  }
  private remember(m: Moved): Moved {
    this.moved.set(m.f.key, m);
    return m;
  }

  /** As `shade`, when the earth is moved: each state is read on its own ground. */
  private async shadeApart(f: Field, m: Moved, rays: Rays, base: Uint8Array, breathe: Breath, bare: (k: number, i: number, note: number, old: number) => void, built: (k: number, i: number, note: number, crowns: number) => void): Promise<void> {
    const after = await this.traceMoved(m, f.r.pos, rays, base, breathe);
    const [a, b] = [f.r.pos, m.f.r.pos];
    const n = a.length / 3;
    const up = (m.up ??= Float32Array.from({ length: 2 * n }, (_, i) => {
      const j = 3 * (i >> 1);
      return this.worked!.ceiling(a[j], a[j + 1], i & 1 ? b[j + 2] : a[j + 2])[i & 1];
    }));
    for (let k = 0; k < rays.n; k++) {
      const [dx, dy, dz] = [rays.d[3 * k], rays.d[3 * k + 1], rays.d[3 * k + 2]];
      const rise = dz / Math.max(1e-6, Math.sqrt(dx * dx + dy * dy));
      let last = -1;
      for (let i = 0; i < n; i++) {
        const j = 3 * i;
        const x = a[j];
        const y = a[j + 1];
        // The project's own faces are not there before it.
        if (f.group !== 'projet' && base[k * n + i] !== BLOCKED) {
          this.rays++;
          if (rise > up[2 * i] || !this.parcel(x, y, a[j + 2], dx, dy, dz, false)) bare(k, i, base[k * n + i], this.oldTrees.through(x, y, a[j + 2], dx, dy, dz));
        }
        const note = after[k * n + i];
        if (note === BLOCKED) continue;
        this.rays++;
        const z = b[j + 2];
        let hit = last >= 0 && this.own.hits(last, x, y, z, dx, dy, dz) ? last : -1;
        if (hit < 0) hit = this.own.any(x, y, z, dx, dy, dz);
        if (hit >= 0) { last = hit; continue; }
        if (rise > up[2 * i + 1] || !this.parcel(x, y, z, dx, dy, dz, true, a[j + 2])) built(k, i, note, this.ownTrees.through(x, y, z, dx, dy, dz));
      }
      await breathe();
    }
  }

  /** The project's part: `own` 0 = in the way; crowns of the parcel's trees with it, and as they were without it. */
  private async shade(f: Field, rays: Rays, base: Uint8Array, breathe: Breath, use: (k: number, i: number, own: number, crowns: number, old: number) => void): Promise<void> {
    const { pos } = f.r;
    const n = pos.length / 3;
    for (let k = 0; k < rays.n; k++) {
      const dx = rays.d[3 * k];
      const dy = rays.d[3 * k + 1];
      const dz = rays.d[3 * k + 2];
      let last = -1;
      for (let i = 0; i < n; i++) {
        if (base[k * n + i] === BLOCKED) continue;
        const x = pos[3 * i];
        const y = pos[3 * i + 1];
        const z = pos[3 * i + 2];
        this.rays++;
        let hit = last >= 0 && this.own.hits(last, x, y, z, dx, dy, dz) ? last : -1;
        if (hit < 0) hit = this.own.any(x, y, z, dx, dy, dz);
        if (hit >= 0) last = hit;
        const crowns = this.ownTrees.through(x, y, z, dx, dy, dz);
        use(k, i, hit < 0 ? 1 : 0, crowns, this.oldTrees === this.ownTrees ? crowns : this.oldTrees.through(x, y, z, dx, dy, dz));
      }
      await breathe();
    }
  }

  private field(group: Group, coarse: boolean, person = false): Field {
    const s = this.s!;
    const key = `${group}${person ? ' personne' : ''} ${coarse ? 'gros' : 'fin'} ${group === 'projet' ? `${this.version}.${this.ownVersion}` : this.version}`;
    const known = this.fields.get(key);
    if (known) return known;
    const k = coarse ? COARSER : 1;
    let r: Receivers;
    let inside: Mesh;
    if (group === 'sol') {
      const box = boxAround(s.parcel, READ_WITHIN);
      const cell = Math.max(0.5, Math.sqrt(((box.x1 - box.x0) * (box.y1 - box.y0)) / FINE.ground));
      r = groundReceivers(box, s.ground, s.flatZ, cell * k, person ? PERSON : 0.1);
      inside = this.around;
    } else {
      const list = (group === 'projet' ? this.project.solids : group === 'existant' ? s.existing : s.solids).filter((x) => x.read).map((x) => x.tri);
      const cell = Math.max(group === 'projet' ? 0.7 : 1, Math.sqrt(surfaceOf(list) / (group === 'projet' ? FINE.own : FINE.faces)));
      r = faceReceivers(list, cell * k);
      inside = this.around;
    }
    const n = r.pos.length / 3;
    const hidden = new Uint8Array(n);
    const within = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const [x, y, z] = [r.pos[3 * i], r.pos[3 * i + 1], r.pos[3 * i + 2]];
      hidden[i] = +inside.inside(x, y, z);
      within[i] = +this.existing.inside(x, y, z);
    }
    const f: Field = { key, group, r, inside: hidden, within, notes: new Map() };
    this.fields.set(key, f);
    return f;
  }

  /** Cells the project covers. */
  private covered(f: Field): Uint8Array {
    const { pos } = f.r;
    return Uint8Array.from({ length: pos.length / 3 }, (_, i) => +this.own.inside(pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]));
  }

  async run(job: Job, coarse: boolean, breathe: Breath): Promise<Result> {
    const t0 = performance.now();
    this.rays = 0;
    const layers: Layer[] = [];
    const groups: Group[] = job.map === 'ressenti' ? ['sol'] : ['sol', 'voisins', ...(this.s!.stands ? ['existant' as const] : []), 'projet'];
    for (const g of groups) {
      const f = this.field(g, coarse, job.map === 'ressenti');
      if (!f.r.pos.length) continue;
      const m = this.movedOf(f, job.map === 'ressenti');
      const [now, calm] = await this.values(job, f, m, breathe);
      // A wall has a value only where it stands.
      const keep = (t: Three) => ({ values: t[0], before: g === 'projet' || g === 'existant' ? null : t[1], current: g === 'projet' ? null : t[2] });
      layers.push({ group: g, key: f.key, receivers: f.r, ...keep(now), calm: calm && keep(calm), moved: m?.of.length ? { pos: m.f.r.pos, nrm: m.f.r.nrm, position: m.f.r.mesh.position } : null });
    }
    return { id: job.id, coarse, layers, ms: performance.now() - t0, rays: this.rays };
  }

  private async values(job: Job, f: Field, m: Moved | null, breathe: Breath): Promise<[Three, Three | null]> {
    const n = f.r.pos.length / 3;
    const three = (): Three => [new Float32Array(n), new Float32Array(n), new Float32Array(n)];
    const all = three();
    let calm: Three | null = null;
    const { stands } = this.s!;
    const { nrm } = f.r;
    /** Adds what every direction brings: with the project, on the empty parcel, in the present state. `weight` 0 = skipped. */
    const add = async (rays: Rays, leafShare: (k: number) => number, weight: (k: number, i: number, nrm: Float32Array) => number, [into, bare, present] = all) => {
      const base = await this.trace(f, rays, breathe);
      const pass = Array.from({ length: rays.n }, (_, k) => passing(leafShare(k)));
      if (m) {
        const later = m.f.r.nrm;
        return this.shadeApart(f, m, rays, base, breathe, (k, i, note, old) => {
          const v = weight(k, i, nrm) * pass[k][note & 127] * pass[k][old];
          bare[i] += v;
          if (note < EXISTING) present[i] += v;
        }, (k, i, note, crowns) => {
          if (note < EXISTING || !stands) into[i] += weight(k, i, later) * pass[k][note & 127] * pass[k][crowns];
        });
      }
      await this.shade(f, rays, base, breathe, (k, i, own, crowns, old) => {
        const note = base[k * n + i];
        const free = note < EXISTING;
        const v = weight(k, i, nrm) * pass[k][note & 127];
        bare[i] += v * pass[k][old];
        if (free) present[i] += v * pass[k][old];
        if (own && (free || !stands)) into[i] += v * pass[k][crowns];
      });
    };
    const facing = (d: Float32Array, k: number, i: number, nrm: Float32Array) => nrm[3 * i] * d[3 * k] + nrm[3 * i + 1] * d[3 * k + 1] + nrm[3 * i + 2] * d[3 * k + 2];
    const leafDay = +inLeaf(dayOfYear(new Date(`${job.day}T12:00:00Z`)));

    if (job.map === 'jour') {
      const steps = this.day(job.day).steps.filter((s) => s.alt > LOWEST);
      await add(raysOf(`jour ${job.day}`, steps.map((s) => s.dir)), () => leafDay, () => STEP / 60);
    } else if (job.map === 'saison') {
      const months = monthsOf(job.period);
      const total = daysOf(months);
      const w = this.year.map((y) => (months.includes(y.month) && y.alt > LOWEST ? (0.5 * daysOf([y.month])) / total : 0));
      await add(this.yearRays, (k) => this.year[k].leaf, (k) => w[k]);
    } else if (job.map === 'ciel') {
      await add(SKY_RAYS, () => leafDay, (k, i, on) => (200 / SKY) * facing(SKY_RAYS.d, k, i, on));
    } else if (job.map === 'rayonnement') {
      if (!job.sky) throw new Error('ciel absent');
      const months = monthsOf(job.period);
      const { beam, even } = job.sky;
      // kWh/m²: watts × hours × days ÷ 1000. A half hour uses the hour it belongs to.
      const w = this.year.map((y) => (months.includes(y.month) ? (beam[y.month * 24 + y.hour] * 0.5 * daysOf([y.month])) / 1000 : 0));
      await add(this.yearRays, (k) => this.year[k].leaf, (k, i, on) => (w[k] ? w[k] * facing(this.yearRays.d, k, i, on) : 0));
      const share = months.reduce((s, m) => s + even.subarray(m * 24, m * 24 + 24).reduce((x, y) => x + y, 0) * daysOf([m]), 0) / 1000;
      const leaves = this.leavesOver(months, even);
      await add(SKY_RAYS, () => leaves, (k, i, on) => ((share * 2) / SKY) * facing(SKY_RAYS.d, k, i, on));
    } else {
      const h = this.hour(job);
      if (!h || h.altitude <= LOWEST) throw new Error('soleil trop bas');
      const [flat, side, sun] = [three(), three(), three()];
      // Cell normals are the slope's: a person stands upright whatever the slope.
      await add(SKY_RAYS, () => leafDay, (k) => (2 / SKY) * SKY_RAYS.d[3 * k + 2], flat);
      await add(SKY_RAYS, () => leafDay, (k) => (2 / SKY) * Math.sqrt(1 - SKY_RAYS.d[3 * k + 2] ** 2) * (1 / Math.PI), side);
      await add(raysOf(`heure ${job.hour!.t}`, [this.sunAt(job.hour!.t)]), () => leafDay, () => 1, sun);
      for (const k of f.notes.keys()) if (k.startsWith('heure')) f.notes.delete(k);
      calm = three();
      for (let s = 0; s < 3; s++) for (let i = 0; i < n; i++) {
        [all[s][i], calm[s][i]] = felt(h, radiant(h, sun[s][i], Math.min(1, flat[s][i]), Math.min(0.5, side[s][i]), job.ground)) ?? [NaN, NaN];
      }
    }
    const later = m?.f ?? f;
    const under = this.covered(later);
    for (const t of calm ? [all, calm] : [all]) for (let i = 0; i < n; i++) {
      if (f.inside![i]) t[1][i] = t[2][i] = NaN;
      if (later.inside![i] || under[i] || (later.within[i] && stands)) t[0][i] = NaN;
      if (f.within[i]) t[2][i] = NaN;
    }
    return [all, calm];
  }

  /** Share of a period's even light that falls while trees are in leaf. */
  private leavesOver(months: readonly number[], even: Float32Array): number {
    let [on, all] = [0, 0];
    for (const m of months) {
      const e = even.subarray(m * 24, m * 24 + 24).reduce((x, y) => x + y, 0) * daysOf([m]);
      const leaf = this.year.find((y) => y.month === m)?.leaf ?? 0;
      on += e * leaf;
      all += e;
    }
    return all ? on / all : 0;
  }

  private sunAt(t: number): [number, number, number] {
    const { lon, lat } = this.s!;
    const s = sunAt(t, lon, lat);
    return s.dir;
  }

  /** The hour's weather with where the sun is. */
  private hour(job: Job): Hour | null {
    if (!job.hour) return null;
    return hourAt(job.hour, this.day(job.day), this.s!.lon, this.s!.lat);
  }

  /** Everything about one point: its day step by step, its year, its sky, and on the ground its 24 hours. */
  point(q: PointQuery): PointReading {
    const g = this.s!.ground;
    // On the ground, its height is the ground's own: the point may have been picked before the earth was moved, or put back.
    const own = q.floor && g ? { z: groundAt(g, [q.p[0], q.p[1]]) + 0.1, n: slopeAt(g, q.p[0], q.p[1]) } : { z: q.p[2], n: q.n };
    const p = [q.p[0], q.p[1], own.z];
    const { n } = own;
    const d = this.day(q.day);
    const leaf = +inLeaf(dayOfYear(new Date(`${q.day}T12:00:00Z`)));
    const w = this.worked;
    const was = own;
    const is = w && q.floor ? { z: groundAt(w.ground, [p[0], p[1]]) + 0.1, n: slopeAt(w.ground, p[0], p[1]) } : own;
    const see = (dir: ArrayLike<number>, share: number, person = false): [number, number, number] => {
      const [dx, dy, dz] = [dir[0], dir[1], dir[2]];
      if (w) {
        const pass = passing(share);
        const up = person ? PERSON - 0.1 : 0;
        const at = (k: { z: number; n: ArrayLike<number> }, after: boolean): number => {
          if (!person && k.n[0] * dx + k.n[1] * dy + k.n[2] * dz <= 0) return BLOCKED;
          const v = this.note(p[0], p[1], k.z + up, dx, dy, dz, was.z + up);
          return v !== BLOCKED && this.parcel(p[0], p[1], k.z + up, dx, dy, dz, after, was.z + up) ? BLOCKED : v;
        };
        const [a, b] = [at(was, false), at(is, true)];
        const bare = a === BLOCKED ? 0 : pass[a & 127] * pass[this.oldTrees.through(p[0], p[1], was.z + up, dx, dy, dz)];
        const built = b === BLOCKED || (b >= EXISTING && this.s!.stands) || this.own.any(p[0], p[1], is.z + up, dx, dy, dz) >= 0 ? 0 : pass[b & 127] * pass[this.ownTrees.through(p[0], p[1], is.z + up, dx, dy, dz)];
        return [built, bare, a < EXISTING ? bare : 0];
      }
      if (!person && n[0] * dx + n[1] * dy + n[2] * dz <= 0) return [0, 0, 0];
      const z = p[2] + (person ? PERSON - 0.1 : 0);
      const v = this.note(p[0], p[1], z, dx, dy, dz);
      if (v === BLOCKED) return [0, 0, 0];
      const free = v < EXISTING;
      const pass = passing(share);
      const own = (free || !this.s!.stands) && this.own.any(p[0], p[1], z, dx, dy, dz) < 0 ? pass[this.ownTrees.through(p[0], p[1], z, dx, dy, dz)] : 0;
      const bare = pass[v & 127] * pass[this.oldTrees.through(p[0], p[1], z, dx, dy, dz)];
      return [pass[v & 127] * own, bare, free ? bare : 0];
    };
    const steps = d.steps.map((s) => { const [sun, bare, current] = see(s.dir, leaf); return { min: s.min, alt: s.alt, sun, bare, current }; });
    const year = this.year.map((y) => { const [w] = see(y.dir, y.leaf); return { month: y.month, slot: y.slot, alt: y.alt, sun: w }; });
    let [sky, flat, side] = [0, 0, 0];
    for (let k = 0; k < SKY; k++) {
      const dir = SKY_RAYS.d.subarray(3 * k, 3 * k + 3);
      const [w] = see(dir, leaf);
      sky += (2 / SKY) * w * Math.max(0, is.n[0] * dir[0] + is.n[1] * dir[1] + is.n[2] * dir[2]);
      if (!q.hours) continue;
      const [u] = see(dir, leaf, true);
      flat += (2 / SKY) * u * dir[2];
      side += (2 / SKY) * (1 / Math.PI) * u * Math.sqrt(1 - dir[2] ** 2);
    }
    const hours = q.hours?.map((x) => {
      if (!x) return null;
      const h = hourAt(x, d, this.s!.lon, this.s!.lat);
      // As for the sun: too low, its light comes from beyond the loaded buildings; after dark nothing here is known.
      if (h.altitude <= LOWEST) return null;
      const [lit] = see(sunAt(x.t, this.s!.lon, this.s!.lat).dir, leaf, true);
      const at = (s: number, v: number, u: number) => radiant(h, s, Math.min(1, v), Math.min(0.5, u), q.ground);
      const mrt = at(lit, flat, side);
      return { min: x.min, here: felt(h, mrt), sun: felt(h, at(1, 1, 0.5))?.[0] ?? null, shade: felt(h, at(0, flat, side))?.[0] ?? null, mrt };
    }) ?? null;
    return { steps, year, sky, felt: hours, within: this.existing.inside(p[0], p[1], was.z) };
  }
}

export interface PointQuery {
  p: [number, number, number];
  n: [number, number, number];
  /** On the ground, not on a wall or a roof. */
  floor?: boolean;
  day: string;
  ground: GroundKind;
  /** Weather of each hour of the day, on the ground only. `min`: legal minutes. */
  hours: ((NonNullable<Job['hour']> & { min: number }) | null)[] | null;
}
export interface PointReading {
  /** `sun`: share of the beam that arrives; `bare`: on the empty parcel; `current`: in the present state. */
  steps: { min: number; alt: number; sun: number; bare: number; current: number }[];
  year: { month: number; slot: number; alt: number; sun: number }[];
  /** 0..1 */
  sky: number;
  /** A building of the parcel stands there in the present state. */
  within: boolean;
  /** Null while the sun is down or under LOWEST. `here`: station's wind, sheltered wind. `sun` (open ground) and `shade`: station's wind. */
  felt: ({ min: number; here: [number, number] | null; sun: number | null; shade: number | null; mrt: number } | null)[] | null;
}

/** Share of the beam left after the crowns of a note, for a share of time in leaf. */
function passing(leaf: number): Float32Array {
  const out = new Float32Array(128);
  for (let v = 0; v < 128; v++) {
    const [leafy, green] = [v & 15, v >> 4];
    out[v] = THROUGH.leaf ** green * (leaf * THROUGH.leaf ** leafy + (1 - leaf) * THROUGH.bare ** leafy);
  }
  return out;
}

function sunAt(t: number, lon: number, lat: number): { alt: number; dir: [number, number, number] } {
  const s = sunPosition(new Date(t), lon, lat);
  return { alt: s.altitudeDeg, dir: sunVector(s) };
}
export function hourAt(x: NonNullable<Job['hour']>, d: DaySun, lon: number, lat: number): Hour {
  const first = d.steps[0];
  return {
    ...x, altitude: sunAt(x.t, lon, lat).alt, noon: d.noon.alt, sunrise: first ? solarHour(first.t, lon, lat) - STEP / 120 : 6,
    solar: solarHour(x.t, lon, lat), day: dayOfYear(new Date(x.t)),
  };
}
export const breatheEvery = (stop: () => boolean, pause: () => Promise<void>): Breath => {
  let since = performance.now();
  return async () => {
    if (performance.now() - since < SLICE) return;
    await pause();
    since = performance.now();
    if (stop()) throw new Stopped();
  };
};
