/** « Compter » : big buttons for a phone, a tablet or the table. The start, the length and each number are kept, nothing is extended to the day. */

import { el } from '../ui/dom';
import { line } from '../library/asset';
import { workKey } from '../project/pointer';
import type { Item } from './model';
import { goodTime, nowWall } from './time';

export const USUAL = ['À pied', 'À vélo', 'Voitures', 'Personnes assises'];
/** A battery that dies or a page closed by mistake must not cost ten minutes in the cold. */
const DRAFT = 'polis.comptage-en-cours';
/** One per project: who opens another project on the same parcel neither finds this count nor writes over it. */
const draftKey = (parcel: string) => `${DRAFT}.${workKey(parcel)}`;
const LONG = 6 * 3600_000;
interface Draft { parcel: string; from: number; time: string; names: string[]; n: number[]; aim: number }
export type Counted = Pick<Item, 'time' | 'timeBy' | 'text'> & { count: NonNullable<Item['count']> };

const readKey = (key: string, parcel: string): Draft | null => {
  try {
    const d = JSON.parse(localStorage.getItem(key) ?? 'null') as Draft | null;
    return d && d.parcel === parcel && goodTime(d.time) && Array.isArray(d.names) && Array.isArray(d.n) && Date.now() - d.from < LONG ? d : null;
  } catch { return null; }
};
function readDraft(parcel: string): Draft | null {
  localStorage.removeItem(DRAFT); // one for everybody, before: nobody knows whose it is
  const key = draftKey(parcel);
  const mine = readKey(key, parcel);
  if (mine) return mine;
  const alone = `${DRAFT}.${parcel}`;
  const d = key === alone ? null : readKey(alone, parcel);
  // The project got its name after the count was left. Or it is somebody else's: only the person knows.
  if (!d || !confirm(`Un comptage commencé à ${d.time.slice(11, 16).replace(':', ' h ')} sur cette parcelle, avant que le projet ait un nom, n’est pas fini. Est-ce le vôtre ?`)) return null;
  localStorage.removeItem(alone);
  return d;
}

