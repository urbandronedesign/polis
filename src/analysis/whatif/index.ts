/**
 * « Et si l'hypothèse change ? »: one calculated map, a second assumption, and where the answer flips. Entry point:
 * `createWhatIf` (analysis/contract.ts). The engines are those of the other analyses; this file asks, shows and says.
 */

import './whatif.css';
import { mainSectors, roseOf, SECTORS, windAt, type Rose } from '../../data/wind';
import { el } from '../../ui/dom';
import { createPress } from '../../ui/touch';
import { classIn } from '../../simulation/classes';
import type { Analysis, AnalysisOptions } from '../contract';
import { chips, fr, keyed, redraw } from '../facades/kit';
import { earthKey } from '../../simulation/earth';
import { soilOf, type Options } from '../facades/site';
import { codeOf, LESS, NOTHING, sharesOf, UNKNOWN, type State, type View } from './compare';
import { CHANGE_COLOURS, createPainter, NOT_KNOWN, type Spot } from './paint';
import { answer, MEASURES, measuresFor, NOT_COVERED, NothingToCompare, QUESTIONS, type Choice, type Outcome } from './questions';

const percent = (v: number): string => (v > 0 && v < 0.01 ? 'moins de 1 %' : `${fr(100 * v)} %`);
const UNKNOWN_WORDS = 'Non calculé : passage ou cour trop étroits';

export interface WhatIfAnalysis extends Analysis {
  /** An exported picture of the workshop, with this key under it. Unchanged when the analysis is off. */
  withKey(b: Blob | null): Promise<Blob | null>;
}

