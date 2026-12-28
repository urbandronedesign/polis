/**
 * Trees on the plan, the sheets and the section. Colours, outlines and codes come from `map-layers/tree-style.ts`;
 * the rules are in design/pages/data-representation.md §1. Pure.
 */

import { INK, MUTED, PAPER } from '../context/classes';
import { DOUBTFUL, essences, type Essence } from '../data/trees';
import { isCoppice } from '../data/trees/crown';
import { crownLines, groupOf, habitOf, HABITS, plantingCodes, speciesKey, treeGroup, TREE_GROUPS, type Habit } from '../map-layers/tree-style';
import type { Pt } from './frame';
import type { Tree } from './maquette';

const n = (v: number): string => String(+v.toFixed(2));
const latinOf = (t: Tree): string | null => (t.record?.doubtful ? null : t.record?.latin ?? null);

/** Told apart from the species: a top only the LiDAR saw, a place the city calls empty. */
export const [LIDAR, DOUBT] = ['?lidar', '?doute'];
/** Species, "?" when a source shows the tree without naming it, or one of the two above. */
export const keyOf = (t: Tree): string => (!t.record ? LIDAR : t.record.doubtful ? DOUBT : speciesKey(latinOf(t)));
export const named = (key: string): boolean => !key.startsWith('?');
export const habitOfTree = (t: Tree): Habit => (t.record?.doubtful ? 'inconnu' : habitOf(latinOf(t), t.record?.cycle?.value ?? null, t.record?.leaf?.value ?? null));
/** Paper and maquette are always light. */
export const colourOf = (t: Tree): string => treeGroup(groupOf(latinOf(t))).light;

/** Those that stand on the site today: the student's own are drawn and counted apart. */
export const existing = (trees: Tree[]): Tree[] => (trees.some((t) => t.planted) ? trees.filter((t) => !t.planted) : trees);
/** Codes of the whole site, made once: they must not change from one sheet to the next. Empty when no species is known at all. */
export function codesOf(all: Tree[]): Map<string, string> {
  const trees = existing(all);
  return trees.some(latinOf) ? plantingCodes(trees.map(latinOf)) : new Map();
}

/** Leaves are down from mid-November to the end of March. An order of season for France, not a forecast. */
export const bareSeason = (day: string): boolean => { const d = day.slice(5); return d >= '11-15' || d <= '03-31'; };
export const isBare = (t: Tree, winter: boolean): boolean => winter && t.record?.cycle?.value === 'caduc';
/** In winter, with nothing to tell whether it keeps its leaves: neither bare nor in leaf, drawn pale with a lighter shadow. */
export const isUnsure = (t: Tree, winter: boolean): boolean => winter && !!t.crown && !t.record?.cycle;

export interface TreeStyle {
  /** Stroke width of crowns, and radius of the trunk's dot, in the drawing's units. */
  line: number | string;
  /** Crowns whose size is an estimate: thinner, so that they do not look surveyed. */
  thin: { line: number | string; opacity?: number };
  dot: number;
  /** Trunks of known girth at their true size, never under this radius. */
  trunk?: number;
  /** Crowns of one group in one mass, for scales where outlines would only be blots. */
  mass?: boolean;
  /** Circle of the root zone around trunks of known girth. */
  roots?: string;
  /** Below this radius no crown is drawn. Infinity: trunks only. */
  least?: number;
  /** Species to show; the others fade. */
  pick?: string | null;
}

const polyline = (l: Pt[]): string => `M${l.map(([x, y]) => `${n(x)} ${n(y)}`).join('L')}`;
const dotPath = ([x, y]: Pt, r: number): string => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;

