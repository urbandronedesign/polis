/**
 * The movement of the particles, apart from how they are drawn. Positions are kept in one block of numbers that goes to
 * the graphics card as it is: a stack of layers, one point (x, y, z in altitudes, w) per particle in each.
 *   layers 0 to SLOTS−1: where each particle was, one layer every `TRAIL / (SLOTS − 1)` seconds, written in turn;
 *   layer HEAD: where it is now; layer BIRTH: where it appeared, and how solid it is drawn (0 to 1).
 * w of a position = 64 × life number + speed (m/s): a trail stops where the life number changes. Pure.
 */

import type { Path, Paths, VectorField, Velocity } from './field';

export const SLOTS = 8;
export const HEAD = SLOTS;
export const BIRTH = SLOTS + 1;
export const LAYERS = SLOTS + 2;
/** Particles in a row of a layer. */
export const ROW = 128;
const LIVES = 32;
export const lifeOf = (w: number): number => Math.floor(w / 64);
export const speedOf = (w: number): number => w - 64 * lifeOf(w);
const mark = (life: number, speed: number): number => 64 * life + Math.min(speed, 63.9);

/** Same numbers each time: a picture can be made again. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Trails {
  /** How many there are, and how many are moved and drawn: lowered when the computer is slow. */
  readonly size: number;
  count: number;
  /** Seconds of travel that a trail shows, in the time of the data. */
  readonly trail: number;
  readonly rows: number;
  readonly data: Float32Array;
  /** Layer written last, and how far we are from writing the next (0 to 1). */
  readonly cursor: number;
  readonly phase: number;
  /** Layers changed since the last drawing; the drawer empties it. */
  readonly changed: Set<number>;
  /** Moves by `dt` seconds of the data, shown in `shown` seconds of the reader. */
  step(dt: number, shown: number): void;
}

abstract class Base implements Trails {
  readonly rows: number;
  readonly data: Float32Array;
  readonly changed = new Set<number>();
  cursor = 0;
  count: number;
  private since = 0;
  protected readonly layer: number;
  protected readonly life: Uint8Array;
  constructor(readonly size: number, readonly trail: number) {
    this.count = size;
    this.rows = Math.max(1, Math.ceil(size / ROW));
    this.layer = this.rows * ROW * 4;
    this.data = new Float32Array(this.layer * LAYERS);
    this.life = new Uint8Array(size);
  }
  get phase(): number { return this.since / this.every; }
  private get every(): number { return this.trail / (SLOTS - 1); }

  step(dt: number, shown: number): void {
    // A trail point falls due at its own time, however slow the images are; a very long pause is not caught up.
    let rest = Math.min(dt, this.trail * 2);
    const all = rest;
    while (rest > 1e-9) {
      const part = Math.min(rest, this.every - this.since);
      this.move(part, (shown * part) / (all || 1));
      this.since += part;
      rest -= part;
      if (this.since >= this.every - 1e-9) {
        this.since = 0;
        this.cursor = (this.cursor + 1) % SLOTS;
        this.data.copyWithin(this.cursor * this.layer, HEAD * this.layer, (HEAD + 1) * this.layer);
        this.changed.add(this.cursor);
      }
    }
    this.changed.add(HEAD).add(BIRTH);
  }
  protected abstract move(dt: number, shown: number): void;
  protected put(i: number, x: number, y: number, z: number, speed: number): void {
    const at = HEAD * this.layer + i * 4;
    this.data[at] = x; this.data[at + 1] = y; this.data[at + 2] = z;
    this.data[at + 3] = mark(this.life[i], speed);
  }
  protected born(i: number, x: number, y: number, z: number, speed: number): void {
    this.life[i] = (this.life[i] + 1) % LIVES;
    this.put(i, x, y, z, speed);
    const at = BIRTH * this.layer + i * 4;
    this.data[at] = x; this.data[at + 1] = y; this.data[at + 2] = z;
  }
  protected solid(i: number, v: number): void { this.data[BIRTH * this.layer + i * 4 + 3] = v; }
}

