/** The cards of « Proposer »: look for solutions, show one on the model, keep it or go back. */

import { el } from '../../ui/dom';
import { byId, uneven, type Block } from '../blocks';
import type { Pt } from '../frame';
import { atLevel, type Model } from '../model';
import { cubic, platformsOf, type Finished, type Plot } from './grade';
import type { Rules, Snap, Soil, Steps } from './part';
import { clashes, FLAT, free, propose, type Aim, type Solution } from './propose';
import { SOILS } from './rules';
import { CUT, slice, type Cut } from './slice';
import { lined } from './stages';
import { around, ROOM, told } from './shift';

export interface OfferHost {
  model: Model;
  /** What a search depends on; null when nothing can be worked out. */
  now(): { plot: Plot; rules: Rules; soil: Soil | undefined; steps: Steps; snap: Snap } | null;
  /** Lines of the check list left to justify. */
  due(s: Solution): number;
  /** The volume to cut, or why there is none. */
  target(): number | string;
  /** Existing buildings that stay: the building does not slide onto them. */
  kept(): Pt[][];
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
  terraced: ['En gradins', 'Chaque volume au milieu de son terrain, puis le tout ajusté : autant de terre creusée qu’apportée'],
  sliced: ['Coupé en gradins', 'Des morceaux égaux, chacun au milieu de son terrain'],
  moved: ['En bougeant : moins de terre', 'Moins de terre que la carte « Équilibré », avec autant de terre creusée qu’apportée'],
  cleared: ['En bougeant : moins de mur', 'Moins de mur que la carte « Équilibré », avec autant de terre creusée qu’apportée'],
};
/** Time (ms) a search may take before the hand and the picture get their turn. */
const SLICE = 10;
const m = (v: number, d = 1) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

