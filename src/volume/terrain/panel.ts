/** « Terrain » of the workshop (a trial, src/volume/trials.ts): how the building meets the slope, at what level, and what it moves. */

import { clear, el } from '../../ui/dom';
import type { Block } from '../blocks';
import type { Pt } from '../frame';
import { keep } from '../../data/keep';
import { atLevel, type Model } from '../model';
import { spacingOf, type Ground } from '../site3d';
import { trialOn } from '../trials';
import { cubic, grade, groundWith, LIMITS, meanUnder, plotOf, RULES, standing, type Finished, type Plot, type Rules } from './grade';
import { BROUGHT, DUG } from './mesh';
import { NONE, readTerrain, terrainSlot, type Level, type Way } from './part';

export interface TerrainHost {
  parcelId: string;
  model: Model;
  land: Pt[][];
  ground(): Ground | null;
  /** The 3D view, for the words near the hand. */
  view: HTMLElement;
  /** Another way, margin or bank was chosen: the views must follow. */
  changed(): void;
}

/** Two readings of the same ground are never equal to the centimetre: under this (m), the level has not moved. */
const NEAR = 0.05;

const m = (v: number, d = 2) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const fact = (k: string, v: string, swatch?: string) => el('div', { class: 'kv' },
  el('span', { class: 'k' }, swatch ? el('span', { class: `tr-mark${swatch === DUG ? ' dug' : ''}`, style: `--mark:${swatch}` }) : null, k), el('span', { class: 'v' }, v));