/** Seconds of the reader's time that a particle lives, from and to; and to appear or fade. */
const LIFE = [3, 7];
const FADE = 0.5;
/** Places tried for a new particle before waiting for the next image. */
const TRIES = 6;

/** Particles let go anywhere in a field and carried by it. Equally many everywhere: their number says nothing. */
export class Swarm extends Base {
  private readonly age: Float32Array;
  private readonly span: Float32Array;
  private readonly v: Velocity = [0, 0, 0];
  private field: VectorField;
  constructor(field: VectorField, size: number, trail: number, private readonly random = seeded(1)) {
    super(size, trail);
    this.field = field;
    this.age = new Float32Array(size);
    this.span = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      this.let(i);
      // Already at any point of their lives, or they would all fade together.
      this.age[i] = this.random() * this.span[i];
      this.solid(i, this.shade(i));
    }
    this.data.copyWithin(0, HEAD * this.layer, (HEAD + 1) * this.layer);
    for (let k = 0; k < LAYERS; k++) this.changed.add(k);
  }
  /** Has any particle found a value? */
  any(): boolean { return this.span.some((s) => s > 0); }
  /** The wind turns: the particles in the air are carried by the new one from where they are. */
  setField(f: VectorField): void { this.field = f; }

  private let(i: number): void {
    const { min, max } = this.field.bounds;
    const r = this.random;
    this.age[i] = 0;
    this.span[i] = LIFE[0] + r() * (LIFE[1] - LIFE[0]);
    for (let k = 0; k < TRIES; k++) {
      const [x, y, z] = [min[0] + r() * (max[0] - min[0]), min[1] + r() * (max[1] - min[1]), min[2] + r() * (max[2] - min[2])];
      if (this.field.sample(x, y, z, this.v)) return this.born(i, x, y, z, Math.hypot(...this.v));
    }
    this.span[i] = 0;
    this.solid(i, 0);
  }
  private shade(i: number): number {
    return this.span[i] ? Math.max(0, Math.min(1, this.age[i] / FADE, (this.span[i] - this.age[i]) / FADE)) : 0;
  }
  protected move(dt: number, shown: number): void {
    const { v, field, data } = this;
    const from = HEAD * this.layer;
    for (let i = 0; i < this.count; i++) {
      this.age[i] += shown;
      if (this.age[i] >= this.span[i]) { this.let(i); continue; }
      const at = from + i * 4;
      let [x, y, z] = [data[at], data[at + 1], data[at + 2]];
      if (!field.sample(x, y, z, v)) { this.let(i); continue; }
      if (field.resolution) {
        // Half a step first: a curve round a corner is not cut short.
        const [hx, hy, hz] = [x + (v[0] * dt) / 2, y + (v[1] * dt) / 2, z + (v[2] * dt) / 2];
        if (!field.sample(hx, hy, hz, v)) { this.let(i); continue; }
      }
      x += v[0] * dt; y += v[1] * dt; z += v[2] * dt;
      // The next place has no value (a wall, the edge): it stops here, not one step inside.
      const speed = Math.hypot(v[0], v[1], v[2]);
      if (!field.sample(x, y, z, v)) { this.let(i); continue; }
      this.put(i, x, y, z, speed);
      this.solid(i, this.shade(i));
    }
  }
}

/** Slowest speed kept, or a particle would never arrive (m/s). */
const CREEP = 0.05;

interface Way { points: Float32Array; /** Seconds from the start at each point. */ time: Float64Array; end: number; speed: (i: number) => number }

function wayOf(p: Path): Way | null {
  const n = Math.floor(p.points.length / 3);
  if (n < 2) return null;
  const speed = (i: number) => Math.max(CREEP, typeof p.speed === 'number' ? p.speed : p.speed[i]);
  const time = new Float64Array(n);
  for (let i = 1; i < n; i++) {
    const [a, b] = [3 * (i - 1), 3 * i];
    const l = Math.hypot(p.points[b] - p.points[a], p.points[b + 1] - p.points[a + 1], p.points[b + 2] - p.points[a + 2]);
    time[i] = time[i - 1] + (2 * l) / (speed(i - 1) + speed(i));
  }
  return time[n - 1] > 0 ? { points: p.points, time, end: time[n - 1], speed } : null;
}

