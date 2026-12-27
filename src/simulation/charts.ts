/** The charts of the panel: 24 hours of weather, and what one point receives over its day and its year. */

import { el } from '../ui/dom';
import { clock, MONTHS, offsetOf } from './days';
import { stressIn } from './comfort';
import type { PointReading } from './engine';
import { isTouch } from '../ui/touch';
import type { HourWeather } from './weather';

const NS = 'http://www.w3.org/2000/svg';
const W = 278;
/** Room for the vertical scale. */
const L = 30;
const PLOT = W - L - 6;
const x = (min: number) => L + (min / 1440) * PLOT;
export const fr = (v: number, d = 0): string => (Number(v.toFixed(d)) + 0).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');

type Attrs = Record<string, string | number>;
function svg(h: number, label: string): { node: SVGSVGElement; add: (tag: string, a: Attrs, text?: string) => SVGElement } {
  const node = document.createElementNS(NS, 'svg');
  for (const [k, v] of Object.entries({ viewBox: `0 0 ${W} ${h}`, class: 'sm-chart', role: 'img', 'aria-label': label })) node.setAttribute(k, String(v));
  return {
    node,
    add(tag, a, text) {
      const n = document.createElementNS(NS, tag);
      for (const [k, v] of Object.entries(a)) n.setAttribute(k, String(v));
      if (text) n.textContent = text;
      node.append(n);
      return n;
    },
  };
}
const HOURS = [0, 6, 12, 18, 24];
const hourAxis = (add: ReturnType<typeof svg>['add'], y: number) => HOURS.forEach((h) => add('text', { x: x(h * 60), y, class: 'sm-tick', 'text-anchor': h === 24 ? 'end' : h ? 'middle' : 'start' }, `${h} h`));
const table = (head: string[], rows: (string | number)[][], title: string): HTMLElement => el('details', { class: 'rule' },
  el('summary', {}, el('span', {}, title)),
  el('table', { class: 'wr-table' }, el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((c, i) => el(i ? 'td' : 'th', i ? {} : { scope: 'row' }, String(c))))))));
/** Follows the pointer over a chart, in minutes of the day; null when it leaves. */
function follow(node: SVGSVGElement, to: (min: number | null) => void): void {
  const at = (e: PointerEvent) => {
    const b = node.getBoundingClientRect();
    to(Math.max(0, Math.min(1439, ((((e.clientX - b.left) / b.width) * W - L) / PLOT) * 1440)));
  };
  node.addEventListener('pointermove', at);
  // A tap moves nowhere, and a finger that lifts also leaves: what it read stays.
  node.addEventListener('pointerdown', at);
  node.addEventListener('pointerleave', (e) => { if (!isTouch(e)) to(null); });
}

// --- weather of a day ---------------------------------------------------------

type Row = { key: 'ta' | 'rh' | 'wind' | 'ghi' | 'rain'; name: string; unit: string; digits: number; bars?: boolean };
const ROWS: Row[] = [
  { key: 'ta', name: 'Température', unit: '°C', digits: 1 },
  { key: 'rh', name: 'Humidité relative', unit: '%', digits: 0 },
  { key: 'wind', name: 'Vent à 10 m', unit: 'm/s', digits: 1 },
  { key: 'ghi', name: 'Rayonnement au sol', unit: 'W/m²', digits: 0 },
  { key: 'rain', name: 'Pluie', unit: 'mm', digits: 1, bars: true },
];
export type Limits = Record<Row['key'], [number, number]>;
const ROW = 46;

