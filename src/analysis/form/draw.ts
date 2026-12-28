/** The drawings of « La forme du quartier » and « Profils des rues », as SVG: on screen with the colours of the theme, on paper in fixed ones. Pure. */

import { ACCENT, HAIRLINE, INK, MUTED, PALE, PAPER } from '../../context/classes';
import { esc } from '../../context/sheet';
import type { Pt } from '../../volume/frame';
import { cover, doubtful, intensity, partial, type Block, type Figures } from './blocks';
import { sure, type Profile, type Side, type Stretch } from './profiles';

export interface Ink { ink: string; muted: string; line: string; accent: string; ground: string; fill: string; pale: string }
export const SCREEN: Ink = { ink: 'var(--ink)', muted: 'var(--muted)', line: 'var(--hairline-2)', accent: 'var(--accent)', ground: 'var(--surface)', fill: 'var(--surface-2)', pale: 'var(--accent-tint)' };
export const ONPAPER: Ink = { ink: INK, muted: MUTED, line: HAIRLINE, accent: ACCENT, ground: PAPER, fill: PALE, pale: '#e3e8ee' };

const n = (v: number): string => String(+v.toFixed(2));
export const fr = (v: number, d = 0): string => (Number(v.toFixed(d)) + 0).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
export const pct = (v: number): string => `${fr(v * 100)} %`;
const t = (x: number, y: number, size: number, s: string, fill: string, more = ''): string => `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" fill="${fill}" ${more}>${esc(s)}</text>`;
/** Words over a drawing: their own ground first, so that a line never crosses them. */
const over = (x: number, y: number, size: number, s: string, c: Ink, more = ''): string =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" stroke="${c.ground}" stroke-width="${n(size * 0.28)}" stroke-linejoin="round" ${more}>${esc(s)}</text>${t(x, y, size, s, c.ink, more)}`;
const path = (r: Pt[], close = true): string => `M${r.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}${close ? 'Z' : ''}`;

// --- cover against intensity --------------------------------------------------

/** Where a block falls on the chart. */
export interface Spot { id: number; x: number; y: number }
const NICE = [1, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20];

/**
 * After the « Spacematrix » of Berghauser Pont and Haupt: ground covered across, floor area over ground up; every straight line
 * from the corner joins blocks of the same mean height. `w`, `h`: units of the drawing; `k`: size of the words.
 */
