/** Field sheet, future climate and synthesis: one block for the Site step, kept from one redraw of the panel to the next. */

import './survey.css';
import { futureClimatePanel } from '../climate-future/panel';
import { futureClimateAt, futureLines } from '../climate-future/data';
import { offerShown, offerStudentWork, type StudentPoint } from '../document/facts';
import type { ParcelDossier } from '../plu/fetch';
import { applyFigures, figuresHidden, hideFigures } from './figures';
import type { SiteData } from '../site/site';
import { isBlank, loadSynthesis } from '../synthesis-sheet/model';
import { fieldObservations } from '../synthesis-sheet/observations';
import type { SynthesisHost } from '../synthesis-sheet/view';
import { el } from '../ui/dom';

export interface FieldworkHost {
  /** What was typed in the search field. */
  address(): string;
  onBrief(sentences: string): void;
  /** To see the shade hour by hour. */
  onVolume?(): void;
}
export interface Fieldwork {
  /** The same element each time: what is open in it stays open. */
  root: HTMLElement;
  /** « Prévoir d'abord », for the top of the Site step, above the figures. */
  first: HTMLElement;
  update(dossier: ParcelDossier | null, site: SiteData | null): void;
  openSynthesis(): void;
  openSheet(): void;
}

export function createFieldwork(h: FieldworkHost): Fieldwork {
  let dossier: ParcelDossier | null = null;
  let site: SiteData | null = null;
  const future = futureClimatePanel();
  const host = (): SynthesisHost | null => {
    const d = dossier;
    return d && { dossier: d, site: () => (dossier === d ? site : null), address: h.address(), onBrief: h.onBrief, onVolume: h.onVolume, hidden: () => figuresHidden(d.parcel.id), showFigures: () => conceal(d.parcel.id, false) };
  };
  const failed = (what: string) => (e: Error) => { say.className = 'missing'; say.textContent = `${what} : ouverture impossible (${e.message}).`; };
  const say = el('p', { class: 'srcline', role: 'status' });
  const button = (label: string, run: () => void, primary = false) => el('button', { class: primary ? 'btn primary' : 'btn', type: 'button', onclick: run }, label);
  const synthesis = (tab: 'ecrire' | 'comparer') => { const x = host(); if (x) void import('../synthesis-sheet/view').then((m) => m.openSynthesis(x, tab)).catch(failed('Synthèse')); };
  const sheet = () => { const d = dossier; if (d) void import('./dialog').then((m) => m.openFieldSheet(d, h.address())).catch(failed('Feuille de relevé')); };
  const first = el('section', { class: 'fw fw-first' });
  function drawFirst(): void {
    const id = dossier?.parcel.id;
    const hidden = !!id && figuresHidden(id);
    const inside = first.contains(document.activeElement);
    first.replaceChildren(
      el('h3', { class: 'eyebrow' }, 'Prévoir d’abord'),
      el('p', { role: 'status' }, hidden ? 'Les chiffres du site sont cachés. Ils reviennent quand vous avez ouvert les cases « Soleil » et « Vent ».' : 'D’où viendront le soleil, le vent et le bruit ? Écrivez-le avant de lire les chiffres.'),
      el('div', { class: 'actions fw-do' }, ...(hidden
        ? [button('Écrire mes prévisions', () => synthesis('comparer'), true), button('Montrer les chiffres', () => { if (id) conceal(id, false); })]
        : [button('Cacher les chiffres et prévoir', () => { if (id) { conceal(id, true); synthesis('comparer'); } })])));
    if (inside) first.querySelector('button')?.focus();
  }
  function conceal(id: string, hide: boolean): void {
    hideFigures(id, hide);
    applyFigures(dossier?.parcel.id ?? null);
    drawFirst();
  }
  const root = el('section', { class: 'fw' },
    el('h3', { class: 'eyebrow' }, 'Sur le terrain, et votre synthèse'),
    el('p', {}, 'Prévoyez, allez voir, puis concluez avec vos mots.'),
    el('div', { class: 'actions fw-do' },
      button('1. Mes prévisions', () => synthesis('comparer')),
      button('2. Imprimer la feuille de relevé', sheet),
      button('3. Écrire ma synthèse', () => synthesis('ecrire'))),
    say, future.root);
  // For the document: what was noted on site. Notes held back for lack of consent stay out (`fieldObservations`).
  // Offered apart from the synthesis, so that an unreadable one does not take the other with it.
  offerStudentWork((parcelId) => {
    const notes = fieldObservations(parcelId).list.map((o) => ({ id: o.id, text: o.text, ...(o.day ? { date: o.day } : {}), ...(o.text.startsWith('Mesuré sur place') ? { measured: true } : {}) }));
    return notes.length ? { notes, points: [] } : null;
  });
  // The student's sentences as written, their board, and the future climate.
  offerStudentWork(async (parcelId) => {
    const x = host();
    const s = x?.dossier.parcel.id === parcelId ? loadSynthesis(parcelId) : null;
    if (!x || !s || isBlank(s)) return null;
    const kinds = { forces: 'atout', contraintes: 'contrainte', questions: 'question' } as const;
    const points = (['forces', 'contraintes', 'questions'] as const).flatMap((c) => s.entries[c].flatMap((e, i): StudentPoint[] => (e.text.trim() ? [{ id: `${c}-${i + 1}`, kind: kinds[c], text: e.text.trim() }] : [])));
    const svg = points.length ? await import('../synthesis-sheet/view').then((m) => m.savedBoard(x)) : null;
    return { notes: [], points, sheet: svg ? { title: 'Ma synthèse du site', svg, format: 'A3' } : null };
  });
  offerShown(async (parcelId) => (dossier?.parcel.id === parcelId ? futureLines(await futureClimateAt(dossier.parcel.codeInsee)) : []));
  drawFirst();
  return {
    root, first,
    openSynthesis: () => synthesis('ecrire'),
    openSheet: sheet,
    update(d, s) {
      const other = d?.parcel.id !== dossier?.parcel.id;
      dossier = d;
      site = s;
      if (other) { applyFigures(d?.parcel.id ?? null); drawFirst(); }
      future.update(d?.parcel.codeInsee ?? null);
    },
  };
}