/** One small chart a quantity, each with its own scale, the same for every day of the file. */
export function dayChart(hours: HourWeather[], limits: Limits, minutes: number): { node: HTMLElement; at: (minutes: number) => void } {
  const { node, add } = svg(ROW * ROWS.length + 16, 'Météo heure par heure ; les valeurs sont dans le tableau.');
  const said: SVGElement[] = [];
  ROWS.forEach((r, k) => {
    const top = k * ROW + 16;
    const base = top + ROW - 22;
    const [lo, hi] = limits[r.key];
    const y = (v: number) => base - ((v - lo) / (hi - lo)) * (base - top);
    add('text', { x: L, y: top - 5, class: 'sm-name' }, r.name);
    said.push(add('text', { x: W - 6, y: top - 5, class: 'sm-value' }));
    for (const v of [lo, hi]) {
      add('line', { x1: L, x2: W - 6, y1: y(v), y2: y(v), class: 'sm-grid' });
      add('text', { x: L - 4, y: y(v) + 3.5, class: 'sm-tick', 'text-anchor': 'end' }, fr(v));
    }
    if (lo < 0 && hi > 0) add('line', { x1: L, x2: W - 6, y1: y(0), y2: y(0), class: 'sm-zero' });
    if (r.bars) {
      for (const h of hours) if (h[r.key] > 0) add('rect', { x: x(h.min) + 1, width: PLOT / 24 - 2, y: y(h[r.key]), height: Math.max(1, base - y(h[r.key])), class: 'sm-bar24' });
      return;
    }
    // A missing hour breaks the line.
    let d = '';
    let pen = 'M';
    for (const h of hours) {
      if (Number.isNaN(h[r.key])) { pen = 'M'; continue; }
      d += `${pen}${x(h.min).toFixed(1)} ${y(h[r.key]).toFixed(1)}`;
      pen = 'L';
    }
    add('path', { d, class: 'sm-line' });
  });
  hourAxis(add, ROW * ROWS.length + 12);
  const cursor = add('line', { y1: 6, y2: ROW * ROWS.length, class: 'sm-cursor' });
  const say = (min: number) => {
    // The file's hour that holds this minute, the one the calculations use too.
    const h = hours[Math.min(23, Math.ceil(min / 60))];
    cursor.setAttribute('x1', String(x(min)));
    cursor.setAttribute('x2', String(x(min)));
    ROWS.forEach((r, k) => { said[k].textContent = Number.isNaN(h[r.key]) ? 'non mesuré' : `${fr(h[r.key], r.digits)} ${r.unit}`; });
  };
  let now = minutes;
  follow(node, (min) => say(min ?? now));
  say(now);
  const cell = (h: HourWeather, r: Row) => (Number.isNaN(h[r.key]) ? '—' : fr(h[r.key], r.digits));
  return {
    node: el('div', {}, node, table(['Heure', '°C', '% hum.', 'm/s', 'W/m²', 'mm'], hours.map((h) => [clock(h.min), ...ROWS.map((r) => cell(h, r))]), 'Tableau heure par heure')),
    at(m) { now = m; say(m); },
  };
}

// --- one point ----------------------------------------------------------------

/** Minutes of sun in each legal hour of the day; hatched: what the project takes away from `old`. */
export function sunBars(steps: PointReading['steps'], step: number, minutes: number, old: 'bare' | 'current'): { node: HTMLElement; at: (minutes: number) => void } {
  const [got, was] = [new Float64Array(24), new Float64Array(24)];
  for (const s of steps) { const h = Math.floor(s.min / 60); got[h] += s.sun * step; was[h] += s[old] * step; }
  const name = old === 'current' ? 'état actuel' : 'parcelle vide';
  const H = 74;
  const y = (m: number) => 60 - (m / 60) * 50;
  const total = (a: Float64Array) => a.reduce((p, q) => p + q, 0) / 60;
  const { node, add } = svg(H, `Soleil direct : ${fr(total(got), 1)} h dans la journée. Détail dans le tableau.`);
  add('defs', {}).innerHTML = '<pattern id="sm-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0v4" class="sm-hatch"/></pattern>';
  for (const m of [0, 30, 60]) {
    add('line', { x1: L, x2: W - 6, y1: y(m), y2: y(m), class: 'sm-grid' });
    add('text', { x: L - 4, y: y(m) + 3.5, class: 'sm-tick', 'text-anchor': 'end' }, m === 60 ? '60 min' : String(m));
  }
  const w = PLOT / 24 - 2;
  got.forEach((v, h) => {
    if (was[h] > v + 0.5) add('rect', { x: x(h * 60) + 1.5, width: w - 1, y: y(was[h]), height: y(v) - y(was[h]), class: 'sm-lost' });
    if (v > 0.5) add('rect', { x: x(h * 60) + 1, width: w, y: y(v), height: 60 - y(v), class: 'sm-sun' });
  });
  hourAxis(add, H - 2);
  const cursor = add('line', { y1: 6, y2: 60, class: 'sm-cursor' });
  const at = (m: number) => { cursor.setAttribute('x1', String(x(m))); cursor.setAttribute('x2', String(x(m))); };
  at(minutes);
  const said = el('p', { class: 'sm-said mono' });
  const rest = `${fr(total(got), 1)} h de soleil direct${Math.abs(total(was) - total(got)) > 0.05 ? `, ${fr(total(was), 1)} h ${old === 'current' ? 'dans l’état actuel' : 'sur la parcelle vide'}` : ''}`;
  follow(node, (min) => { const h = Math.floor((min ?? 0) / 60); said.textContent = min === null ? rest : `${h} h à ${h + 1} h : ${fr(got[h])} min${Math.abs(was[h] - got[h]) > 0.5 ? ` (${name} : ${fr(was[h])})` : ''}`; });
  said.textContent = rest;
  const rows = [...got].map((v, h) => [`${h} h`, fr(v), fr(was[h])]).filter((_, h) => got[h] || was[h]);
  return { node: el('div', {}, said, node, table(['De', 'min de soleil', name], rows, 'Tableau heure par heure')), at };
}

