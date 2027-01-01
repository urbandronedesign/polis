/**
 * « Recul dessiné » on the section (a trial): where the cut meets what is asked along the limits. Distances are always square to the
 * limit, never along the cut: on a slanted cut the line stands farther away than its figure. Heights from the lowest platform. Pure.
 */

import { wallsOf } from './bays';
import { lowOf, type Block } from './blocks';
import type { Pt } from './frame';
import { CLOSE, signed, TEST, wallGap, type Ask } from './recul';
import { axes, crossings, type Cut } from './section';

export interface ReculCut {
  /** From where to where along the cut, what stands at less than the distance from the ground up. */
  zones: { from: number; to: number }[];
  /** Around what is too near, [along the cut, height]: to be met with the volumes. None when the rule only speaks of some walls. */
  near: Pt[][];
  /** The limit itself, inside the parcel. */
  lines: Pt[][];
  /** Walls that the rule speaks of, cut too near. */
  walls: [Pt, Pt][];
  /** One for each line, or for what is too near when the cut runs along the limit. */
  labels: { t: number; way: -1 | 1; who: string; need: number; lack: number; beyond: boolean; unsaid: boolean }[];
  firm: boolean;
}
/** A volume as it is cut: rings of [along the cut, height]. */
export type CutRing = Pt[];

const STEP = 0.25;
const along = (r: Pt[], see: (t: number, h: number) => void) => r.forEach((p, i) => {
  const q = r[(i + 1) % r.length];
  const n = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / STEP));
  for (let j = 0; j < n; j++) see(p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n);
});

