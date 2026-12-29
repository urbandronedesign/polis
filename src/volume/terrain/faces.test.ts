/** Walls between platforms, in 3D and in section: upright, closed, on the parcel only (design/platforms-plan.md, step D3). */
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Pt } from '../frame';
import { oneBlock } from '../model';
import { sliceSite } from '../section';
import type { Ground } from '../site3d';
import { finishedAt, grade, gradeAll, onLand, plotOf, readGrid, type Finished, type Platform, type Plot } from './grade';
import { along } from './faces';
import { createEarth, drape } from './mesh';

const RULES = { margin: 2, fill: 2, cut: 2 };
const ground = (z: (x: number, y: number) => number): Ground => ({
  n: 161, half: 200, source: 'test', z: Float32Array.from({ length: 161 * 161 }, (_, i) => z(-200 + (i % 161) * 2.5, 200 - Math.floor(i / 161) * 2.5)),
});
const box = (x: number, y: number, w: number, h: number): Pt[] => [[x, y], [x + w, y], [x + w, y + h], [x, y + h]];
const turned = (r: Pt[], deg: number): Pt[] => { const a = (deg * Math.PI) / 180; return r.map(([x, y]) => [x * Math.cos(a) - y * Math.sin(a), x * Math.sin(a) + y * Math.cos(a)]); };
const flat = ground(() => 100);
const at = (level: number, ...rings: Pt[][]): Platform => ({ level, rings });
const random = (seed: number) => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const paint = new THREE.MeshBasicMaterial();

type V = [number, number, number];
/** Triangles as they are drawn, in metres: x east, y north, z altitude. */
function drawn(m: THREE.Mesh): V[][] {
  const { position: p } = m.geometry.attributes;
  const { index, drawRange } = m.geometry;
  const n = Math.min(index?.count ?? p.count, drawRange.count);
  const out: V[][] = [];
  for (let i = 0; i < n; i += 3) out.push([0, 1, 2].map((k) => { const j = index ? index.getX(i + k) : i + k; return [p.getX(j), -p.getZ(j), p.getY(j)]; }));
  return out;
}
const plan = ([a, b, c]: V[]) => ((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / 2;
const full = ([a, b, c]: V[]) => { const [u, v] = [b.map((x, i) => x - a[i]), c.map((x, i) => x - a[i])]; return Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]) / 2; };
function draw(g: Finished, plot: Plot = g.plot) {
  const earth = createEarth(plot, 0, paint, paint);
  earth.fill(g);
  const [land, walls] = earth.group.children as THREE.Mesh[];
  return { earth, land, walls, tint: land.children[0] as THREE.Mesh, ground: drawn(land), faces: drawn(walls) };
}
const total = (l: V[][], of: (t: V[]) => number) => l.reduce((s, t) => s + of(t), 0);
/** Steepest triangle on the parcel, by its own three points. */
const steepest = (l: V[][]) => l.reduce((m, t) => { const s = plan(t); return s < 1e-4 ? m : Math.max(m, Math.sqrt(Math.max(0, (full(t) / s) ** 2 - 1))); }, 0);