/** Crowns and trunks in metres, y up. One path per look, so a thousand trees stay a small file. */
export function treeMarks(trees: Tree[], s: TreeStyle): string {
  const looks = new Map<string, { fill: string; mass: string; root: string; crown: string; guess: string; veil: string; trunk: string; ink: string; heavy: boolean; dim: boolean }>();
  for (const t of existing(trees)) {
    const c = colourOf(t);
    const ink = c === '#ffffff' ? INK : c;
    const [dim, heavy] = [!!s.pick && keyOf(t) !== s.pick, !!t.record?.remarkable];
    const k = `${c}${dim}${heavy}`;
    const look = looks.get(k) ?? { fill: c, mass: '', root: '', crown: '', guess: '', veil: '', trunk: '', ink, heavy, dim };
    looks.set(k, look);
    if (t.crown && t.crown.radius >= (s.least ?? 0)) {
      const outline = crownLines(habitOfTree(t), t.crown.radius, t.at).map(polyline).join('');
      if (s.mass) { look.mass += dotPath(t.at, t.crown.radius); if (heavy) look.guess += dotPath(t.at, t.crown.radius); }
      else if (t.crown.basis === 'given') {
        look.veil += dotPath(t.at, t.crown.radius);
        // The ring of an unknown foliage stays thin; its veil tells that the size is given.
        if (habitOfTree(t) === 'inconnu') look.guess += outline;
        else look.crown += outline;
      } else look.guess += outline;
    }
    const girth = t.record?.girth?.value;
    look.trunk += dotPath(t.at, s.trunk !== undefined && girth && !t.record?.doubtful ? Math.max(s.trunk, girth / 200 / Math.PI) : s.dot);
    const root = s.roots && rootOf(t);
    if (root) look.root += dotPath(t.at, root);
  }
  const all = [...looks.values()];
  // Edge first, then an opaque tone over it: only the outside of the mass keeps a line.
  const masses = all.filter((l) => l.mass).map((l) => `<g opacity="${l.dim ? 0.2 : l.fill === '#ffffff' ? 0.4 : 0.8}"><path d="${l.mass}" fill="none" stroke="${l.ink === INK ? MUTED : l.ink}" stroke-width="${n(+s.line * 2)}"/><path d="${l.mass}" fill="${l.fill === PAPER || l.fill === '#ffffff' ? PAPER : paler(l.fill)}"/></g>`).join('');
  return masses + all.map((l) => `<g${l.dim ? ' opacity="0.25"' : ''}>${l.root ? `<path d="${l.root}" fill="none" stroke="${MUTED}" stroke-width="${s.thin.line}" stroke-dasharray="${s.roots}"/>` : ''}${l.veil ? `<path d="${l.veil}" fill="${l.ink}" fill-opacity="${l.fill === PAPER ? 0.12 : 0.35}"/>` : ''}`
    + `${l.crown ? `<path d="${l.crown}" fill="none" stroke="${l.ink === INK ? MUTED : l.ink}" stroke-width="${l.heavy ? n(+s.line * 1.6) : s.line}" stroke-linejoin="round"/>` : ''}`
    + `${l.guess ? `<path d="${l.guess}" fill="none" stroke="${l.ink === INK ? MUTED : l.ink}" stroke-width="${l.heavy ? n(+s.thin.line * 1.6) : s.thin.line}" stroke-opacity="${s.thin.opacity ?? 1}" stroke-linejoin="round"/>` : ''}`
    + `<path d="${l.trunk}" fill="${l.fill}" stroke="${l.ink}" stroke-width="${n(+s.line * 0.6)}"/></g>`).join('');
}

/** The student's trees on a plan, in metres, y up: a double ring in the project's blue and a cross at the trunk. `line`: width of a stroke. */
export function plantMarks(trees: Tree[], line: number, ink: string): string {
  const own = trees.filter((t) => t.planted);
  if (!own.length) return '';
  const rings = own.map((t) => { const r = t.crown?.radius ?? 0.5; return dotPath(t.at, r) + (r > 8 * line ? dotPath(t.at, r - 3 * line) : ''); }).join('');
  const cross = own.map(({ at: [x, y] }) => `M${n(x - 0.35)} ${n(y)}h0.7M${n(x)} ${n(y - 0.35)}v0.7`).join('');
  return `<g fill="none" stroke="${ink}" stroke-width="${line}"><path d="${own.map((t) => dotPath(t.at, t.crown?.radius ?? 0.5)).join('')}" fill="${ink}" fill-opacity="0.16" stroke="none"/><path d="${rings}"/><path d="${cross}" stroke-width="${+(line * 1.4).toFixed(3)}"/></g>`;
}

/** Middle line of a carriageway. */
export type Road = Pt[];
/** Footpaths, stairs and cycle tracks are no carriageway: a row may cross them. */
export const roadsOf = (streets: { line: Pt[]; nature: string | null }[]): Road[] => streets.filter((s) => !/^(sentier|chemin|escalier|piste)/i.test(s.nature ?? '')).map((s) => s.line);
const side = (a: Pt, b: Pt, p: Pt): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const meets = (a: Pt, b: Pt, c: Pt, d: Pt): boolean => side(a, b, c) * side(a, b, d) <= 0 && side(c, d, a) * side(c, d, b) <= 0;
const across = (roads: Road[], a: Pt, b: Pt): boolean => roads.some((l) => l.some((q, i) => i > 0 && meets(a, b, l[i - 1], q)));
/** A gap in a row (a missing tree) is bridged up to here, straight on. */
const GAP = 26;

