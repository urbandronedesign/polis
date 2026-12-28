/** The window where the student writes: « Ma synthèse » and « Prévoir, mesurer, comparer ». */

import '../survey/survey.css';
import './synthesis-sheet.css';
import { buildFacts, KINDS, shownNow, type Fact, type Shown } from '../document/facts';
import { futureClimateAt, futureLines } from '../climate-future/data';
import { glue } from '../context/sheet';
import type { ParcelDossier } from '../plu/fetch';
import type { SiteData } from '../site/site';
import { fileSafe, placeOf } from '../survey/dialog';
import { fetchGround } from '../survey/ground';
import { fitScale, viewOf } from '../survey/plan';
import { printPages } from '../survey/print';
import { middle } from '../survey/sheet';
import { el } from '../ui/dom';
import { openPage, pageHead } from '../ui/page';
import { centroid } from '../data/geometry';
import { makeFrame, polygons, type Pt } from '../volume/frame';
import { BOARD, BOARD_SCALES, comparedBoard, hasCompared, MAP, synthesisBoard, written, type BoardOptions } from './board';
import { fieldObservations, type Observation } from './observations';
import { sunSentences } from './sun';
import { blankSynthesis, COLUMNS, isBlank, loadSynthesis, MAX_LINKS, MAX_TEXT, MAX_WHY, saveSynthesis, sentencesFor, SUBJECTS, unproven, unreadable, type Link, type SubjectId, type Synthesis } from './model';

export interface SynthesisHost {
  dossier: ParcelDossier;
  /** As it is now: it may still be loading when the window opens. */
  site(): SiteData | null;
  address?: string;
  /** The student's own sentences, when they choose to start the brief from them. */
  onBrief?: (sentences: string) => void;
  /** To see the shade hour by hour. */
  onVolume?: () => void;
  /** « Prévoir d'abord »: the figures of the Site step are hidden, until they are shown again. */
  hidden?(): boolean;
  showFigures?(): void;
}

const frDay = (d?: string) => (d && /^\d{4}-\d\d-\d\d/.test(d) ? d.slice(0, 10).split('-').reverse().join('/') : '');
/** Without its title twice. */
const said = (f: Fact): string => (f.text.startsWith(`${f.label} : `) ? f.text.slice(f.label.length + 3) : f.text);
const asLink = (f: Fact): Link => ({ kind: 'fait', id: f.id, label: f.label, text: said(f), source: `${f.source}${f.rule ? '' : ` · ${KINDS[f.kind]}`}`, date: f.date ?? '' });
const noteLink = (o: Observation): Link => ({ kind: 'observation', id: o.id, label: o.label, text: o.text, source: o.author ? `relevé de ${o.author}` : 'relevé sur place', date: [frDay(o.day), o.hour].filter(Boolean).join(' à ') });

/** Facts to offer: never one that says something is missing, nor the student's own words. */
const offered = (h: SynthesisHost, shown: Shown[]): Fact[] => buildFacts({ dossier: h.dossier, site: h.site(), shown, student: null }).filter((f) => f.kind !== 'manque')
  // The sun in the words of this window: with its direction, the clock, and hours in minutes.
  .map((f) => (sunOf(h)[f.id] ? { ...f, text: sunOf(h)[f.id], source: SUN } : f));
const SUN = 'Polis, calcul astronomique, sans les bâtiments voisins';
const sunOf = (h: SynthesisHost) => sunSentences(...centroid(h.dossier.parcel.geometry));
/** For the sun, the answer to the question asked, even before the site's data arrive. */
const factsBySubject = (h: SynthesisHost, facts: Fact[]) => Object.fromEntries(SUBJECTS.map((s) => [s.id, s.id === 'soleil' ? ['soleil-hiver', 'ombre', 'soleil-ete'].map((id) => ({ text: sunOf(h)[id], source: SUN })) : facts.filter((f) => s.facts.test(f.id)).map((f) => ({ text: said(f), source: [f.source, f.date].filter(Boolean).join(', ') }))]));

