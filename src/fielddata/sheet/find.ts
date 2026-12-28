/**
 * Finds the printed sheet in a photo or a scan: its corner marks, then its code, which proves the reading. No mark, or a
 * code that does not check: null, and the sheet is placed by hand. Runs in the worker. Pure.
 */

import { BYTES, decode, encode, FORMATS, type SheetSpec } from './code';
import { markRects, mask, railRects, SIGNS, STRIP, stripRects, type Rect } from './marks';
import { apply, homography, inverse, least, rms, type H, type P2 } from './plane';

export interface Grey { w: number; h: number; px: Uint8Array | Uint8ClampedArray }
export interface Found {
  spec: SheetSpec;
  /** Page millimetres to picture pixels. */
  toPicture: H;
  /** Corner marks seen, 1 to 4. */
  marks: number;
  /** Largest likely error inside the map window, in millimetres of paper. */
  errorMm: number;
}

export function toGrey(rgba: Uint8Array | Uint8ClampedArray, w: number, h: number): Grey {
  const px = new Uint8Array(w * h);
  for (let i = 0, k = 0; i < px.length; i++, k += 4) px[i] = (rgba[k] * 77 + rgba[k + 1] * 150 + rgba[k + 2] * 29) >> 8;
  return { w, h, px };
}
/** Smaller by averaging, so that thin squares do not flicker. */
export function shrink(g: Grey, most: number): Grey {
  const k = Math.max(g.w, g.h) / most;
  if (k <= 1.05) return g;
  const [w, h] = [Math.round(g.w / k), Math.round(g.h / k)];
  const px = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const [y0, y1] = [Math.floor(y * k), Math.max(Math.floor(y * k) + 1, Math.min(g.h, Math.floor((y + 1) * k)))];
    for (let x = 0; x < w; x++) {
      const [x0, x1] = [Math.floor(x * k), Math.max(Math.floor(x * k) + 1, Math.min(g.w, Math.floor((x + 1) * k)))];
      let s = 0;
      for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) s += g.px[Math.min(j, g.h - 1) * g.w + Math.min(i, g.w - 1)];
      px[y * w + x] = s / ((y1 - y0) * (x1 - x0));
    }
  }
  return { w, h, px };
}

const sample = (g: Grey, [x, y]: P2): number => {
  const [cx, cy] = [Math.min(Math.max(x - 0.5, 0), g.w - 1.001), Math.min(Math.max(y - 0.5, 0), g.h - 1.001)];
  const [i, j] = [Math.floor(cx), Math.floor(cy)];
  const [u, v] = [cx - i, cy - j];
  const o = j * g.w + i;
  return (g.px[o] * (1 - u) + g.px[o + 1] * u) * (1 - v) + (g.px[o + g.w] * (1 - u) + g.px[o + g.w + 1] * u) * v;
};
const within = (g: Grey, [x, y]: P2, m = 0) => x >= m && y >= m && x <= g.w - m && y <= g.h - m;

/** Dark where it is darker than what surrounds it: a shadow across the sheet does not count. */
function dark(g: Grey, half: number, less: number): Uint8Array {
  const { w, h, px } = g;
  const sum = new Float64Array((w + 1) * (h + 1));
  for (let y = 0; y < h; y++) { let row = 0; for (let x = 0; x < w; x++) { row += px[y * w + x]; sum[(y + 1) * (w + 1) + x + 1] = sum[y * (w + 1) + x + 1] + row; } }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const [y0, y1] = [Math.max(0, y - half), Math.min(h, y + half + 1)];
    for (let x = 0; x < w; x++) {
      const [x0, x1] = [Math.max(0, x - half), Math.min(w, x + half + 1)];
      const mean = (sum[y1 * (w + 1) + x1] - sum[y0 * (w + 1) + x1] - sum[y1 * (w + 1) + x0] + sum[y0 * (w + 1) + x0]) / ((y1 - y0) * (x1 - x0));
      if (px[y * w + x] < mean * (1 - less) - 2) out[y * w + x] = 1;
    }
  }
  return out;
}