export function createOffer(o: OfferHost) {
  const { model } = o;
  let turn = 0;
  let timer = 0;
  let searching = false;
  /** The hand has had enough: what was found so far will do. */
  let enough = false;
  /** The search under way can be stopped, from then on: not by the second tap of a hurried finger. */
  let stops = Infinity;
  /** The last search was to cut a volume. */
  let cutting = false;
  let found: { cut?: Block; blocks: Block[]; plot: Plot; rules: Rules; snap: Snap; kept: Pt[][]; list: Solution[] } | null = null;
  /** What was found holds no more. */
  const stale = (): boolean => {
    if (!found) return false;
    const n = o.now();
    if (!n || found.blocks !== model.settled.blocks || found.plot !== n.plot || found.rules !== n.rules || (found.snap !== n.snap && (found.cut || found.list.some((s) => s.blocks && !s.move)))) return true;
    if (!found.list.some((s) => s.move)) return false;
    // Buildings taken away or put back: the place of a card may be theirs.
    const kept = o.kept();
    return kept.length !== found.kept.length || kept.some((r, i) => r !== found!.kept[i]);
  };
  /** On the model, but not kept (`Model.preview`). */
  let shown: Solution | null = null;
  const live = () => model.project !== model.settled;
  let cards: { s: Solution; root: HTMLElement; due: HTMLElement; gap: HTMLElement }[] = [];

  const start = el('button', { class: 'btn', type: 'button', onclick: () => { if (!searching) look(); else if (performance.now() > stops) enough = true; } }, 'Proposer des solutions');
  const cutIt = el('button', { class: 'btn', type: 'button', title: `Un volume long devient 2 à ${CUT.most} volumes qui suivent la pente`, onclick: lookCut }, 'Couper un volume en gradins');
  const tick = (label: string) => { const box = el('input', { type: 'checkbox' }) as HTMLInputElement; return { box, root: el('label', { class: 'tr-may' }, box, label) }; };
  const [slide, spin] = [tick(`Le bâtiment peut glisser (${ROOM.slide} m au plus)`), tick(`Le bâtiment peut tourner (${ROOM.turn}° au plus)`)];
  const may = el('div', { role: 'group', 'aria-label': 'Ce que la recherche peut bouger' }, slide.root, spin.root,
    el('p', { class: 'srcline' }, 'Tout le dessin bouge d’un bloc, sans aller plus loin hors de la parcelle. Les arbres plantés et les modèles importés restent où ils sont.'));
  const said = el('p', { class: 'srcline', role: 'status' });
  const list = el('div', { class: 'tr-cards', role: 'group', 'aria-label': 'Solutions proposées' });
  const keepIt = el('button', { class: 'btn primary', type: 'button', onclick: keep }, 'Garder');
  const act = el('div', { class: 'actions', hidden: true }, keepIt, el('button', { class: 'btn', type: 'button', onclick: () => { const c = pressed(); back(); c?.focus(); } }, 'Revenir'));
  const root = el('div', { class: 'tr-offer', hidden: true }, may, el('div', { class: 'actions' }, start, cutIt), said, list, act);
  const pressed = () => cards.find((c) => c.s === shown)?.root;

  type Now = NonNullable<ReturnType<OfferHost['now']>>;
  function look(): void {
    const n = o.now();
    if (!n || searching) return;
    model.preview(null);
    const { blocks } = model.project;
    const room = { slide: slide.box.checked ? ROOM.slide : 0, turn: spin.box.checked ? ROOM.turn : 0 };
    const kept = o.kept();
    const work = (function* () {
      const list = yield* propose(n.plot, platformsOf(blocks), n.rules, n.steps, { blocks, z: model.project.baseZ, snap: n.snap });
      const even = list.find((s) => s.aims.includes('balanced'));
      const here = even && { z: even.level, g: even.g };
      return here ? [...list, ...(yield* around({ plot: n.plot, blocks, rules: n.rules, room, here, freeHere: list.some((s) => free(s.g) && !s.steps && !s.blocks), kept, enough: () => enough }))] : list;
    })();
    const moves = !!(room.slide || room.turn);
    cutting = false;
    run(work, n, blocks, kept, moves, (list) => {
      const k = list.length;
      const none = !list.some((s) => s.move);
      const still = !moves || !k ? '' : enough ? ` Recherche arrêtée avant la fin${none ? ' : aucune autre place trouvée' : ''}.` : none ? ' La recherche n’a pas trouvé de place qui fasse gagner assez.' : '';
      return k ? `${k === 1 ? 'Une solution' : `${k} solutions`}, ${k === 1 ? '' : 'sans ordre de préférence, '}pour comparer la terre et les murs seulement. Touchez une carte pour la voir.${still}`
        : n.plot.high - n.plot.low < FLAT ? 'Terrain presque plat : rien à proposer.' : 'Aucun volume ne pose sur le sol fini, dans la parcelle.';
    });
  }
  function lookCut(): void {
    const n = o.now();
    if (!n || searching) return;
    model.preview(null);
    const { blocks, baseZ: z } = model.project;
    const id = o.target();
    if (typeof id === 'string') { turn++; found = null; said.textContent = id; return o.redraw(); }
    cutting = true;
    const which = blocks.findIndex((b) => b.id === id) + 1;
    let got: Cut | null = null;
    const work = (function* () { got = yield* slice(n.plot, { blocks, z, snap: n.snap }, id, n.rules); return got.list; })();
    run(work, n, blocks, o.kept(), false, (list) => {
      const { whole, why } = got!;
      const now = whole ? ` Sans couper, au milieu de son terrain : − ${cubic(whole.g.dug)} · + ${cubic(whole.g.brought)}${blocks.length > 1 ? ' pour tout le dessin' : ''}.` : '';
      return list.length ? `Volume ${which} : ${list.length === 1 ? 'une façon' : `${list.length} façons`} de le couper, en morceaux égaux de ${CUT.shortest} m au moins (hypothèse).${now} Touchez une carte pour la voir.` : `Volume ${which} : ${why}`;
    }, byId(blocks, id));
  }
  /** Works a little at each turn, so that the hand and the picture keep theirs. */
  function run(work: Generator<undefined, Solution[]>, n: Now, blocks: Block[], kept: Pt[][], moves: boolean, tell: (list: Solution[]) => string, cut?: Block): void {
    const mine = ++turn;
    enough = false;
    stops = moves ? performance.now() + 500 : Infinity;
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
      found = { cut, blocks, plot: n.plot, rules: n.rules, snap: n.snap, kept, list: r.value };
      said.textContent = tell(r.value);
      // The drawing may have changed meanwhile: `refresh` takes old answers away.
      o.redraw();
    };
    timer = window.setTimeout(go);
  }

  const change = (s: Solution) => ({ ...atLevel(model.settled, s.level), ...(s.blocks && { blocks: s.blocks }) });
  function show(s: Solution): void {
    if (shown === s) return back();
    if (stale()) return o.redraw();
    o.wear(s.steps ? s.rules : null);
    if (!model.preview(change(s))) {
      shown = null;
      o.wear(null); said.textContent = model.why();
      return o.redraw();
    }
    shown = s;
    // Out of its group, and not one of its walls: those of a piece are others.
    if (found?.cut) model.select({ block: found.cut.id });
    said.textContent = 'Solution montrée, pas encore gardée.';
    o.redraw();
  }
  function keep(): void {
    const s = shown;
    if (!s || !live()) return draw();
    if (stale()) return o.redraw();
    const card = pressed();
    shown = null;
    const freed = o.fix();
    const done = model.preview(null) && model.edit(change(s));
    // The other cards were worked out for banks in one piece, or for the place it left.
    if (done && (s.steps || s.blocks)) found = null;
    if (done && s.steps) o.adopt(s.steps);
    said.textContent = !done ? model.why()
      : `Solution gardée.${freed ? (uneven(model.project.blocks) ? ' Les niveaux sont maintenant fixes : ils ne suivent plus les volumes.' : ' Le niveau est maintenant fixe : il ne suit plus le bâtiment.') : ''} « Annuler » remet ${s.move ? 'la place et ' : ''}${s.pieces ? 'le volume entier' : s.blocks && !s.move ? 'les hauteurs' : 'la hauteur'} d’avant${s.steps ? ' ; les paliers se règlent et s’enlèvent plus haut, dans « Talus »' : ''}.`;
    o.redraw();
    (card?.isConnected ? card : start).focus();
  }
  function back(): void {
    const cut = shown && found?.cut;
    model.preview(null);
    // Its group is there again.
    if (cut) model.select({ block: cut.id });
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
        const levels = g.platforms.map((p) => p.level);
        const { snap } = found!;
        const tiered = !!x.blocks && !x.move;
        // Beside « En gradins », or with several platforms, what no single level can do another way may.
        const kept = uneven(found!.blocks) ? 'en gardant les écarts entre plateformes' : s.some((y) => y.aims.includes('terraced')) ? 'avec un seul niveau' : '';
        const why = (a: Aim) => (kept && a === 'least' ? `${NAMES[a][1]}, ${kept}` : kept && a === 'lowest' ? `Un mur reste toujours au bord de la parcelle ${kept}` : NAMES[a][1]);
        const met = tiered ? clashes(found!.blocks, x.blocks!, found!.cut) : [];
        return { s: x, due, gap, root: el('button', { class: 'tr-card', type: 'button', onclick: () => show(x) },
          el('strong', {}, x.pieces ? `Coupé en ${x.pieces}` : x.aims.map((a) => NAMES[a][0]).join(' · ')), el('span', { class: 'muted' }, `${x.aims.map(why).join('. ')}${!x.pieces ? '' : found!.blocks.length > 1 ? '. Les autres volumes ne bougent pas' : ', puis le tout ajusté : autant de terre creusée qu’apportée'}.${x.steps ? ` Talus de ${m(x.steps.high)} m, plats de ${m(x.steps.flat)} m.` : ''}${tiered && snap ? ` Étages calés ${snap === 1 ? 'à l’étage' : 'au demi-étage'} entre volumes qui se touchent${lined(x.blocks!, snap) ? '' : ', là où c’est possible'}.` : ''}`),
          tiered ? el('span', {}, 'Polis ne vérifie pas les hauteurs du PLU : à contrôler, chaque volume partant d’un autre sol.') : null,
          tiered && !x.pieces && found!.blocks.some((b) => b.fixed) ? el('span', {}, 'Un volume réglé à la main n’est pas remis au milieu de son terrain : il bouge avec l’ensemble.') : null,
          x.pieces && found!.cut?.group !== undefined ? el('span', {}, 'Les morceaux ne font plus partie du groupe.') : null,
          met.length ? el('span', {}, `À corriger ensuite : ${met.map(([a, b]) => `les volumes ${a + 1} et ${b + 1} se rentrent dedans`).join(', ')}${x.pieces ? '' : ', car un volume en l’air ne suit pas les autres'}.`) : null,
          x.move ? el('span', {}, `Le bâtiment ${told(x.move)}. Polis ne vérifie pas les reculs du PLU : à contrôler à cette place.`) : null,
          el('span', { class: 'mono' }, levels.length > 4 ? `${levels.length} plateformes, de ${m(levels[0], 2)} à ${m(levels[levels.length - 1], 2)} m ` : `${levels.map((z) => m(z, 2)).join(' · ')} m `, gap),
          el('span', { class: 'mono' }, `− ${cubic(g.dug)} · + ${cubic(g.brought)}`),
          held(g.between, 'Mur entre plateformes'), held(g.buried, 'Mur enterré entre deux volumes'), wall, more ? el('span', {}, 'Plus de mur en limite qu’avec des talus d’un seul tenant') : null, own, wall || own ? null : el('span', {}, 'Aucun mur en limite'), due) };
      });
      list.replaceChildren(...cards.map((c) => c.root));
    }
    const { soil } = o.now() ?? {};
    const base = model.settled.baseZ;
    for (const c of cards) {
      const [on, d, due] = [c.s === shown, c.s.level - base, o.due(c.s)];
      c.root.classList.toggle('on', on);
      c.root.setAttribute('aria-pressed', String(on));
      c.gap.textContent = c.s.blocks && !c.s.move ? '' : Math.abs(d) < 0.005 ? '(niveau actuel)' : `(${d > 0 ? '+' : '−'} ${m(Math.abs(d), 2)} m)`;
      c.due.textContent = `${due} point${due > 1 ? 's' : ''} à justifier · ${soil ? `sol : ${SOILS[soil].name.toLowerCase()}` : 'sol inconnu, talus non jugés'}`;
    }
    act.hidden = !shown;
    const label = searching ? (stops < Infinity ? 'Arrêter la recherche' : 'Recherche…') : 'Proposer des solutions';
    if (start.textContent !== label) start.textContent = label;
    cutIt.disabled = searching;
  }

  return {
    root,
    /** The last search was to cut a volume: how its storeys are lined up matters. */
    cutting: () => cutting,
    /** After any change. */
    refresh(on: boolean): void {
      const n = on ? o.now() : null;
      if (shown && !live()) {
        // Drawn on where it was shown: the model kept that place (`Model.preview`).
        const kept = shown.blocks && found && model.settled.blocks !== found.blocks;
        shown = null;
        o.wear(null);
        if (kept) {
          found = null;
          said.textContent = 'Solution gardée : vous avez dessiné dessus. « Annuler » revient en arrière pas à pas.';
        } else said.textContent = 'Niveau d’avant remis.';
      }
      const old = stale();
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
