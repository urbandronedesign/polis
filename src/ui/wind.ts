/** Wind rose: petals point to where the wind comes FROM, north up. */

import { el, clear } from './dom';
import { isTouch } from './touch';
import { SEASONS, SECTORS, SPEEDS, mainSectors, roseOf, type Rose, type WindData } from '../data/wind';

const NS = 'http://www.w3.org/2000/svg';
const fr = (v: number, d = 1) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const kmh = (ms: number) => `${fr(ms)} m/s (${fr(ms * 3.6, 0)} km/h)`;
const className = (i: number) => (SPEEDS[i + 1] ? `${SPEEDS[i]} à ${SPEEDS[i + 1]} m/s` : `${SPEEDS[i]} m/s et plus`);

const R = 92;
const HOLE = 8;

function wedge(k: number, r0: number, r1: number, half: number): string {
  const p = (r: number, deg: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(r * Math.sin(a)).toFixed(2)} ${(-r * Math.cos(a)).toFixed(2)}`;
  };
  const [a, b] = [k * 22.5 - half, k * 22.5 + half];
  return `M${p(r0, a)}L${p(r1, a)}A${r1} ${r1} 0 0 1 ${p(r1, b)}L${p(r0, b)}A${r0} ${r0} 0 0 0 ${p(r0, a)}Z`;
}

/** `scale`: the % at the outer ring, the same for every season so roses compare. */
function draw(rose: Rose, scale: number, onSector: (k: number | null) => void): SVGSVGElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '-116 -112 232 224');
  svg.setAttribute('class', 'wr');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `Rose des vents. Secteurs les plus fréquents : ${mainSectors(rose).map((s) => `${s.name} ${fr(s.share)} %`).join(', ')}. Détail dans le tableau.`);
  const add = (tag: string, attrs: Record<string, string | number>, text?: string) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    if (text) n.textContent = text;
    svg.append(n);
    return n;
  };
  const r = (share: number) => HOLE + ((R - HOLE) * share) / scale;
  const step = scale > 12 ? 5 : scale > 6 ? 4 : 2;
  for (let v = step; v <= scale + 1e-9; v += step) add('circle', { r: r(v), class: 'wr-ring' });
  rose.sectors.forEach((s, k) => {
    let from = 0;
    s.classes.forEach((c, i) => {
      if (c > 0) add('path', { d: wedge(k, r(from), r(from + c), 9), class: `wr-c${i}` });
      from += c;
    });
  });
  for (let v = step; v <= scale + 1e-9; v += step) {
    const a = (101 * Math.PI) / 180;
    add('text', { x: r(v) * Math.sin(a), y: -r(v) * Math.cos(a), class: 'wr-pct' }, `${v} %`);
  }
  for (const [name, x, y] of [['N', 0, -99], ['E', 105, 4], ['S', 0, 108], ['O', -105, 4]] as const) add('text', { x, y, class: 'wr-dir' }, name);
  SECTORS.forEach((_, k) => {
    const hit = add('path', { d: wedge(k, 0.1, R, 11.25), class: 'wr-hit' });
    hit.addEventListener('pointerenter', () => onSector(k));
  });
  svg.addEventListener('pointerleave', (e) => { if (!isTouch(e)) onSector(null); }); // a finger that lifts leaves: what it read stays
  return svg;
}

/** The season buttons, shared by the wind rose and the climate charts. `null` = the whole year. */
export function seasonChips(onPick: (season: number | null) => void): { node: HTMLElement; mark: (season: number | null) => void } {
  const chips = ['Année', ...SEASONS].map((label, i) =>
    el('button', { class: 'chip', type: 'button', onclick: () => onPick(i === 0 ? null : i - 1) }, label));
  return {
    node: el('div', { class: 'wr-chips', role: 'group', 'aria-label': 'Saison' }, ...chips),
    mark: (season) => chips.forEach((c, i) => {
      const on = (season === null ? 0 : season + 1) === i;
      c.classList.toggle('on', on);
      c.setAttribute('aria-pressed', String(on));
    }),
  };
}

/** On its own (workshop), with its season buttons. */
export function windSection(d: WindData): HTMLElement {
  const view = windView(d);
  const chips = seasonChips((s) => { chips.mark(s); view.show(s); });
  view.node.querySelector('h3')!.after(chips.node);
  chips.mark(null);
  return view.node;
}

/** The rose without buttons: whoever holds the season calls `show`. */
export function windView(d: WindData): { node: HTMLElement; show: (season: number | null) => void } {
  const box = el('section', { class: 'wind' });
  const body = el('div', {});
  const peak = Math.max(...[null, 0, 1, 2, 3].map((s) => Math.max(...roseOf(d, s).sectors.map((x) => x.share))));
  const scale = Math.ceil(peak / 2) * 2;

  const show = (season: number | null) => {
    const rose = roseOf(d, season);
    const line = el('p', { class: 'wr-line mono' });
    const say = (k: number | null) => {
      const s = k === null ? null : rose.sectors[k];
      line.textContent = s
        ? `Vent de ${s.name} : ${fr(s.share)} % du temps, ${fr(s.meanMs)} m/s en moyenne`
        : `Surtout ${mainSectors(rose).map((x) => `${x.name} ${fr(x.share, 0)} %`).join(', ')}`;
    };
    say(null);
    clear(body);
    body.append(
      draw(rose, scale, say),
      line,
      el('ul', { class: 'wr-legend' }, ...SPEEDS.map((_, i) => el('li', {}, el('span', { class: `wr-key wr-b${i}` }), className(i)))),
      el('div', { class: 'kv' }, el('span', { class: 'k' }, 'Vitesse moyenne'), el('span', { class: 'v' }, kmh(rose.meanMs))),
      el('div', { class: 'kv' }, el('span', { class: 'k' }, 'Calme (moins de 1 m/s)'), el('span', { class: 'v' }, `${fr(rose.calm)} %`)),
      el('details', { class: 'rule' },
        el('summary', {}, el('span', {}, 'Tableau par secteur')),
        el('table', { class: 'wr-table' },
          el('thead', {}, el('tr', {}, ...['Vent de', '% du temps', 'm/s'].map((h) => el('th', { scope: 'col' }, h)))),
          el('tbody', {}, ...rose.sectors.map((s) => el('tr', {}, el('th', { scope: 'row' }, s.name), el('td', {}, fr(s.share)), el('td', {}, fr(s.meanMs))))))),
    );
  };
  box.append(
    el('h3', { class: 'eyebrow' }, d.measured ? 'Vent (mesuré en station)' : 'Vent (modèle météo)'),
    body,
    el('p', { class: 'srcline' }, 'Un pétale montre d’où vient le vent. ', el('a', { href: d.url, target: '_blank' }, d.source),
      `, ${d.period}${d.distanceKm === undefined ? '' : `, à ${fr(d.distanceKm)} km de la parcelle`}, ${fr(d.complete * 100, 0)} % des heures exploitables.`),
    el('p', { class: 'srcline' }, WIND_LIMIT));
  show(null);
  return { node: box, show };
}

export const WIND_LIMIT = 'Vent en site dégagé : les immeubles le dévient, le freinent ou l’accélèrent. '
  + 'Cette rose ne décrit ni la rue ni la cour, et ne remplace pas une étude de confort au vent.';

/** The same facts in words, for the exported dossier. */
export function windFacts(d: WindData): { label: string; value: string }[] {
  return [null, 0, 1, 2, 3].map((s) => {
    const r = roseOf(d, s);
    return {
      label: `Vent, ${s === null ? 'année' : SEASONS[s].toLowerCase()}`,
      value: `${mainSectors(r).map((x) => `${x.name} ${fr(x.share, 0)} %`).join(', ')} ; ${fr(r.meanMs)} m/s en moyenne ; calme ${fr(r.calm, 0)} %`,
    };
  });
}