export function createWhatIf(options: AnalysisOptions): WhatIfAnalysis {
  // The workshop also gives the trees and takes the state shown; without them the page says so.
  const o: Options = options;
  let closed = false;
  let on = false;
  const choice: Choice = { question: 'feuilles', place: 'murs', measure: 'mars', winds: [-1, -1] };
  let view: View = 'change';
  let state: State = 'avec';
  let shown: { key: string; out: Outcome } | null = null;
  let running: { stop: AbortController; share: number } | null = null;
  let [failed, nothing] = ['', ''];
  let stale = false;
  let wait = 0;
  let spot: Spot | null = null;
  let rose: { state: 'none' | 'loading' | 'failed' } | { state: 'ok'; year: Rose; words: string } = { state: 'none' };
  let gauge: HTMLProgressElement | null = null;

  const painter = createPainter(o.stage);
  const body = el('div', { class: 'wi' });
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Et si l’hypothèse change ?'), body);
  const strip = el('div', { class: 'vw-legend an-legend wi-legend', hidden: true, role: 'group', 'aria-label': 'Légende de la comparaison' });
  o.views.append(strip);

  /** What a result depends on, apart from what is chosen. */
  function siteKey(): string {
    const n = o.now();
    return JSON.stringify([n.baseZ, n.blocks, n.models, earthKey(n.finished), n.showExisting, n.site?.neighbours.length ?? -1, n.site?.neighbours.filter((b) => b.roof).length ?? -1, !!n.site?.ground]);
  }

  // --- the calculation -------------------------------------------------------
  /** The result no longer goes with what is asked: off the model. */
  function wipe(): void {
    running?.stop.abort();
    running = shown = null;
    spot = null;
    stale = false;
    failed = nothing = '';
    painter.hide();
    tell();
  }
  function changed(): void { wipe(); draw(); }

  async function start(): Promise<void> {
    wipe();
    on = true;
    o.onStart();
    const mine = { stop: new AbortController(), share: 0 };
    running = mine;
    draw();
    const key = siteKey();
    try {
      const out = await answer(o, { ...choice, winds: [...choice.winds] }, mine.stop.signal, (v) => { mine.share = v; if (gauge && running === mine) gauge.value = v; });
      if (closed || running !== mine) return;
      running = null;
      shown = { key, out };
      stale = key !== siteKey();
      paint();
    } catch (e) {
      if (closed || running !== mine) return;
      running = null;
      if (e instanceof NothingToCompare) nothing = e.message;
      else if ((e as Error).name !== 'AbortError') failed = `Calcul non abouti (${(e as Error).message}).`;
    }
    draw();
  }

  const stateNow = (): State => (shown?.out.hasProject ? state : 'actuel');
  let told: State = 'avec';
  /** Today's map must not lie under the volume that it does not count. */
  function tell(): void {
    const s: State = shown?.out.hasProject ? state : 'avec';
    if (s === told) return;
    told = s;
    o.onState?.(s);
  }
  function paint(): void {
    if (!on || !shown) return;
    const n = o.now();
    const { answer: x, winds } = shown.out;
    tell();
    painter.show(x, stateNow(), view, winds && view !== 'change' ? winds[view === 'a' ? 0 : 1] * 22.5 : null, soilOf(n, stateNow() === 'avec'), n.baseZ);
    painter.mark(spot);
  }

  function loadRose(): void {
    if (rose.state === 'loading' || rose.state === 'ok') return;
    rose = { state: 'loading' };
    const [lon, lat] = o.frame.toLonLat([0, 0]);
    windAt(o.dossier.parcel.codeInsee, lon, lat).then((d) => {
      const year = roseOf(d, null);
      rose = { state: 'ok', year, words: `${d.source}, ${d.period}` };
      const main = mainSectors(year, 2).filter((s) => s.share > 0).map((s) => SECTORS.indexOf(s.name));
      // The two most frequent, unless the person has already picked.
      for (const k of [0, 1] as const) if (choice.winds[k] < 0 && main[k] !== undefined && !choice.winds.includes(main[k])) choice.winds[k] = main[k];
    }).catch(() => { rose = { state: 'failed' }; }).finally(() => { if (!closed) draw(); });
  }

  // --- words -----------------------------------------------------------------
  function readSpot(): string | null {
    const s = spot && shown?.out.answer.surfaces.find((q) => q.id === spot!.surface);
    const t = s && s.states[stateNow()];
    if (!spot || !shown || !t) return null;
    const { answer: x, asked } = shown.out;
    const i = spot.cell;
    const say = (v: 'a' | 'b') => {
      const code = codeOf(x, t, v, i);
      if (code === UNKNOWN) return UNKNOWN_WORDS.toLowerCase();
      if (code === NOTHING) return 'bâtiment, ou rien à lire';
      const value = (v === 'a' ? t.a : t.b)[i];
      // For the wind the class is all that the checks allow: no figure.
      return x.scale.unit ? `${fr(value, x.scale.digits)} ${x.scale.unit}` : x.scale.labels[classIn(x.scale, value)].split(' :')[0].toLowerCase();
    };
    const code = codeOf(x, t, 'change', i);
    const end = code === UNKNOWN || code === NOTHING ? 'Pas de comparaison ici.' : `${[asked.more, 'Pas de bascule', asked.less][code]}.`;
    return `${asked.a} : ${say('a')}. ${asked.b} : ${say('b')}. ${end}`;
  }

  const select = (id: string, label: string, list: [string, string][], value: string, pick: (v: string) => void): HTMLElement => {
    const s: HTMLSelectElement = el('select', { class: 'inp', id, onchange: () => pick(s.value) }, ...list.map(([v, t]) => el('option', { value: v }, t)));
    s.value = value;
    return el('div', { class: 'wi-field' }, el('label', { for: id }, label), s);
  };

  function controls(): HTMLElement[] {
    const out = [chips('Hypothèse à changer', QUESTIONS, choice.question, (q) => {
      choice.question = q;
      fitMeasure();
      if (q === 'vent') loadRose();
      changed();
    })];
    if (choice.question === 'vent') {
      const r = rose;
      const label = (k: number) => `Vent de ${SECTORS[k]}${r.state === 'ok' ? ` · ${fr(r.year.sectors[k].share)} % du temps` : ''}`;
      const list: [string, string][] = [['-1', 'Choisir une direction…'], ...SECTORS.map((_, k): [string, string] => [String(k), label(k)])];
      for (const k of [0, 1] as const) out.push(select(`wi-vent-${k}`, `Hypothèse ${'AB'[k]} : le vent vient de`, list, String(choice.winds[k]), (v) => { choice.winds[k] = Number(v); changed(); }));
      out.push(el('p', { class: 'srcline' }, r.state === 'ok' ? `Part du temps dans l’année. ${r.words}.` : r.state === 'failed' ? 'Rose des vents non récupérée : on ne sait pas si ces directions sont fréquentes ici.' : 'Rose des vents : chargement…'));
      return out;
    }
    if (choice.question === 'feuilles') out.push(chips('Où', [['murs', 'Façades'], ['sol', 'Sol']] as const, choice.place, (p) => { choice.place = p; fitMeasure(); changed(); }));
    const allowed = measuresFor(choice.question, choice.place);
    out.push(select('wi-mesure', 'Ce qui est calculé', MEASURES.filter(([m]) => allowed.includes(m)), choice.measure, (v) => { choice.measure = v as Choice['measure']; changed(); }));
    if (allowed.length < MEASURES.length) out.push(el('p', { class: 'srcline' }, 'Au sol, le calcul suit la date : seuls les jours où les arbres sont nus permettent de n’ajouter que les feuilles.'));
    return out;
  }
  function fitMeasure(): void {
    if (!measuresFor(choice.question, choice.place).includes(choice.measure)) choice.measure = 'mars';
  }

  function result({ asked, answer: x, hasProject }: Outcome): (HTMLElement | null)[] {
    const s = stateNow();
    const [a, b, c] = (['a', 'b', 'change'] as const).map((v) => sharesOf(x, s, v));
    const flips = c.classes[0] + c.classes[LESS];
    const where = x.surfaces.some((q) => q.walls) ? 'des façades lues' : 'du sol lu';
    const row = (label: string, p: number, q: number) => el('tr', {}, el('th', { scope: 'row' }, label), el('td', { class: 'num' }, percent(p)), el('td', { class: 'num' }, percent(q)));
    return [
      chips('Carte montrée', [['a', asked.a], ['b', asked.b], ['change', 'Ce qui change']] as const, view, (v) => { view = v; paint(); draw(); }),
      hasProject ? chips('État du site', [['avec', 'Avec le projet'], ['actuel', 'Aujourd’hui']] as const, state, (v) => { state = v; spot = null; paint(); draw(); }) : null,
      el('div', { class: 'wi-says' }, el('p', {}, el('strong', {}, 'Hypothèse A : '), asked.saysA), el('p', {}, el('strong', {}, 'Hypothèse B : '), asked.saysB)),
      el('p', { role: 'status' }, flips > 0 ? `La réponse bascule sur ${percent(flips)} ${where}.` : `La réponse ne bascule nulle part sur ce qui est lu : ici, cette hypothèse ne change pas la classe.`),
      el('table', { class: 'wi-table' }, el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, `Part ${where}`), el('th', { scope: 'col', class: 'num' }, 'A'), el('th', { scope: 'col', class: 'num' }, 'B'))),
        el('tbody', {}, ...x.scale.labels.map((l, i) => (a.classes[i] || b.classes[i] ? row(l, a.classes[i], b.classes[i]) : null)), a.unknown || b.unknown ? row(UNKNOWN_WORDS, a.unknown, b.unknown) : null)),
      el('details', {}, el('summary', {}, 'Comment lire, et ce que le calcul ne sait pas'), ...asked.notes.map((t) => el('p', {}, t))),
    ];
  }

  function drawStrip(): void {
    strip.hidden = !shown;
    if (!shown) return strip.replaceChildren();
    const { asked, answer: x, hasProject } = shown.out;
    const s = stateNow();
    const parts = sharesOf(x, s, view);
    const item = (colour: string, label: string, share: number, striped = false) => el('li', {}, el('span', { class: `an-swatch${striped ? ' wi-striped' : ''}`, style: `background-color:${colour}` }), el('span', {}, label), el('span', { class: 'mono' }, ` ${percent(share)}`));
    const rows = view === 'change'
      ? [asked.more, 'Pas de bascule', `${asked.less}, rayé bleu`].map((l, i) => item(CHANGE_COLOURS[i], l, parts.classes[i], i === LESS))
      : x.scale.labels.map((l, i) => item(x.scale.colours[i], l, parts.classes[i]));
    const said = view === 'a' ? `Hypothèse A : ${asked.saysA}` : view === 'b' ? `Hypothèse B : ${asked.saysB}` : `Ce qui change de A à B. A : ${asked.saysA} B : ${asked.saysB}`;
    const reading = readSpot();
    redraw(strip,
      el('div', { class: 'an-title' }, el('strong', {}, `Simulation. ${asked.title}`), el('span', {}, said), el('span', {}, hasProject ? (s === 'avec' ? 'Avec le projet.' : 'Site d’aujourd’hui : le volume dessiné n’est pas compté.') : 'Site d’aujourd’hui.')),
      el('button', { class: 'btn', type: 'button', onclick: stop }, 'Retirer'),
      el('ul', { class: 'an-rows', 'aria-label': 'Classes, et part de la surface lue' }, ...rows, parts.unknown ? item(NOT_KNOWN, UNKNOWN_WORDS, parts.unknown) : null),
      el('p', { role: 'status' }, `Lecture : ${reading ?? 'touchez une surface colorée de la maquette.'}`),
      el('p', { class: 'an-foot' }, `${asked.warn ? `${asked.warn} ` : ''}${stale ? 'Le site ou le projet a changé depuis ce calcul. ' : ''}Valeurs calculées par Polis, non mesurées. Bâtiments : IGN.`));
  }

  function draw(): void {
    if (closed) return;
    gauge = null;
    const again = (text: string) => el('button', { class: 'btn', type: 'button', onclick: () => void start() }, text);
    const ready = choice.question !== 'vent' || choice.winds.every((k) => k >= 0);
    const parts: (Node | null)[] = [
      el('p', { class: 'srcline' }, 'La même carte, calculée deux fois avec une seule hypothèse différente. On voit où la réponse change, donc où il faut vérifier avant de conclure.'), ...controls(),
    ];
    if (running) {
      gauge = el('progress', { max: 1, value: running.share, 'aria-label': 'Avancement des deux calculs' });
      parts.push(el('p', { class: 'srcline', role: 'status' }, 'Deux calculs, l’un après l’autre…'), gauge, el('button', { class: 'btn', type: 'button', onclick: changed }, 'Arrêter le calcul'));
    } else if (failed) parts.push(el('div', { class: 'missing', role: 'alert' }, `${failed} `, again('Réessayer')));
    else if (nothing) parts.push(el('div', { class: 'missing', role: 'status' }, `${nothing} `, again('Réessayer')));
    else if (!shown) parts.push(ready ? again('Calculer les deux cartes') : el('p', { class: 'srcline' }, 'Choisissez deux directions pour lancer le calcul.'));
    if (shown) {
      if (stale) parts.push(el('div', { class: 'missing', role: 'status' }, 'Le site ou le projet a changé : ces cartes ne sont plus à jour. ', again('Recalculer')));
      if (shown.out.asked.warn) parts.push(el('p', { class: 'wi-warn' }, shown.out.asked.warn));
      parts.push(...result(shown.out));
    }
    parts.push(el('details', {}, el('summary', {}, 'Hypothèses non couvertes'), ...NOT_COVERED.map((t) => el('p', {}, t))));
    if (shown) parts.push(el('button', { class: 'btn', type: 'button', onclick: stop }, 'Retirer de la maquette'));
    redraw(body, ...parts);
    drawStrip();
  }

  // --- pointing: a tap, or a click; nothing appears on hover only --------------
  const press = createPress();
  const down = (e: PointerEvent) => press.down(e, !!shown && !o.busy());
  const up = (e: PointerEvent) => {
    if (!press.up(e) || !shown || o.busy()) return;
    spot = painter.pick(e.clientX, e.clientY);
    painter.mark(spot);
    drawStrip();
  };
  o.stage.canvas.addEventListener('pointerdown', down, true);
  window.addEventListener('pointerup', up, true);

  function stop(): void {
    clearTimeout(wait);
    if (!on) return;
    on = false;
    changed();
  }
  draw();

  return {
    id: 'et-si', title: 'Et si l’hypothèse change ?', root, stop,
    /** Two calculations at each move would be too much: the person asks again. */
    refresh(): void {
      clearTimeout(wait);
      if (!on || !shown) return;
      // Called at each image while a volume is dragged: looked at once it rests.
      wait = window.setTimeout(() => {
        if (closed || !shown) return;
        const was = stale;
        stale = siteKey() !== shown.key;
        if (was !== stale) draw();
      }, 300);
    },
    withKey: (b) => keyed(strip, b),
    dispose(): void {
      stop();
      closed = true;
      o.stage.canvas.removeEventListener('pointerdown', down, true);
      window.removeEventListener('pointerup', up, true);
      painter.dispose();
      strip.remove();
      root.remove();
    },
  };
}