/** Months across, legal hours down: when the sun reaches the point. */
export function yearCarpet(year: PointReading['year'], today: string, minutes: number): { node: HTMLElement; at: (day: string, minutes: number) => void } {
  const [top, row] = [14, 5];
  const [first, last] = [4, 23];
  const y = (h: number) => top + (h - first) * 2 * row;
  const H = y(last) + 4;
  const w = PLOT / 12;
  const { node, add } = svg(H, 'Soleil direct au fil de l’année : mois en colonnes, heure légale en lignes.');
  MONTHS.forEach((m, i) => add('text', { x: L + (i + 0.5) * w, y: 9, class: 'sm-tick', 'text-anchor': 'middle' }, m[0].toUpperCase()));
  for (const h of [6, 12, 18]) add('text', { x: L - 4, y: y(h) + 3.5, class: 'sm-tick', 'text-anchor': 'end' }, `${h} h`);
  const total = new Float64Array(12);
  for (const s of year) {
    const h = s.slot / 2 + offsetOf(`2025-${String(s.month + 1).padStart(2, '0')}-15`);
    const lit = s.sun > 0.75 ? 'full' : s.sun > 0.02 ? 'part' : 'none';
    total[s.month] += s.sun / 2;
    add('rect', { x: L + s.month * w + 0.5, y: y(h) + 0.25, width: w - 1, height: row - 0.5, class: `sm-c-${lit}` });
  }
  for (const h of [6, 12, 18]) add('line', { x1: L, x2: W - 6, y1: y(h), y2: y(h), class: 'sm-grid' });
  const mark = add('rect', { width: w, height: row, class: 'sm-here' });
  const at = (day: string, min: number) => {
    mark.setAttribute('x', String(L + (Number(day.slice(5, 7)) - 1) * w));
    mark.setAttribute('y', String(y(Math.floor(min / 30) / 2)));
    (mark as SVGElement).style.display = min / 60 < first || min / 60 >= last ? 'none' : '';
  };
  at(today, minutes);
  return {
    at,
    node: el('div', {}, node,
      el('ul', { class: 'wr-legend' }, ...([['full', 'soleil'], ['part', 'à travers un arbre'], ['none', 'à l’ombre']] as const).map(([c, t]) => el('li', {}, el('span', { class: `wr-key sm-b-${c}` }), t))),
      table(['Mois', 'h par jour'], [...total].map((v, i) => [MONTHS[i], fr(v, 1)]), 'Tableau par mois')),
  };
}

/** Whole degrees: the estimate is no finer. */
export function rangeText([a, b]: readonly [number, number]): string {
  const [lo, hi] = [Math.round(Math.min(a, b)), Math.round(Math.max(a, b))];
  const word = stressIn(a, b);
  return `${lo === hi ? fr(lo) : `${fr(lo)} à ${fr(hi)}`} °C selon le vent${word ? `, ${word}` : ''}`;
}

