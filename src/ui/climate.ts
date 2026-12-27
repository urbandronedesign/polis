/**
 * The site's climate by season: figures, a sentence and four small charts, all from station measurements
 * (data/climate.ts). The charts are SVG text, so the panel, the large window and the printed dossier
 * share one drawing. One axis each; the chosen season stays full, the other months fade.
 */

import '../styles/climate.css';
import { el, clear } from './dom';
import { seasonChips, windView } from './wind';
import { SEASONS, type HourlyTemp } from '../data/wind';
import { MAX_KM, MONTHLY_PAGE, YEARS, monthsOf, normalOf, perDay, seasonOf, type Climate, type Key, type Months, type NoStation, type StationRef } from '../data/climate';
import { isTouch } from './touch';
import type { SiteData } from '../site/site';

const fr = (v: number, d = 1) => (Math.abs(v) < 0.05 && d === 1 ? 0 : v).toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const SPAN = ['décembre à février', 'mars à mai', 'juin à août', 'septembre à novembre'];
const years = (c: Climate) => `${c.from}-${c.to}`;

/** What a value of this series is called, and how it is printed. `day`: a total shown as hours a day. */
interface Row { key: Key; label: string; unit: string; digits?: number; day?: boolean }
const ROWS: Row[] = [
  { key: 'tm', label: 'Température moyenne', unit: '°C' },
  { key: 'tx', label: 'Maximum du jour, en moyenne', unit: '°C' },
  { key: 'tn', label: 'Minimum du jour, en moyenne', unit: '°C' },
  { key: 'high', label: 'Le plus chaud mesuré', unit: '°C' },
  { key: 'low', label: 'Le plus froid mesuré', unit: '°C' },
  { key: 'frost', label: 'Jours de gel (0 °C ou moins)', unit: 'j' },
  { key: 'hot', label: 'Jours à 30 °C ou plus', unit: 'j' },
  { key: 'tropical', label: 'Nuits à 20 °C ou plus', unit: 'j' },
  { key: 'rain', label: 'Pluie', unit: 'mm', digits: 0 },
  { key: 'rainDays', label: 'Jours de pluie (1 mm ou plus)', unit: 'j' },
  { key: 'sun', label: 'Soleil, par jour', unit: 'h', day: true },
  { key: 'humidity', label: 'Humidité relative de l’air', unit: '%', digits: 0 },
];

function valueOf(row: Row, months: Months | undefined, season: number | null): number | null {
  return daily(row, seasonOf(row.key, months, season), season);
}
const daily = (row: Row, v: number | null, season: number | null) => (v === null || !row.day ? v : perDay(v, monthsOf(season)));
const show = (row: Row, v: number) => `${fr(v, row.digits ?? 1)} ${row.unit}`;

/** The facts of a season in one paragraph. Only what was measured; no advice. */
export function seasonSentence(c: Climate, season: number | null): string {
  const get = (key: Key) => valueOf(ROWS.find((r) => r.key === key)!, c.series[key], season);
  const out: string[] = [];
  const [tm, tn, tx] = [get('tm'), get('tn'), get('tx')];
  if (tm !== null) {
    const normal = c.normals.series.tm;
    const was = normalOf('tm', normal, season);
    const gap = was === null ? null : Math.round((Math.round(tm * 10) / 10 - was) * 10) / 10;
    out.push(`${fr(tm)} °C en moyenne${tn === null || tx === null ? '' : `, de ${fr(tn)} °C au plus frais à ${fr(tx)} °C au plus chaud d’une journée moyenne`}`
      + (gap === null ? '.' : gap === 0 ? `, comme la normale ${normal!.period}.` : `, soit ${fr(Math.abs(gap))} °C de ${gap > 0 ? 'plus' : 'moins'} que la normale ${normal!.period}.`));
  }
  const days = (v: number | null, one: string, many = one) => (v === null ? null : v < 0.05 ? '' : v < 0.95 ? `moins d’un ${one} par an` : `${fr(v, 0)} ${Math.round(v) > 1 ? many : one}`);
  const counted = [days(get('frost'), 'jour de gel', 'jours de gel'), days(get('hot'), 'jour à 30 °C ou plus', 'jours à 30 °C ou plus')];
  const nights = get('tropical');
  if (nights !== null && nights >= 0.95) counted.push(`${fr(nights, 0)} ${Math.round(nights) > 1 ? 'nuits' : 'nuit'} sans descendre sous 20 °C`);
  const said = counted.filter(Boolean);
  if (said.length) out.push(`${cap(said.join(', '))}.`);
  else if (counted[0] === '' && counted[1] === '') out.push('Ni gel ni journée à 30 °C.');
  const [rain, wet] = [get('rain'), get('rainDays')];
  if (rain !== null) out.push(`${fr(rain, 0)} mm de pluie${wet === null ? '' : `, en ${fr(wet, 0)} jours`}.`);
  const sun = get('sun');
  if (sun !== null) out.push(`${fr(sun)} h de soleil par jour.`);
  return tie(out.join(' '));
}
/** A number never parts from its unit at the end of a line. */
const tie = (s: string) => s.replace(/(\d) (?=°C|mm|h\b|jours?|nuits?|km|m\b|%)/g, '$1\u00a0').replace(/ (?=[:;])/g, '\u00a0');