export function matrix(blocks: Block[], own: Block | null, after: Figures | null, picked: number | null, w: number, h: number, k: number, c: Ink): { svg: string; spots: Spot[] } {
  const shown = blocks.filter((b) => !b.cut && b.now.cover > 0);
  /** From the smaller to the larger count; the same twice when they agree. */
  const span = (f: Figures): [number, number] => (doubtful(f) ? [f.low / f.area, f.high / f.area] : [intensity(f), intensity(f)]);
  const top = NICE.find((v) => v >= Math.max(1, ...shown.map((b) => span(b.now)[1]), after ? span(after)[1] : 0) * 1.08) ?? 20;
  const [l, r, u, d] = [30 * k, 30 * k, 32 * k, 34 * k];
  const X = (v: number) => l + (w - l - r) * v;
  const Y = (v: number) => h - d - (h - u - d) * (v / top);
  const step = top <= 3 ? 0.5 : top <= 6 ? 1 : top <= 12 ? 2 : 4;
  let s = `<rect x="${n(X(0))}" y="${n(Y(top))}" width="${n(X(1) - X(0))}" height="${n(Y(0) - Y(top))}" fill="none" stroke="${c.line}" stroke-width="${n(k)}"/>`;
  for (let v = 0; v <= top + 1e-6; v += step) s += `<path d="M${n(X(0))} ${n(Y(v))}H${n(X(1))}" stroke="${c.line}" stroke-width="${n(0.5 * k)}"/>${t(X(0) - 5 * k, Y(v) + 4 * k, 11 * k, fr(v, step < 1 ? 1 : 0), c.muted, 'text-anchor="end"')}`;
  for (const v of [0, 0.25, 0.5, 0.75, 1]) s += `${t(X(v), Y(0) + 14 * k, 11 * k, pct(v), c.muted, 'text-anchor="middle"')}`;
  // Same mean height: one line each.
  let last = Infinity;
  let lastX = Infinity;
  for (const f of [1, 2, 3, 4, 5, 6, 7, 8, 10, 12, 15, 20, 30].filter((f) => f * 1 > top * 0.12)) {
    const end = Math.min(1, top / f);
    const at: Pt = [X(end), Y(end * f)];
    s += `<path d="M${n(X(0))} ${n(Y(0))}L${n(at[0])} ${n(at[1])}" stroke="${c.muted}" stroke-width="${n(0.6 * k)}" stroke-dasharray="${n(1.5 * k)} ${n(3 * k)}"/>`;
    if (end === 1 && last - at[1] > 11 * k) { s += t(at[0] + 4 * k, at[1] + 4 * k, 10.5 * k, `${f} niv.`, c.muted); last = at[1]; }
    if (end < 1 && lastX - at[0] > 15 * k) { s += t(at[0], at[1] - 4 * k, 10.5 * k, String(f), c.muted, 'text-anchor="middle"'); lastX = at[0]; }
  }
  s += t(X(0.5), h - 4 * k, 11.5 * k, 'Part du sol couverte par les bâtiments', c.ink, 'text-anchor="middle"') + t(2 * k, 10 * k, 11.5 * k, 'm² de planchers par m² de terrain', c.ink);
  const spots = shown.map((b): Spot => ({ id: b.id, x: X(cover(b.now)), y: Y((span(b.now)[0] + span(b.now)[1]) / 2) }));
  const mark = (b: Block, p: Spot): string => {
    const on = b.id === picked;
    const [lo, hi] = span(b.now).map(Y);
    // No single point when the two counts disagree: a bar between them.
    const body = doubtful(b.now)
      ? `<path d="M${n(p.x - 5 * k)} ${n(lo)}h${n(10 * k)}M${n(p.x - 5 * k)} ${n(hi)}h${n(10 * k)}M${n(p.x)} ${n(lo)}V${n(hi)}" fill="none" stroke="${c.ground}" stroke-width="${n(5 * k)}"/><path d="M${n(p.x - 5 * k)} ${n(lo)}h${n(10 * k)}M${n(p.x - 5 * k)} ${n(hi)}h${n(10 * k)}M${n(p.x)} ${n(lo)}V${n(hi)}" fill="none" stroke="${b.own ? c.accent : c.ink}" stroke-width="${n((b.own ? 3 : 1.6) * k)}"/>`
      : b.own
      ? `<rect x="${n(p.x - 6 * k)}" y="${n(p.y - 6 * k)}" width="${n(12 * k)}" height="${n(12 * k)}" fill="${partial(b) ? c.ground : c.accent}" stroke="${partial(b) ? c.accent : c.ground}" stroke-width="${n(1.5 * k)}"${partial(b) ? ` stroke-dasharray="${n(2 * k)} ${n(1.5 * k)}"` : ''}/>`
      : `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n(5 * k)}" fill="${partial(b) ? c.ground : c.fill}" stroke="${c.ink}" stroke-width="${n(1.2 * k)}"${partial(b) ? ` stroke-dasharray="${n(2 * k)} ${n(1.5 * k)}"` : ''}/>`;
    return body + (on ? `<circle cx="${n(p.x)}" cy="${n(p.y)}" r="${n(10 * k)}" fill="none" stroke="${c.ink}" stroke-width="${n(2 * k)}"/>${over(p.x + (p.x > w * 0.66 ? -13 : 13) * k, p.y - 7 * k, 12 * k, b.own ? 'Votre îlot' : `Îlot ${b.id}`, c, `font-weight="600"${p.x > w * 0.66 ? ' text-anchor="end"' : ''}`)}` : '');
  };
  // Own block last, the picked one over all.
  const order = [...shown].sort((a, b) => Number(a.own) - Number(b.own) || Number(a.id === picked) - Number(b.id === picked));
  s += order.map((b) => mark(b, spots.find((p) => p.id === b.id)!)).join('');
  if (own && after && !own.cut) {
    const [lo, hi] = span(after).map(Y);
    const [a, b] = [[X(cover(own.now)), Y((span(own.now)[0] + span(own.now)[1]) / 2)], [X(Math.min(1, cover(after))), (lo + hi) / 2]];
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (long > 14 * k) s += `<path d="M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}" stroke="${c.accent}" stroke-width="${n(1.5 * k)}"/>`;
    const q = 8 * k;
    if (doubtful(after)) s += `<path d="M${n(b[0])} ${n(lo)}V${n(hi)}" stroke="${c.accent}" stroke-width="${n(2 * k)}" stroke-dasharray="${n(4 * k)} ${n(3 * k)}"/>`;
    s += `<path d="M${n(b[0])} ${n(b[1] - q)}L${n(b[0] + q)} ${n(b[1])}L${n(b[0])} ${n(b[1] + q)}L${n(b[0] - q)} ${n(b[1])}Z" fill="${c.ground}" stroke="${c.accent}" stroke-width="${n(2.4 * k)}"/>`;
  }
  return { svg: s, spots };
}
export const matrixKey = (after: boolean, bars: boolean, gaps = false): [string, string][] => [
  ['carre', 'Votre îlot aujourd’hui'], ...(after ? [['losange', 'Votre îlot avec le projet'] as [string, string]] : []), ['rond', 'Îlots voisins'], ...(bars ? [['barre', 'Niveaux douteux : entre deux comptes'] as [string, string]] : []),
  ...(gaps ? [['tirets', 'Tirets : hauteurs manquantes, planchers sous-estimés'] as [string, string]] : []),
];