/**
 * Trees of one species standing under 12 m from one another, on one side of the street: one label for the row.
 * A row with a gap stays one row when what follows is in its line.
 */
export function runsOf(trees: Tree[], roads: Road[] = [], reach = 12): { key: string; trees: Tree[]; at: Pt }[] {
  const left = new Map<string, Tree[]>();
  for (const t of trees) { const k = keyOf(t); if (named(k)) left.set(k, [...(left.get(k) ?? []), t]); }
  return [...left].flatMap(([key, all]) => {
    const todo = new Set(all);
    const runs: Tree[][] = [];
    for (const first of all) {
      if (!todo.delete(first)) continue;
      const run = [first];
      for (let i = 0; i < run.length; i++) for (const t of todo) if (Math.hypot(t.at[0] - run[i].at[0], t.at[1] - run[i].at[1]) < reach && !across(roads, run[i].at, t.at)) { todo.delete(t); run.push(t); }
      runs.push(...rowsIn(run, roads));
    }
    return chained(runs, roads).map((run) => {
      const mid = [0, 1].map((k) => run.reduce((sum, t) => sum + t.at[k], 0) / run.length);
      // On one of its trees, not in the middle of the road between two rows.
      const at = run.reduce((a, t) => (Math.hypot(t.at[0] - mid[0], t.at[1] - mid[1]) < Math.hypot(a[0] - mid[0], a[1] - mid[1]) ? t.at : a), run[0].at);
      return { key, trees: run, at };
    });
  }).sort((a, b) => b.trees.length - a.trees.length);
}

/** Straight on from one to the other, within 15 degrees of the row at each end that has one. */
function follows(a: Tree[], b: Tree[], roads: Road[]): boolean {
  if (a.length + b.length < 3) return false;
  let [best, p, q] = [GAP, a[0], b[0]];
  for (const s of a) for (const t of b) { const d = Math.hypot(s.at[0] - t.at[0], s.at[1] - t.at[1]); if (d < best) [best, p, q] = [d, s, t]; }
  if (best >= GAP || across(roads, p.at, q.at)) return false;
  const aligned = (run: Tree[], end: Tree, to: Tree): boolean => {
    const back = run.filter((t) => t !== end).sort((s, t) => Math.hypot(s.at[0] - end.at[0], s.at[1] - end.at[1]) - Math.hypot(t.at[0] - end.at[0], t.at[1] - end.at[1]))[0];
    if (!back) return true;
    const [u, v] = [[end.at[0] - back.at[0], end.at[1] - back.at[1]], [to.at[0] - end.at[0], to.at[1] - end.at[1]]];
    return (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]) || 1) > 0.966;
  };
  return aligned(a, p, q) && aligned(b, q, p);
}

function chained(runs: Tree[][], roads: Road[]): Tree[][] {
  for (let i = 0; i < runs.length; i++) for (let j = i + 1; j < runs.length; j++) if (follows(runs[i], runs[j], roads)) { runs[i].push(...runs.splice(j, 1)[0]); j = i; }
  return runs;
}
/** Three trees at least, seven times longer than wide. */
function isRow(run: Tree[]): boolean {
  const [x, y] = [0, 1].map((k) => run.reduce((s, t) => s + t.at[k], 0) / run.length);
  let [xx, yy, xy] = [0, 0, 0];
  for (const { at } of run) { xx += (at[0] - x) ** 2; yy += (at[1] - y) ** 2; xy += (at[0] - x) * (at[1] - y); }
  const [half, spread] = [(xx + yy) / 2, Math.hypot((xx - yy) / 2, xy)];
  return run.length > 2 && half - spread < (half + spread) / 49;
}
/** Two rows on one median stand under 12 m apart: the links that turn off the row are cut. A grove, which has no rows, stays whole. */
function rowsIn(run: Tree[], roads: Road[]): Tree[][] {
  if (run.length < 6 || isRow(run)) return [run];
  const { lines } = joined(run, roads);
  const links = new Map(run.map((t): [Pt, Pt[]] => [t.at, []]));
  for (const [a, b] of lines) { links.get(a)!.push(b); links.get(b)!.push(a); }
  const turns = (a: Pt, b: Pt): boolean => {
    const others = links.get(a)!.filter((c) => c !== b);
    return others.length > 0 && others.every((c) => Math.abs((b[0] - a[0]) * (c[0] - a[0]) + (b[1] - a[1]) * (c[1] - a[1])) < 0.71 * Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - a[0], c[1] - a[1]));
  };
  const straight = lines.filter(([a, b]) => !(turns(a, b) || turns(b, a)));
  const todo = new Set(run);
  const parts: Tree[][] = [];
  for (const first of run) {
    if (!todo.delete(first)) continue;
    const part = [first];
    for (let i = 0; i < part.length; i++) for (const t of todo) if (straight.some(([a, b]) => (a === part[i].at && b === t.at) || (b === part[i].at && a === t.at))) { todo.delete(t); part.push(t); }
    parts.push(part);
  }
  const rows = chained(parts, roads);
  return rows.filter(isRow).reduce((n, r) => n + r.length, 0) >= 0.8 * run.length ? rows : [run];
}