const cross = (o: P2, a: P2, b: P2) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
function hull(ps: P2[]): P2[] {
  const s = ps.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: P2[]) => { const out: P2[] = []; for (const p of list) { while (out.length > 1 && cross(out[out.length - 2], out[out.length - 1], p) <= 0) out.pop(); out.push(p); } out.pop(); return out; };
  return [...half(s), ...half([...s].reverse())];
}
const area = (r: P2[]) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
/** The four corners of a hull that is nearly a quadrilateral. */
function four(h: P2[]): P2[] | null {
  if (h.length < 4) return null;
  // Farthest pair, then the farthest point on each side of it.
  let [far, i0, i1] = [0, 0, 0];
  for (let i = 0; i < h.length; i++) for (let j = i + 1; j < h.length; j++) { const d = Math.hypot(h[i][0] - h[j][0], h[i][1] - h[j][1]); if (d > far) [far, i0, i1] = [d, i, j]; }
  const side = (sign: number) => h.reduce<[number, P2 | null]>((b, p) => { const d = sign * cross(h[i0], h[i1], p); return d > b[0] ? [d, p] : b; }, [0, null])[1];
  const [a, b] = [side(1), side(-1)];
  if (!a || !b) return null;
  const q: P2[] = [h[i0], a, h[i1], b];
  return area(q) > 0.82 * area(h) ? q : null;
}

/** Each side moved to where light turns to dark, then crossed again: a tenth of a pixel instead of one. */
function sharpen(g: Grey, q: P2[]): P2[] {
  const mid: P2 = [q.reduce((s, p) => s + p[0], 0) / 4, q.reduce((s, p) => s + p[1], 0) / 4];
  const lines = q.map((a, i): [P2, P2] | null => {
    const b = q[(i + 1) % 4];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const [ux, uy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
    let [nx, ny] = [-uy, ux];
    if ((mid[0] - a[0]) * nx + (mid[1] - a[1]) * ny > 0) [nx, ny] = [-nx, -ny];
    const reach = Math.max(2, Math.min(6, len / 10));
    const pts: P2[] = [];
    for (let t = 0.12; t <= 0.881; t += 0.04) {
      const p: P2 = [a[0] + ux * len * t, a[1] + uy * len * t];
      const v: number[] = [];
      for (let s = -reach; s <= reach; s += 0.5) v.push(sample(g, [p[0] + nx * s, p[1] + ny * s]));
      const [lo, hi] = [Math.min(...v), Math.max(...v)];
      if (hi - lo < 20) continue;
      const half = (lo + hi) / 2;
      // From the inside (dark) to the outside, the crossing nearest to the side.
      let best = Infinity;
      for (let k = 1; k < v.length; k++) if (v[k - 1] <= half && v[k] > half) { const s = -reach + 0.5 * (k - 1 + (half - v[k - 1]) / (v[k] - v[k - 1])); if (Math.abs(s) < Math.abs(best)) best = s; }
      if (Number.isFinite(best)) pts.push([p[0] + nx * best, p[1] + ny * best]);
    }
    if (pts.length < 6) return null;
    const fit = (list: P2[]): [P2, P2] => {
      const [mx, my] = [0, 1].map((k) => list.reduce((s, p) => s + p[k], 0) / list.length);
      const [sxx, sxy, syy] = list.reduce((s, p) => [s[0] + (p[0] - mx) ** 2, s[1] + (p[0] - mx) * (p[1] - my), s[2] + (p[1] - my) ** 2], [0, 0, 0]);
      const t = Math.atan2(2 * sxy, sxx - syy) / 2;
      return [[mx, my], [Math.cos(t), Math.sin(t)]];
    };
    const off = ([o, d]: [P2, P2], p: P2) => Math.abs((p[0] - o[0]) * d[1] - (p[1] - o[1]) * d[0]);
    const first = fit(pts);
    return fit([...pts].sort((x, y) => off(first, x) - off(first, y)).slice(0, Math.ceil(pts.length * 0.75)));
  });
  return q.map((p, i) => {
    const [a, b] = [lines[(i + 3) % 4], lines[i]];
    if (!a || !b) return p;
    const det = a[1][0] * b[1][1] - a[1][1] * b[1][0];
    if (Math.abs(det) < 0.1) return p;
    const t = ((b[0][0] - a[0][0]) * b[1][1] - (b[0][1] - a[0][1]) * b[1][0]) / det;
    const out: P2 = [a[0][0] + a[1][0] * t, a[0][1] + a[1][1] * t];
    return Math.hypot(out[0] - p[0], out[1] - p[1]) < 8 ? out : p;
  });
}

interface Seen { which: number; corners: P2[]; wrong: number }

/** Is it one of the four marks, and which way up? Corners come back in the order of the page: top left, then clockwise. */
function whichMark(g: Grey, q: P2[]): Seen | null {
  const ring = q.reduce((s, p, i) => { const n = q[(i + 1) % 4]; return s + p[0] * n[1] - n[0] * p[1]; }, 0) > 0 ? q : [...q].reverse();
  const h = homography([[0, 0], [6, 0], [6, 6], [0, 6]], ring);
  if (!h) return null;
  const v: number[] = [];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 6; c++) { let s = 0; for (const [a, b] of [[0.35, 0.35], [0.65, 0.35], [0.5, 0.5], [0.35, 0.65], [0.65, 0.65]]) s += sample(g, apply(h, [c + a, r + b])); v.push(s / 5); }
  const [edge, inner]: [number[], number[]] = [[], []];
  v.forEach((x, i) => (i % 6 === 0 || i % 6 === 5 || i < 6 || i >= 30 ? edge : inner).push(x));
  // The white inside tells what white is here; the frame tells what black is.
  const white = Math.max(...inner);
  const black = edge.reduce((s, x) => s + x, 0) / edge.length;
  if (white - black < 25) return null;
  const cut = (white + black) / 2;
  if (edge.filter((x) => x > cut).length > 2) return null;
  const bits = inner.map((x) => (x < cut ? 1 : 0));
  let best: Seen | null = null;
  let turned = bits;
  for (let turn = 0; turn < 4; turn++) {
    for (const [which, s] of SIGNS.entries()) {
      const wrong = s.reduce((k, b, i) => k + (b ^ turned[i]), 0);
      // Seen turned by a quarter: the corner that is top left on the page comes later in the ring.
      if (wrong <= 2 && (!best || wrong < best.wrong)) best = { which, wrong, corners: [0, 1, 2, 3].map((i) => ring[(i + turn) % 4]) };
    }
    // The square read from its next corner: its row r, column c is row c, column 3 - r of the one before.
    turned = turned.map((_, i) => turned[(i % 4) * 4 + 3 - (i >> 2)]);
  }
  return best;
}