// --- plan of the blocks --------------------------------------------------------

export function blockPlan(blocks: Block[], buildings: { ring: Pt[]; holes: Pt[][] }[], parcel: Pt[], picked: number | null, size: number, k: number, c: Ink): { svg: string; to(p: Pt): Pt; back(p: Pt): Pt } {
  const all = blocks.filter((b) => !b.cut || b.own).flatMap((b) => b.ring);
  const half = Math.min(320, Math.max(80, ...all.map((p) => Math.max(Math.abs(p[0]), Math.abs(p[1])))) + 8);
  const f = size / (2 * half);
  const to = ([x, y]: Pt): Pt => [(x + half) * f, (half - y) * f];
  const back = ([x, y]: Pt): Pt => [x / f - half, half - y / f];
  const area = (s: { ring: Pt[]; holes: Pt[][] }) => [s.ring, ...s.holes].map((r) => path(r.map(to))).join('');
  const inView = (r: Pt[]) => r.some((p) => Math.abs(p[0]) < half && Math.abs(p[1]) < half);
  const near = buildings.filter((b) => inView(b.ring));
  const svg = blocks.map((b) => `<path d="${area(b)}" fill="${b.own ? c.pale : c.fill}" fill-rule="evenodd"/>`).join('')
    + `<path d="${near.map(area).join('')}" fill="${c.muted}" fill-opacity="0.55" fill-rule="evenodd"/>`
    + blocks.filter((b) => !b.own && b.id !== picked).map((b) => `<path d="${area(b)}" fill="none" stroke="${c.muted}" stroke-width="${n(0.8 * k)}"/>`).join('')
    + blocks.filter((b) => b.own || b.id === picked).map((b) => `<path d="${area(b)}" fill="none" stroke="${b.own ? c.accent : c.ink}" stroke-width="${n((b.id === picked ? 3.5 : 2.2) * k)}"/>`).join('')
    + `<path d="${path(parcel.map(to))}" fill="${c.accent}" stroke="${c.ground}" stroke-width="${n(k)}"/>`
    + blocks.filter((b) => !b.own).map((b) => { const [x, y] = to(b.middle); return over(x, y + 4 * k, 11.5 * k, String(b.id), c, 'text-anchor="middle" font-weight="600"'); }).join('')
    + scale(half * 2, size, k, c);
  return { svg, to, back };
}
/** Scale bar and north, bottom left. */
export function scale(metres: number, size: number, k: number, c: Ink): string {
  const m = [500, 200, 100, 50, 20].find((v) => v <= metres / 4) ?? 10;
  const w = (m / metres) * size;
  const y = size - 8 * k;
  return `<path d="M${n(8 * k)} ${n(y - 4 * k)}v${n(4 * k)}h${n(w)}v${n(-4 * k)}" fill="none" stroke="${c.ground}" stroke-width="${n(5 * k)}"/><path d="M${n(8 * k)} ${n(y - 4 * k)}v${n(4 * k)}h${n(w)}v${n(-4 * k)}" fill="none" stroke="${c.ink}" stroke-width="${n(1.4 * k)}"/>${over(8 * k + w + 6 * k, y + k, 11 * k, `${m} m`, c)}`
    + `<path d="M${n(size - 12 * k)} ${n(24 * k)}V${n(8 * k)}m${n(-4 * k)} ${n(6 * k)}l${n(4 * k)} ${n(-6 * k)}l${n(4 * k)} ${n(6 * k)}" fill="none" stroke="${c.ink}" stroke-width="${n(1.6 * k)}"/>${over(size - 12 * k, 36 * k, 11 * k, 'N', c, 'text-anchor="middle"')}`;
}