export interface LegendSpecies { key: string; code: string; name: string; latin: string | null; count: number; heights: [number, number] | null; colour: string; habit: Habit }
/** The line that joins the trunks of a run, as on a planting plan: the shortest one through all. `ends`: trunks where it can go on to the code. */
export function joined(run: Tree[], roads: Road[] = []): { lines: [Pt, Pt][]; ends: { at: Pt; from: Pt | null }[] } {
  const best = run.map(() => ({ d: Infinity, to: 0 }));
  const left = new Set(run.keys());
  const lines: [Pt, Pt][] = [];
  const met = run.map((): Pt[] => []);
  for (let i = 0; left.delete(i) && left.size;) {
    let next = -1;
    for (const j of left) {
      const d = Math.hypot(run[i].at[0] - run[j].at[0], run[i].at[1] - run[j].at[1]);
      if (d < best[j].d && !across(roads, run[i].at, run[j].at)) best[j] = { d, to: i };
      if (next < 0 || best[j].d < best[next].d) next = j;
    }
    const [a, b] = [run[best[next].to].at, run[next].at];
    lines.push([a, b]);
    met[best[next].to].push(b);
    met[next].push(a);
    i = next;
  }
  const ends = run.map((t, i) => ({ at: t.at, from: met[i][0] ?? null, n: met[i].length })).sort((a, b) => a.n - b.n);
  return { lines, ends };
}

/** Species of these trees; then, each in its row, the unnamed, the tops only the LiDAR saw, the doubtful places. */
export function speciesList(trees: Tree[], codes: Map<string, string>): LegendSpecies[] {
  const extra = ([[LIDAR, 'Sommets vus par le LiDAR seul'], [DOUBT, DOUBTFUL]] as const).map(([key, name]) => ({ key, name, count: trees.filter((t) => keyOf(t) === key).length })).filter((x) => x.count);
  const known: Essence[] = essences(trees.flatMap((t) => (t.record ? [t.record] : [])));
  return [...known.map((e): LegendSpecies => {
    const own = trees.filter((t) => keyOf(t) === speciesKey(e.latin));
    const hs = own.flatMap((t) => (t.known ? [t.height] : []));
    return { key: speciesKey(e.latin), code: codes.get(speciesKey(e.latin)) ?? '', name: e.name, latin: e.latin, count: e.count, heights: hs.length ? [Math.min(...hs), Math.max(...hs)] : null,
      colour: treeGroup(groupOf(e.latin)).light, habit: own[0] && e.latin ? habitOfTree(own[0]) : 'inconnu' };
  }), ...extra.map(({ key, name, count }): LegendSpecies => {
    const hs = trees.flatMap((t) => (keyOf(t) === key && t.known ? [t.height] : []));
    return { key, code: '', name, latin: null, count, heights: hs.length ? [Math.min(...hs), Math.max(...hs)] : null, colour: '#ffffff', habit: 'inconnu' };
  })];
}

/** Paper tone of a group, opaque: greens, violets and blues also part in grey. */
export const paler = (hex: string, k = 0.62): string => `#${[1, 3, 5].map((i) => { const v = parseInt(hex.slice(i, i + 2), 16); return Math.round(v + (255 - v) * k).toString(16).padStart(2, '0'); }).join('')}`;
/** Radius of the root zone, m: twelve times the diameter of the trunk, 15 m at most (British Standard 5837, used for want of a French one). `girth` in cm. */
export const rootRadius = (girth: number): number => Math.min(15, (12 * girth) / Math.PI / 100);
/** Null when the trunk is unknown, or when there is no single one: a coppiced tree. */
export const rootOf = (t: Tree): number | null => (t.record?.girth && !t.record.doubtful && !isCoppice(t.record.form) ? rootRadius(t.record.girth.value) : null);
export const ROOTS_NOTE = '15 m au plus. En ville, les racines suivent la fosse et le sol, pas un cercle.';
/** One ink: what tells the trees apart is then their outline and their code. */
export function oneInk(svg: string): string {
  const trees = new Set(TREE_GROUPS.map((g) => g.light).filter((c) => c !== '#ffffff'));
  const masses = new Set([...trees].map((c) => paler(c)));
  return svg.replace(/#[0-9a-f]{6}\b/gi, (c) => {
    if (trees.has(c)) return INK;
    // Lighter than any shadow (about #c9 on paper): canopy and shade must not read alike.
    const lift = (x: number) => (masses.has(c) ? 255 - (255 - x) * 0.4 : x);
    const v = Math.round(lift([0.2126, 0.7152, 0.0722].reduce((sum, w, i) => sum + w * parseInt(c.slice(1 + 2 * i, 3 + 2 * i), 16), 0))).toString(16).padStart(2, '0');
    return `#${v}${v}${v}`;
  });
}