// --- Charts ------------------------------------------------------------------------

const W = 308;
const LEFT = 30;
const STEP = (W - LEFT - 2) / 12;
const mx = (m: number) => LEFT + STEP * m;
const px = (v: number) => v.toFixed(1);
const off = (m: number, season: number | null) => (monthsOf(season).includes(m) ? '' : ' class="cl-off"');

interface Chart {
  title: string;
  note: string;
  svg: (season: number | null) => string;
  legend: string;
  /** What the picture shows, in words. */
  rest: string;
  read: (month: number, row: number) => string;
  /** Plot area, for the cursor: top, height, number of rows. */
  plot: { top: number; height: number; rows: number };
}

const key = (mark: string, text: string) => `<li><svg viewBox="0 0 14 12" aria-hidden="true">${mark}</svg>${text}</li>`;
const monthLetters = (y: number, season: number | null) =>
  MONTHS.map((m, i) => `<text x="${px(mx(i + 0.5))}" y="${y}" text-anchor="middle"${season !== null && monthsOf(season).includes(i) ? ' class="cl-on"' : ''}>${m[0].toUpperCase()}</text>`).join('');
const frame = (height: number, title: string, inner: string) =>
  `<svg class="cl-svg" viewBox="0 0 ${W} ${height}" role="img" aria-label="${title}">${inner}<rect class="cl-cursor" visibility="hidden" rx="2"/></svg>`;

function temperature(c: Climate): Chart | null {
  const { tm, tx, tn, high, low } = c.series;
  if (!tm || !tx || !tn || !high || !low) return null;
  const top = 8;
  const height = 176;
  const max = Math.ceil((Math.max(...high) + 1) / 10) * 10;
  const min = Math.floor((Math.min(...low) - 1) / 10) * 10;
  const y = (v: number) => top + (height * (max - v)) / (max - min);
  let grid = '';
  for (let v = min; v <= max; v += 10)
    grid += `<line x1="${LEFT}" x2="${W}" y1="${px(y(v))}" y2="${px(y(v))}" class="${v === 0 ? 'cl-zero' : 'cl-grid'}"/><text x="${LEFT - 6}" y="${px(y(v) + 3.5)}" text-anchor="end">${fr(v, 0)}</text>`;
  const [warm, cold] = [tm.indexOf(Math.max(...tm)), tm.indexOf(Math.min(...tm))];
  return {
    title: 'Températures', note: `°C, ${years(c)}`,
    svg: (season) => frame(top + height + 18, 'Températures par mois', grid + tm.map((v, m) => {
      const x = mx(m + 0.5);
      return `<g${off(m, season)}><line x1="${px(x)}" x2="${px(x)}" y1="${px(y(high[m]))}" y2="${px(y(low[m]))}" class="cl-ext"/>`
        + `<rect x="${px(x - 6)}" width="12" y="${px(y(tx[m]))}" height="${px(y(tn[m]) - y(tx[m]))}" rx="3" class="cl-bar"/>`
        + `<line x1="${px(x - 8)}" x2="${px(x + 8)}" y1="${px(y(v))}" y2="${px(y(v))}" class="cl-gap"/><line x1="${px(x - 8)}" x2="${px(x + 8)}" y1="${px(y(v))}" y2="${px(y(v))}" class="cl-mean"/></g>`;
    }).join('') + monthLetters(top + height + 14, season)),
    legend: key('<rect x="2" width="10" height="12" rx="3" class="cl-bar"/>', 'du minimum au maximum d’un jour moyen')
      + key('<line x2="14" y1="6" y2="6" class="cl-mean"/>', 'moyenne') + key('<line x1="7" x2="7" y2="12" class="cl-ext"/>', 'extrêmes mesurés'),
    rest: `Mois le plus chaud : ${MONTHS[warm]}, ${fr(tm[warm])} °C en moyenne. Le plus froid : ${MONTHS[cold]}, ${fr(tm[cold])} °C.`,
    read: (m) => `${cap(MONTHS[m])} : ${fr(tm[m])} °C en moyenne, de ${fr(tn[m])} à ${fr(tx[m])} °C. Extrêmes ${fr(low[m])} et ${fr(high[m])} °C.`,
    plot: { top, height, rows: 1 },
  };
}