// --- widths along the street ---------------------------------------------------

export function widths(s: Stretch, picked: Profile | null, w: number, h: number, k: number, c: Ink): { svg: string; at(x: number): Profile } {
  const [l, r, u, d] = [30 * k, 6 * k, 30 * k, 30 * k];
  // The scale is the sure widths': one uncertain measure across a gap must not flatten them. It is cut at the top, its figure written.
  const firm = s.profiles.filter(sure).map((p) => p.width!);
  const most = Math.max(0, ...(firm.length ? firm : s.profiles.map((p) => p.width ?? 0)));
  const max = NICE.concat([25, 30, 40, 50, 60, 80]).filter((v) => v >= 8).find((v) => v >= most) ?? 80;
  const first = s.profiles[0].s;
  const each = (w - l - r) / s.profiles.length;
  const X = (i: number) => l + i * each;
  const Y = (v: number) => h - d - (h - u - d) * (Math.min(v, max) / max);
  let g = t(2 * k, 10 * k, 11.5 * k, 'Largeur entre façades (m)', c.ink);
  for (const v of [0, max / 2, max]) g += `<path d="M${n(l)} ${n(Y(v))}H${n(w - r)}" stroke="${c.line}" stroke-width="${n(0.6 * k)}"/>${t(l - 5 * k, Y(v) + 4 * k, 11 * k, fr(v, v % 1 ? 1 : 0), c.muted, 'text-anchor="end"')}`;
  s.profiles.forEach((p, i) => {
    const on = p === picked;
    const [x, bw] = [X(i) + each * 0.12, each * 0.76];
    if (p.width === null) g += `<path d="M${n(x + bw / 2 - 2.5 * k)} ${n(Y(0) - 7 * k)}l${n(5 * k)} ${n(5 * k)}m0 ${n(-5 * k)}l${n(-5 * k)} ${n(5 * k)}" stroke="${on ? c.accent : c.muted}" stroke-width="${n(1.2 * k)}"/>`;
    else g += `<rect x="${n(x)}" y="${n(Y(p.width))}" width="${n(bw)}" height="${n(Y(0) - Y(p.width))}" fill="${on ? c.accent : sure(p) ? c.muted : c.ground}" stroke="${on ? c.accent : c.muted}" stroke-width="${n(1.1 * k)}"${sure(p) ? '' : ` stroke-dasharray="${n(2.5 * k)} ${n(2 * k)}"`}/>${Math.round(p.width) > max ? t(x + bw / 2, Y(max) - 4 * k, 10.5 * k, fr(p.width), c.muted, 'text-anchor="middle"') : ''}`;
    if (on) g += `<path d="M${n(X(i) + each / 2)} ${n(Y(0) + 3 * k)}l${n(-4.5 * k)} ${n(7 * k)}h${n(9 * k)}Z" fill="${c.accent}"/>`;
  });
  const here = (0 - first) / 5;
  if (here >= 0 && here < s.profiles.length) g += t(X(here) + each / 2, h - 6 * k, 11 * k, 'devant la parcelle', c.ink, 'text-anchor="middle"');
  g += t(l, h - 6 * k, 11 * k, `${fr(Math.abs(first))} m`, c.muted) + t(w - r, h - 6 * k, 11 * k, `${fr(Math.abs(s.profiles[s.profiles.length - 1].s))} m`, c.muted, 'text-anchor="end"');
  return { svg: g, at: (x) => s.profiles[Math.max(0, Math.min(s.profiles.length - 1, Math.floor((x - l) / each)))] };
}

