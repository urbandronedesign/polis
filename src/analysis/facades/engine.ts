/**
 * Hours of possible sun and energy received on walls and roofs, with the project and as it is today. Same sun, same sky, same
 * trees as the ground maps (src/simulation): what changes is where it is read, wall by wall and floor by floor.
 * Not counted: light sent back by the ground and the walls opposite, clouds in the hours of sun, anything beyond the loaded site. Pure.
 */

import { daysOf, daySun, inLeaf, LOWEST, monthsOf, STEP, yearSun, type PeriodId, type YearStep } from '../../simulation/days';
import type { Breath, MeanSky } from '../../simulation/engine';
import { dayOfYear, SKY, skyDirections } from '../../simulation/sky';
import { cut, pick, type Cells } from './cells';
import { passing, World, type Around, type Drawn, type Solid, type Who } from './world';

export type Measure = 'jour' | 'saison' | 'ciel' | 'rayonnement';
/** Leaves of deciduous trees: by the date, on, or off. The share of sky has no date: on, unless off is asked. */
export type Leaves = 'date' | 'avec' | 'sans';
export type Subject = 'murs' | 'toits';
export interface Job { id: number; subject: Subject; measure: Measure; day: string; period: PeriodId; leaves: Leaves; sky: MeanSky | null }

export interface Layer {
  who: Who;
  /** Changes when the cells are others. */
  key: string;
  cells: Cells;
  /** With the project, and today. NaN: no reading (behind another building, or a wall that is not there then). */
  now: Float32Array;
  before: Float32Array;
}
export interface Result { id: number; coarse: boolean; layers: Layer[]; /** Best the same light can give, for the roofs: see `best`. */ best: Best | null; ms: number; rays: number }
export interface Best { value: number; tilt: number; azimuth: number }

/** Bays of a wall (m), first quickly then finely; a roof is cut in squares. */
const BAY = { coarse: 6, fine: 2 };
const TILE = { coarse: 5, fine: 1.5 };
/** More cells than this and the bays get wider: the answer must stay quick. */
const MOST = { coarse: 4000, fine: 9000 };
/** Nearer than this to the building opposite (m), a wall is a party wall: BD TOPO leaves small gaps between buildings that touch. */
const TOUCH = 0.55;

/** One set of directions. */
export interface Rays { key: string; n: number; d: Float32Array }
const raysOf = (key: string, list: [number, number, number][]): Rays => ({ key, n: list.length, d: Float32Array.from(list.flat()) });
const SKY_RAYS: Rays = { key: 'ciel', n: SKY, d: skyDirections() };
const BLOCKED = 255;

interface Field { cells: Cells; notes: Map<string, Uint8Array> }
type Points = Pick<Cells, 'pos' | 'nrm'>;
/** What every direction brings, and how much of the time the trees are in leaf then. */
interface Light { rays: Rays; leaf: (k: number) => number; /** Weight of a direction; `tilted`: times the cosine to the face. */ weight: (k: number) => number; tilted: boolean }

export class FaceEngine {
  world!: World;
  private fields = new Map<string, Field>();
  private version = 0;
  private own = 0;
  private year: YearStep[] = [];
  private yearRays = raysOf('annee', []);
  private rays = 0;

  setAround(a: Around): void {
    this.world = new World(a);
    this.version++;
    this.fields.clear();
    this.year = yearSun(a.lon, a.lat);
    this.yearRays = raysOf('annee', this.year.map((y) => y.dir));
  }
  setProject(d: Drawn): void {
    this.world.setProject(d);
    this.own++;
    for (const k of this.fields.keys()) if (k.startsWith('projet')) this.fields.delete(k);
  }

  private lights(job: Job): Light[] {
    const set = job.leaves === 'date' ? null : +(job.leaves === 'avec');
    // Percent: an open wall sees half of the sky, 50 %.
    if (job.measure === 'ciel') return [{ rays: SKY_RAYS, leaf: () => set ?? 1, weight: () => 200 / SKY, tilted: true }];
    if (job.measure === 'jour') {
      const steps = daySun(job.day, this.world.site.lon, this.world.site.lat).steps.filter((s) => s.alt > LOWEST);
      const leaf = set ?? +inLeaf(dayOfYear(new Date(`${job.day}T12:00:00Z`)));
      return [{ rays: raysOf(`jour ${job.day}`, steps.map((s) => s.dir)), leaf: () => leaf, weight: () => STEP / 60, tilted: false }];
    }
    const months = monthsOf(job.period);
    const leafOf = (k: number) => set ?? this.year[k].leaf;
    if (job.measure === 'saison') {
      const w = this.year.map((y) => (months.includes(y.month) && y.alt > LOWEST ? (0.5 * daysOf([y.month])) / daysOf(months) : 0));
      return [{ rays: this.yearRays, leaf: leafOf, weight: (k) => w[k], tilted: false }];
    }
    if (!job.sky) throw new Error('ciel absent');
    const { beam, even } = job.sky;
    // kWh/m²: watts × hours × days ÷ 1000.
    const w = this.year.map((y) => (months.includes(y.month) ? (beam[y.month * 24 + y.hour] * 0.5 * daysOf([y.month])) / 1000 : 0));
    let [share, green] = [0, 0];
    for (const m of months) {
      const e = (even.subarray(m * 24, m * 24 + 24).reduce((x, y) => x + y, 0) * daysOf([m])) / 1000;
      share += e;
      green += e * (this.year.find((y) => y.month === m)?.leaf ?? 0);
    }
    return [
      { rays: this.yearRays, leaf: leafOf, weight: (k) => w[k], tilted: true },
      { rays: SKY_RAYS, leaf: () => set ?? (share ? green / share : 0), weight: () => (2 * share) / SKY, tilted: true },
    ];
  }