/** One answer for each rule. `top`: how high the lines go. */
export function reculCut(asks: Ask[], parcel: Pt[], blocks: Block[], rings: CutRing[], cut: Cut, range: [number, number], top: number): ReculCut[] {
  const { u, look, at } = axes(cut);
  const rules = new Map<string, Ask[]>();
  for (const a of asks) if (a.need && a.side < parcel.length) rules.set(a.who, [...(rules.get(a.who) ?? []), a]);
  const land = crossings([parcel], cut.a, u);
  const low = blocks.length ? lowOf(blocks) : 0;
  return [...rules.values()].map((of): ReculCut => {
    const need = of[0].need!;
    const on = of[0].on;
    const far = (t: number) => Math.min(...of.map((a) => signed(at(t), parcel, a.side)));
    /** From this height up, it is too near. */
    const from = (t: number): number => {
      const d = far(t);
      if (need(0) - d > CLOSE) return 0;
      if (need(top) - d <= CLOSE) return top;
      let [a, b] = [0, top];
      for (let i = 0; i < 30; i++) { const m = (a + b) / 2; if (need(m) - d > CLOSE) b = m; else a = m; }
      return b;
    };
    const n = Math.max(1, Math.ceil((range[1] - range[0]) / STEP));
    const samples: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const t = range[0] + ((range[1] - range[0]) * i) / n;
      const h = from(t);
      const last = samples[samples.length - 1];
      // The line is upright there: found to the millimetre.
      if (last && (last[1] === 0) !== (h === 0)) {
        let [a, b] = [last[0], t];
        for (let k = 0; k < 20; k++) { const m = (a + b) / 2; if ((from(m) === 0) === (last[1] === 0)) a = m; else b = m; }
        samples.push([a, from(a)], [b, from(b)]);
      }
      samples.push([t, h]);
    }
    const near: Pt[][] = [];
    const lines: Pt[][] = [];
    const zones: { from: number; to: number }[] = [];
    const inLand = (t: number) => land.some(([a, b]) => t > a && t < b);
    let open = false;
    samples.slice(1).forEach((q, i) => {
      const p = samples[i];
      if (p[1] < top || q[1] < top) near.push([p, q, [q[0], top], [p[0], top]]);
      if (p[1] === 0 && q[1] === 0) {
        const z = zones[zones.length - 1];
        if (z && p[0] - z.to < 0.01) z.to = q[0]; else zones.push({ from: p[0], to: q[0] });
      }
      const drawn = !(p[1] === 0 && q[1] === 0) && !(p[1] >= top && q[1] >= top) && inLand((p[0] + q[0]) / 2);
      if (drawn) { if (open) lines[lines.length - 1].push(q); else lines.push([p, q]); }
      open = drawn;
    });

    // The worst place of each zone.
    const seen: { t: number; lack: number; beyond: boolean }[] = [];
    const unsaid: number[] = [];
    const walls: [Pt, Pt][] = [];
    if (on) for (const w of blocks.flatMap(wallsOf)) {
      if (w.kind && !on.includes(w.kind)) continue;
      const before = of.filter((a) => wallGap(w, parcel, a.side) !== null);
      if (!before.length) continue;
      const met = w.rings.flatMap((r) => r.flatMap((p, i): Pt[] => {
        const q = r[(i + 1) % r.length];
        const [a, b] = [p, q].map((c) => (c[0] - cut.a[0]) * look[0] + (c[1] - cut.a[1]) * look[1]);
        if (a > 0 === b > 0) return [];
        const k = a / (a - b);
        const [x, y, z] = [0, 1, 2].map((c) => p[c] + k * (q[c] - p[c]));
        return [[(x - cut.a[0]) * u[0] + (y - cut.a[1]) * u[1], z - low]];
      })).sort((p, q) => p[1] - q[1] || p[0] - q[0]);
      for (let i = 0; i + 1 < met.length; i += 2) {
        const [p, q] = [met[i], met[i + 1]];
        const steps = Math.max(1, Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / STEP));
        const point = (j: number): Pt => [p[0] + ((q[0] - p[0]) * j) / steps, p[1] + ((q[1] - p[1]) * j) / steps];
        for (let j = 0; j < steps; j++) {
          const [a, b] = [point(j), point(j + 1)];
          const t = (a[0] + b[0]) / 2;
          if (t < range[0] || t > range[1]) continue;
          const d = Math.min(...[a[0], t, b[0]].flatMap((x) => before.map((k) => signed(at(x), parcel, k.side))));
          if (need(0) - d <= CLOSE) continue;
          if (!w.kind) { unsaid.push(t); continue; }
          const last = walls[walls.length - 1];
          if (last && last[1][0] === a[0] && last[1][1] === a[1]) last[1] = b; else walls.push([a, b]);
          seen.push({ t, lack: need(0) - d, beyond: d < -CLOSE });
        }
      }
    } else for (const r of rings) along(r, (t, h) => {
      if (t < range[0] || t > range[1]) return;
      const d = far(t);
      if (need(h) - d > CLOSE) seen.push({ t, lack: need(h) - d, beyond: d < -CLOSE });
    });
    const off = (z: { from: number; to: number }, t: number) => Math.max(z.from - t, t - z.to, 0);
    const mine = (z: { from: number; to: number }) => <T,>(list: T[], where: (x: T) => number) => list.filter((x) => zones.every((o) => off(z, where(x)) <= off(o, where(x))));
    const labels = zones.flatMap((z) => {
      const of1 = mine(z);
      const bad = of1(seen, (s) => s.t);
      const open1 = of1(unsaid, (t) => t).length > 0;
      const edges = ([[z.to, -1], [z.from, 1]] as [number, -1 | 1][]).filter(([t, way]) => inLand(t - way * 0.02) && t > range[0] + 0.01 && t < range[1] - 0.01);
      const worst = bad.reduce<(typeof seen)[number] | null>((m, s) => (!m || s.lack > m.lack ? s : m), null);
      // Along the limit there is no line to write on: only what is too near is said.
      const t = edges[0]?.[0] ?? worst?.t;
      if (t === undefined) return [];
      return [{ t, way: edges[0]?.[1] ?? 1, who: of[0].who, need: need(0), lack: worst?.lack ?? 0, beyond: bad.some((s) => s.beyond), unsaid: open1 }];
    });
    return { zones, near: on ? [] : near, lines, walls, labels, firm: of[0].who !== TEST };
  });
}