/** `close`: the survey closes. The count is not ended: it is found again at the next « Compter » of the same project. */
export function openCounter(parcel: string, done: (c: Counted | null) => void): { close(): void } {
  const old = readDraft(parcel);
  let names = old?.names ?? [...USUAL];
  let aim = old?.aim ?? 10;
  let timer = 0;
  const box = el('dialog', { class: 'fd-dialog fd-count', 'aria-label': 'Compter' });
  const shut = () => { clearInterval(timer); box.close(); box.remove(); };
  const end = (c: Counted | null) => { shut(); done(c); };
  box.addEventListener('cancel', (e) => e.preventDefault());
  document.body.append(box);
  box.showModal();
  if (old) run(old); else setup();
  return { close: shut };

  function setup(): void {
    const add = el('input', { class: 'inp', type: 'text', maxlength: '40', placeholder: 'Autre : trottinettes, chiens…', 'aria-label': 'Autre chose à compter', 'data-add': '' });
    const more = () => { const v = line(add.value, 40); if (v && names.length < 8 && !names.includes(v)) { names = [...names, v]; setup(); box.querySelector<HTMLElement>('[data-add]')?.focus(); } };
    const len = el('select', { class: 'inp', 'aria-label': 'Durée prévue', onchange: () => { aim = Number(len.value); } }, ...[5, 10, 15, 30].map((m) => el('option', { value: String(m), selected: m === aim }, `${m} minutes`)));
    const paper = el('details', {}, el('summary', {}, 'Recopier un comptage fait sur papier'), paperForm());
    box.replaceChildren(
      el('h2', {}, 'Compter'),
      el('p', { class: 'muted' }, 'Restez au même endroit. Touchez un bouton à chaque passage. Comptez aussi à une autre heure, au même endroit, pour comparer.'),
      el('div', { class: 'fd-chips' }, ...names.map((n) => el('button', { type: 'button', class: 'btn', 'aria-label': `Ne pas compter « ${n} »`, onclick: () => { names = names.filter((x) => x !== n); setup(); } }, `${n}  ×`))),
      el('div', { class: 'fd-row' }, add, el('button', { type: 'button', class: 'btn', onclick: more }, 'Ajouter')),
      el('label', { class: 'fd-field' }, 'Durée prévue', len),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn primary', disabled: !names.length, onclick: () => run({ parcel, from: Date.now(), time: nowWall(), names, n: names.map(() => 0), aim }) }, 'Commencer'), el('button', { type: 'button', class: 'btn', onclick: () => end(null) }, 'Fermer')),
      paper);
  }

  function run(d: Draft): void {
    const clock = el('b', { class: 'mono fd-clock', role: 'timer' });
    const aimed = el('span', { class: 'muted', role: 'status' }, `sur ${d.aim} min`);
    let key = draftKey(parcel);
    const save = () => { try { localStorage.setItem(key, JSON.stringify(d)); } catch { /* full: it still counts */ } };
    save();
    const tick = () => {
      // The work gets its name while counting: the count goes with it. From one project to another it stays where it was.
      if (key === `${DRAFT}.${parcel}` && draftKey(parcel) !== key) { localStorage.removeItem(key); key = draftKey(parcel); save(); }
      const s = Math.floor((Date.now() - d.from) / 1000);
      clock.textContent = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
      const over = s >= d.aim * 60;
      if (over && !clock.classList.contains('done')) aimed.textContent = `durée prévue atteinte (${d.aim} min)`;
      clock.classList.toggle('done', over);
    };
    const big = d.names.map((name, i) => {
      const n = el('b', { class: 'mono' }, String(d.n[i]));
      const change = (by: number) => { d.n[i] = Math.max(0, d.n[i] + by); n.textContent = String(d.n[i]); save(); };
      // On the press, not on the lift: two people pass faster than a finger comes back up.
      const plus = el('button', { type: 'button', class: 'fd-big', onpointerdown: (e) => { if ((e as PointerEvent).button === 0) change(1); }, onclick: (e) => { if ((e as MouseEvent).detail === 0) change(1); } }, n, el('span', {}, name));
      return el('div', { class: 'fd-bigs' }, plus, el('button', { type: 'button', class: 'btn', 'aria-label': `${name} : retirer un`, onclick: () => change(-1) }, '− 1'));
    });
    box.replaceChildren(
      el('div', { class: 'fd-row' }, el('h2', { class: 'fd-grow' }, 'Comptage'), clock, aimed),
      el('div', { class: 'fd-grid' }, ...big),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn primary', onclick: () => {
        localStorage.removeItem(key);
        const minutes = Math.max(0.05, (Date.now() - d.from) / 60_000);
        end({ time: d.time, timeBy: 'appareil', text: '', count: { minutes: +minutes.toFixed(2), by: d.names.map((name, i) => ({ name, n: d.n[i] })) } });
      } }, 'Arrêter et garder'), el('button', { type: 'button', class: 'btn', onclick: () => { if (d.n.some(Boolean) && !confirm('Effacer ce comptage ?')) return; localStorage.removeItem(key); end(null); } }, 'Abandonner')),
      el('p', { class: 'muted' }, 'La durée gardée est la durée vraie, même si vous arrêtez avant.'));
    timer = window.setInterval(tick, 500);
    tick();
  }

  function paperForm(): HTMLElement {
    const time = el('input', { class: 'inp', type: 'datetime-local', value: nowWall().slice(0, 16), 'aria-label': 'Début' });
    const minutes = el('input', { class: 'inp', type: 'number', min: '1', max: '1440', value: '10', 'aria-label': 'Durée en minutes' });
    const each = names.map((n) => el('input', { class: 'inp', type: 'number', min: '0', max: '100000', 'aria-label': n }));
    const bad = el('p', { class: 'missing', hidden: true });
    return el('div', { class: 'fd-form' }, el('label', { class: 'fd-field' }, 'Début', time), el('label', { class: 'fd-field' }, 'Durée (minutes)', minutes),
      ...names.map((n, i) => el('label', { class: 'fd-field' }, n, each[i])), bad,
      el('button', { type: 'button', class: 'btn', onclick: () => {
        const m = Number(minutes.value);
        // An empty box is not zero: the thing was not counted, so it is left out.
        const by = names.flatMap((name, i) => (each[i].value === '' ? [] : [{ name, n: Math.round(Number(each[i].value)) }]));
        if (!goodTime(time.value) || !(m >= 1 && m <= 1440) || !by.length || by.some((b) => !(b.n >= 0))) { bad.hidden = false; bad.textContent = 'Il faut un début, une durée et au moins un nombre. Laissez vide ce qui n’a pas été compté ; écrivez 0 si vous n’avez vu personne.'; return; }
        end({ time: `${time.value.slice(0, 16)}:00`, timeBy: 'main', text: '', count: { minutes: m, by } });
      } }, 'Garder ces nombres'));
  }
}
