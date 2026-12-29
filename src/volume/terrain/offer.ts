/** The cards of « Proposer »: look for solutions, show one on the model, keep it or go back. */

import { el } from '../../ui/dom';
import type { Block } from '../blocks';
import { atLevel, type Model } from '../model';
import { cubic, standing, type Finished, type Plot } from './grade';
import type { Rules, Soil, Steps } from './part';
import { FLAT, propose, type Aim, type Solution } from './propose';
import { SOILS } from './rules';

export interface OfferHost {
  model: Model;
  /** What a search depends on; null when nothing can be worked out. */
  now(): { plot: Plot; rules: Rules; soil: Soil | undefined; steps: Steps } | null;
  /** Lines of the check list left to justify. */
  due(s: Solution): number;
  /** Banks in steps for as long as the preview lasts; null: those of the settings. The model is told right after. */
  wear(rules: Rules | null): void;
  /** Banks in steps from now on, in the settings. */
  adopt(steps: Steps): void;
  /** The level stops following the building; false when it did not. */
  fix(): boolean;
  redraw(): void;
}
const NAMES: Record<Aim, [string, string]> = {
  balanced: ['Équilibré', 'Autant de terre creusée qu’apportée'],
  free: ['Sans mur en limite', 'Aucun mur de soutènement au bord de la parcelle'],
  lowest: ['Mur le plus bas en limite', 'Aucun niveau n’évite tout mur au bord de la parcelle'],
  least: ['Le moins de terre', 'Le plus petit volume déplacé'],
  steps: ['En paliers', 'Autant de terre creusée qu’apportée, avec des talus coupés de parties plates'],
};
/** Time (ms) a search may take before the hand and the picture get their turn. */
const SLICE = 10;
const m = (v: number, d = 1) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