function marksIn(g: Grey, on: Uint8Array): Seen[] {
  const { w, h } = g;
  const stack = new Int32Array(w * h);
  const out: Seen[] = [];
  const most = (Math.min(w, h) / 3) ** 2;
  for (let start = 0; start < on.length; start++) {
    if (on[start] !== 1) continue;
    let [top, count] = [0, 0];
    let [x0, x1, y0, y1] = [w, 0, h, 0];
    stack[top++] = start;
    on[start] = 2;
    const rows = new Map<number, [number, number]>();
    while (top) {
      const i = stack[--top];
      const [x, y] = [i % w, (i / w) | 0];
      count++;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      const r = rows.get(y);
      if (!r) rows.set(y, [x, x]); else { if (x < r[0]) r[0] = x; if (x > r[1]) r[1] = x; }
      if (x > 0 && on[i - 1] === 1) { on[i - 1] = 2; stack[top++] = i - 1; }
      if (x < w - 1 && on[i + 1] === 1) { on[i + 1] = 2; stack[top++] = i + 1; }
      if (y > 0 && on[i - w] === 1) { on[i - w] = 2; stack[top++] = i - w; }
      if (y < h - 1 && on[i + w] === 1) { on[i + w] = 2; stack[top++] = i + w; }
    }
    const [bw, bh] = [x1 - x0 + 1, y1 - y0 + 1];
    if (bw < 14 || bh < 14 || bw * bh > most || bw > 4 * bh || bh > 4 * bw || count < 0.25 * bw * bh) continue;
    const q = four(hull([...rows].flatMap(([y, [a, b]]): P2[] => [[a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]])));
    if (!q) continue;
    // Cut by the edge of the photo: its corners are not where they seem.
    if (x0 < 2 || y0 < 2 || x1 > w - 3 || y1 > h - 3) continue;
    const seen = whichMark(g, q);
    if (!seen) continue;
    out.push({ ...seen, corners: sharpen(g, seen.corners) });
  }
  return out;
}

