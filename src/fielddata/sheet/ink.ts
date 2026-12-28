/** Straightens the sheet and lifts the pen strokes from it: the paper, its shadow and the pale printed map stay behind. Pure. */

import { PAGE, type SheetSpec } from './code';
import { apply, type H, type P2 } from './plane';
import { makeFrame } from '../../volume/frame';
import type { LonLat } from '../geo';

export interface Picture { w: number; h: number; px: Uint8ClampedArray }

/** A rectangle of the page (mm), seen from above, `k` pixels a millimetre. */
export function straighten(from: Picture, toPicture: H, r: { x: number; y: number; w: number; h: number }, k: number): Picture {
  const [w, h] = [Math.round(r.w * k), Math.round(r.h * k)];
  const px = new Uint8ClampedArray(w * h * 4);
  for (let y = 0, o = 0; y < h; y++) for (let x = 0; x < w; x++, o += 4) {
    const [u, v] = apply(toPicture, [r.x + (x + 0.5) / k, r.y + (y + 0.5) / k]);
    const [cx, cy] = [u - 0.5, v - 0.5];
    if (cx < 0 || cy < 0 || cx >= from.w - 1 || cy >= from.h - 1) continue; // outside the photo: nothing, not white
    const [i, j] = [Math.floor(cx), Math.floor(cy)];
    const [a, b] = [cx - i, cy - j];
    const p = (j * from.w + i) * 4;
    const q = p + from.w * 4;
    for (let c = 0; c < 3; c++) px[o + c] = (from.px[p + c] * (1 - a) + from.px[p + 4 + c] * a) * (1 - b) + (from.px[q + c] * (1 - a) + from.px[q + 4 + c] * a) * b;
    px[o + 3] = 255;
  }
  return { w, h, px };
}

/** Darker than the palest thing around by this much is ink: the printed map stops at 72 % of white. */
const [PRINT, INK] = [0.6, 0.42];
/** Keeps what is much darker than the paper around it, or clearly coloured. `share`: part of the picture that is ink. */
export function liftInk(p: Picture): Picture & { share: number } {
  const S = 8;
  const [cw, ch] = [Math.ceil(p.w / S), Math.ceil(p.h / S)];
  // The paper near each square: the lightest eighth of it, then dark things narrower than a finger filled in (closing), so that the hard edge of a shadow stays an edge.
  const cell = Array.from({ length: 3 }, () => new Float32Array(cw * ch));
  for (let cy = 0; cy < ch; cy++) for (let cx = 0; cx < cw; cx++) {
    const v: number[][] = [];
    for (let y = cy * S; y < Math.min(p.h, (cy + 1) * S); y += 2) for (let x = cx * S; x < Math.min(p.w, (cx + 1) * S); x += 2) { const o = (y * p.w + x) * 4; if (p.px[o + 3]) v.push([p.px[o], p.px[o + 1], p.px[o + 2]]); }
    v.sort((a, b) => b[0] + b[1] + b[2] - a[0] - a[1] - a[2]);
    const top = v.slice(0, Math.max(1, v.length >> 3));
    for (let c = 0; c < 3; c++) cell[c][cy * cw + cx] = v.length ? top.reduce((s, x) => s + x[c], 0) / top.length : 0;
  }
  const R = 3;
  const sum = cell[0].map((v, i) => v + cell[1][i] + cell[2][i]);
  const paper = cell.map((m) => {
    const pick = (from: Float32Array, light: Float32Array, sign: 1 | -1): [Float32Array, Float32Array] => {
      const [out, lit] = [new Float32Array(cw * ch), new Float32Array(cw * ch)];
      for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) {
        let best = y * cw + x;
        for (let j = Math.max(0, y - R); j <= Math.min(ch - 1, y + R); j++) for (let i = Math.max(0, x - R); i <= Math.min(cw - 1, x + R); i++) if (sign * light[j * cw + i] > sign * light[best]) best = j * cw + i;
        out[y * cw + x] = from[best]; lit[y * cw + x] = light[best];
      }
      return [out, lit];
    };
    const wide = pick(...pick(m, sum, 1), -1)[0];
    // Smooth: a shadow has soft edges, squares do not.
    const soft = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++) for (let x = 0; x < cw; x++) { let [s, n] = [0, 0]; for (let j = Math.max(0, y - 1); j <= Math.min(ch - 1, y + 1); j++) for (let i = Math.max(0, x - 1); i <= Math.min(cw - 1, x + 1); i++) { s += wide[j * cw + i]; n++; } soft[y * cw + x] = s / n; }
    return soft;
  });
  const at = (m: Float32Array, x: number, y: number) => { const [u, v] = [Math.min(Math.max(x / S - 0.5, 0), cw - 1), Math.min(Math.max(y / S - 0.5, 0), ch - 1)]; const [i, j] = [Math.floor(u), Math.floor(v)]; const [i1, j1] = [Math.min(i + 1, cw - 1), Math.min(j + 1, ch - 1)]; const [a, b] = [u - i, v - j]; return (m[j * cw + i] * (1 - a) + m[j * cw + i1] * a) * (1 - b) + (m[j1 * cw + i] * (1 - a) + m[j1 * cw + i1] * a) * b; };
  const px = new Uint8ClampedArray(p.px.length);
  let count = 0;
  for (let y = 0, o = 0; y < p.h; y++) for (let x = 0; x < p.w; x++, o += 4) {
    if (!p.px[o + 3]) continue;
    const rel = [0, 1, 2].map((c) => Math.min(1, p.px[o + c] / Math.max(12, at(paper[c], x, y))));
    const light = 0.3 * rel[0] + 0.59 * rel[1] + 0.11 * rel[2];
    const [lo, hi] = [Math.min(...rel), Math.max(...rel)];
    const byDark = (PRINT - light) / (PRINT - INK);
    const byColour = (hi - lo - 0.2) / 0.16;
    const a = Math.min(1, Math.max(0, byDark, byColour));
    if (a < 0.12) continue;
    for (let c = 0; c < 3; c++) px[o + c] = rel[c] * 235;
    px[o + 3] = a * 255;
    if (a > 0.5) count++;
  }
  return { w: p.w, h: p.h, px, share: count / (p.w * p.h) };
}

/** Ground under a point of the page: true metres around its centre, north up. */
export function groundOf(s: SheetSpec): (p: P2) => LonLat {
  const f = makeFrame(s.centre[0], s.centre[1]);
  const [w, h] = PAGE[s.format];
  return ([x, y]) => f.toLonLat([((x - w / 2) * s.scale) / 1000, ((h / 2 - y) * s.scale) / 1000]);
}
export const windowCorners = (s: SheetSpec): LonLat[] => { const g = groundOf(s); const { x, y, w, h } = s.map; return [[x, y], [x + w, y], [x + w, y + h], [x, y + h]].map((p) => g(p as P2)); };