/** Most particles that a display of paths may ask for. */
export const MOST = 12_000;

/**
 * Particles that follow ways. On each one, `amount × scale` of them pass any point in an hour, evenly spaced, so that
 * counting them reads the data. `scale` = 1 for things that are counted (vehicles).
 */
export class Traffic extends Base {
  /** Which path each particle follows. */
  readonly path: Uint16Array;
  private readonly at: Float64Array;
  private readonly seg: Uint32Array;
  private readonly ways: (Way | null)[];
  private readonly loop: Float64Array;

  constructor(paths: Path[], trail: number, scale = 1, random = seeded(2)) {
    const ways = paths.map((p) => (p.amount !== null && p.amount > 0 ? wayOf(p) : null));
    const gap = paths.map((p) => 3600 / ((p.amount ?? 0) * scale));
    // One more than fits: the last one waits, unseen, for its turn at the start.
    const each = ways.map((w, i) => (w ? Math.ceil(w.end / gap[i]) + 1 : 0));
    const size = each.reduce((a, b) => a + b, 0);
    if (size > MOST) throw new Error('trop de particules');
    super(size, trail);
    this.ways = ways;
    this.path = new Uint16Array(size);
    this.at = new Float64Array(size);
    this.seg = new Uint32Array(size);
    this.loop = Float64Array.from(each, (n, i) => n * gap[i] || 0);
    let i = 0;
    each.forEach((n, p) => {
      const first = random() * gap[p];
      for (let k = 0; k < n; k++, i++) {
        this.path[i] = p;
        this.at[i] = first + k * gap[p];
        if (this.at[i] >= this.loop[p]) this.at[i] -= this.loop[p];
        this.place(i, true);
      }
    });
    this.data.copyWithin(0, HEAD * this.layer, (HEAD + 1) * this.layer);
    for (let k = 0; k < LAYERS; k++) this.changed.add(k);
  }

  private place(i: number, fresh: boolean): void {
    const w = this.ways[this.path[i]]!;
    const t = this.at[i];
    if (t > w.end) return this.solid(i, 0);
    if (fresh) this.seg[i] = 0;
    let s = this.seg[i];
    while (s < w.time.length - 2 && w.time[s + 1] < t) s++;
    this.seg[i] = s;
    const long = w.time[s + 1] - w.time[s];
    const u = long > 0 ? (t - w.time[s]) / long : 0;
    const p = w.points;
    const [a, b] = [3 * s, 3 * s + 3];
    const [x, y, z] = [p[a] + (p[b] - p[a]) * u, p[a + 1] + (p[b + 1] - p[a + 1]) * u, p[a + 2] + (p[b + 2] - p[a + 2]) * u];
    const speed = w.speed(s) * (1 - u) + w.speed(s + 1) * u;
    if (fresh) this.born(i, x, y, z, speed); else this.put(i, x, y, z, speed);
    this.solid(i, 1);
  }
  protected move(dt: number): void {
    for (let i = 0; i < this.count; i++) {
      const loop = this.loop[this.path[i]];
      const was = this.at[i];
      const now = (was + dt) % loop;
      this.at[i] = now;
      this.place(i, now < was || was > this.ways[this.path[i]]!.end);
    }
  }
}

/** The scale that puts about `wanted` particles on all the ways together, for amounts that are not a count of things. */
export function scaleFor({ paths }: Pick<Paths, 'paths'>, wanted: number): number {
  const hours = paths.reduce((s, p) => s + (p.amount !== null && p.amount > 0 ? ((wayOf(p)?.end ?? 0) / 3600) * p.amount : 0), 0);
  return hours > 0 ? wanted / hours : 0;
}