const cellAt = (rect: Rect, c: number, r: number): P2 => [rect.x + c * STRIP.cell, rect.y + r * STRIP.cell];
/** `edge`: how much of its neighbours each square is freed from, for a blurred photo. */
function readStrip(g: Grey, h: H, rect: Rect): SheetSpec | null {
  const seen: number[] = [];
  const at = (c: number, r: number): P2 => apply(h, cellAt(rect, c, r));
  for (let c = 0; c < STRIP.cols; c++) for (let r = 0; r < STRIP.rows; r++) {
    if (!within(g, at(c + 0.5, r + 0.5))) { seen.push(NaN); continue; }
    seen.push((sample(g, at(c + 0.5, r + 0.5)) * 2 + sample(g, at(c + 0.35, r + 0.5)) + sample(g, at(c + 0.65, r + 0.5)) + sample(g, at(c + 0.5, r + 0.35)) + sample(g, at(c + 0.5, r + 0.65))) / 6);
  }
  for (const edge of [0, 0.15, 0.3]) {
    const v = !edge ? seen : seen.map((x, i) => {
      const [c, r] = [i >> 3, i & 7];
      const near = [c > 0 && seen[i - 8], c < STRIP.cols - 1 && seen[i + 8], r > 0 && seen[i - 1], r < 7 && seen[i + 1]].filter((y): y is number => typeof y === 'number' && !Number.isNaN(y));
      return x + edge * near.reduce((s, y) => s + x - y, 0);
    });
    const bytes = new Uint8Array(BYTES);
    for (let c = 0; c < STRIP.cols; c++) {
      // Black and white are judged close by: light changes along the strip.
      const near = v.slice(Math.max(0, c - 4) * 8, (c + 5) * 8).filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
      const cut = near.length ? (near[Math.floor(near.length * 0.15)] + near[Math.floor(near.length * 0.85)]) / 2 : 128;
      for (let r = 0; r < 8; r++) bytes[c] = (bytes[c] << 1) | (Number(v[c * 8 + r] < cut) ^ mask(c, r));
    }
    const spec = decode(bytes);
    if (spec) return spec;
  }
  return null;
}

/** The four corners of the strip moved until its squares are as black and as white as they can be: nothing of the code is needed. */
function snug(g: Grey, h: H, rect: Rect, page: P2[], seen: P2[]): H {
  const want = cornersOf(rect);
  const q = want.map((p) => apply(h, p));
  const cell = Math.hypot(q[1][0] - q[0][0], q[1][1] - q[0][1]) / STRIP.cols;
  const score = (t: H): number => {
    let s = 0;
    for (let c = 0; c < STRIP.cols; c += 4) {
      const v: number[] = [];
      for (let k = c; k < c + 4; k++) for (let r = 0; r < 8; r++) { const p = apply(t, cellAt(rect, k + 0.5, r + 0.5)); if (within(g, p, 1)) v.push(sample(g, p)); }
      const mean = v.reduce((a, x) => a + x, 0) / (v.length || 1);
      s += v.reduce((a, x) => a + Math.abs(x - mean), 0);
    }
    return s;
  };
  let [best, top] = [h, score(h)];
  for (const step of [0.8, 0.4, 0.2]) for (let n = 0; n < 3; n++) for (let i = 0; i < 4; i++) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const moved = q.map((p, k): P2 => (k === i ? [p[0] + dx * step * cell, p[1] + dy * step * cell] : p));
    const t = homography([...page, ...want, ...want], [...seen, ...moved, ...moved]);
    const v = t ? score(t) : 0;
    if (t && v > top) { [best, top] = [t, v]; q[i] = moved[i]; }
  }
  return best;
}