export function createTerrain(o: TerrainHost) {
  const { model } = o;
  let way: Way = 'aucun';
  let level: Level = 'fixe';
  let rules: Rules = RULES;
  /** « Au milieu » moves the level from now on; before IGN's ground has come, it is only written. */
  let following = false;
  const slot = terrainSlot(o.parcelId);
  let full = false;
  function open(): void {
    let kept = null;
    try { kept = readTerrain(JSON.parse(localStorage.getItem(slot) ?? 'null')); } catch { /* damaged: left where it is */ }
    const { way: w, level: l, margin, fill, cut } = kept ?? NONE;
    [way, level, rules] = [w, l, { margin, fill, cut }];
  }
  function store(): void {
    const now = { way, level, ...rules };
    if (localStorage.getItem(slot) === null && JSON.stringify(now) === JSON.stringify(NONE)) return;
    full = !keep(slot, JSON.stringify(now));
  }
  if (trialOn('terrain')) open();

  // --- what is worked out, once for each state of the drawing ----------------
  let plot: { ground: Ground; plot: Plot | null } | null = null;
  function plotNow(): Plot | null {
    const ground = trialOn('terrain') ? o.ground() : null;
    if (!ground) return null;
    if (plot?.ground !== ground) plot = { ground, plot: plotOf(ground, o.land) };
    return plot.plot;
  }
  /** Two of them: the variant shown and the other. */
  let done: { blocks: Block[]; z: number; rules: Rules; plot: Plot; got: Finished | null }[] = [];
  function worked(blocks: Block[], z: number): Finished | null {
    const p = way === 'aucun' ? null : plotNow();
    if (!p) return null;
    const had = done.find((d) => d.blocks === blocks && d.z === z && d.rules === rules && d.plot === p);
    if (had) return had.got;
    const got = grade(p, standing(blocks), z, rules);
    // The variant that waits is not worked out again at every step of the hand.
    const other = model.project.variants?.other;
    done = [{ blocks, z, rules, plot: p, got }, ...done.filter((d) => d.blocks === other && d.rules === rules && d.plot === p).slice(0, 1)];
    return got;
  }
  const finished = () => worked(model.project.blocks, model.project.baseZ);
  const rival = () => { const v = model.project.variants; return v ? worked(v.other, v.z ?? model.project.baseZ) : null; };
  let mean: { blocks: Block[]; ground: Ground; z: number | null } | null = null;
  let stood = '';
  const onFloor = (blocks: Block[]) => blocks.filter((b) => standing([b]).length).map((b) => b.id);
  /** While the hand moves, the level is that of the volumes that stood there when it began: lifting one must not make the others jump. */
  function middle(blocks: Block[], start?: Block[]): number | null {
    const ground = o.ground();
    if (!ground) return null;
    const ids = onFloor(start ?? blocks);
    if (!start) {
      note = stood && stood !== ids.join() && ids.length ? 'D’autres volumes posent sur le sol fini : le niveau est maintenant le milieu de ceux-là.' : '';
      stood = ids.join();
    }
    mean = { blocks, ground, z: meanUnder(ground, blocks.filter((b) => ids.includes(b.id)).flatMap((b) => [b.outline, ...b.holes])) };
    return mean.z;
  }
  /** The level already worked out for this drawing, by the change that made it. */
  function followed(blocks: Block[]): number | null {
    if (mean?.blocks === blocks && mean.ground === o.ground()) return mean.z;
    const z = middle(blocks);
    note = ''; // an undo: the level came back with the volumes, nothing to say
    return z;
  }

  // --- panel -----------------------------------------------------------------
  let note = '';
  const chips = <T extends string>(label: string, list: [T, string, string][], pick: (v: T) => void) => {
    const buttons = list.map(([v, name, title]) => el('button', { class: 'chip', type: 'button', title, onclick: () => pick(v) }, name));
    return {
      root: el('div', { class: 'vw-group tr-choice', role: 'group', 'aria-label': label }, ...buttons),
      show(now: T, off = false) {
        buttons.forEach((b, i) => {
          b.classList.toggle('on', list[i][0] === now);
          b.setAttribute('aria-pressed', String(list[i][0] === now));
          b.disabled = off;
        });
      },
    };
  };
  const ways = chips<Way>('Comment le bâtiment rencontre la pente', [
    ['aucun', 'Aucun', 'Le terrain naturel reste tel quel'],
    ['terrasser', 'Terrasser', 'Plat sous le bâtiment et autour, puis des talus : déblai et remblai'],
  ], (v) => { way = v; note = ''; store(); o.changed(); refresh(); });
  const levels = chips<Level>('Niveau du sol fini', [
    ['fixe', 'Fixe', 'Le niveau ne change pas quand le bâtiment glisse'],
    ['milieu', 'Au milieu', 'Moyenne du terrain naturel sous le bâtiment : le niveau suit quand il glisse'],
  ], (v) => { choose(v); refresh(); });
  function follow(on: boolean): void {
    following = on;
    stood = '';
    model.follow(on ? middle : null);
  }
  function choose(v: Level): void {
    note = '';
    level = v;
    store();
    follow(v === 'milieu');
    if (v !== 'milieu') return;
    const { blocks, baseZ, variants } = model.project;
    const z = middle(blocks);
    // The rule is one for the project: the variant that waits goes to its own middle too.
    const ground = o.ground();
    const other = variants && ground ? meanUnder(ground, standing(variants.other)) ?? variants.z ?? baseZ : undefined;
    if (z === null) note = 'Aucun volume ne pose sur le sol fini : le niveau reste où il est.';
    if ((z ?? baseZ) !== baseZ || (variants && other !== (variants.z ?? baseZ))) model.edit({ baseZ: z ?? baseZ, ...(variants ? { variants: { ...variants, z: other } } : {}) });
  }
  /** IGN's ground has come, or a finer one in its place. A level that was saved is never moved without a word. */
  function arrived(): void {
    if (!trialOn('terrain') || level !== 'milieu' || !o.ground()) return;
    const was = following;
    follow(true);
    const z = middle(model.project.blocks);
    if (z === null || Math.abs(z - model.project.baseZ) <= NEAR) return;
    if (was) {
      model.edit(atLevel(model.project, z));
      note = 'Terrain plus fin reçu : le niveau du milieu a été recalculé.';
      return;
    }
    level = 'fixe';
    follow(false);
    note = `Le terrain reçu n’est plus celui de l’enregistrement (milieu à ${m(z)} m) : le niveau enregistré est gardé, fixe.`;
  }
  const input = (label: string, unit: string, attrs: Record<string, number>, set: (v: number) => boolean) => {
    const id = `vw-tr-${label.replace(/\W+/g, '-').toLowerCase()}`;
    const box = el('input', { id, class: 'inp mono', type: 'number', ...attrs, onchange: () => {
      if (box.value !== '' && Number.isFinite(Number(box.value)) && set(Number(box.value))) note = '';
      refresh(true);
    } }) as HTMLInputElement;
    return { box, root: el('div', { class: 'vw-field' }, el('label', { for: id }, label), box, el('span', { class: 'muted' }, unit)) };
  };
  const floor = input('Sol fini (NGF)', 'm', { step: 0.05 }, (v) => {
    if (!(v > -50 && v < 4000)) return false;
    const was = level === 'milieu';
    if (was) choose('fixe');
    if (!model.edit(atLevel(model.project, v))) return false;
    if (was) queueMicrotask(() => { note = 'Niveau tapé : il ne suit plus le bâtiment.'; refresh(); });
    return true;
  });
  const rule = (key: keyof Rules, label: string, unit: string) => {
    const [min, max] = LIMITS[key];
    return { key, ...input(label, unit, { min, max, step: 0.5 }, (v) => {
      if (v < min || v > max) { queueMicrotask(() => { note = `« ${label} » : de ${m(min, 1)} à ${m(max, 1)}.`; refresh(); }); return false; }
      rules = { ...rules, [key]: v };
      store();
      o.changed();
      return true;
    }) };
  };
  const fields = [rule('margin', 'Plat autour du bâtiment', 'm'), rule('fill', 'Talus de remblai : pour 1 m de haut', 'm'), rule('cut', 'Talus de déblai : pour 1 m de haut', 'm')];
  const banks = el('div', { hidden: true }, ...fields.map((f) => f.root));
  const words = el('p', { class: 'srcline', role: 'status' });
  const results = el('div', {});
  const root = el('section', { class: 'tr', hidden: true }, el('p', { class: 'eyebrow' }, 'Terrain · essai'),
    el('p', { class: 'tr-ask' }, 'Comment le bâtiment rencontre-t-il la pente ?'), ways.root, banks,
    el('p', { class: 'tr-ask' }, 'À quel niveau ?'), levels.root, floor.root, words, results);

  /** RGE ALTI is asked at half a metre like the LiDAR, but holds one altitude a metre. */
  const precision = (g: Ground) => `Terrain IGN ${g.source} : un point tous les ${m(g.source === 'RGE ALTI' ? Math.max(1, spacingOf(g)) : spacingOf(g), 1)} m sur la parcelle${spacingOf(g) > 1 ? ' (le relevé fin n’est pas venu, ou la parcelle est trop grande)' : ''}. Il ne voit pas un muret.`;
  function draw(): void {
    clear(results);
    const p = plotNow();
    if (way === 'aucun' || !p) return;
    const g = finished();
    if (!g) return results.append(el('p', { class: 'srcline' }, 'Aucun volume ne pose sur le sol fini, dans la parcelle : le terrain n’est pas touché.'));
    // A few centimetres are not a result.
    const flat = p.high - p.low < 0.5;
    if (flat && g.dug < 5 && g.brought < 5) return results.append(el('p', {}, 'Terrain presque plat : rien à terrasser.'), el('p', { class: 'srcline' }, `${m(p.high - p.low)} m entre le point le plus bas et le plus haut de la parcelle.`));
    const gap = g.brought - g.dug;
    if (flat) results.append(el('p', {}, `Terrain presque plat : ${m(p.high - p.low)} m entre le point le plus bas et le plus haut de la parcelle.`));
    results.append(
      fact('Déblai (−)', cubic(g.dug), DUG), fact('Remblai (+)', cubic(g.brought), BROUGHT),
      fact('Écart', Math.abs(gap) < 2.5 ? 'à peu près nul' : `${cubic(gap)} ${gap > 0 ? 'à apporter' : 'à évacuer'}`),
      fact('Creusé au plus', `${m(g.deepest, 1)} m`), fact('Relevé au plus', `${m(g.highest, 1)} m`),
      fact('Murs de soutènement', g.walls.length < 0.5 ? 'aucun' : `${m(g.walls.length, 0)} m, jusqu’à ${m(g.walls.high, 1)} m de haut`),
      ...(g.against.length < 0.5 ? [] : [fact('Terre tenue par le bâtiment, en limite', `${m(g.against.length, 0)} m, jusqu’à ${m(g.against.high, 1)} m`)]),
      el('p', { class: 'srcline' }, 'Jusqu’au sol fini seulement, sans fondations ni sous-sol, et dans la parcelle. Les pentes des talus sont des hypothèses.'),
      el('p', { class: 'srcline' }, 'En place, sans le foisonnement des terres. Pour comparer des positions, pas pour un devis.'),
      el('p', { class: 'srcline' }, precision(p.ground)),
      el('p', { class: 'srcline' }, 'Un mur apparaît là où un talus n’a pas la place de finir avant la limite de la parcelle.'));
  }
  let shown = model.project.variants?.on;
  function refresh(force = false): void {
    const on = trialOn('terrain');
    root.hidden = !on;
    if (!on) return;
    const ground = o.ground();
    const { variants } = model.project;
    // Another variant: what was said, and what stood on the ground, were about the first one.
    if (variants?.on !== shown) { shown = variants?.on; stood = ''; note = ''; }
    // Set by an undo, the assistant or the other view: it follows no more, and says so.
    if (following && ground) {
      const z = followed(model.project.blocks);
      if (z !== null && Math.abs(z - model.project.baseZ) > NEAR) {
        choose('fixe');
        note = 'Niveau changé : il ne suit plus le bâtiment.';
      }
    }
    ways.show(way, !ground);
    levels.show(level, !ground);
    banks.hidden = way === 'aucun';
    const put = (box: HTMLInputElement, v: string) => { if (force || document.activeElement !== box) box.value = v; };
    put(floor.box, model.project.baseZ.toFixed(2));
    for (const f of fields) put(f.box, String(rules[f.key]));
    words.textContent = full ? 'Réglages du terrain non enregistrés : mémoire du navigateur pleine.'
      : note || (!ground ? 'Terrain IGN non reçu : rien à terrasser.' : variants ? 'Chaque variante a son niveau ; la façon de terrasser et les talus sont les mêmes pour les deux.' : '');
    draw();
  }

  // --- words near the hand ---------------------------------------------------
  const tip = el('div', { class: 'vw-tip mono tr-tip', hidden: true, 'aria-hidden': 'true' });
  o.view.append(tip);
  let hand: { x: number; y: number; touch: boolean } | null = null;
  let from: Block[] | null = null;
  const stop = new AbortController();
  const at = (e: PointerEvent) => { const b = o.view.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top, touch: e.pointerType === 'touch' }; };
  o.view.addEventListener('pointerdown', (e) => { if (!hand) { hand = at(e); from = model.project.blocks; } }, { capture: true, signal: stop.signal });
  window.addEventListener('pointermove', (e) => { if (hand && e.buttons) hand = at(e); }, { capture: true, signal: stop.signal });
  for (const end of ['pointerup', 'pointercancel'] as const) window.addEventListener(end, () => { hand = null; tip.hidden = true; }, { capture: true, signal: stop.signal });
  /** After each image: figures of the ground on screen. */
  function tell(): void {
    const g = hand && model.project.blocks !== from ? finished() : null;
    tip.hidden = !g;
    if (!g || !hand) return;
    tip.textContent = `sol fini ${m(g.level)} · − ${cubic(g.dug)} · + ${cubic(g.brought)}`;
    const [w, h] = [o.view.clientWidth, o.view.clientHeight];
    // Under the live distance when there is one; else beside the hand.
    const said = o.view.querySelector<HTMLElement>('.gz-tip:not([hidden])')?.getBoundingClientRect();
    const box = o.view.getBoundingClientRect();
    const [x, y] = said ? [said.left - box.left, said.bottom - box.top + 6] : [hand.x - tip.offsetWidth / 2, hand.touch ? hand.y - 120 : hand.y + 44];
    tip.style.transform = `translate(${Math.max(4, Math.min(x, w - tip.offsetWidth - 4))}px, ${Math.max(4, Math.min(y, h - tip.offsetHeight - 4))}px)`;
  }

  return {
    root, refresh, follow: tell, arrived,
    /** For the 3D view and the section; `rival`: the variant that waits. */
    plot: plotNow, finished, rival, worked,
    /** The ground the project stands on: finished where it is worked, else IGN's. */
    ground: (mine = true): Ground | null => { const g = mine ? finished() : rival(); return g ? groundWith(g) : o.ground(); },
    /** How the earth is worked, in one word: with the level and the volumes, it makes the ground. */
    key: (): string => (way === 'aucun' || !plotNow() ? '' : JSON.stringify([way, rules])),
    /** The trial was switched on or off. Off, the building keeps its level, the ground is natural again, and what was saved stays saved. */
    toggle(): void {
      note = '';
      if (trialOn('terrain')) return open();
      [way, level, rules] = ['aucun', 'fixe', RULES];
      follow(false);
    },
    dispose(): void { stop.abort(); model.follow(null); },
  };
}
