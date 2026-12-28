/** Vehicles on the lines of the transport view, as often as the timetable says. No timetable: nothing moves. */

import type { Frame, Pt } from '../volume/frame';
import { groundAt, type Ground } from '../volume/site3d';
import { farGround } from '../volume/transit-far';
import { loadFrequency, loadNetwork, rate, routesOf, type Frequency, type Route } from '../volume/transit-data';
import { resample, strands } from '../volume/transit-ribbons';
import type { Path, Paths } from './field';

/** Same for every vehicle (m/s): no source gives their speed. 20 km/h. */
export const SPEED = 20 / 3.6;
/** Half the distance between the two directions, and height over the ground (m). */
const ASIDE = 2.5;
const OVER = 2.5;
/** Colour of all buses: forty official colours side by side cannot be read (as in transit-ribbons.ts). */
export const BUS = '#77705f';

export interface Service { routes: Route[]; freq: Frequency; ground: Ground | null; from: 'idfm' | 'osm' }

/** Throws `NotCovered` where no open source gives the frequency. */
export async function loadService(frame: Frame): Promise<Service> {
  const net = await loadNetwork(frame);
  const [freq, ground] = await Promise.all([loadFrequency(frame, net), farGround(frame).catch(() => null)]);
  return { routes: routesOf(net), freq, ground, from: net.from };
}

/** Only the parts within `half` metres east-west and north-south. */
export function within(line: Pt[], half: number): Pt[][] {
  const out: Pt[][] = [];
  let run: Pt[] = [];
  for (const p of line) {
    if (Math.max(Math.abs(p[0]), Math.abs(p[1])) <= half) run.push(p);
    else { if (run.length > 1) out.push(run); run = []; }
  }
  if (run.length > 1) out.push(run);
  return out;
}

/** The line pushed to its right, as traffic runs in France. */
export function aside(line: Pt[], by: number): Pt[] {
  return line.map((p, i) => {
    const [a, b] = [line[Math.max(0, i - 1)], line[Math.min(line.length - 1, i + 1)]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [p[0] + ((b[1] - a[1]) / l) * by, p[1] - ((b[0] - a[0]) / l) * by];
  });
}

/**
 * Both directions of every line that stops around, at `hour` (null: mean from 7 h to 19 h).
 * `lift`: altitude of the ground at a point. `silent`: lines whose frequency is not known then: not animated, but named.
 */
export function vehiclePaths(routes: Route[], freq: Frequency, hour: number | null, half: number, lift: (p: Pt) => number, buses: boolean): Pick<Paths, 'paths'> & { silent: string[]; counted: Route[] } {
  const paths: Path[] = [];
  const silent: string[] = [];
  const counted: Route[] = [];
  for (const r of routes) {
    if (r.night || !r.stops || (r.mode === 'bus' && !buses)) continue;
    const v = rate(r, freq, hour);
    if (v === null) { silent.push(r.name); continue; }
    if (v <= 0) continue;
    const before = paths.length;
    for (const s of strands([r])) for (const part of within(s.pts, half)) {
      for (const way of [part, [...part].reverse()]) {
        const line = resample(aside(way, ASIDE), 8);
        paths.push({
          points: Float32Array.from(line.flatMap((p) => [p[0], p[1], lift(p) + OVER])), speed: SPEED, amount: v,
          colour: r.mode === 'bus' ? BUS : r.color, name: r.name,
        });
      }
    }
    if (paths.length > before) counted.push(r);
  }
  return { paths, silent, counted };
}

/** The workshop's own fine ground in the middle, the wide one around, `flat` where neither was received. */
export const lifter = (inner: Ground | null, wide: Ground | null, flat: number) => (p: Pt): number => {
  const m = Math.max(Math.abs(p[0]), Math.abs(p[1]));
  if (inner && m < inner.half - 5) return groundAt(inner, p);
  if (wide) return groundAt(wide, p);
  return inner ? groundAt(inner, p) : flat;
};