/** A known pattern, `want` -1 for black and 1 for white, looked for close to where it should be. */
function nudge(g: Grey, h: H, pts: [number, number, number][], most: number): [number, number, number] {
  const mean = pts.reduce((a, p) => a + p[2], 0) / pts.length;
  const score = (dx: number, dy: number): number => {
    let [sum, sq, dot] = [0, 0, 0];
    for (const [x, y, want] of pts) { const v = sample(g, apply(h, [x + dx, y + dy])); sum += v; sq += v * v; dot += v * (want - mean); }
    const dev = Math.sqrt(Math.max(pts.length * 4, sq - (sum * sum) / pts.length));
    return dot / dev / Math.sqrt(pts.length * (1 - mean * mean));
  };
  let best: [number, number, number] = [0, 0, score(0, 0)];
  for (const step of [0.6, 0.3, 0.15, 0.07, 0.03]) {
    for (let more = true, n = 0; more && n < 8; n++) {
      more = false;
      for (const [i, j] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1], [1, -1], [-1, 1]]) {
        const [dx, dy] = [best[0] + i * step, best[1] + j * step];
        if (Math.hypot(dx, dy) > most) continue;
        const v = score(dx, dy);
        if (v > best[2] + 1e-4) { best = [dx, dy, v]; more = true; }
      }
    }
  }
  return best;
}
interface Pairs { page: P2[]; seen: P2[] }

/** Once the code is known, the strips themselves are marks: where does each piece really lie? */
function stripPoints(g: Grey, h: H, spec: SheetSpec): Pairs {
  const bytes = encode(spec);
  const [page, seen]: [P2[], P2[]] = [[], []];
  const on = (c: number, r: number) => (c < 0 || r < 0 || c >= STRIP.cols || r >= 8 ? 0 : ((bytes[c] >> (7 - r)) & 1) ^ mask(c, r));
  for (const s of stripRects(spec.format)) for (let c0 = 0; c0 + 8 <= STRIP.cols; c0 += 6) {
    if (![[c0, 0], [c0 + 8, 8], [c0, 8], [c0 + 8, 0]].every(([c, r]) => within(g, apply(h, cellAt(s, c, r)), 2))) continue;
    const pts: [number, number, number][] = [];
    for (let c = c0 - 0.75; c < c0 + 9; c += 0.5) for (let r = -0.75; r < 9; r += 0.5) pts.push([...cellAt(s, c, r), on(Math.floor(c), Math.floor(r)) ? -1 : 1]);
    const best = nudge(g, h, pts, 4);
    if (best[2] < 0.75) continue;
    const p = cellAt(s, c0 + 4, 4);
    page.push(p);
    seen.push(apply(h, [p[0] + best[0], p[1] + best[1]]));
  }
  return { page, seen };
}

/** The rails, dash after dash from what is already sure: each one found makes the next one easier to foresee. */
function railPoints(g: Grey, h0: H, spec: SheetSpec, sure: Pairs): Pairs & { h: H } {
  let h = h0;
  const [page, seen]: [P2[], P2[]] = [[], []];
  let left = railRects(spec.format);
  for (let round = 0; round < 40 && left.length; round++) {
    const known = [...sure.page, ...page];
    const near = left.filter((d) => known.some((p) => Math.abs(p[1] - d.y - 2) < 18));
    if (!near.length) break;
    left = left.filter((d) => !near.includes(d));
    for (const d of near) {
      if (!cornersOf({ x: d.x - 1, y: d.y - 1, w: d.w + 2, h: d.h + 2 }).every((p) => within(g, apply(h, p), 1))) continue;
      const pts: [number, number, number][] = [];
      for (let x = -1.25; x < d.w + 1.5; x += 0.5) for (let y = -1.25; y < d.h + 1.5; y += 0.5) pts.push([d.x + x, d.y + y, x > 0 && x < d.w && y > 0 && y < d.h ? -1 : 1]);
      const best = nudge(g, h, pts, 2.2);
      if (best[2] < 0.8) continue;
      const p: P2 = [d.x + d.w / 2, d.y + d.h / 2];
      page.push(p);
      seen.push(apply(h, [p[0] + best[0], p[1] + best[1]]));
    }
    h = homography([...sure.page, ...page], [...sure.seen, ...seen]) ?? h;
  }
  return { page, seen, h };
}