/** One column a month; a black line marks the official normal. */
function columns(c: Climate, k: 'rain' | 'sun'): Chart | null {
  const raw = c.series[k];
  if (!raw) return null;
  const each = (xs: number[]) => (k === 'sun' ? xs.map((v, m) => perDay(v, [m])) : xs);
  const v = each(raw);
  const official = c.normals.series[k];
  const n = official && !official.months.includes(null) ? each(official.months as number[]) : null;
  const top = 8;
  const height = 92;
  const peak = Math.max(...v, ...(n ?? []));
  const step = [1, 2, 5, 10, 20, 50, 100, 200].find((s) => peak / s <= 4) ?? 500;
  const max = Math.ceil(peak / step) * step;
  const y = (x: number) => top + (height * (max - x)) / max;
  const unit = k === 'rain' ? 'mm' : 'h par jour';
  const digits = k === 'rain' ? 0 : 1;
  let grid = '';
  for (let t = 0; t <= max; t += step)
    grid += `<line x1="${LEFT}" x2="${W}" y1="${px(y(t))}" y2="${px(y(t))}" class="${t ? 'cl-grid' : 'cl-zero'}"/><text x="${LEFT - 6}" y="${px(y(t) + 3.5)}" text-anchor="end">${fr(t, 0)}</text>`;
  const title = k === 'rain' ? 'Pluie' : 'Soleil';
  const [hi, lo] = [v.indexOf(Math.max(...v)), v.indexOf(Math.min(...v))];
  const at = c.other[k as Key];
  return {
    title, note: `${k === 'rain' ? 'mm par mois' : unit}, ${years(c)}${at ? `, station ${esc(at.name)}` : ''}`,
    svg: (season) => frame(top + height + 18, `${title} par mois`, grid + v.map((x, m) => {
      const [cx, h] = [mx(m + 0.5), height - (y(x) - top)];
      const r = Math.min(4, h);
      return `<g${off(m, season)}><path d="M${px(cx - 7)} ${top + height}v${px(r - h)}q0 ${px(-r)} ${px(r)} ${px(-r)}h${px(14 - 2 * r)}q${px(r)} 0 ${px(r)} ${px(r)}v${px(h - r)}z" class="cl-bar"/>`
        + (n ? `<line x1="${px(cx - 10)}" x2="${px(cx + 10)}" y1="${px(y(n[m]))}" y2="${px(y(n[m]))}" class="cl-gap"/><line x1="${px(cx - 10)}" x2="${px(cx + 10)}" y1="${px(y(n[m]))}" y2="${px(y(n[m]))}" class="cl-norm"/>` : '') + '</g>';
    }).join('') + monthLetters(top + height + 14, season)),
    legend: n ? key('<rect x="2" width="10" height="12" rx="3" class="cl-bar"/>', years(c)) + key('<line x2="14" y1="6" y2="6" class="cl-norm"/>', `normale ${official!.period}`) : '',
    rest: `${k === 'rain' ? 'Mois le plus arrosé' : 'Mois le plus ensoleillé'} : ${MONTHS[hi]}, ${fr(v[hi], digits)} ${unit}. ${k === 'rain' ? 'Le plus sec' : 'Le moins ensoleillé'} : ${MONTHS[lo]}, ${fr(v[lo], digits)} ${unit}.`,
    read: (m) => `${cap(MONTHS[m])} : ${fr(v[m], digits)} ${unit}${k === 'rain' && c.series.rainDays ? `, en ${fr(c.series.rainDays[m], 0)} jours` : ''}.${n ? ` Normale ${official!.period} : ${fr(n[m], digits)}.` : ''}`,
    plot: { top, height, rows: 1 },
  };
}

