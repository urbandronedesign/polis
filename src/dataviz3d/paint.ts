/** The ground of the model seen from above, with a theme painted on it. Edges stay those of the source: nothing is smoothed. */

import type { Klass } from '../context/classes';
import type { Street } from '../context/data';
import { clipSegment, type Poly } from '../context/geo';
import type { Grid } from '../context/themes/environnement/shared';
import type { Drawing } from '../map-layers/model';
import type { Pt } from '../volume/frame';
import { inside } from '../volume/shape';
import { hatchOf } from './legend';

/** Whiter than the plain model: the palettes were checked on white. */
export const BASE = { ground: '#ffffff', street: '#e6e3dc', water: '#d6e2e8' };
export type Surface =
  | { kind: 'dessin'; drawing: Drawing }
  | { kind: 'grille'; grid: Grid; classes: Klass[]; of(v: number): string };
export interface Under { streets: Street[]; water: Poly[] }

/** Does anything of it fall on the ground shown? The layers cover more than the model. */
export function meets(d: Drawing, half: number): boolean {
  const near = (line: Pt[]) => {
    const [xs, ys] = [line.map((p) => p[0]), line.map((p) => p[1])];
    if (Math.min(...xs) > half || Math.max(...xs) < -half || Math.min(...ys) > half || Math.max(...ys) < -half) return false;
    return line.some((p) => Math.abs(p[0]) <= half && Math.abs(p[1]) <= half)
      || line.slice(1).some((p, i) => clipSegment(line[i], p, { x0: -half, y0: -half, x1: half, y1: half }));
  };
  return d.fills.some((f) => !f.over && f.polys.some((p) => near([...p.ring, p.ring[0]]) || (inside([0, 0], p.ring) && !p.holes.some((h) => inside([0, 0], h)))))
    || d.strokes.some((s) => s.opacity > 0 && s.lines.some(near)) || d.dots.some((x) => near([x.at]));
}

export function paintGround(half: number, size: number, under: Under, surface: Surface | null, veil: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const c = canvas.getContext('2d')!;
  const k = size / (2 * half);
  // In metres from here on, north up.
  c.setTransform(k, 0, 0, -k, size / 2, size / 2);
  const ring = (r: Pt[], close = true) => { r.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x, y)); if (close) c.closePath(); };
  const area = (p: Poly) => { c.beginPath(); for (const r of [p.ring, ...p.holes]) ring(r); c.fill('evenodd'); };
  const hatching = new Map<string, CanvasPattern>();
  /** Strokes 4 m apart on the site, wider on the district, so that they are seen from where one stands. */
  const pattern = ({ kind, color }: NonNullable<Klass['hatch']>): CanvasPattern => {
    const id = kind + color;
    const known = hatching.get(id);
    if (known) return known;
    const s = 32;
    const t = document.createElement('canvas');
    t.width = t.height = s;
    const g = t.getContext('2d')!;
    g.strokeStyle = g.fillStyle = color;
    g.lineWidth = s / 6;
    g.beginPath();
    if (kind === 'diagonal' || kind === 'cross') for (const d of [-s, 0, s]) { g.moveTo(d - 4, s + 4); g.lineTo(d + s + 4, -4); }
    if (kind === 'cross') for (const d of [-s, 0, s]) { g.moveTo(d - 4, -4); g.lineTo(d + s + 4, s + 4); }
    if (kind === 'horizontal') { g.moveTo(0, s / 2); g.lineTo(s, s / 2); }
    if (kind === 'dots') { g.arc(s / 2, s / 2, s / 5, 0, 7); g.fill(); } else g.stroke();
    const p = c.createPattern(t, 'repeat')!;
    p.setTransform(new DOMMatrix().scale((half / 50) / s, (-half / 50) / s));
    hatching.set(id, p);
    return p;
  };
  const fill = (look: Pick<Klass, 'hatch' | 'unknown'> & { fill: string | null }, polys: Poly[], alpha = veil) => {
    if (look.fill && look.fill !== 'none') { c.globalAlpha = look.unknown ? 1 : alpha; c.fillStyle = look.fill; polys.forEach(area); }
    c.globalAlpha = 1;
    const h = hatchOf(look);
    if (h) { c.fillStyle = pattern(h); polys.forEach(area); }
  };

  c.fillStyle = BASE.ground;
  c.fillRect(-half, -half, 2 * half, 2 * half);
  c.fillStyle = BASE.water;
  under.water.forEach(area);
  c.strokeStyle = BASE.street;
  c.lineCap = c.lineJoin = 'round';
  // A street of unknown width is left out rather than given one.
  for (const s of under.streets) if (s.width) { c.lineWidth = s.width; c.beginPath(); ring(s.line, false); c.stroke(); }

  if (surface?.kind === 'grille') {
    const { grid: g, classes, of } = surface;
    const by = new Map(classes.map((x) => [x.id, [] as Poly[]]));
    g.z.forEach((v, i) => {
      const [x, y, h] = [g.x0 + (i % g.w) * g.cell, g.y0 - Math.floor(i / g.w) * g.cell, g.cell / 2 + 0.02];
      by.get(of(v))?.push({ ring: [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h]], holes: [] });
    });
    for (const x of classes) fill(x, by.get(x.id)!);
  }
  if (surface?.kind === 'dessin') {
    const { fills, strokes, edges } = surface.drawing;
    for (const f of fills) if (!f.over) fill({ fill: f.color, hatch: f.hatch, unknown: f.dashed }, f.polys, veil * (f.opacity ?? 1));
    // Squares side by side stay apart, even in one class: each is a value.
    if (edges) { c.strokeStyle = '#ffffff'; c.lineWidth = half / 250; for (const f of fills) for (const p of f.polys) { c.beginPath(); ring(p.ring); c.stroke(); } }
    // Widths are in pixels of the main map; here a line keeps about that look from where one stands.
    const px = half > 300 ? half / 220 : half / 330;
    for (const s of strokes) {
      if (!s.opacity || !s.width) continue;
      c.globalAlpha = s.opacity;
      c.strokeStyle = s.color;
      c.lineWidth = s.width * px;
      c.lineCap = s.dash ? 'butt' : 'round';
      c.setLineDash((s.dash ?? []).map((d) => d * s.width * px));
      for (const l of s.lines) { c.beginPath(); ring(l, false); c.stroke(); }
    }
    c.setLineDash([]);
    c.globalAlpha = 1;
    // Places known by a point: a disc seen from afar, not their size.
    for (const d of surface.drawing.dots) {
      c.beginPath();
      c.arc(d.at[0], d.at[1], Math.max(3, d.r) * px * 1.4, 0, 7);
      c.fillStyle = d.color;
      c.fill();
      c.lineWidth = px * 1.4;
      c.strokeStyle = d.ring;
      c.stroke();
    }
  }
  return canvas;
}