describe('a wall between two platforms', () => {
  it('is upright, of the right area, however it is turned', () => {
    for (const deg of [0, 17, 45, 73]) {
      const g = gradeAll(plotOf(flat, [box(-60, -45, 120, 90)])!, [at(100, turned(box(-12, -10, 12, 20), deg)), at(102, turned(box(0, -10, 12, 20), deg))], RULES)!;
      const { ground: l, faces } = draw(g);
      // The banks are at 2 for 1. The last cell of a wall also takes up what is left of it.
      expect(steepest(l)).toBeLessThan(1.5);
      for (const t of faces) expect(Math.abs(plan(t))).toBeLessThan(1e-3);
      // 20 m by 2 m between the volumes, and what goes on beyond, down to nothing.
      expect(Math.abs(total(faces, full) - (40 + 2 * (4 + 1.98)))).toBeLessThan(1.5);
    }
  });
  it('is closed: no gap between the ground and the wall', () => {
    const next = random(11);
    let [open, seen] = [0, 0];
    for (let k = 0; k < 25; k++) {
      const slope = ground((x) => 100 + 0.04 * (k % 5) * x);
      const p = plotOf(slope, [turned(box(-26, -19, 52, 38), k % 3 ? 0 : 13)])!;
      const g = gradeAll(p, Array.from({ length: 2 + (k % 3) }, () => at(97 + next() * 6, turned(box(-22 + next() * 28, -16 + next() * 18, 5 + next() * 10, 5 + next() * 9), next() * 90))), RULES);
      if (!g) continue;
      const { ground: l, faces } = draw(g);
      const { x0, y1, step } = p;
      // Each side of a triangle must be met by another, or by a wall that starts at the same two points. The outer sides are left out.
      const name = (v: V) => v.map((x) => Math.round(x * 200)).join();
      const sides = new Map<string, number>();
      for (const t of [...l, ...faces]) t.forEach((v, i) => { const [a, b] = [name(v), name(t[(i + 1) % 3])]; if (a !== b) { const key = a < b ? `${a}/${b}` : `${b}/${a}`; sides.set(key, (sides.get(key) ?? 0) + 1); } });
      for (const cell of g.splits.keys()) {
        // Cells wholly inside, away from the limit: there the pieces are cut by the limit too, and meet in other points.
        const [c, r] = [cell % p.nx, Math.floor(cell / p.nx)];
        if ([-1, 0, 1].some((i) => [-1, 0, 1].some((j) => p.share[cell + i * p.nx + j] < 1))) continue;
        const near = (v: V) => v[0] > x0 + c * step - 0.01 && v[0] < x0 + (c + 1) * step + 0.01 && v[1] < y1 - r * step + 0.01 && v[1] > y1 - (r + 1) * step - 0.01;
        for (const t of l) if (t.every(near)) t.forEach((v, i) => {
          const [a, b] = [name(v), name(t[(i + 1) % 3])];
          if (a === b) return;
          seen++;
          if (sides.get(a < b ? `${a}/${b}` : `${b}/${a}`)! < 2) open++;
        });
      }
    }
    expect(seen).toBeGreaterThan(5000);
    expect(open).toBe(0);
  });
  it('leaves no steep slope behind, whatever the layout, and covers the parcel once', () => {
    const next = random(5);
    let [worst, steep, cells] = [0, 0, 0];
    for (let k = 0; k < 40; k++) {
      const land = turned([[-26, -19], [22, -21], [26, 15], [-3, 19], [-24, 12]], k * 7);
      const p = plotOf(ground((x) => 100 + 0.05 * (k % 4) * x), [land])!;
      const g = gradeAll(p, Array.from({ length: 2 + (k % 3) }, () => at(97 + next() * 6, turned(box(-22 + next() * 26, -16 + next() * 16, 5 + next() * 10, 5 + next() * 9), next() * 90))), RULES);
      if (!g) continue;
      const { land: m, tint, faces } = draw(g);
      const own = drawn(tint);
      for (const t of own) if (plan(t) < -1e-3) throw new Error('turned over');
      const size = Math.abs(land.reduce((s, q, i) => { const r = land[(i + 1) % land.length]; return s + q[0] * r[1] - q[1] * r[0]; }, 0)) / 2;
      expect(Math.abs(total(own, plan) - size)).toBeLessThan(0.05);
      const { c0, c1, r0, r1 } = p.hole;
      expect(Math.abs(total(drawn(m), plan) - (c1 - c0) * (r1 - r0) * 6.25)).toBeLessThan(0.1);
      // Where three platforms meet within half a metre, a cell can keep a slope; with two, only the end of a wall, and a low one.
      const odd = new Set<number>();
      for (const t of own) if (plan(t) > 2e-3 && steepest([t]) > 1) odd.add(Math.floor(((t[0][0] + t[1][0] + t[2][0]) / 3 - p.x0) / p.step) + Math.floor((p.y1 - (t[0][1] + t[1][1] + t[2][1]) / 3) / p.step) * p.nx);
      if (g.platforms.length < 3) worst = Math.max(worst, steepest(own.filter((t) => plan(t) > 2e-3)));
      steep += odd.size;
      cells += g.splits.size;
      for (const t of faces) for (const v of t) if (!onLand(p, [v[0], v[1]])) expect(Math.min(...land.map((q, i) => { const r = land[(i + 1) % land.length]; const [dx, dy] = [r[0] - q[0], r[1] - q[1]]; return Math.abs((v[0] - q[0]) * dy - (v[1] - q[1]) * dx) / Math.hypot(dx, dy); }))).toBeLessThan(5e-3);
    }
    expect(worst).toBeLessThan(1.5);
    expect(steep / cells).toBeLessThan(0.02);
  });
  it('gives each side its own light', () => {
    const g = gradeAll(plotOf(flat, [box(-60, -45, 120, 90)])!, [at(100, box(-12, -10, 12.2, 20)), at(102, box(0.2, -10, 12, 20))], RULES)!;
    const { land } = draw(g);
    const [p, n] = [land.geometry.attributes.position, land.geometry.attributes.normal];
    // The spare points at the end are drawn by nothing.
    for (let i = 0; i < land.geometry.drawRange.count - land.geometry.index!.count + p.count; i++) if (Math.abs(p.getX(i)) < 3 && Math.abs(p.getZ(i)) < 8) expect(n.getY(i)).toBeCloseTo(1, 5);
  });
  it('goes away with the platforms, and comes back', () => {
    const p = plotOf(flat, [box(-30, -20, 60, 40)])!;
    const [l, r] = [box(-13, -6, 12, 12), box(1, -6, 12, 12)];
    const [one, two, far] = [grade(p, [l, r], 101, RULES)!, gradeAll(p, [at(100, l), at(103, r)], RULES)!, gradeAll(p, [at(100, l), at(101, r)], RULES)!];
    const { earth, land, walls } = draw(one);
    const before = drawn(land);
    earth.fill(two);
    const cut = [drawn(land), drawn(walls)];
    expect(cut[1].length).toBeGreaterThan(drawn(draw(one).walls).length);
    earth.fill(far);
    earth.fill(two);
    expect([drawn(land), drawn(walls)]).toEqual(cut);
    earth.fill(one);
    expect(drawn(land).filter((t) => plan(t) > 0)).toEqual(before);
    earth.fill(null);
    expect(drawn(land).every((t) => t.every((v) => v[2] === 100))).toBe(true);
  });
});