/** Largest likely error in the window: the fit is redone with its points shaken by what they miss by. */
function errorIn(spec: SheetSpec, page: P2[], seen: P2[], h: H): number {
  const miss = rms(page.map((p, i) => { const q = apply(h, p); return Math.hypot(q[0] - seen[i][0], q[1] - seen[i][1]); }));
  const shake = Math.max(0.35, miss);
  const { x, y, w, h: hh } = spec.map;
  const at: P2[] = [[x, y], [x + w, y], [x + w, y + hh], [x, y + hh], [x + w / 2, y + hh / 2]];
  const back = inverse(h);
  if (!back) return Infinity;
  let seed = 7;
  const random = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  const normal = () => Math.sqrt(-2 * Math.log(random() || 1e-9)) * Math.cos(2 * Math.PI * random());
  const off = at.map(() => 0);
  let rounds = 0;
  for (let k = 0; k < 24; k++) {
    const t = homography(page, seen.map(([a, b]) => [a + normal() * shake * 0.71, b + normal() * shake * 0.71]));
    if (!t) continue;
    rounds++;
    at.forEach((p, i) => { const q = apply(back, apply(t, p)); off[i] += (q[0] - p[0]) ** 2 + (q[1] - p[1]) ** 2; });
  }
  // Twice the usual error, and the paper is never perfectly flat.
  return rounds ? 0.5 + 2 * Math.sqrt(Math.max(...off) / rounds) : Infinity;
}

/** Beyond this, in millimetres of paper, the sheet is not placed by itself. */
export const MOST_ERROR = 15;
/** Beyond this, better take the photo again: said to the person. */
export const FAIR_ERROR = 4;

/** `hard`: the person says it is a sheet, so every size is tried. Otherwise a photo of the street must not wait long. */
export function findSheet(full: Grey, hard = false): Found | null {
  const long = Math.max(full.w, full.h);
  let some = false;
  const tries: [number, number, number, boolean][] = [[1700, 22, 0.12, true], [1100, 12, 0.25, true], [1700, 40, 0.06, hard], [2800, 22, 0.12, hard], [1100, 40, 0.06, hard], [2800, 40, 0.06, hard]];
  let best: Found | null = null;
  for (const [size, part, less, always] of tries) {
    if ((!always && !some) || (size > 1700 && long < 1900)) continue;
    const g = shrink(full, size);
    const k = full.w / g.w;
    const on = dark(g, Math.round(Math.max(g.w, g.h) / part), less);
    const marks = marksIn(g, on);
    const chosen = [0, 1, 2, 3].flatMap((i) => marks.filter((m) => m.which === i).sort((a, b) => a.wrong - b.wrong).slice(0, 1));
    if (!chosen.length) continue;
    some = true;
    const got = settle(g, on, chosen);
    if (got && (!best || got.errorMm < best.errorMm)) best = { ...got, toPicture: got.toPicture.map((v, i) => (i < 6 ? v * k : v)) };
    if (best && best.errorMm < FAIR_ERROR) return best;
  }
  return best;
}

const cornersOf = (r: Rect): P2[] => [[r.x, r.y], [r.x + r.w, r.y], [r.x + r.w, r.y + r.h], [r.x, r.y + r.h]];

