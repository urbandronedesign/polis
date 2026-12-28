/** « Le climat demain » : one small chart per indicator, the past beside the range between models. */

import './climate-future.css';
import { clear, el } from '../ui/dom';
import { change, CHANGE_TEXT, futureClimateAt, HORIZONS, INDICATORS, LIMITS, METHOD, METHOD_PAGE, PAST, RAIN, rangeText, ROUNDING, SOURCE, WARMING, type FutureClimate, type Horizon, type Indicator, type Row } from './data';

const fr = (v: number) => v.toLocaleString('fr-FR');
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);

/** One line of the chart: a hollow dot for the past, a bar for the range, a tick for its middle. In % of the width. */
function line(row: Row, h: Horizon, max: number, ind: Indicator): HTMLElement {
  const r = row.next[h];
  const at = (v: number) => `${(v / max) * 100}%`;
  const said = `${row.season ? `${cap(row.season)} : ` : ''}${fr(row.past)} en ${PAST}, ${rangeText(r, ind.unit)} vers ${h}, ${fr(r.mid)} au milieu des modèles`;
  return el('div', { class: 'cf-row' },
    row.season && el('span', { class: 'cf-season' }, cap(row.season)),
    el('div', { class: 'cf-track', role: 'img', 'aria-label': said },
      el('span', { class: 'cf-range', style: `left:${at(r.low)};width:calc(${at(r.high - r.low)} + 4px)` }),
      el('span', { class: 'cf-mid', style: `left:${at(r.mid)}` }),
      el('span', { class: 'cf-past', style: `left:${at(row.past)}` })),
    el('span', { class: 'cf-value' }, r.low === r.high ? fr(r.low) : `${fr(r.low)} à ${fr(r.high)}`));
}

function card(ind: Indicator, all: FutureClimate, h: Horizon): HTMLElement {
  const got = all[ind.id];
  const box = el('section', { class: 'cf-card', 'aria-label': ind.title }, el('h4', {}, ind.title), el('p', { class: 'srcline' }, ind.means, '. ', el('a', { href: ind.page, target: '_blank', rel: 'noopener' }, 'Source')));
  if (got.is === 'failed') { box.append(el('p', { class: 'missing' }, 'Non récupéré : data.gouv.fr ne répond pas. Cela ne veut pas dire « aucun ».')); return box; }
  if (got.is === 'uncovered') { box.append(el('p', { class: 'muted' }, 'Pas de donnée publiée pour cette commune avec ces seuils.')); return box; }
  // One axis for the three dates, so that changing the date moves the bars and not the scale.
  const max = Math.max(4, ...got.rows.flatMap((r) => [r.past, ...HORIZONS.map((x) => r.next[x].high)])) * 1.04;
  box.append(...got.rows.map((r) => line(r, h, max, ind)));
  if (!ind.seasonal) {
    const [r] = got.rows;
    box.append(el('p', { class: 'cf-say' }, `${rangeText(r.next[h], ind.unit)} vers ${h}, contre ${fr(r.past)} en ${PAST}. ${CHANGE_TEXT[change(r, h)]}`));
  } else {
    const net = got.rows.filter((r) => change(r, h) !== 'unclear');
    box.append(el('p', { class: 'cf-say' }, net.length
      ? `${net.map((r) => `${cap(r.season!)} : ${CHANGE_TEXT[change(r, h)].replace(/^T/, 't')}`).join(' ')}${net.length < got.rows.length ? ' Autres saisons : pas de changement net.' : ''}`
      : 'Dans les quatre saisons, la valeur passée est dans la fourchette : pas de changement net.'));
  }
  if (ind.id === RAIN) box.append(el('p', { class: 'srcline' }, ROUNDING));
  return box;
}

export interface FuturePanel {
  root: HTMLElement;
  /** The commune shown. Nothing is asked before the person opens the section. */
  update(insee: string | null): void;
}

export function futureClimatePanel(): FuturePanel {
  let insee: string | null = null;
  let got: FutureClimate | null = null;
  let turn = 0;
  let horizon: Horizon = 2050;
  const body = el('div', { class: 'cf-body' });
  const root = el('details', { class: 'rule cf', ontoggle: () => { if (root.open) void load(); } },
    el('summary', {}, el('span', {}, 'Le climat demain'), el('span', { class: 'rstatus' }, 'modèles, 2030 à 2100')), body);

  function draw(): void {
    clear(body);
    if (!got) return void body.append(el('p', { class: 'muted', role: 'status' }, 'Récupération des projections…'));
    const data = got;
    const chips = el('div', { class: 'cf-dates', role: 'group', 'aria-label': 'Date' }, ...HORIZONS.map((h) =>
      el('button', { class: h === horizon ? 'chip on' : 'chip', type: 'button', 'aria-pressed': String(h === horizon), onclick: () => { horizon = h; draw(); body.querySelector<HTMLElement>('.cf-dates .on')?.focus(); } }, `Vers ${h}`)));
    const name = Object.values(data).find((a) => a.is === 'ready');
    body.append(
      el('p', {}, `${name && name.is === 'ready' ? `${name.commune}, commune entière` : 'Commune entière'}. Si la France se réchauffe de ${WARMING[horizon]} depuis 1850-1900 (vers ${horizon}).`),
      chips,
      el('ul', { class: 'cf-key' },
        el('li', {}, el('i', { class: 'cf-past' }), `Passé (${PAST})`),
        el('li', {}, el('i', { class: 'cf-range' }), 'Écart entre les modèles'),
        el('li', {}, el('i', { class: 'cf-mid' }), 'Milieu des modèles')),
      ...INDICATORS.map((i) => card(i, data, horizon)));
    if (Object.values(data).some((a) => a.is === 'failed')) body.append(el('button', { class: 'btn', type: 'button', onclick: () => { got = null; void load(); } }, 'Réessayer'));
    body.append(
      el('div', { class: 'cf-limits' }, el('h4', {}, 'À savoir avant de l’utiliser'), el('ul', {}, ...LIMITS.map((l) => el('li', {}, l)))),
      el('p', { class: 'srcline' }, METHOD, ' ', el('a', { href: METHOD_PAGE, target: '_blank', rel: 'noopener' }, 'Rapport de Météo-France')),
      el('p', { class: 'srcline' }, `Source : ${SOURCE}`));
  }
  async function load(): Promise<void> {
    if (!insee || got) return;
    const mine = ++turn;
    draw();
    const answer = await futureClimateAt(insee);
    if (mine !== turn) return;
    got = answer;
    draw();
  }
  return {
    root,
    update(next) {
      if (next === insee) return;
      insee = next;
      got = null;
      turn++;
      if (root.open) void load();
      else clear(body);
    },
  };
}
