/**
 * What flows, for the particle displays of the 3D view. Whoever measures or calculates a flow gives it in one of these
 * two forms; the engine (engine.ts) only draws. Pure types and pure functions, usable in a worker.
 *
 * Axes: those of the workshop's frame (volume/frame.ts). x = metres to true east, y = metres to true north,
 * z = altitude in metres (NGF), never a height above the ground.
 */

/** How the values were obtained. Always written in the key, word for word. */
export type Kind = 'mesuré' | 'modèle' | 'calcul approché';

export interface Credit {
  kind: Kind;
  /** Who made the values, with the year or period: « Météo-France, station Paris-Montsouris, 2020-2024 ». */
  source: string;
  /** What a reader must know before believing it, in one short sentence. */
  limit?: string;
}

/** Velocity: components to the east, to the north and up, in m/s, pointing where the flow GOES (not where it comes from). */
export type Velocity = [east: number, north: number, up: number];

export interface Bounds {
  min: [x: number, y: number, z: number];
  max: [x: number, y: number, z: number];
}

/** Something that moves everywhere in a volume of air. */
export interface VectorField extends Credit {
  unit: 'm/s';
  bounds: Bounds;
  /** Size of a cell in metres on each axis; null when the same value holds everywhere. */
  resolution: [dx: number, dy: number, dz: number] | null;
  /**
   * Writes the velocity at a point in `out` and answers true. False = no value: outside the bounds, in a building,
   * under the ground, not calculated. No particle is drawn there. Never answer 0 for « not known ».
   * Called about 10 000 times an image: no allocation.
   */
  sample(x: number, y: number, z: number, out: Velocity): boolean;
}

/** One way that something follows, in the direction of travel. */
export interface Path {
  /** x, y, z, x, y, z… in the axes above. At least two points. */
  points: Float32Array;
  /** Metres per second, one for the whole way or one per point. */
  speed: number | Float32Array;
  /**
   * How much passes, in the unit of `Paths.unit`. The number of particles on each way is in proportion.
   * Null = not known: nothing is animated on this way.
   */
  amount: number | null;
  /** Any CSS colour; without it, the colour of the display. */
  colour?: string;
  /** For the list and for screen readers. */
  name?: string;
}

/** Things that follow known ways: water down a slope, vehicles on a line. */
export interface Paths extends Credit {
  /** What `amount` counts: « véhicules/h », « m² de sol qui s'écoulent ici »… */
  unit: string;
  /** True when the speeds are a drawing choice and not a value (then no speed is shown in the key). */
  speedIsDrawn: boolean;
  paths: Path[];
}

/** The same wind everywhere, for instance the average of a station. */
export function uniformField(v: Velocity, bounds: Bounds, credit: Credit): VectorField {
  return {
    ...credit, unit: 'm/s', bounds, resolution: null,
    sample(x, y, z, out) {
      if (!within(bounds, x, y, z)) return false;
      out[0] = v[0]; out[1] = v[1]; out[2] = v[2];
      return true;
    },
  };
}

const within = ({ min, max }: Bounds, x: number, y: number, z: number): boolean =>
  x >= min[0] && x <= max[0] && y >= min[1] && y <= max[1] && z >= min[2] && z <= max[2];

/**
 * A field given on a regular grid. `v` holds 3 numbers (east, north, up, m/s) per point; NaN = no value there.
 * Point (i, j, k) is at bounds.min + (i, j, k) × resolution, stored at 3 × (i + nx × (j + ny × k)): x turns fastest.
 * `n` = points per axis (at least 2 on x and y, 1 allowed on z), and bounds.max = min + (n − 1) × resolution.
 */
export function gridField(v: Float32Array, n: [nx: number, ny: number, nz: number], bounds: Bounds, credit: Credit): VectorField {
  const [nx, ny, nz] = n;
  if (nx < 2 || ny < 2 || nz < 1 || v.length !== 3 * nx * ny * nz) throw new Error('grille de vitesses incomplète');
  const step = (a: number): number => (n[a] > 1 ? (bounds.max[a] - bounds.min[a]) / (n[a] - 1) : 0);
  const [dx, dy, dz] = [step(0), step(1), step(2)];
  const { min } = bounds;
  return {
    ...credit, unit: 'm/s', bounds, resolution: [dx, dy, dz],
    sample(x, y, z, out) {
      if (!within(bounds, x, y, z)) return false;
      const fx = (x - min[0]) / dx;
      const fy = (y - min[1]) / dy;
      const fz = dz ? (z - min[2]) / dz : 0;
      const i = Math.min(nx - 2, Math.floor(fx));
      const j = Math.min(ny - 2, Math.floor(fy));
      const k = nz > 1 ? Math.min(nz - 2, Math.floor(fz)) : 0;
      const [tx, ty, tz] = [fx - i, fy - j, nz > 1 ? fz - k : 0];
      let [a, b, c, w] = [0, 0, 0, 0];
      for (let q = 0; q < 8; q++) {
        const [qi, qj, qk] = [q & 1, (q >> 1) & 1, q >> 2];
        const g = (qi ? tx : 1 - tx) * (qj ? ty : 1 - ty) * (qk ? tz : 1 - tz);
        if (g <= 0) continue;
        const at = 3 * (i + qi + nx * (j + qj + ny * (k + qk)));
        if (Number.isNaN(v[at])) continue;
        a += g * v[at]; b += g * v[at + 1]; c += g * v[at + 2]; w += g;
      }
      // Beside a wall some corners have no value: the others speak while they weigh at least half.
      if (w < 0.5) return false;
      out[0] = a / w; out[1] = b / w; out[2] = c / w;
      return true;
    },
  };
}
