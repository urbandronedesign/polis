/** Choosing and printing the field sheet. */

import './survey.css';
import type { ParcelDossier } from '../plu/fetch';
import { clear, el } from '../ui/dom';
import { openPage, pageHead } from '../ui/page';
import { makeFrame, polygons } from '../volume/frame';
import { fetchGround, type Ground } from './ground';
import { viewOf } from './plan';
import { printPages } from './print';
import { middle, PAPER, planPage, questionsPage, SHEET_SCALES, suitedScale, TOPICS, WINDOW, type SheetScale, type TopicId } from './sheet';

export const placeOf = (d: ParcelDossier, address = ''): string => [address.trim(), d.parcel.commune && !address.includes(d.parcel.commune) ? d.parcel.commune : ''].filter(Boolean).join(', ') || `Commune ${d.parcel.codeInsee}`;
export const fileSafe = (id: string): string => id.replace(/[^\w-]+/g, '-');

export function openFieldSheet(d: ParcelDossier, address = ''): void {
  // Around the middle of the parcel's box: found once in a first frame, then everything is measured from there.
  const [lon0, lat0] = polygonsPoint(d);
  const rough = makeFrame(lon0, lat0);
  const centre = rough.toLonLat(middle(polygons(d.parcel.geometry, rough)));
  const frame = makeFrame(...centre);
  const parcel = polygons(d.parcel.geometry, frame);
  let scale = suitedScale(parcel);
  const chosen = new Set<TopicId>(['tout']);
  let questions = true;
  let data: Ground | null = null;
  let turn = 0;

  const page = el('div', { class: 'sv-pages', tabindex: 0, 'aria-label': 'Aperçu des feuilles' });
  const state = el('p', { class: 'sv-state', role: 'status' });
  const print = el('button', { class: 'btn primary', type: 'button', onclick: () => printPages(sheets(), `releve-${fileSafe(d.parcel.id)}`, PAPER.w, PAPER.h, dialog) }, 'Imprimer ou PDF');
  const select = el('select', { class: 'inp', id: 'sv-scale', onchange: () => { scale = SHEET_SCALES[select.selectedIndex]; void load(); } },
    ...SHEET_SCALES.map((s) => el('option', { value: s, selected: s === scale }, `1:${s} · ${((WINDOW.w * s) / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 0 })} m de large`)));
  const topics = TOPICS.map((t) => {
    const tick = el('input', { type: 'checkbox', checked: chosen.has(t.id), onchange: () => { if (tick.checked) chosen.add(t.id); else chosen.delete(t.id); show(); } });
    return el('label', { class: 'sv-tick' }, tick, t.title);
  });
  const sides = el('li', {});
  const back = el('input', { type: 'checkbox', checked: true, onchange: () => { questions = back.checked; show(); } });
  const dialog = el('dialog', { class: 'sv', 'aria-labelledby': 'sv-title', onclose: () => { turn++; dialog.remove(); } },
    pageHead('sv-title', 'Feuille de relevé', () => dialog.close(), el('span', { class: 'muted page-of' }, `${placeOf(d, address)} · parcelle ${d.parcel.id}`)),
    el('div', { class: 'sv-main' },
      el('div', { class: 'sv-side' },
        el('ol', { class: 'sv-steps' },
          sides,
          el('li', {}, 'Dessinez au stylo foncé. Une lettre (A, B, C…) par endroit.'),
          el('li', {}, 'Photographiez la feuille entière, avec ses 4 coins.')),
        el('fieldset', {}, el('legend', {}, 'Une feuille par sujet'), ...topics),
        el('label', { class: 'sv-tick' }, back, 'Des questions au dos de chaque plan'),
        el('label', { for: 'sv-scale' }, 'Échelle'), select,
        print, state),
      page));

  function polygonsPoint(x: ParcelDossier): [number, number] {
    const g = x.parcel.geometry.coordinates as unknown;
    let p = g as unknown[];
    while (Array.isArray(p[0])) p = p[0] as unknown[];
    return [Number(p[0]), Number(p[1])];
  }
  function sheets(): string[] {
    const at = data?.buildings.ok ? data.buildings.at : new Date();
    const base = { parcelId: d.parcel.id, place: placeOf(d, address), parcel, centre, scale, data, readOn: at.toLocaleDateString('fr-FR') };
    const out = TOPICS.filter((t) => chosen.has(t.id)).flatMap((t, i) => {
      const one = { ...base, topic: t.id, sheet: i + 1 };
      // Each plan has its own back, for printing on both sides.
      return questions ? [planPage(one), questionsPage(one)] : [planPage(one)];
    });
    return out;
  }
  function show(): void {
    sides.textContent = questions ? 'Imprimez à 100 %, en recto verso (bord long) : les questions vont au dos de chaque plan.' : 'Imprimez à 100 %, d’un seul côté.';
    if (!data) return;
    const all = sheets();
    clear(page);
    page.innerHTML = all.join('');
    print.disabled = !all.length;
    const lost = !data.buildings.ok || !data.streets.ok;
    state.className = lost ? 'sv-state missing' : 'sv-state';
    state.replaceChildren(lost ? 'Une partie du fond n’a pas été récupérée auprès de l’IGN : la feuille le dit. ' : `${all.length} page${all.length > 1 ? 's' : ''} A4.`);
    if (lost) state.append(el('button', { class: 'btn', type: 'button', onclick: () => void load() }, 'Réessayer'));
  }
  async function load(): Promise<void> {
    const mine = ++turn;
    data = null;
    print.disabled = true;
    page.replaceChildren(el('p', { class: 'sv-wait' }, 'Récupération du plan auprès de l’IGN…'));
    const got = await fetchGround(frame, viewOf(WINDOW, scale), scale);
    if (mine !== turn) return;
    data = got;
    show();
  }
  openPage(dialog);
  void load();
}
export type { SheetScale };