// --- one profile ----------------------------------------------------------------

export interface Frame2 { /** Units per metre. */ m: number; /** Half width shown, m. */ half: number; /** Metres shown above and below the middle of the street. */ up: number; down: number }
/** Millimetres per metre of the large section, 140 mm high on the sheet: 1:200, or smaller when the tallest building (its gutter; a roof comes above) would be cut off. */
export const sheetScale = (tallest: number): number => [5, 4, 2.5, 2, 1].find((mm) => (tallest + 5) * mm <= 116) ?? 1;

/** Kept free above the tallest height, for the names of the two sides. */
const HEAD = 16;
/** The same window for all, so that streets compare: wide and tall enough for every profile given. */
export function windowFor(all: Profile[], w: number, h: number, k = 1): Frame2 {
  const half = Math.min(30, Math.max(8, ...all.flatMap((p) => [p.left.wall ?? p.left.edge ?? 10, p.rightSide.wall ?? p.rightSide.edge ?? 10])) + 6);
  const up = Math.max(10, ...all.flatMap((p) => [p.left.height ?? 0, p.rightSide.height ?? 0, ...p.trees.map((x) => x.height ?? 0)])) + 4;
  const down = 5;
  return { m: Math.min(w / (2 * half), (h - HEAD * k) / (up + down)), half, up, down };
}