  /** The best fixed plane under this sky with nothing around: what a roof is compared with. 5° steps. */
  best(job: Job): Best {
    const [sun, sky] = this.lights({ ...job, measure: 'rayonnement' });
    const even = (sky.weight(0) * SKY) / 2;
    const out: Best = { value: 0, tilt: 0, azimuth: 180 };
    for (let tilt = 0; tilt <= 90; tilt += 5) for (let azimuth = tilt ? 0 : 180; azimuth < (tilt ? 360 : 181); azimuth += 5) {
      const [s, c, a] = [Math.sin((tilt * Math.PI) / 180), Math.cos((tilt * Math.PI) / 180), (azimuth * Math.PI) / 180];
      const n = [s * Math.sin(a), s * Math.cos(a), c];
      let v = (even * (1 + c)) / 2;
      for (let k = 0; k < sun.rays.n; k++) v += sun.weight(k) * Math.max(0, n[0] * sun.rays.d[3 * k] + n[1] * sun.rays.d[3 * k + 1] + n[2] * sun.rays.d[3 * k + 2]);
      if (v > out.value) Object.assign(out, { value: v, tilt, azimuth });
    }
    return out;
  }

  private async cells(who: Who, solids: Solid[], subject: Subject, coarse: boolean, breathe: Breath): Promise<Field> {
    const key = this.key(who, subject, coarse);
    const known = this.fields.get(key);
    if (known) return known;
    const size = coarse ? 'coarse' : 'fine';
    const o = { bay: BAY[size], tile: TILE[size], walls: subject === 'murs', roofs: subject === 'toits' };
    let c = cut(solids, o);
    if (c.area.length > MOST[size]) {
      const k = c.area.length / MOST[size];
      c = cut(solids, { ...o, bay: o.bay * k, tile: o.tile * Math.sqrt(k) });
    }
    await breathe();
    const { around } = this.world;
    const keep = new Uint8Array(c.area.length);
    for (let i = 0; i < keep.length; i++) {
      const [x, y, z, nx, ny, nz] = [c.pos[3 * i], c.pos[3 * i + 1], c.pos[3 * i + 2], c.nrm[3 * i], c.nrm[3 * i + 1], c.nrm[3 * i + 2]];
      keep[i] = +!(z < this.world.groundZ([x, y], who === 'projet') || around.inside(x, y, z) || (nz < 0.5 && around.inside(x + TOUCH * nx, y + TOUCH * ny, z)));
      if ((i & 255) === 255) await breathe();
    }
    const f: Field = { cells: pick(c, (i) => !!keep[i]), notes: new Map() };
    this.fields.set(key, f);
    return f;
  }
  private key = (who: Who, subject: Subject, coarse: boolean) => `${who} ${subject} ${coarse ? 'gros' : 'fin'} ${who === 'projet' ? `${this.version}.${this.own}` : this.version}`;

  /** What the neighbours, the terrain and their trees leave of each direction, kept: only the project's part is redone while it is drawn. */
  private async trace(p: Points, rays: Rays, notes: Map<string, Uint8Array> | null, breathe: Breath): Promise<Uint8Array> {
    const w = this.world;
    // Taken without the parcel's ground when it is worked: other notes.
    const key = w.worked ? `${rays.key} sans ${w.worked.key}` : rays.key;
    const known = notes?.get(key);
    if (known) return known;
    const n = p.pos.length / 3;
    const out = new Uint8Array(n * rays.n);
    for (let k = 0; k < rays.n; k++) {
      const [dx, dy, dz] = [rays.d[3 * k], rays.d[3 * k + 1], rays.d[3 * k + 2]];
      for (let i = 0; i < n; i++) {
        const j = 3 * i;
        if (p.nrm[j] * dx + p.nrm[j + 1] * dy + p.nrm[j + 2] * dz <= 0) { out[k * n + i] = BLOCKED; continue; }
        this.rays++;
        out[k * n + i] = w.blocked(p.pos[j], p.pos[j + 1], p.pos[j + 2], dx, dy, dz) ? BLOCKED : w.crowns.through(p.pos[j], p.pos[j + 1], p.pos[j + 2], dx, dy, dz);
        if ((i & 511) === 511) await breathe();
      }
      await breathe();
    }
    if (notes) {
      const days = [...notes.keys()].filter((x) => x.startsWith('jour'));
      if (rays.key.startsWith('jour') && days.length > 1) notes.delete(days[0]);
      notes.set(key, out);
    }
    return out;
  }