const HEAT = [5, 10, 15, 20, 25];
const heatClass = (v: number) => HEAT.filter((t) => v >= t).length;

function hours(h: HourlyTemp): Chart | null {
  const all = h.mean.flat();
  if (all.some((v) => v === null)) return null;
  const mean = h.mean as number[][];
  const [top, cell] = [4, 7.5];
  const best = (pick: (...n: number[]) => number) => {
    const v = pick(...(all as number[]));
    const m = mean.findIndex((r) => r.includes(v));
    return `${MONTHS[m]} vers ${mean[m].indexOf(v)} h, ${fr(v)} °C`;
  };
  const used = [...new Set((all as number[]).map(heatClass))].sort((a, b) => a - b);
  const name = (k: number) => (k === 0 ? `moins de ${HEAT[0]}` : k === HEAT.length ? `${HEAT[k - 1]} et plus` : `${HEAT[k - 1]} à ${HEAT[k]}`);
  return {
    title: 'Température au fil du jour', note: `°C, moyenne de chaque heure, ${h.period}`,
    svg: (season) => frame(top + 24 * cell + 18, 'Température par heure et par mois',
      [0, 6, 12, 18].map((t) => `<text x="${LEFT - 6}" y="${px(top + cell * (t + 0.5) + 3.5)}" text-anchor="end">${t} h</text>`).join('')
      + mean.map((row, m) => `<g${off(m, season)}>${row.map((v, t) => `<rect x="${px(mx(m) + 0.5)}" y="${px(top + cell * t + 0.5)}" width="${px(STEP - 1)}" height="${px(cell - 1)}" class="cl-h${heatClass(v)}"/>`).join('')}</g>`).join('')
      + monthLetters(top + 24 * cell + 14, season)),
    legend: used.map((k) => key(`<rect width="14" height="12" class="cl-h${k}"/>`, name(k))).join(''),
    rest: `Le plus frais : ${best(Math.min)} en moyenne. Le plus chaud : ${best(Math.max)}.`,
    read: (m, t) => `${cap(MONTHS[m])}, ${t} h (heure légale) : ${fr(mean[m][t])} °C en moyenne.`,
    plot: { top, height: 24 * cell, rows: 24 },
  };
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
type Hourly = SiteData['hourly'];
const chartsOf = (c: Climate, h: Hourly) =>
  [temperature(c), columns(c, 'rain'), columns(c, 'sun'), h && h !== 'missing' ? hours(h) : null].filter((x): x is Chart => !!x);

/** Pointer or arrow keys move one cursor; the line below the chart reads it out. */
function figure(chart: Chart): { node: HTMLElement; show: (season: number | null) => void } {
  const read = el('p', { class: 'cl-read mono', role: 'status' }, tie(chart.rest));
  const plot = el('div', { class: 'cl-plot', tabindex: 0, role: 'group', 'aria-label': `${chart.title}. ${chart.rest} Flèches du clavier : lire chaque mois${chart.plot.rows > 1 ? ' et chaque heure' : ''}.` });
  let at: [number, number] | null = null;
  const { top, height, rows } = chart.plot;
  const move = (next: [number, number] | null) => {
    at = next;
    const cursor = plot.querySelector('.cl-cursor')!;
    cursor.setAttribute('visibility', at ? 'visible' : 'hidden');
    if (at) {
      const box = { x: mx(at[0]), y: top + (height / rows) * at[1], width: STEP, height: height / rows };
      for (const [k, v] of Object.entries(box)) cursor.setAttribute(k, px(v));
    }
    const text = tie(at ? chart.read(...at) : chart.rest);
    if (read.textContent !== text) read.textContent = text;
  };
  const readAt = (e: PointerEvent) => {
    const box = plot.getBoundingClientRect();
    const k = W / box.width;
    const [x, y] = [(e.clientX - box.left) * k, (e.clientY - box.top) * k];
    if (x < LEFT) return move(null);
    move([Math.min(11, Math.floor((x - LEFT) / STEP)), Math.max(0, Math.min(rows - 1, Math.floor(((y - top) / height) * rows)))]);
  };
  plot.addEventListener('pointermove', readAt);
  // A tap moves nowhere, and a finger that lifts also leaves: what it read stays.
  plot.addEventListener('pointerdown', readAt);
  plot.addEventListener('pointerleave', (e) => { if (!isTouch(e)) move(null); });
  plot.addEventListener('blur', () => move(null));
  plot.addEventListener('keydown', (e) => {
    const step = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, [number, number]>)[e.key];
    if (!step || (step[1] && rows === 1)) return;
    e.preventDefault();
    move(at ? [(at[0] + step[0] + 12) % 12, (at[1] + step[1] + rows) % rows] : [0, rows > 1 ? 12 : 0]);
  });
  return {
    node: el('figure', { class: 'cl-fig' },
      el('figcaption', {}, chart.title, ' ', el('span', { html: chart.note })),
      plot,
      chart.legend && el('ul', { class: 'cl-legend', html: chart.legend }),
      read),
    show: (season) => {
      plot.innerHTML = chart.svg(season);
      move(at);
    },
  };
}