/** `level`: altitude, metres from the middle to the right. `mine`: the side of the parcel studied (1 right, −1 left). */
export function section(p: Profile, level: (x: number) => number | null, mine: 1 | -1, f: Frame2, w: number, h: number, k: number, c: Ink): string {
  const z0 = level(0) ?? 0;
  const X = (x: number) => w / 2 + x * f.m;
  const base = h - f.down * f.m - Math.max(0, h - HEAD * k - (f.up + f.down) * f.m) / 2;
  const Y = (z: number) => base - (z - z0) * f.m;
  const Z = (x: number) => level(x) ?? z0;
  const ground: Pt[] = Array.from({ length: 41 }, (_, i): Pt => { const x = -f.half + (2 * f.half * i) / 40; return [X(x), Y(Z(x))]; });
  let g = '';
  const side = (s: Side, way: 1 | -1): string => {
    const yours = way === mine;
    const name = t(way > 0 ? w - 3 * k : 3 * k, 11 * k, 11 * k, yours ? 'côté parcelle' : 'en face', yours ? c.accent : c.muted, `text-anchor="${way > 0 ? 'end' : 'start'}"${yours ? ' font-weight="600"' : ''}`);
    if (s.wall === null || s.wall >= f.half) return `${name}${t(X(way * f.half * 0.7), base - 8 * k, 11 * k, s.wall === null ? 'ouvert' : `façade à ${fr(s.wall)} m`, c.muted, 'text-anchor="middle"')}`;
    const [a, b] = [X(way * s.wall), X(way * f.half)];
    const foot = Y(Math.min(Z(way * s.wall), Z(way * f.half)) - 0.4);
    const roof = Y(Z(way * s.wall) + (s.height ?? 4));
    const box = `<path d="M${n(a)} ${n(foot)}V${n(roof)}H${n(b)}V${n(foot)}Z" fill="${s.height ? c.muted : c.ground}" ${s.height ? 'fill-opacity="0.8"' : `stroke-dasharray="${n(3 * k)} ${n(2 * k)}"`} stroke="${yours ? c.accent : c.ink}" stroke-width="${n((yours ? 2.2 : 1.3) * k)}"/>`;
    return `${box}${over((a + b) / 2, roof - 4 * k, 11.5 * k, s.height ? `${fr(s.height, 1)} m` : 'hauteur ?', c, 'text-anchor="middle"')}${name}`;
  };
  g += side(p.left, -1) + side(p.rightSide, 1);
  for (const tr of p.trees) {
    const [x, y] = [X(tr.x), Y(Z(tr.x))];
    const top = tr.height ?? 4;
    const r = Math.min((tr.crown ?? Math.min(top * 0.5, 5)) / 2, top * 0.45) * f.m;
    const dash = tr.height && !tr.doubtful ? '' : ` stroke-dasharray="${n(2.5 * k)} ${n(2 * k)}"`;
    g += `<path d="M${n(x)} ${n(y)}V${n(y - top * f.m + r)}" stroke="${c.ink}" stroke-width="${n(1.4 * k)}"/><ellipse cx="${n(x)}" cy="${n(y - top * f.m + Math.max(r, top * 0.3 * f.m))}" rx="${n(r)}" ry="${n(Math.max(r, top * 0.3 * f.m))}" fill="${c.fill}" fill-opacity="0.75" stroke="${c.ink}" stroke-width="${n(k)}"${dash}/>`;
  }
  g += `<path d="${path([...ground, [X(f.half), h], [X(-f.half), h]])}" fill="${c.fill}"/><path d="${path(ground, false)}" fill="none" stroke="${c.ink}" stroke-width="${n(1.8 * k)}"/>`;
  // Edges of the parcels: where the public ground ends.
  for (const [s, way] of [[p.left, -1], [p.rightSide, 1]] as const) if (s.edge !== null && s.edge < f.half && (s.wall === null || Math.abs(s.edge - s.wall) > 1.5)) g += `<path d="M${n(X(way * s.edge))} ${n(Y(Z(way * s.edge)) + 5 * k)}v${n(-22 * k)}" stroke="${c.accent}" stroke-width="${n(1.2 * k)}" stroke-dasharray="${n(5 * k)} ${n(2 * k)} ${n(k)} ${n(2 * k)}"/>`;
  // Someone of 1.70 m, for the scale.
  const who = X(mine * Math.min(3, (p.left.wall ?? 9) / 2));
  const feet = Y(Z(mine * Math.min(3, (p.left.wall ?? 9) / 2)));
  g += `<path d="M${n(who)} ${n(feet)}v${n(-1.35 * f.m)}" stroke="${c.ink}" stroke-width="${n(Math.max(1.4 * k, 0.4 * f.m))}"/><circle cx="${n(who)}" cy="${n(feet - 1.55 * f.m)}" r="${n(Math.max(1.1 * k, 0.17 * f.m))}" fill="${c.ink}"/>`;
  if (p.width !== null) {
    const y = h - 7 * k;
    const [a, b] = [X(-p.left.wall!), X(p.rightSide.wall!)];
    g += `<path d="M${n(a)} ${n(y - 4 * k)}v${n(8 * k)}M${n(b)} ${n(y - 4 * k)}v${n(8 * k)}M${n(a)} ${n(y)}H${n(b)}" stroke="${c.ink}" stroke-width="${n(1.1 * k)}"/>${overFill((a + b) / 2, y + 4 * k, 12 * k, `${p.doubts.includes('oblique') ? '≤ ' : ''}${fr(p.width, 1)} m`, c)}`;
  }
  return g;
}
const overFill = (x: number, y: number, size: number, s: string, c: Ink): string =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" stroke="${c.fill}" stroke-width="${n(size * 0.6)}" text-anchor="middle" font-weight="600">${esc(s)}</text>${t(x, y, size, s, c.ink, 'text-anchor="middle" font-weight="600"')}`;
