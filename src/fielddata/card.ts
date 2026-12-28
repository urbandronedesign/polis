/** What a touch on the map answers: one card, that turns to face the other side of the table. */

import { el } from '../ui/dom';
import { KINDS, sayWhere, type Item } from './model';
import { details, headline, perHour, sameSpot } from './show';
import { hourOf, sayHour } from './time';

export interface CardOptions { url(i: Item, which: 'file' | 'ink'): Promise<string | null>; /** Null: only read here. */ edit: ((id: string) => void) | null; close(): void; open(id: string): void }

export function createCard(o: CardOptions) {
  const root = el('section', { class: 'fd-card', 'aria-label': 'Observation', hidden: true });
  let turned = false;
  function show(i: Item | null, all: Item[]): void {
    root.hidden = !i;
    if (!i) return root.replaceChildren();
    const beside = i.where ? all.filter((x) => x.where && Math.hypot(x.where.at[0] - i.where!.at[0], x.where.at[1] - i.where!.at[1]) < 4e-5) : [];
    const at = beside.findIndex((x) => x.id === i.id);
    const go = (by: number) => o.open(beside[(at + by + beside.length) % beside.length].id);
    const img = i.file && i.kind !== 'entretien' ? el('img', { class: 'fd-card-pic', alt: '', draggable: 'false' }) : null;
    if (img) void o.url(i, 'file').then((u) => { if (u) img.src = u; else img.remove(); });
    const counts = i.count ? sameSpot(i, all) : [];
    root.classList.toggle('turned', turned);
    root.replaceChildren(...[
      el('p', { class: 'eyebrow' }, i.before ? 'Prévision, avant la visite' : `Observation · ${KINDS[i.kind]}`), img,
      el('h3', {}, headline(i)),
      i.text && (i.kind === 'entretien' ? el('blockquote', {}, i.text.length > 400 ? `${i.text.slice(0, 400)}…` : i.text) : el('p', {}, i.text.length > 400 ? `${i.text.slice(0, 400)}…` : i.text)),
      ...details(i).filter((d) => !d.startsWith('Prévision')).map((d) => el('p', { class: 'fd-det' }, d)),
      counts.length > 1 && bars(counts),
      el('p', { class: 'srcline' }, `${sayWhere(i)}.`),
      el('div', { class: 'fd-row' }, o.edit && el('button', { type: 'button', class: 'btn', onclick: () => o.edit!(i.id) }, 'Modifier'),
        el('button', { type: 'button', class: 'btn', onclick: () => { turned = !turned; root.classList.toggle('turned', turned); } }, 'Tourner la fiche'),
        beside.length > 1 && el('button', { type: 'button', class: 'btn', onclick: () => go(1) }, `Suivante ici (${at + 1}/${beside.length})`),
        el('button', { type: 'button', class: 'btn', onclick: o.close }, 'Fermer')),
    ].filter((x): x is HTMLElement => !!x));
  }
  /** Counts of one place side by side, brought to one hour so that 5 and 15 minutes compare. */
  function bars(list: Item[]): HTMLElement {
    const names = [...new Set(list.flatMap((i) => i.count!.by.map((b) => b.name)))].slice(0, 5);
    const top = Math.max(1, ...list.flatMap((i) => perHour(i).map((b) => b.n)));
    return el('div', { class: 'fd-bars' }, el('p', {}, el('b', {}, `${list.length} comptages ici`), ', ramenés à une heure pour être comparés'),
      ...names.map((n) => el('div', {}, el('span', {}, n), ...list.map((i) => {
        const b = perHour(i).find((x) => x.name === n);
        return el('div', { class: 'fd-bar' }, el('span', { class: 'mono' }, i.time ? sayHour(Math.floor(hourOf(i.time))) : '?'), b ? el('i', { style: `width:${(b.n / top) * 55}%` }) : el('i', { class: 'none' }), el('span', { class: 'mono' }, b ? `${b.n}/h` : 'non compté'));
      }))),
      el('p', { class: 'srcline' }, `Calculé sur des comptages de quelques minutes : entre ces heures, et les autres jours, on ne sait pas.`));
  }
  return { root, show };
}