export function createOffer(o: OfferHost) {
  const { model } = o;
  let turn = 0;
  let timer = 0;
  let searching = false;
  let found: { blocks: Block[]; plot: Plot; rules: Rules; list: Solution[] } | null = null;
  /** On the model, but not kept (`Model.preview`). */
  let shown: Solution | null = null;
  const live = () => model.project !== model.settled;
  let cards: { s: Solution; root: HTMLElement; due: HTMLElement; gap: HTMLElement }[] = [];

  const start = el('button', { class: 'btn', type: 'button', onclick: search }, 'Proposer des niveaux');
  const said = el('p', { class: 'srcline', role: 'status' });
  const list = el('div', { class: 'tr-cards', role: 'group', 'aria-label': 'Niveaux proposés' });
  const keepIt = el('button', { class: 'btn primary', type: 'button', onclick: keep }, 'Garder');
  const act = el('div', { class: 'actions', hidden: true }, keepIt, el('button', { class: 'btn', type: 'button', onclick: () => { const c = pressed(); back(); c?.focus(); } }, 'Revenir'));
  const root = el('div', { class: 'tr-offer', hidden: true }, start, said, list, act);
  const pressed = () => cards.find((c) => c.s === shown)?.root;

  function search(): void {
    const n = o.now();
    if (!n || searching) return;
    model.preview(null);
    const { blocks } = model.project;
    const mine = ++turn;
    const work = propose(n.plot, standing(blocks), n.rules, n.steps);
    searching = true;
    found = null;
    said.textContent = 'Recherche…';
    draw();
    const go = () => {
      if (mine !== turn) return;
      const until = performance.now() + SLICE;
      let r = work.next();
      while (!r.done && performance.now() < until) r = work.next();
      if (!r.done) { timer = window.setTimeout(go); return; }
      searching = false;
      found = { blocks, plot: n.plot, rules: n.rules, list: r.value };
      const k = r.value.length;
      said.textContent = k ? `${k === 1 ? 'Une solution' : `${k} solutions`}, ${k === 1 ? '' : 'sans ordre de préférence, '}pour comparer la terre et les murs seulement. Touchez une carte pour la voir.`
        : n.plot.high - n.plot.low < FLAT ? 'Terrain presque plat : rien à proposer.' : 'Aucun volume ne pose sur le sol fini, dans la parcelle.';
      // The drawing may have changed meanwhile: `refresh` takes old answers away.
      o.redraw();
    };
    timer = window.setTimeout(go);
  }

  function show(s: Solution): void {
    if (shown === s) return back();
    o.wear(s.steps ? s.rules : null);
    if (!model.preview(atLevel(model.settled, s.level))) {
      shown = null;
      o.wear(null); said.textContent = model.why();
      return o.redraw();
    }
    shown = s;
    said.textContent = 'Solution montrée, pas encore gardée.';
    o.redraw();
  }
  function keep(): void {
    const s = shown;
    if (!s || !live()) return draw();
    const card = pressed();
    shown = null;
    const freed = o.fix();
    const done = model.edit(atLevel(model.settled, s.level));
    // The other cards were worked out for banks in one piece.
    if (done && s.steps) { found = null; o.adopt(s.steps); }
    said.textContent = !done ? model.why()
      : `Solution gardée.${freed ? ' Le niveau est maintenant fixe : il ne suit plus le bâtiment.' : ''} « Annuler » remet la hauteur d’avant${s.steps ? ' ; les paliers se règlent et s’enlèvent plus haut, dans « Talus »' : ''}.`;
    o.redraw();
    (card?.isConnected ? card : start).focus();
  }
  function back(): void {
    model.preview(null);
    o.redraw();
  }

  function draw(): void {
    const s = found?.list ?? [];
    if (s.length !== cards.length || s.some((x, i) => x !== cards[i].s)) {
      cards = s.map((x) => {
        const { g } = x;
        const [due, gap] = [el('span', {}), el('span', {})];
        const held = (h: Finished['walls'], what: string) => (h.length < 0.5 ? null : el('span', {}, `${what} : ${m(h.length, 0)} m, jusqu’à ${m(h.high)} m de haut`));
        const flat = s.find((y) => y.aims.includes('balanced'))?.g;
        const more = x.steps && flat && (g.walls.length > flat.walls.length + 0.5 || g.walls.high > flat.walls.high + 0.05);
        const [wall, own] = [held(g.walls, 'Mur en limite'), held(g.against, 'Terre tenue par le bâtiment')];
        return { s: x, due, gap, root: el('button', { class: 'tr-card', type: 'button', onclick: () => show(x) },
          el('strong', {}, x.aims.map((a) => NAMES[a][0]).join(' · ')), el('span', { class: 'muted' }, `${x.aims.map((a) => NAMES[a][1]).join('. ')}.${x.steps ? ` Talus de ${m(x.steps.high)} m, plats de ${m(x.steps.flat)} m.` : ''}`),
          el('span', { class: 'mono' }, `${m(x.level, 2)} m `, gap),
          el('span', { class: 'mono' }, `− ${cubic(g.dug)} · + ${cubic(g.brought)}`),
          wall, more ? el('span', {}, 'Plus de mur en limite qu’avec des talus d’un seul tenant') : null, own, wall || own ? null : el('span', {}, 'Aucun mur en limite'), due) };
      });
      list.replaceChildren(...cards.map((c) => c.root));
    }
    const { soil } = o.now() ?? {};
    const base = model.settled.baseZ;
    for (const c of cards) {
      const [on, d, due] = [c.s === shown, c.s.level - base, o.due(c.s)];
      c.root.classList.toggle('on', on);
      c.root.setAttribute('aria-pressed', String(on));
      c.gap.textContent = Math.abs(d) < 0.005 ? '(niveau actuel)' : `(${d > 0 ? '+' : '−'} ${m(Math.abs(d), 2)} m)`;
      c.due.textContent = `${due} point${due > 1 ? 's' : ''} à justifier · ${soil ? `sol : ${SOILS[soil].name.toLowerCase()}` : 'sol inconnu, talus non jugés'}`;
    }
    act.hidden = !shown;
    // Not `disabled`: the keyboard would lose its place.
    start.setAttribute('aria-disabled', String(searching));
  }

  return {
    root,
    /** After any change. */
    refresh(on: boolean): void {
      const n = on ? o.now() : null;
      if (shown && !live()) {
        shown = null;
        o.wear(null);
        said.textContent = 'Niveau d’avant remis.';
      }
      const old = found && (!n || found.blocks !== model.settled.blocks || found.plot !== n.plot || found.rules !== n.rules);
      if (old && shown) {
        shown = null;
        o.wear(null);
        model.preview(null);
      }
      if (old || (searching && !n)) {
        turn++;
        [found, searching] = [null, false];
        said.textContent = n ? 'Le dessin ou les réglages ont changé : cherchez à nouveau.' : '';
      }
      root.hidden = !n;
      draw();
    },
    dispose(): void { turn++; clearTimeout(timer); },
  };
}