// --- Tables --------------------------------------------------------------------------

const NOT_MEASURED = 'non mesuré';
function normalText(c: Climate, row: Row, season: number | null): string {
  const n = c.normals.series[row.key];
  const v = daily(row, normalOf(row.key, n, season), season);
  if (v !== null) return `${show(row, v)}${n!.period === '1991-2020' ? '' : ` (${n!.period})`}`;
  return c.normalsMissing.includes(row.key) ? 'non récupérée' : 'non publiée';
}

function figures(c: Climate, season: number | null): HTMLElement {
  return el('table', { class: 'cl-table' },
    el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, season === null ? 'Par an' : 'Par saison'), el('th', { scope: 'col' }, `Mesuré ${years(c)}`), el('th', { scope: 'col' }, 'Normale 1991-2020'))),
    el('tbody', {}, ...ROWS.map((row) => {
      const v = valueOf(row, c.series[row.key], season);
      const n = normalText(c, row, season);
      return el('tr', {}, el('th', { scope: 'row' }, row.label), el('td', {}, v === null ? el('small', {}, NOT_MEASURED) : show(row, v)),
        el('td', {}, /^non /.test(n) ? el('small', {}, n) : n));
    })));
}

/** The charts as rows: head, then one line a month. */
function monthTable(c: Climate): { head: string[]; rows: string[][] } {
  const rows = ROWS.filter((r) => c.series[r.key]);
  const normals = ROWS.filter((r) => (r.key === 'rain' || r.key === 'sun') && c.series[r.key] && c.normals.series[r.key]);
  const cellOf = (r: Row, xs: Months, m: number) => (xs[m] === null ? 'non publiée' : fr(r.day ? perDay(xs[m]!, [m]) : xs[m]!, r.digits ?? 1));
  return {
    head: ['Mois', ...rows.map((r) => `${r.label} (${r.unit})`), ...normals.map((r) => `${r.label}, normale ${c.normals.series[r.key]!.period} (${r.unit})`)],
    rows: MONTHS.map((name, m) => [cap(name), ...rows.map((r) => cellOf(r, c.series[r.key]!, m)), ...normals.map((r) => cellOf(r, c.normals.series[r.key]!.months, m))]),
  };
}

function table({ head, rows }: { head: string[]; rows: string[][] }): HTMLElement {
  return el('div', { class: 'cl-scroll', tabindex: 0, role: 'group', 'aria-label': 'Tableau, défile sur le côté' }, el('table', { class: 'cl-table' },
    el('thead', {}, el('tr', {}, ...head.map((h) => el('th', { scope: 'col' }, h)))),
    el('tbody', {}, ...rows.map((r) => el('tr', {}, ...r.map((x, i) => (i ? el('td', {}, x) : el('th', { scope: 'row' }, x))))))));
}
const fold = (name: string, inner: () => HTMLElement) => {
  const d = el('details', { class: 'rule' }, el('summary', {}, el('span', {}, name)));
  d.addEventListener('toggle', () => { if (d.open && d.children.length === 1) d.append(inner()); });
  return d;
};

// --- Words about the source --------------------------------------------------------------