  /** Values at any points: with the project, and today. */
  async at(p: Points, job: Job, breathe: Breath, notes: Map<string, Uint8Array> | null = null): Promise<[Float32Array, Float32Array]> {
    const w = this.world;
    const n = p.pos.length / 3;
    const [now, before] = [new Float32Array(n), new Float32Array(n)];
    const same = w.oldTrees === w.ownTrees;
    for (const l of this.lights(job)) {
      const base = await this.trace(p, l.rays, notes, breathe);
      for (let k = 0; k < l.rays.n; k++) {
        const weight = l.weight(k);
        if (!weight) continue;
        const pass = passing(l.leaf(k));
        const [dx, dy, dz] = [l.rays.d[3 * k], l.rays.d[3 * k + 1], l.rays.d[3 * k + 2]];
        let [mine, old] = [-1, -1];
        for (let i = 0; i < n; i++) {
          const note = base[k * n + i];
          if (note === BLOCKED) continue;
          const j = 3 * i;
          const [x, y, z] = [p.pos[j], p.pos[j + 1], p.pos[j + 2]];
          const v = weight * pass[note] * (l.tilted ? p.nrm[j] * dx + p.nrm[j + 1] * dy + p.nrm[j + 2] * dz : 1);
          this.rays++;
          let hit = mine >= 0 && w.own.hits(mine, x, y, z, dx, dy, dz) ? mine : w.own.any(x, y, z, dx, dy, dz);
          const free = hit < 0;
          if (!free) mine = hit;
          let today = true;
          if (w.existing.count) {
            hit = old >= 0 && w.existing.hits(old, x, y, z, dx, dy, dz) ? old : w.existing.any(x, y, z, dx, dy, dz);
            today = hit < 0;
            if (!today) old = hit;
          }
          const crowns = w.ownTrees.through(x, y, z, dx, dy, dz);
          if (today && !w.earth(x, y, z, dx, dy, dz, false)) before[i] += v * pass[same ? crowns : w.oldTrees.through(x, y, z, dx, dy, dz)];
          if (free && (today || !w.site.stands) && !w.earth(x, y, z, dx, dy, dz, true)) now[i] += v * pass[crowns];
        }
        await breathe();
      }
    }
    return [now, before];
  }

  async run(job: Job, coarse: boolean, breathe: Breath): Promise<Result> {
    const t0 = performance.now();
    this.rays = 0;
    const w = this.world;
    const layers: Layer[] = [];
    // The project first: it is what the person looks at, and the quickest.
    for (const [who, solids] of [['projet', w.drawn.solids], ['parcelle', w.site.stands ? w.site.existing : []], ['voisin', w.site.solids]] as const) {
      const f = await this.cells(who, solids, job.subject, coarse, breathe);
      const n = f.cells.area.length;
      if (!n) continue;
      const [now, before] = await this.at(f.cells, job, breathe, who === 'projet' ? null : f.notes);
      for (let i = 0; i < n; i++) {
        const j = 3 * i;
        const [x, y, z, nx, ny, nz] = [f.cells.pos[j], f.cells.pos[j + 1], f.cells.pos[j + 2], f.cells.nrm[j], f.cells.nrm[j + 1], f.cells.nrm[j + 2]];
        /** Covered, or almost touched, by what stands on the parcel. */
        const under = (m: typeof w.own) => m.count > 0 && (m.inside(x, y, z) || m.inside(x + 0.3 * nx, y + 0.3 * ny, z + 0.3 * nz));
        const old = who !== 'parcelle' && under(w.existing);
        const buried = w.worked && who !== 'projet' && z < w.groundZ([x + 0.3 * nx, y + 0.3 * ny], true);
        if (under(w.own) || (w.site.stands && old) || buried) now[i] = NaN;
        if (who === 'projet' || old) before[i] = NaN;
      }
      layers.push({ who, key: this.key(who, job.subject, coarse), cells: f.cells, now, before });
    }
    return { id: job.id, coarse, layers, best: job.subject === 'toits' && job.measure === 'rayonnement' ? this.best(job) : null, ms: performance.now() - t0, rays: this.rays };
  }
}