describe('where it meets the limit, and in section', () => {
  const p = plotOf(flat, [turned(box(-20, -10.7, 40, 21), 12)])!;
  const g = gradeAll(p, [at(101, turned(box(-13, -10, 12, 19), 12)), at(104, turned(box(1, -10, 12, 19), 12))], RULES)!;
  it('the wall along the limit keeps the height of its own side', () => {
    const { faces } = draw(g);
    // Along the south limit: 1 m on one side, 4 on the other, and nothing in between but the wall itself.
    const south = faces.filter((t) => t.every((v) => Math.abs(turned([[v[0], v[1]]], -12)[0][1] + 10.7) < 0.003 && Math.abs(turned([[v[0], v[1]]], -12)[0][0]) < 0.9));
    expect(south.length).toBeGreaterThan(3);
    for (const v of south.flat()) expect(Math.min(...[100, 101, 104].map((z) => Math.abs(v[2] - z)))).toBeLessThan(0.02);
    const line = drape(p, g, 0, new THREE.LineBasicMaterial()).geometry.attributes.position;
    for (let i = 0; i < line.count; i++) { const [x, y] = turned([[line.getX(i), -line.getZ(i)]], -12)[0]; if (Math.abs(y + 10.7) < 0.01 && Math.abs(x) < 0.9) expect(Math.min(...[101, 104].map((z) => Math.abs(line.getY(i) - 0.08 - z)))).toBeLessThan(0.02); }
  });
  it('is whole when the limit runs a hair away from a line of the grid, or through the corners of its cells', () => {
    const length = (g: Finished) => g.plot.limit.reduce((s, [a, b]) => s + (along(g, a, b) ?? [{ a, b }]).reduce((t, q) => t + Math.hypot(q.a[0] - q.b[0], q.a[1] - q.b[1]), 0), 0);
    const round = (l: Pt[]) => l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + Math.hypot(a[0] - b[0], a[1] - b[1]); }, 0);
    for (const [u, v] of [[15, 15], [15, 15.0001], [15.0001, 15], [15.001, 14.999], [14.9999, 15.0002]]) {
      const land: Pt[] = [[-20, -15], [20, -15], [20, u], [-20, v]];
      const h = gradeAll(plotOf(flat, [land])!, [at(101, box(-10, 14.8, 20, 3)), at(103, box(-10, 6.25, 20, 8.1))], RULES)!;
      expect(Math.abs(length(h) - round(land))).toBeLessThan(0.01);
    }
    const land: Pt[] = [[-20, 0], [0, -20], [20, 0], [0, 20]];
    const h = gradeAll(plotOf(flat, [land])!, [at(100, box(-12, -6, 11, 12)), at(103, box(1, -6, 11, 12))], RULES)!;
    expect(Math.abs(length(h) - round(land))).toBeLessThan(0.01);
  });
  it('is upright in section, and read right on both sides', () => {
    const [a, b] = turned([[-10, 1], [10, 1]], 12);
    const { earth } = sliceSite({ a, b } as Parameters<typeof sliceSite>[0], [0, 20], [], { blocks: oneBlock(box(0, 0, 1, 1), 1, 3), baseZ: 100 } as unknown as Parameters<typeof sliceSite>[3], flat, g);
    const step = earth.slice(1).map((q, i) => [q[0] - earth[i][0], q[1] - earth[i][1]]).filter((d) => Math.abs(d[1]) > 0.02);
    expect(step).toHaveLength(1);
    expect(step[0][0]).toBeLessThan(0.02);
    expect(step[0][1]).toBeCloseTo(3, 2);
    for (const [x, z] of [[-0.03, 101], [0.03, 104], [-0.4, 101], [0.4, 104]]) expect(finishedAt(g, turned([[x, 3.3]], 12)[0])).toBeCloseTo(z, 2);
    expect(finishedAt(g, turned([[0, -11]], 12)[0])).toBe(100);
    expect(readGrid(p, p.n, [0, 0])).toBe(100);
  });
  it('is drawn quickly enough to follow a hand', () => {
    const wide = plotOf(flat, [box(-58, -58, 116, 116)])!;
    const four = [0, 1, 2, 3].map((k) => at(98 + 2 * k, turned(box(-30 + k * 15, -20, 12, 40), 5)));
    const [one, all] = [grade(wide, four[0].rings, 98, RULES)!, gradeAll(wide, four, RULES)!];
    const earth = createEarth(wide, 0, paint, paint);
    const best = (run: () => void) => { let t = Infinity; for (let i = 0; i < 12; i++) { const s = performance.now(); run(); t = Math.min(t, performance.now() - s); } return t; };
    const [a, b] = [best(() => earth.fill(one)), best(() => earth.fill({ ...all, splits: new Map([...all.splits].map(([c, s]) => [c, { ...s }])) }))];
    console.log(`drawn: one ${a.toFixed(1)} ms, four ${b.toFixed(1)} ms, ${all.splits.size} cells`);
    expect(b).toBeLessThan(60);
  });
});
