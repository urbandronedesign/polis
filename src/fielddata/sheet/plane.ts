/** Homographies and small fits, with no library. Pure. */

export type P2 = [number, number];
/** Row by row, the last one is 1. */
export type H = number[];

export const apply = (h: H, [x, y]: P2): P2 => {
  const w = h[6] * x + h[7] * y + h[8];
  return [(h[0] * x + h[1] * y + h[2]) / w, (h[3] * x + h[4] * y + h[5]) / w];
};
export const times = (a: H, b: H): H => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => a[r * 3] * b[c] + a[r * 3 + 1] * b[c + 3] + a[r * 3 + 2] * b[c + 6]));
export function inverse(m: H): H | null {
  const [a, b, c, d, e, f, g, h, i] = m;
  const [A, B, C] = [e * i - f * h, f * g - d * i, d * h - e * g];
  const det = a * A + b * B + c * C;
  if (Math.abs(det) < 1e-14) return null;
  return [A, c * h - b * i, b * f - c * e, B, a * i - c * g, c * d - a * f, C, b * g - a * h, a * e - b * d].map((v) => v / det);
}

/** Gauss with pivot; null when it cannot be solved. */
export function solve(a: number[][], b: number[]): number[] | null {
  const n = b.length;
  const m = a.map((r, i) => [...r, b[i]]);
  for (let i = 0; i < n; i++) {
    let p = i;
    for (let r = i + 1; r < n; r++) if (Math.abs(m[r][i]) > Math.abs(m[p][i])) p = r;
    if (Math.abs(m[p][i]) < 1e-12) return null;
    [m[i], m[p]] = [m[p], m[i]];
    for (let r = 0; r < n; r++) {
      if (r === i) continue;
      const k = m[r][i] / m[i][i];
      if (k) for (let c = i; c <= n; c++) m[r][c] -= k * m[i][c];
    }
  }
  return m.map((r, i) => r[n] / r[i]);
}
/** Least squares. */
export function least(rows: number[][], b: number[]): number[] | null {
  const n = rows[0].length;
  const a = Array.from({ length: n }, () => new Array<number>(n).fill(0));
  const v = new Array<number>(n).fill(0);
  rows.forEach((r, k) => { for (let i = 0; i < n; i++) { v[i] += r[i] * b[k]; for (let j = 0; j < n; j++) a[i][j] += r[i] * r[j]; } });
  return solve(a, v);
}

const level = (ps: P2[]): H => {
  const [mx, my] = [0, 1].map((i) => ps.reduce((s, p) => s + p[i], 0) / ps.length);
  const d = ps.reduce((s, p) => s + Math.hypot(p[0] - mx, p[1] - my), 0) / ps.length || 1;
  const k = Math.SQRT2 / d;
  return [k, 0, -k * mx, 0, k, -k * my, 0, 0, 1];
};
/** The best homography from `from` to `to`, four points or more. */
export function homography(from: P2[], to: P2[]): H | null {
  if (from.length < 4) return null;
  const [t, u] = [level(from), level(to)];
  const [rows, b]: [number[][], number[]] = [[], []];
  from.forEach((p, i) => {
    const [x, y] = apply(t, p);
    const [X, Y] = apply(u, to[i]);
    rows.push([x, y, 1, 0, 0, 0, -x * X, -y * X], [0, 0, 0, x, y, 1, -x * Y, -y * Y]);
    b.push(X, Y);
  });
  const h = least(rows, b);
  const back = inverse(u);
  if (!h || !back || h.some((v) => !Number.isFinite(v))) return null;
  const out = times(times(back, [...h, 1]), t);
  return out[8] ? out.map((v) => v / out[8]) : null;
}

/** Turn, one scale and a shift: a drawing laid on the ground without bending it. Both planes must have y the same way. */
export interface Similar { a: number; b: number; tx: number; ty: number }
export const move = ({ a, b, tx, ty }: Similar, [x, y]: P2): P2 => [a * x - b * y + tx, b * x + a * y + ty];
export function similar(from: P2[], to: P2[]): Similar | null {
  if (from.length < 2) return null;
  const rows = from.flatMap(([x, y]) => [[x, -y, 1, 0], [y, x, 0, 1]]);
  const s = least(rows, to.flat());
  return s && Math.hypot(s[0], s[1]) > 1e-9 ? { a: s[0], b: s[1], tx: s[2], ty: s[3] } : null;
}
export const rms = (d: number[]): number => Math.sqrt(d.reduce((s, v) => s + v * v, 0) / (d.length || 1));