async function boardOptions(h: SynthesisHost, s: Synthesis, facts: Fact[], notes: Observation[]): Promise<BoardOptions> {
  const g = h.dossier.parcel.geometry;
  const rough = makeFrame(...centroid(g));
  const frame = makeFrame(...rough.toLonLat(middle(polygons(g, rough))));
  const parcel = polygons(g, frame);
  const scale = fitScale(MAP, parcel, BOARD_SCALES, 45);
  const data = await fetchGround(frame, viewOf(MAP, scale), scale);
  const where = new Map<string, Pt>(notes.flatMap((o) => (Number.isFinite(o.lon) && Number.isFinite(o.lat) ? [[o.id, frame.toLocal([o.lon!, o.lat!])] as const] : [])));
  return { synthesis: s, parcelId: h.dossier.parcel.id, place: placeOf(h.dossier, h.address), parcel, scale, data, where, facts: factsBySubject(h, facts), day: new Date().toLocaleDateString('fr-FR') };
}
/** The board as saved, for the printed document. Null when nothing is written. */
export async function savedBoard(h: SynthesisHost): Promise<string | null> {
  const s = loadSynthesis(h.dossier.parcel.id);
  if (!s || isBlank(s)) return null;
  return synthesisBoard(await boardOptions(h, s, [], fieldObservations(h.dossier.parcel.id).list));
}

/** Time to take back a slip of the finger. */
const UNDO = 8000;