const height = (s: StationRef) => `${fr(s.alt, 0)} m d’altitude${s.dAlt === null ? '' : s.dAlt === 0 ? ', comme la parcelle' : ` (${fr(Math.abs(s.dAlt), 0)} m plus ${s.dAlt > 0 ? 'haut' : 'bas'} que la parcelle)`}`;
const place = (s: StationRef) => `station ${s.name}, à ${fr(s.km)} km de la parcelle, ${height(s)}`;
const list = (xs: string[]) => (xs.length > 1 ? `${xs.slice(0, -1).join(', ')} et ${xs[xs.length - 1]}` : xs[0]);
const inDeps = (deps: string[]) => (deps.length > 1 ? `les départements ${list(deps)}` : `le département ${deps[0]}`);

export const CLIMATE_MISSING = 'Climat mesuré non récupéré : les fichiers de Météo-France ne répondent pas. Cherchez de nouveau l’adresse pour réessayer.';
export const noStation = (n: NoStation) => n.unpublished ? 'Météo-France ne publie pas de relevés mensuels en accès libre pour ce territoire.' : `Aucune station de Météo-France assez complète à moins de ${MAX_KM} km, dans ${inDeps(n.deps)}.`;
export const CLIMATE_LIMIT = 'Une station mesure l’air en site dégagé. En ville dense il fait plus chaud, surtout la nuit (îlot de chaleur urbain) ; une cour, une rue ou un versant diffèrent encore.';

/** Everything a reader needs to judge the figures, line by line. */
export function climateNotes(c: Climate, h?: Hourly): string[] {
  const out = [
    `Mesures de Météo-France, ${place(c.main)}. Moyennes des ${YEARS} années ${years(c)}, ${fr(c.complete * 100, 0)} % des mois exploitables. Licence Ouverte.`,
  ];
  for (const [k, name] of [['sun', 'Soleil'], ['humidity', 'Humidité']] as const) {
    const o = c.other[k];
    if (o) out.push(`${name} : non mesuré à ${c.main.name}, valeurs de la ${place(o)}.`);
    else if (!c.series[k]) out.push(`${name} : aucune station assez complète à moins de ${MAX_KM} km, dans ${inDeps(c.deps)}.`);
  }
  if (h === null) out.push('Température heure par heure : lue à Paris seulement. Ailleurs, le fichier horaire du département est trop lourd.');
  if (h === 'missing') out.push('Température heure par heure non récupérée : le fichier horaire n’a pas répondu.');
  if (h === undefined) out.push('Température heure par heure : pas encore chargée.');
  const lost = c.normalsMissing;
  if (lost.length === 1 && lost[0] === 'sun' && c.other.sun) out.push(`Normale d’ensoleillement non récupérée : la fiche de ${c.other.sun.name} n’a pas répondu.`);
  if (lost.includes('tm')) out.push('Normales officielles non récupérées : la fiche de la station n’a pas répondu.');
  else if (Object.keys(c.normals.series).length) out.push('Normales : fiche climatologique officielle de la station. Elle ne publie ni les nuits à 20 °C, ni l’humidité.');
  else out.push('Météo-France ne publie pas de fiche de normales pour cette station.');
  if (c.main.dAlt !== null && Math.abs(c.main.dAlt) >= 100) out.push('Écart d’altitude important : les températures ne sont pas corrigées. Il fait en moyenne environ 0,6 °C de moins par 100 m de montée.');
  if (/^9[78]/.test(c.main.id)) out.push('Outre-mer : ces saisons sont celles du calendrier de métropole.');
  out.push(CLIMATE_LIMIT);
  return out.map(tie);
}

// --- The panel ---------------------------------------------------------------------------

/** Kept while the dossier is redrawn (the wind arrives after the climate). */
let chosen: number | null = null;