/** The symbol of a species, as on the drawing, in a box of radius `r` around 0,0. */
export function symbol(colour: string, habit: Habit, r: number, line: number, filled = false): string {
  const ink = colour === '#ffffff' ? INK : colour;
  return `${filled ? `<circle r="${n(r)}" fill="${ink}" fill-opacity="0.35"/>` : ''}<path transform="scale(1 -1)" d="${crownLines(habit, r).map(polyline).join('')}" fill="none" stroke="${ink === INK ? MUTED : ink}" stroke-width="${n(line)}"/><circle r="${n(r * 0.3)}" fill="${colour}" stroke="${ink}" stroke-width="${n(line * 0.6)}"/>`;
}

/** Foliage outlines present, in the fixed order. */
export const habitsOf = (trees: Tree[]): { id: Habit; label: string }[] => { const has = new Set(trees.map(habitOfTree)); return HABITS.filter((h) => has.has(h.id)); };
/** For the panel: groups in their fixed order, then the most frequent species. */
export const inGroupOrder = (list: LegendSpecies[]): LegendSpecies[] => {
  const rank = (s: LegendSpecies) => TREE_GROUPS.findIndex((g) => g.id === groupOf(s.latin));
  return [...list].sort((a, b) => rank(a) - rank(b) || b.count - a.count);
};

/** A tree seen from the side: foot at 0,0, y up, before scaling. `low` and `high` differ when only a class is known. */
export function silhouette(t: Tree): { lines: Pt[][]; crown: Pt[]; low: number; high: number } {
  const range = t.record?.doubtful || t.lidar && t.height === t.lidar ? null : t.record?.height?.value ?? null;
  const high = range?.max ?? t.height;
  const low = range && range.max !== null ? range.min || t.height : t.height;
  const r = t.crown?.radius ?? 0;
  const shape = t.record?.shape ?? 'rond';
  const foot = shape === 'palmier' ? 0.8 : shape === 'parasol' ? 0.62 : shape === 'boule' ? 0.4 : shape === 'tabulaire' ? 0.2 : shape === 'colonne' || shape === 'cone' ? 0.15 : 0.28;
  const tall = high > low ? low : t.height;
  const [base, top] = [tall * foot, tall];
  const mid = (base + top) / 2;
  const round = (k: number): Pt[] => Array.from({ length: 25 }, (_, i): Pt => { const a = (2 * Math.PI * i) / 24; return [r * k * Math.cos(a), mid + ((top - base) / 2) * Math.sin(a)]; });
  const flat = (l: [number, number][]): Pt[] => l.map(([x, y]) => [r * x, base + (top - base) * y]);
  const crown: Pt[] = !r ? []
    : shape === 'tabulaire' ? flat([[-0.55, 0], [-1, 0.32], [-0.8, 0.4], [-0.95, 0.66], [-0.62, 0.72], [-0.7, 0.92], [0, 1], [0.7, 0.92], [0.62, 0.72], [0.95, 0.66], [0.8, 0.4], [1, 0.32], [0.55, 0], [-0.55, 0]])
    : shape === 'parasol' ? flat([[0, 0], [-0.7, 0.25], [-1, 0.5], [-0.75, 0.82], [0, 1], [0.75, 0.82], [1, 0.5], [0.7, 0.25], [0, 0]])
    : shape === 'cone' ? [[-r, base], [r, base], [0, top], [-r, base]]
    : shape === 'pleureur' ? [...Array.from({ length: 13 }, (_, i): Pt => { const a = (Math.PI * i) / 12; return [r * Math.cos(a), base + (top - base) * (0.35 + 0.65 * Math.sin(a))]; }), [-r, base * 0.5], [-r * 0.6, base], [0, base * 0.7], [r * 0.6, base], [r, base * 0.5], [r, base + (top - base) * 0.35]]
      : round(1);
  return { lines: [[[0, 0], [0, r ? base + (top - base) * 0.3 : tall]]], crown, low, high };
}