export function openSynthesis(h: SynthesisHost, tab: 'ecrire' | 'comparer' = 'ecrire'): void {
  const { id: parcelId, codeInsee } = h.dossier.parcel;
  const s = loadSynthesis(parcelId) ?? blankSynthesis();
  let shown: Shown[] = [];
  let notes: Observation[] = [];
  let facts: Fact[] = [];
  let held = 0;
  let notesLost = false;
  let future: 'waiting' | 'here' | 'lost' = 'waiting';
  /** Where a touched fact goes. */
  let target: { links: Link[]; draw(): void; card: HTMLElement } | null = null;

  const state = el('p', { class: 'ss-saved', role: 'status' });
  let timer = 0;
  const save = () => {
    clearTimeout(timer);
    timer = 0;
    countProofs();
    const ok = saveSynthesis(parcelId, s);
    state.className = ok ? 'ss-saved' : 'ss-saved missing';
    state.textContent = ok ? 'Enregistré dans ce navigateur.' : 'Pas enregistré : la mémoire du navigateur est pleine. Imprimez cette page avant de la fermer.';
  };
  const leave = () => { if (timer) save(); };
  const later = () => { clearTimeout(timer); timer = window.setTimeout(save, 400); };

  const list = el('div', { class: 'ss-list' });
  const hint = el('p', { class: 'ss-hint', role: 'status' });
  const page = el('div', { class: 'ss-page' });
  const tabs = ([['ecrire', 'Ma synthèse'], ['comparer', 'Prévoir, mesurer, comparer']] as const).map(([id, t]) =>
    [id, el('button', { type: 'button', onclick: () => { tab = id; page.scrollTop = 0; show(); } }, t)] as const);
  const proofs = el('span', { class: 'ss-proofs', role: 'status' });
  const countProofs = () => { const k = unproven(s); proofs.textContent = k ? `${k} phrase${k > 1 ? 's' : ''} sans preuve` : ''; };
  const author = el('input', { class: 'inp ss-author', id: 'ss-author', maxlength: 40, autocomplete: 'off', value: s.author, oninput: () => { s.author = author.value; later(); } });
  const print = el('button', { class: 'btn primary', type: 'button', onclick: () => void toPaper() }, 'Imprimer en A3 ou PDF');
  const brief = h.onBrief && el('button', { class: 'btn', type: 'button', onclick: () => {
    const said = sentencesFor(s);
    if (!said) { state.textContent = 'Écrivez d’abord au moins une phrase : le brief part de vos mots.'; return; }
    dialog.close();
    h.onBrief!(said);
  } }, 'Commencer le brief avec mes phrases');
  const vv = window.visualViewport;
  // The keyboard on the screen takes the bottom of it: the window shrinks above, and the field stays in sight.
  const room = () => { dialog.style.height = vv && vv.height < window.innerHeight - 80 ? `calc(${vv.height}px - var(--bar))` : ''; const a = document.activeElement; if (a instanceof HTMLTextAreaElement) a.scrollIntoView({ block: 'center' }); };
  const dialog = el('dialog', { class: 'sv ss', 'aria-labelledby': 'ss-title', onclose: () => { if (timer) save(); vv?.removeEventListener('resize', room); window.removeEventListener('pagehide', leave); dialog.remove(); } },
    pageHead('ss-title', 'Ma synthèse du site', () => dialog.close(), el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Page' }, ...tabs.map(([, b]) => b)), el('span', { class: 'muted page-of' }, `${placeOf(h.dossier, h.address)} · parcelle ${parcelId}`)),
    el('header', { class: 'sv-head' }, el('div', { class: 'ss-out' }, el('label', { for: 'ss-author' }, 'Prénom (facultatif)'), author, brief, proofs, print), state),
    el('div', { class: 'ss-main' }, page, el('aside', { class: 'ss-side', 'aria-label': 'Faits et observations' }, hint, list)));

  async function toPaper(): Promise<void> {
    save();
    print.disabled = true;
    print.textContent = 'Préparation du plan…';
    try {
      const o = await boardOptions(h, s, facts, notes);
      const sheets = hasCompared(s) ? [synthesisBoard(o), comparedBoard(o)] : [synthesisBoard(o)];
      if (dialog.isConnected) printPages(tab === 'comparer' && sheets[1] ? sheets.reverse() : sheets, `synthese-${fileSafe(parcelId)}`, BOARD.w, BOARD.h, dialog);
    } catch (e) {
      state.className = 'ss-saved missing';
      state.textContent = `Impression impossible : ${(e as Error).message}`;
    } finally {
      print.disabled = false;
      print.textContent = 'Imprimer en A3 ou PDF';
    }
  }

  // --- linking ---

  function aim(t: typeof target): void {
    target?.card.classList.remove('on');
    target = t;
    target?.card.classList.add('on');
    paintList();
  }
  function toggle(l: Link): void {
    if (!target) { hint.textContent = 'Touchez d’abord une case, puis le fait qui l’appuie.'; hint.classList.add('missing'); return; }
    const { links } = target;
    const at = links.findIndex((x) => x.kind === l.kind && x.id === l.id);
    if (at >= 0) links.splice(at, 1);
    else if (links.length >= MAX_LINKS) { hint.textContent = `${MAX_LINKS} liens au plus par case : retirez-en un d’abord.`; hint.classList.add('missing'); return; }
    else links.push(l);
    target.draw();
    save();
    paintList();
  }
  function paintList(): void {
    const writing = tab === 'ecrire';
    hint.classList.remove('missing');
    hint.textContent = target ? 'Touchez ce qui appuie la case choisie. Touchez encore pour retirer.' : writing ? 'Touchez une case, puis le fait ou l’observation qui l’appuie.' : 'Touchez une case « sur place », puis l’observation qui l’appuie.';
    // While the figures are hidden, those that would give a closed box away are not listed.
    const closed = h.hidden?.() ? SUBJECTS.filter((x) => x.answers && !s.compared[x.id].shownAt) : [];
    const row = (l: Link, tag: string) => {
      const on = !!target?.links.some((x) => x.kind === l.kind && x.id === l.id);
      return el('button', { class: on ? 'ss-fact on' : 'ss-fact', type: 'button', 'aria-pressed': String(on), onclick: () => toggle(l) },
        el('span', { class: 'ss-fact-head' }, el('b', {}, l.label), el('span', { class: 'ss-kind' }, on ? 'relié' : tag)), el('span', {}, l.text), el('small', {}, [l.source, l.date].filter(Boolean).join(' · ')));
    };
    const had = list.contains(document.activeElement) ? [...list.querySelectorAll('button')].indexOf(document.activeElement as HTMLButtonElement) : -1;
    const top = list.scrollTop;
    const site = h.site();
    list.replaceChildren(
      el('h3', { class: 'eyebrow' }, 'Mes observations'),
      ...(notesLost ? [el('p', { class: 'missing' }, 'Relevé non lu : fermez cette fenêtre et rouvrez-la.')] : notes.length ? notes.map((o) => row(noteLink(o), 'observation')) : [el('p', { class: 'muted' }, 'Aucune pour l’instant. Imprimez la feuille de relevé, allez sur place, puis placez vos notes sur la carte.')]),
      ...(held ? [el('p', { class: 'muted' }, held > 1 ? `${held} éléments du relevé ne sont pas proposés ici : à vérifier avant de les partager.` : 'Un élément du relevé n’est pas proposé ici : à vérifier avant de le partager.')] : []),
      // While comparing, the facts of Polis would give the prediction away.
      ...(writing ? [
        el('h3', { class: 'eyebrow' }, 'Faits donnés par Polis'),
        ...(site ? [] : [el('p', { class: 'muted' }, 'Les données du site arrivent encore.')]),
        ...(closed.length ? [el('p', { class: 'muted' }, `Cachés pour l’instant : ${closed.map((x) => x.title.toLowerCase()).join(' et ')}. Ouvrez leurs cases dans « Prévoir, mesurer, comparer ».`)] : []),
        ...facts.filter((f) => !closed.some((x) => x.facts.test(f.id))).map((f) => row(asLink(f), KINDS[f.kind])),
        ...(future === 'waiting' ? [el('p', { class: 'muted' }, 'Climat demain : récupération…')] : future === 'lost' ? [el('p', { class: 'missing' }, 'Climat demain : non récupéré en entier.')] : [])] : []));
    list.scrollTop = top;
    if (had >= 0) list.querySelectorAll('button')[had]?.focus();
  }
  /** The links of a box, under it. Says when Polis now says something else than when the link was made. */
  function chips(links: Link[], redraw: () => void): HTMLElement {
    return el('ul', { class: 'ss-links' }, ...links.map((l) => {
      const now = l.kind === 'fait' ? facts.filter((f) => f.id === l.id).map(said)[0] : notes.find((o) => o.id === l.id)?.text;
      const known = l.kind === 'fait' ? facts.length > 0 && !!h.site() && future !== 'waiting' : !notesLost;
      const changed = now !== undefined && now !== l.text;
      return el('li', { class: l.kind },
        el('div', {}, el('b', {}, l.kind === 'observation' ? `Observation : ${l.label}` : l.label), ' ', l.text, el('small', {}, [l.source, l.date].filter(Boolean).join(' · ')),
          changed ? el('small', { class: 'ss-changed' }, 'Cette donnée a changé depuis. Retirez le lien et refaites-le pour la mettre à jour.') : now === undefined && known && el('small', { class: 'ss-changed' }, 'Polis ne la montre plus : le texte gardé est celui du jour où vous l’avez reliée.')),
        el('button', { class: 'btn ss-off', type: 'button', 'aria-label': `Retirer le lien : ${l.label}`, onclick: () => { links.splice(links.indexOf(l), 1); redraw(); save(); paintList(); } }, 'Retirer'));
    }));
  }
  function area(label: string, value: string, set: (v: string) => void, readOnly = false, max = MAX_TEXT): HTMLElement {
    const left = el('span', { class: 'ss-left' });
    const count = () => { left.textContent = box.value.length > max - 60 && box.value.length > max / 2 ? `Reste ${max - box.value.length} signes` : ''; };
    const box = el('textarea', { class: 'inp', rows: max < MAX_TEXT ? 2 : 4, maxlength: max, 'aria-label': label, lang: 'fr', spellcheck: 'true', readonly: readOnly, oninput: () => { set(box.value); count(); later(); } });
    box.value = value;
    count();
    return el('div', { class: 'ss-area' }, box, left);
  }

  // --- the two pages ---

  function writePage(): HTMLElement[] {
    return [el('p', { class: 'ss-intro' }, 'Trois forces, trois contraintes, trois questions, avec vos mots. Reliez chaque phrase à un fait ou à une observation. Polis donne les faits ; les conclusions sont les vôtres.'),
      el('div', { class: 'ss-cols' }, ...COLUMNS.map(({ id, title, ask }) => el('section', { class: 'ss-col' }, el('h3', {}, title), el('p', { class: 'muted' }, ask),
        ...s.entries[id].map((e, i) => {
          const under = el('div', {});
          const question = id === 'questions';
          const ask = question ? 'Comment le savoir ? (facultatif)' : 'Qu’est-ce que ce fait montre ici ? (facultatif)';
          const why = el('label', { class: 'ss-why' }, ask, area(`${title}, ${i + 1} : ${ask}`, e.why ?? '', (v) => { if (v.trim()) e.why = v; else delete e.why; }, false, MAX_WHY));
          const draw = () => {
            countProofs();
            under.replaceChildren(e.links.length ? chips(e.links, draw) : el('p', { class: 'ss-none' }, e.text.trim() && !question ? 'À prouver : par un fait, ou en allant voir.' : ''));
            why.hidden = !(question ? e.text.trim() || e.links.length || e.why : e.links.length || e.why);
          };
          const card = el('div', { class: 'ss-card', onfocusin: () => { if (target?.card !== card) aim({ links: e.links, draw, card }); }, onclick: () => { if (target?.card !== card) aim({ links: e.links, draw, card }); } },
            area(`${title}, ${i + 1}`, e.text, (v) => { e.text = v; if (!e.links.length) draw(); }), under, why);
          redraws.push(draw);
          draw();
          return card;
        }))))];
  }
  function comparePage(): HTMLElement[] {
    const says = factsBySubject(h, facts);
    return [el('p', { class: 'ss-intro' }, 'Écrivez d’abord ce que vous prévoyez. Ouvrez ensuite la case de Polis, quand il y en a une. Allez enfin sur place, et notez ce que vous voyez. Il n’y a pas de note : l’écart est ce qu’il y a de plus intéressant.'),
      el('div', { class: 'ss-compare' }, ...SUBJECTS.map((sub) => {
        const c = s.compared[sub.id as SubjectId];
        const under = el('div', {});
        const draw = () => under.replaceChildren(c.links.length ? chips(c.links, draw) : '');
        const after = el('div', { class: 'ss-card', onfocusin: () => { if (target?.card !== after) aim({ links: c.links, draw, card: after }); }, onclick: () => { if (target?.card !== after) aim({ links: c.links, draw, card: after }); } }, el('h4', {}, 'Vu ou mesuré sur place'), area(`${sub.title}, sur place`, c.after, (v) => { c.after = v; }), under);
        redraws.push(draw);
        draw();
        const known = says[sub.id];
        const answers = sub.answers || known.length > 0;
        const keep = (label: string) => el('button', { class: 'btn', type: 'button', onclick: () => shut(sub.id, answers) }, label);
        const open = keep(answers ? 'Ouvrir la case' : 'Garder ma prévision');
        const none = answers && keep('Je n’ai pas de prévision');
        /** A box opened by mistake must not lock an empty prediction. */
        const ready = () => { open.disabled = !c.before.trim(); if (none) none.hidden = !!c.before.trim(); };
        ready();
        const note = (t: string) => el('p', { class: 'muted' }, t);
        const back = undo?.id === sub.id && undoButton();
        const polis = el('div', { class: 'ss-polis' }, el('h4', {}, 'Polis dit'),
          ...(!answers ? [note(sub.none), !c.shownAt && note('Écrivez votre prévision, puis gardez-la : elle ne change plus après.'), !c.shownAt && open]
            : !c.shownAt ? [note('Fermée : elle donnerait la réponse. Écrivez d’abord. Après l’ouverture, votre prévision ne change plus.'), open, none]
              : known.length ? known.map((f, i, all) => el('p', {}, f.text, f.source !== all[i + 1]?.source && el('small', {}, f.source)))
                : [note(h.site() ? sub.none : 'Les données du site arrivent encore.')]),
          sub.id === 'soleil' && c.shownAt && h.onVolume && el('button', { class: 'btn', type: 'button', onclick: () => { dialog.close(); h.onVolume!(); } }, 'Voir l’ombre heure par heure : étape Volume'),
          back);
        const wrote = (v: string) => {
          if (c.shownAt) return;
          c.before = v;
          // Once written with the figures in sight, it stays said.
          if (v.trim() && answers) c.blind = c.blind !== false && sub.answers && !!h.hidden?.();
          ready();
        };
        return el('section', { class: 'ss-row' }, el('div', {}, el('h3', {}, sub.title), el('p', { class: 'muted' }, glue(sub.ask))),
          el('div', { class: 'ss-before' }, el('h4', {}, 'Je prévois'), area(`${sub.title}, ma prévision`, c.before, wrote, !!c.shownAt), c.shownAt && el('small', {}, written(c, answers))), polis, after);
      }))];
  }
  /** The last box opened, for a few seconds: a finger can slip. */
  let undo: { id: SubjectId; answers: boolean; until: number } | null = null;
  function shut(id: SubjectId, answers: boolean): void {
    const c = s.compared[id];
    c.shownAt = new Date().toISOString();
    undo = { id, answers, until: Date.now() + UNDO };
    save();
    show(id);
    if (SUBJECTS.every((x) => !x.answers || s.compared[x.id].shownAt)) h.showFigures?.();
  }
  function undoButton(): HTMLElement {
    const mine = undo!;
    const b = el('button', { class: 'btn ss-undo', type: 'button', onclick: () => {
      const c = s.compared[mine.id];
      c.shownAt = null;
      // The figures have been seen.
      if (mine.answers) c.blind = false;
      undo = null;
      save();
      show(mine.id);
    } }, 'Annuler');
    setTimeout(() => { if (undo === mine) undo = null; b.remove(); }, Math.max(0, mine.until - Date.now()));
    return b;
  }
  let redraws: (() => void)[] = [];
  /** `at`: the subject just touched, whose button is gone: the focus stays beside it. */
  function show(at?: SubjectId): void {
    redraws = [];
    aim(null);
    for (const [id, b] of tabs) { b.classList.toggle('on', id === tab); b.setAttribute('aria-pressed', String(id === tab)); }
    const top = page.scrollTop;
    page.replaceChildren(...(tab === 'ecrire' ? writePage() : comparePage()));
    if (at) { page.scrollTop = top; page.querySelectorAll('.ss-row')[SUBJECTS.findIndex((x) => x.id === at)]?.querySelector<HTMLElement>('.ss-polis button')?.focus({ preventScroll: true }); }
  }
  /** Data that arrive while the student writes: the page itself is not redrawn under their fingers. */
  function refresh(): void {
    const had = JSON.stringify(factsBySubject(h, facts));
    facts = offered(h, shown);
    paintList();
    redraws.forEach((d) => d());
    if (tab === 'comparer' && JSON.stringify(factsBySubject(h, facts)) !== had && !(document.activeElement instanceof HTMLTextAreaElement)) show();
  }

  openPage(dialog);
  vv?.addEventListener('resize', room);
  window.addEventListener('pagehide', leave);
  try { ({ list: notes, held } = fieldObservations(parcelId)); } catch (e) { console.warn('Relevé', e); notesLost = true; }
  if (unreadable(parcelId)) { state.className = 'ss-saved missing'; state.textContent = 'Une synthèse gardée ici n’a pas pu être lue. Si vous écrivez, elle sera remplacée.'; }
  facts = offered(h, shown);
  show();
  void Promise.allSettled([futureClimateAt(codeInsee), shownNow(parcelId).then((x) => x.items)]).then(([f, more]) => {
    if (f.status === 'fulfilled') shown = [...shown, ...futureLines(f.value)];
    future = f.status === 'fulfilled' && Object.values(f.value).every((a) => a.is !== 'failed') ? 'here' : 'lost';
    if (more.status === 'fulfilled') shown = [...shown, ...more.value.filter((x) => !x.id.startsWith('climat-demain-'))];
    refresh();
  });
  // The site's own data come in several steps.
  let seen = '';
  const watch = window.setInterval(() => {
    if (!dialog.isConnected) return clearInterval(watch);
    const now = JSON.stringify(offered(h, shown).map((f) => f.text));
    if (now !== seen) { seen = now; refresh(); }
  }, 1500);
}