/** UTCI of the sunlit hours: here, between the two winds, and what the same hour would be wholly in the sun or in the shade. */
export function feltLines(felt: NonNullable<PointReading['felt']>, minutes: number): { node: HTMLElement; at: (minutes: number) => void } {
  const all = felt.flatMap((f) => (f ? [...(f.here ?? []), f.sun, f.shade].filter((v): v is number => v !== null) : []));
  if (!all.length) return { node: el('p', { class: 'srcline' }, 'Pas d’estimation ce jour-là : hors des limites du calcul, ou une valeur manque.'), at: () => {} };
  const lo = Math.min(0, Math.floor(Math.min(...all) / 10) * 10);
  const hi = Math.max(40, Math.ceil(Math.max(...all) / 10) * 10);
  const H = 116;
  const y = (v: number) => 100 - ((v - lo) / (hi - lo)) * 90;
  const { node, add } = svg(H, 'Confort heure par heure, de jour. Détail dans le tableau.');
  add('rect', { x: L, width: PLOT, y: y(26), height: y(9) - y(26), class: 'sm-calm' });
  for (const v of [lo, 9, 26, hi]) {
    add('line', { x1: L, x2: W - 6, y1: y(v), y2: y(v), class: 'sm-grid' });
    add('text', { x: L - 4, y: y(v) + 3.5, class: 'sm-tick', 'text-anchor': 'end' }, fr(v));
  }
  add('text', { x: W - 9, y: y(9) - 4, class: 'sm-tick', 'text-anchor': 'end' }, 'pas de stress thermique');
  for (const f of felt) {
    if (!f?.here) continue;
    const [a, b] = [Math.min(...f.here), Math.max(...f.here)];
    add('rect', { x: x(f.min) - PLOT / 48 + 1, width: PLOT / 24 - 2, y: y(b), height: Math.max(2, y(a) - y(b)), class: 'sm-felt-range' });
  }
  const path = (key: 'sun' | 'shade', cls: string) => {
    let d = '';
    let pen = 'M';
    for (const f of felt) {
      const v = f && f[key];
      if (v === null) { pen = 'M'; continue; }
      d += `${pen}${x(f!.min).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = 'L';
    }
    add('path', { d, class: cls });
  };
  path('sun', 'sm-line sm-in-sun');
  path('shade', 'sm-line sm-in-shade');
  hourAxis(add, H - 2);
  const cursor = add('line', { y1: 6, y2: 100, class: 'sm-cursor' });
  const said = el('p', { class: 'sm-said mono' });
  const span = (h: number) => `${h} h à ${h + 1} h`;
  const say = (min: number) => {
    // The recorded hour that ends at this minute or after it: the map's rule.
    const h = Math.max(0, Math.ceil(min / 60) - 1);
    const f = felt[h];
    cursor.setAttribute('x1', String(x(min)));
    cursor.setAttribute('x2', String(x(min)));
    said.textContent = `${span(h)} : ${f?.here ? rangeText(f.here) : 'pas d’estimation (soleil couché ou très bas, ou valeur absente)'}`;
  };
  let now = minutes;
  follow(node, (m) => say(m ?? now));
  say(now);
  const c = (v: number | null | undefined) => (v === null || v === undefined ? '—' : fr(v));
  return {
    at(m) { now = m; say(m); },
    node: el('div', {}, said, node,
      el('ul', { class: 'wr-legend' }, ...([['range', 'ici, selon le vent'], ['in-sun', 'en plein soleil, site dégagé'], ['in-shade', 'à l’ombre au même endroit']] as const).map(([k, t]) => el('li', {}, el('span', { class: `sm-key-line sm-k-${k}` }), t))),
      table(['Heure', 'ici', 'ici, presque sans vent', 'soleil', 'ombre', 'T rad.'], felt.flatMap((f, h) => (f ? [[span(h), c(f.here?.[0]), c(f.here?.[1]), c(f.sun), c(f.shade), c(f.mrt)]] : [])), 'Tableau heure par heure (°C)')),
  };
}
