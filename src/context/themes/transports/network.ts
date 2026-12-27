/** Stops and lines of public transport, whatever their source, and how platforms make one stop. Pure. */

import type { Pt } from '../../../volume/frame';
import type { Box } from '../../geo';

export type Mode = 'fer' | 'metro' | 'tram' | 'autre' | 'bus';
/** Drawing and reading order: what structures a district first. */
export const MODES: Mode[] = ['fer', 'metro', 'tram', 'autre', 'bus'];

export interface Line {
  id: string;
  name: string;
  mode: Mode;
  /** Official colours, "#rrggbb". */
  color: string | null;
  ink: string | null;
  night: boolean;
}

/** One place where people get on, as they would name it: not a platform, a direction or an entrance. */
export interface Stop {
  /** The source's own identifiers for this place. */
  zones: string[];
  name: string;
  mode: Mode;
  /** The platform nearest to the middle of all: a middle point could fall in a block of houses. */
  at: Pt;
  /** One point per platform, so often one per direction. */
  points: Pt[];
  /** Where one walks to: known entrances, otherwise the platforms. */
  doors: Pt[];
  lines: string[];
}

export interface Track { mode: Mode; name: string; line: Pt[] }

export interface Network {
  from: 'idfm' | 'osm';
  stops: Stop[];
  lines: Record<string, Line>;
  tracks: Track[];
  notes: string[];
}

/** One platform of one line, as the sources list them. */
export interface Platform { zone: string | null; name: string; mode: Mode; at: Pt; line: string | null }

export const plain = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
const gap = (a: Pt, b: Pt): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
const middle = (pts: Pt[]): Pt => {
  const m: Pt = [pts.reduce((s, p) => s + p[0], 0) / pts.length, pts.reduce((s, p) => s + p[1], 0) / pts.length];
  return pts.reduce((a, p) => (gap(p, m) < gap(a, m) ? p : a));
};
/** Platforms of the same name and mode closer than this are one place. */
const REACH: Record<Mode, number> = { fer: 400, metro: 350, tram: 250, autre: 150, bus: 250 };

/** Platforms → places. The source's zone joins them first, then a same name nearby (RER and train halls are two zones). */
export function groupStops(platforms: Platform[]): Stop[] {
  interface Group { mode: Mode; names: Map<string, number>; pts: Pt[]; zones: Set<string>; lines: Set<string> }
  const groups: Group[] = [];
  const byZone = new Map<string, Group>();
  for (const p of platforms) {
    const key = p.zone === null ? null : `${p.mode} ${p.zone}`;
    let g = key === null ? undefined : byZone.get(key);
    if (!g) {
      g = { mode: p.mode, names: new Map(), pts: [], zones: new Set(), lines: new Set() };
      groups.push(g);
      if (key !== null) byZone.set(key, g);
    }
    g.names.set(p.name, (g.names.get(p.name) ?? 0) + 1);
    if (!g.pts.some((q) => gap(p.at, q) < 0.5)) g.pts.push(p.at);
    if (p.zone !== null) g.zones.add(p.zone);
    if (p.line !== null) g.lines.add(p.line);
  }
  for (let i = 0; i < groups.length; i++) {
    for (let j = i + 1; j < groups.length; j++) {
      const [a, b] = [groups[i], groups[j]];
      if (a.mode !== b.mode || ![...a.names.keys()].some((n) => plain(n) && [...b.names.keys()].some((m) => plain(m) === plain(n)))) continue;
      if (!a.pts.some((p) => b.pts.some((q) => gap(p, q) <= REACH[a.mode]))) continue;
      for (const [n, c] of b.names) a.names.set(n, (a.names.get(n) ?? 0) + c);
      a.pts.push(...b.pts.filter((q) => !a.pts.some((p) => gap(p, q) < 0.5)));
      b.zones.forEach((z) => a.zones.add(z));
      b.lines.forEach((l) => a.lines.add(l));
      groups.splice(j, 1);
      j = i; // the group grew: look again
    }
  }
  return groups.map((g) => ({
    zones: [...g.zones],
    name: [...g.names].sort((a, b) => b[1] - a[1] || a[0].length - b[0].length)[0][0],
    mode: g.mode,
    at: middle(g.pts),
    points: g.pts,
    doors: g.pts,
    lines: [...g.lines],
  }));
}

/** 2 before 10, 3 before 3 bis, letters after. */
export const byName = (a: string, b: string): number => {
  const [x, y] = [a, b].map((s) => (/^\d/.test(s) ? parseInt(s, 10) : Infinity));
  return (x === y ? 0 : x - y) || a.localeCompare(b, 'fr', { numeric: true });
};

const NOUNS: Record<Mode, [string, string]> = {
  fer: ['Gare', 'Gares (train, RER)'],
  metro: ['Station de métro', 'Stations de métro'],
  tram: ['Station de tramway', 'Stations de tramway'],
  autre: ['Station (funiculaire, câble, navette ou bateau)', 'Autres stations (funiculaire, câble, navette, bateau)'],
  bus: ['Arrêt de bus', 'Arrêts de bus'],
};
export const noun = (m: Mode, many = false): string => NOUNS[m][many ? 1 : 0];

/** Names of the lines, sorted, each once (two directions or branches share a name). */
export const lineNames = (net: Pick<Network, 'lines'>, ids: Iterable<string>, keep: (l: Line) => boolean = () => true): string[] =>
  [...new Set([...ids].flatMap((i) => { const l = net.lines[i]; return l && keep(l) ? [l.name] : []; }))].sort(byName);

export const describeStop = (net: Network, s: Stop): string => {
  const names = lineNames(net, s.lines);
  return `${noun(s.mode)} « ${s.name} » · ${names.length ? `ligne${names.length > 1 ? 's' : ''} ${names.join(', ')}` : 'ligne non renseignée'}`;
};

export const inside = ([x, y]: Pt, b: Box): boolean => x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1;
export const grow = (b: Box, m: number): Box => ({ x0: b.x0 - m, y0: b.y0 - m, x1: b.x1 + m, y1: b.y1 + m });

export function nearest<T extends { at: Pt }>(all: T[], p: Pt, most: number): T | null {
  let best: T | null = null;
  let d = most;
  for (const s of all) { const e = gap(s.at, p); if (e <= d) { d = e; best = s; } }
  return best;
}