/** From one mark alone the far end of the page is only guessed. The dark squares of the strip give its outline: four more points. */
function withStrip(g: Grey, on: Uint8Array, h0: H, page: P2[], seen: P2[], strip: Rect): H | null {
  let h = h0;
  for (const [mx, my] of [[14, 3.6], [5, 3], [2.5, 2.5]]) {
    const back = inverse(h);
    if (!back) return null;
    const box = cornersOf({ x: strip.x - mx, y: strip.y - my, w: strip.w + 2 * mx, h: strip.h + 2 * my }).map((p) => apply(h, p));
    const [x0, x1] = [Math.max(0, Math.floor(Math.min(...box.map((p) => p[0])))), Math.min(g.w - 1, Math.ceil(Math.max(...box.map((p) => p[0]))))];
    const [y0, y1] = [Math.max(0, Math.floor(Math.min(...box.map((p) => p[1])))), Math.min(g.h - 1, Math.ceil(Math.max(...box.map((p) => p[1]))))];
    if (!(x1 - x0 > 30) || (x1 - x0) * (y1 - y0) > g.w * g.h * 0.6) return null;
    const pts: P2[] = [];
    for (let y = y0; y <= y1; y++) {
      let [a, b] = [-1, -1];
      for (let x = x0; x <= x1; x++) {
        // A lone dark pixel is noise.
        if (!on[y * g.w + x] || !on[y * g.w + Math.min(x + 1, g.w - 1)] || !on[Math.min(y + 1, g.h - 1) * g.w + x]) continue;
        const [u, v] = apply(back, [x + 0.5, y + 0.5]);
        if (u < strip.x - mx || u > strip.x + strip.w + mx || v < strip.y - my || v > strip.y + strip.h + my) continue;
        if (a < 0) a = x;
        b = x;
      }
      if (a >= 0) pts.push([a, y], [b + 1, y], [a, y + 1], [b + 1, y + 1]);
    }
    const q = pts.length > 20 ? four(hull(pts)) : null;
    if (!q) return null;
    const flat = q.map((p) => apply(back, p));
    const want = cornersOf(strip);
    // Which corner is which: by the page as understood so far.
    const mid = [0, 1].map((i) => flat.reduce((s, p) => s + p[i], 0) / 4);
    const at = want.map((_, i) => flat.findIndex((p) => p[0] < mid[0] === (i === 0 || i === 3) && p[1] < mid[1] === (i < 2)));
    if (at.some((i) => i < 0)) return null;
    const next = homography([...page, ...want], [...seen, ...at.map((i) => q[i])]);
    if (!next) return null;
    h = next;
  }
  return snug(g, h, strip, page, seen);
}
/** Straight lines that stay parallel: from one small mark, safer far away than a full perspective. */
function flat(page: P2[], seen: P2[]): H | null {
  const rows = page.map(([x, y]) => [x, y, 1]);
  const [u, v] = [0, 1].map((i) => least(rows, seen.map((p) => p[i])));
  return u && v && [...u, ...v, 0, 0, 1];
}

function settle(g: Grey, on: Uint8Array, marks: Seen[]): Found | null {
  // A false mark (a pattern of the table) must not spoil the true ones: all together first, then without each.
  const sets = [marks, ...(marks.length > 2 ? marks.map((_, i) => marks.filter((__, j) => j !== i)) : []), ...(marks.length > 1 ? marks.map((m) => [m]) : [])];
  let best: Found | null = null;
  for (const set of sets) for (const format of FORMATS) {
    const rects = markRects(format);
    const page = set.flatMap(({ which }) => cornersOf(rects[which]));
    const seen = set.flatMap((m) => m.corners);
    const first = homography(page, seen);
    if (!first) continue;
    for (const strip of stripRects(format)) {
      let start: H | null = first;
      let spec = readStrip(g, first, strip);
      for (const from of set.length < 3 ? [first, flat(page, seen)] : [first]) {
        if (spec || !from) break;
        start = set.length < 3 ? withStrip(g, on, from, page, seen, strip) : snug(g, from, strip, page, seen);
        spec = start && readStrip(g, start, strip);
      }
      if (!spec || !start || spec.format !== format) continue;
      let h = start;
      let [all, to] = [page, seen];
      for (let i = 0; i < 3; i++) {
        const more = stripPoints(g, h, spec);
        [all, to] = [[...page, ...more.page], [...seen, ...more.seen]];
        h = homography(all, to) ?? h;
        const rail = railPoints(g, h, spec, { page: all, seen: to });
        h = rail.h;
        [all, to] = [[...all, ...rail.page], [...to, ...rail.seen]];
      }
      const errorMm = errorIn(spec, all, to, h);
      if (errorMm <= MOST_ERROR && (!best || errorMm < best.errorMm)) best = { spec, toPicture: h, marks: set.length, errorMm };
      if (best && best.errorMm < FAIR_ERROR) return best;
    }
  }
  return best;
}