/** One season selector for the climate and the wind below it. */
export function seasonsSection(site: SiteData, large = false): HTMLElement {
  const { climate, wind, hourly } = site;
  const c = climate?.kind === 'measured' ? climate : null;
  const shows: ((season: number | null) => void)[] = [];
  const chips = seasonChips((s) => pick(s));
  const pick = (s: number | null) => {
    if (!large) chosen = s;
    chips.mark(s);
    for (const f of shows) f(s);
  };
  const box = el('section', { class: 'cl' });
  if (!large) box.append(el('h3', { class: 'eyebrow' }, c ? 'Climat par saison (mesuré en station)' : 'Climat par saison'));
  if (c || wind) box.append(chips.node);
  if (climate === undefined) box.append(el('p', { class: 'srcline' }, 'Climat : chargement des mesures…'));
  else if (climate === null) box.append(el('p', { class: 'missing' }, CLIMATE_MISSING));
  else if (climate.kind === 'none') box.append(el('p', { class: 'muted' }, noStation(climate)));
  else {
    const say = el('p', { class: 'cl-say' });
    const facts = el('div', {});
    const charts = chartsOf(climate, hourly).map(figure);
    shows.push((s) => {
      say.replaceChildren(el('b', {}, s === null ? 'Année.' : `${SEASONS[s]} (${SPAN[s]}).`), ` ${seasonSentence(climate, s)}`);
      clear(facts);
      facts.append(figures(climate, s));
    }, ...charts.map((x) => x.show));
    const figs = el('div', { class: 'cl-figs' }, ...charts.map((x) => x.node), large && facts);
    box.append(say);
    if (!large) box.append(facts);
    box.append(figs,
      fold('Tableau par mois', () => table(monthTable(climate))));
    if (hourly && hourly !== 'missing') {
      box.append(fold('Tableau par heure', () => table({
        head: ['Heure', ...MONTHS.map(cap)],
        rows: Array.from({ length: 24 }, (_, t) => [`${t} h`, ...hourly.mean.map((r) => (r[t] === null ? 'incomplet' : fr(r[t]!)))]),
      })));
    }
    if (!large) box.append(el('button', { class: 'btn', type: 'button', style: 'margin:12px 0', onclick: () => openLarge(site) }, 'Agrandir les graphiques'));
    box.append(...climateNotes(climate, hourly).map((t, i) => el('p', { class: 'srcline' }, t,
      i === 0 && ' ', i === 0 && el('a', { href: climate.main.url, target: '_blank' }, climate.main.url === MONTHLY_PAGE ? 'Données' : 'Fiche de la station'),
      i === 0 && climate.main.url !== MONTHLY_PAGE && ', ', i === 0 && climate.main.url !== MONTHLY_PAGE && el('a', { href: MONTHLY_PAGE, target: '_blank' }, 'données mensuelles'), i === 0 && '.')));
  }
  if (large) { pick(chosen); return box; }
  if (wind) {
    const view = windView(wind);
    shows.push(view.show);
    box.append(view.node);
  } else {
    box.append(wind === null ? el('p', { class: 'missing' }, 'Vent : données non récupérées.')
      : el('p', { class: 'srcline', style: 'margin-top:18px' }, 'Vent : chargement des mesures…'));
  }
  pick(chosen);
  return box;
}

function openLarge(site: SiteData): void {
  const close = el('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Fermer');
  const dialog = el('dialog', { class: 'cl-dialog', 'aria-labelledby': 'cl-title' },
    el('div', { class: 'cl-dialog-head' }, el('h2', { id: 'cl-title' }, 'Climat par saison (mesuré en station)'), close),
    seasonsSection(site, true));
  dialog.addEventListener('close', () => dialog.remove());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
}

// --- The exported dossier -------------------------------------------------------------------

/** Seasons side by side, for paper. */
export function seasonTable(c: Climate): { head: string[]; rows: string[][] } {
  const all = [null, 0, 1, 2, 3];
  return {
    head: [`Mesuré ${years(c)}`, 'Année', ...SEASONS, 'Normale annuelle'],
    rows: ROWS.map((row) => [`${row.label} (${row.unit})`,
      ...all.map((s) => { const v = valueOf(row, c.series[row.key], s); return v === null ? NOT_MEASURED : fr(v, row.digits ?? 1); }),
      normalText(c, row, null).replace(` ${row.unit}`, '')]),
  };
}
export const climateSentences = (c: Climate) => [null, 0, 1, 2, 3].map((s) => `${s === null ? 'Année' : `${SEASONS[s]} (${SPAN[s]})`} : ${seasonSentence(c, s)}`);
/** The charts for the printed page: same drawings, whole year, what they show written below. */
export const climateFigures = (c: Climate, h: Hourly) => chartsOf(c, h).map((x) => ({
  html: `<figure class="cl-fig"><figcaption>${x.title} <span>${x.note}</span></figcaption>${x.svg(null)}${x.legend ? `<ul class="cl-legend">${x.legend}</ul>` : ''}<p class="cl-read">${tie(x.rest)}</p></figure>`,
}));
