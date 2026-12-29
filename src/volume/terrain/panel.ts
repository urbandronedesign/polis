/** « Terrain » of the workshop (a trial, src/volume/trials.ts): how the building meets the slope, at what level, and what it moves. */

import { clear, el } from '../../ui/dom';
import type { Block } from '../blocks';
import type { Pt } from '../frame';
import { keep } from '../../data/keep';
import { atLevel, type Model } from '../model';
import { spacingOf, type Ground } from '../site3d';
import { trialOn } from '../trials';
import { cubic, gradeAll, groundWith, LIMITS, meanUnder, platformsOf, plotOf, RULES, standing, type Finished, type Plot, type Rules } from './grade';
import { BROUGHT, DUG } from './mesh';
import { createOffer } from './offer';
import { NONE, readTerrain, SOIL_IDS, STEP_LIMITS, STEPS, terrainSlot, type Steps, type Level, type Soil, type Way } from './part';
import { ADVICE, checks, held, kindOf, notChecked, SOILS, type Check, type Place, type SiteRisks } from './rules';

export interface TerrainHost {
  parcelId: string;
  model: Model;
  land: Pt[][];
  ground(): Ground | null;
  /** The 3D view, for the words near the hand. */
  view: HTMLElement;
  /** Another way, margin, bank or soil was chosen: the views must follow. */
  changed(): void;
  /** What the maps say of the ground here; asked again after a failure. */
  risks(): Promise<SiteRisks>;
  /** Existing buildings that stay. */
  kept(): Pt[][];
  /** Brings a place of the model under the eyes. */
  look(at: Place): void;
  /** Where it is drawn in the 3D view, in pixels; null when it is not. */
  seen(at: Place): { x: number; y: number } | null;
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
  /** As typed; `rules`: what the soil allows of it. */
  let typed: Rules = RULES;
  let soil: Soil | undefined;
  let rules: Rules = RULES;
  const hold = () => { rules = held(typed, soil); };
  /** Of a solution that is shown and not kept (offer.ts): they last as long as the preview of the model. */
  let worn: Rules | null = null;
  const inUse = (): Rules => (worn && model.project !== model.settled ? worn : rules);
  /** Kept for the next time steps are chosen. */
  let lastSteps: Steps = STEPS;
  /** « Au milieu » moves the level from now on; before IGN's ground has come, it is only written. */
  let following = false;
  const slot = terrainSlot(o.parcelId);
  let full = false;
  function open(): void {
    let kept = null;
    try { kept = readTerrain(JSON.parse(localStorage.getItem(slot) ?? 'null')); } catch { /* damaged: left where it is */ }
    const { way: w, level: l, margin, fill, cut, steps, soil: s } = kept ?? NONE;
    [way, level, typed, soil] = [w, l, { margin, fill, cut, ...(steps && { steps }) }, s];
    lastSteps = steps ?? STEPS;
    hold();
  }
  function store(): void {
    const now = { way, level, ...typed, ...(soil && { soil }) };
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
    const rules = inUse();
    const had = done.find((d) => d.blocks === blocks && d.z === z && d.rules === rules && d.plot === p);
    if (had) return had.got;
    const got = gradeAll(p, platformsOf(blocks).map((x) => ({ ...x, level: z + x.level })), rules);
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
    model.preview(null);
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
    model.preview(null);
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
    model.preview(null);
    const was = level === 'milieu';
    if (was) choose('fixe');
    if (!model.edit(atLevel(model.project, v))) return false;
    if (was) queueMicrotask(() => { note = 'Niveau tapé : il ne suit plus le bâtiment.'; refresh(); });
    return true;
  });
  const rule = (key: keyof typeof LIMITS, label: string, unit: string) => {
    const [min, max] = LIMITS[key];
    return { key, ...input(label, unit, { min, max, step: 0.5 }, (v) => {
      if (v < min || v > max) { queueMicrotask(() => { note = `« ${label} » : de ${m(min, 1)} à ${m(max, 1)}.`; refresh(); }); return false; }
      typed = { ...typed, [key]: v };
      hold();
      // Refused: not kept in silence for the day the soil is unknown again.
      typed = { ...typed, [key]: rules[key] };
      if (rules[key] !== v) queueMicrotask(() => { note = `${SOILS[soil!].name} : pas plus raide que ${rules[key].toLocaleString('fr-FR')} m pour 1 m de haut.`; refresh(); });
      store();
      o.changed();
      return true;
    }) };
  };
  const fields = [rule('margin', 'Plat autour du bâtiment', 'm'), rule('fill', 'Talus de remblai : pour 1 m de haut', 'm'), rule('cut', 'Talus de déblai : pour 1 m de haut', 'm')];
  const setSteps = (steps: Steps | undefined) => {
    const { steps: _, ...rest } = typed;
    if (steps) lastSteps = steps;
    typed = steps ? { ...rest, steps } : rest;
    hold();
    store();
  };
  const shapes = chips<'un' | 'paliers'>('Forme des talus', [
    ['un', 'D’un seul tenant', 'Une seule pente, du plat jusqu’au terrain naturel'],
    ['paliers', 'En paliers', 'De petits talus séparés par des parties plates : moins raide au total, mais plus long'],
  ], (v) => {
    // What is seen, be it a solution that is not kept: touching it again changes nothing.
    if ((v === 'paliers') === !!inUse().steps) return;
    model.preview(null);
    if ((v === 'paliers') === !!typed.steps) return;
    note = '';
    setSteps(v === 'paliers' ? lastSteps : undefined);
    o.changed();
    refresh(true);
  });
  const stepRule = (key: keyof Steps, label: string) => {
    const [min, max] = STEP_LIMITS[key];
    return { key, ...input(label, 'm', { min, max, step: 0.5 }, (v) => {
      if (v < min || v > max) { queueMicrotask(() => { note = `« ${label} » : de ${m(min, 1)} à ${m(max, 1)}.`; refresh(); }); return false; }
      const seen = inUse().steps ?? lastSteps;
      if (model.project !== model.settled) {
        model.preview(null);
        queueMicrotask(() => { note = 'Ces paliers sont maintenant dans les réglages. Le niveau est celui d’avant la solution montrée.'; refresh(); });
      }
      setSteps({ ...seen, [key]: v });
      o.changed();
      return true;
    }) };
  };
  const stepFields = [stepRule('high', 'Hauteur d’un palier'), stepRule('flat', 'Largeur du plat')];
  const stepBox = el('div', { hidden: true }, ...stepFields.map((f) => f.root), el('p', { class: 'srcline' }, 'Hypothèses de départ. Des paliers prennent plus de place qu’un seul talus.'));
  const soils = el('select', { id: 'vw-tr-soil', class: 'inp', onchange: () => {
    soil = SOIL_IDS.find((s) => s === soils.value);
    note = '';
    const was = rules;
    hold();
    store();
    if (was !== rules) o.changed();
    refresh(true);
  } }, el('option', { value: '' }, 'Inconnu'), ...SOIL_IDS.map((s) => el('option', { value: s }, SOILS[s].name)));
  const banks = el('div', { hidden: true }, el('div', { class: 'vw-field tr-soil' }, el('label', { for: 'vw-tr-soil' }, 'Sol (hypothèse)'), soils), ...fields.map((f) => f.root), el('p', { class: 'tr-ask' }, 'Talus'), shapes.root, stepBox);
  const words = el('p', { class: 'srcline', role: 'status' });
  const results = el('div', {});
  const list = el('div', {});
  const count = el('p', { class: 'srcline', role: 'status', tabindex: -1 });
  const verdict = el('div', { class: 'tr-checks', hidden: true }, el('p', { class: 'eyebrow' }, 'Vraisemblance du terrassement'), count, list);
  const offer = createOffer({
    model,
    now: () => { const p = way === 'aucun' ? null : plotNow(); return p && { plot: p, rules, soil, steps: lastSteps }; },
    kept: o.kept,
    wear(r) { worn = r; },
    adopt(steps) { setSteps(steps); o.changed(); },
    due: ({ g, rules: r }) => checks(g, r, soil, risks).filter((c) => c.result === 'à justifier').length,
    fix() {
      if (level !== 'milieu') return false;
      level = 'fixe';
      store();
      follow(false);
      return true;
    },
    redraw: () => refresh(true),
  });
  const root = el('section', { class: 'tr', hidden: true }, el('p', { class: 'eyebrow' }, 'Terrain · essai'),
    el('p', { class: 'tr-ask' }, 'Comment le bâtiment rencontre-t-il la pente ?'), ways.root, banks,
    el('p', { class: 'tr-ask' }, 'À quel niveau ?'), levels.root, floor.root, words, offer.root, results, verdict);

  /** RGE ALTI is asked at half a metre like the LiDAR, but holds one altitude a metre. */
  const precision = (g: Ground) => `Terrain IGN ${g.source} : un point tous les ${m(g.source === 'RGE ALTI' ? Math.max(1, spacingOf(g)) : spacingOf(g), 1)} m sur la parcelle${spacingOf(g) > 1 ? ' (le relevé fin n’est pas venu, ou la parcelle est trop grande)' : ''}. Il ne voit pas un muret.`;
  // --- « Vraisemblance » -----------------------------------------------------
  let risks: SiteRisks | null = null;
  let asked = false;
  function ask(): void {
    if (asked) return;
    asked = true;
    void o.risks().then((r) => { risks = r; refresh(); }, () => { asked = false; });
  }
  const unfolded = new Set<string>();
  let places = new Map<string, Place | undefined>();
  let pinned = '';
  let pin: Place | null = null;
  let said = '';
  const MARK = { plausible: 'ok', 'à justifier': 'due', 'non déterminé': 'none' };
  function line(c: Check): HTMLElement {
    const { source } = c;
    return el('details', { class: 'rule tr-check', 'data-id': c.id, open: unfolded.has(c.id) }, el('summary', { onclick: () => {
      const opens = !unfolded.delete(c.id);
      if (opens) unfolded.add(c.id);
      pinned = opens ? c.id : '';
      pin = places.get(pinned) ?? null;
      if (pin) o.look(pin);
      place();
    } }, el('span', {}, c.title), el('span', { class: `rstatus tr-${MARK[c.result]}` }, c.result)),
    el('p', { class: 'tr-measure' }, c.measure), c.why ? el('p', {}, c.why) : null,
    el('p', { class: 'srcline' }, `${kindOf(source)} · `, source.url ? el('a', { href: source.url, target: '_blank', rel: 'noopener' }, source.name) : source.name));
  }
  function judge(g: Finished | null): void {
    const all = g ? checks(g, inUse(), soil, risks) : [];
    places = new Map(all.map((c) => [c.id, c.at]));
    pin = places.get(pinned) ?? null;
    // The same words: the lines stay, with what is open and where the keyboard is.
    const now = JSON.stringify(all.map(({ at, ...c }) => c));
    if (now === said) return;
    said = now;
    const hand = list.contains(document.activeElement) ? document.activeElement!.closest<HTMLElement>('[data-id]')?.dataset.id ?? '' : null;
    clear(list);
    verdict.hidden = !all.length;
    if (!all.length) return;
    const many = (r: Check['result'], one: string, more = one) => { const n = all.filter((c) => c.result === r).length; return n ? [`${n} ${n > 1 ? more : one}`] : []; };
    const sum = [...many('à justifier', 'à justifier'), ...many('non déterminé', 'non déterminé', 'non déterminés'), ...many('plausible', 'plausible', 'plausibles')].join(' · ');
    if (count.textContent !== sum) count.textContent = sum;
    list.append(...all.map(line),
      risks && Object.values(risks).some((k) => k.is === 'fail') ? el('button', { class: 'btn ghost', type: 'button', onclick: () => { asked = false; risks = null; refresh(); } }, 'Redemander les risques') : '',
      el('p', { class: 'srcline' }, notChecked(finished()!)), el('p', { class: 'srcline' }, ADVICE));
    // The keyboard stays on its line; when that one is gone, on the summary above.
    if (hand !== null) (list.querySelector<HTMLElement>(`[data-id="${hand}"] > summary`) ?? count).focus({ preventScroll: true });
  }

  function draw(): void {
    clear(results);
    const p = plotNow();
    const g = way === 'aucun' || !p ? null : finished();
    judge(g && (p!.high - p!.low >= 0.5 || g.dug >= 5 || g.brought >= 5) ? g : null);
    if (way === 'aucun' || !p) return;
    if (!g) return results.append(el('p', { class: 'srcline' }, 'Aucun volume ne pose sur le sol fini, dans la parcelle : le terrain n’est pas touché.'));
    // A few centimetres are not a result.
    const flat = p.high - p.low < 0.5;
    if (flat && g.dug < 5 && g.brought < 5) return results.append(el('p', {}, 'Terrain presque plat : rien à terrasser.'), el('p', { class: 'srcline' }, `${m(p.high - p.low)} m entre le point le plus bas et le plus haut de la parcelle.`));
    const gap = g.brought - g.dug;
    if (flat) results.append(el('p', {}, `Terrain presque plat : ${m(p.high - p.low)} m entre le point le plus bas et le plus haut de la parcelle.`));
    const { steps, fill, cut } = inUse();
    if (steps && Math.min(steps.high * Math.min(fill, cut), steps.flat) < 2 * p.step) results.append(el('p', { class: 'srcline' }, `Le terrain est dessiné avec un point tous les ${m(p.step)} m : des paliers aussi petits y paraissent arrondis.`));
    results.append(
      fact('Déblai (−)', cubic(g.dug), DUG), fact('Remblai (+)', cubic(g.brought), BROUGHT),
      fact('Écart', Math.abs(gap) < 2.5 ? 'à peu près nul' : `${cubic(gap)} ${gap > 0 ? 'à apporter' : 'à évacuer'}`),
      fact('Creusé au plus', `${m(g.deepest, 1)} m`), fact('Relevé au plus', `${m(g.highest, 1)} m`),
      fact('Murs de soutènement', g.walls.length < 0.5 ? 'aucun' : `${m(g.walls.length, 0)} m, jusqu’à ${m(g.walls.high, 1)} m de haut`),
      ...(g.between.length < 0.5 ? [] : [fact('Murs entre plateformes', `${m(g.between.length, 0)} m, jusqu’à ${m(g.between.high, 1)} m de haut`)]),
      ...(g.buried.length < 0.5 ? [] : [fact('Mur enterré entre deux volumes', `${m(g.buried.length, 0)} m, jusqu’à ${m(g.buried.high, 1)} m`)]),
      ...(g.against.length < 0.5 ? [] : [fact('Terre tenue par le bâtiment, en limite', `${m(g.against.length, 0)} m, jusqu’à ${m(g.against.high, 1)} m`)]),
      el('p', { class: 'srcline' }, 'Jusqu’au sol fini seulement, sans fondations ni sous-sol, et dans la parcelle. Les pentes des talus sont des hypothèses.'),
      el('p', { class: 'srcline' }, 'En place, sans le foisonnement des terres. Pour comparer des positions, pas pour un devis.'),
      el('p', { class: 'srcline' }, precision(p.ground)),
      el('p', { class: 'srcline' }, 'Un mur apparaît là où un talus n’a pas la place de finir avant la limite de la parcelle.'));
  }
  let shown = model.project.variants?.on;
  function refresh(force = false): void {
    const on = trialOn('terrain');
    offer.refresh(on);
    root.hidden = !on;
    if (!on) return;
    const ground = o.ground();
    const { variants } = model.project;
    // Another variant: what was said, and what stood on the ground, were about the first one.
    if (variants?.on !== shown) { shown = variants?.on; stood = ''; note = ''; }
    // Set by an undo, the assistant or the other view: it follows no more, and says so.
    if (following && ground && model.project === model.settled) {
      const z = followed(model.project.blocks);
      if (z !== null && Math.abs(z - model.project.baseZ) > NEAR) {
        choose('fixe');
        note = 'Niveau changé : il ne suit plus le bâtiment.';
      }
    }
    if (way !== 'aucun' && ground) ask();
    ways.show(way, !ground);
    soils.value = soil ?? '';
    levels.show(level, !ground);
    banks.hidden = way === 'aucun';
    const put = (box: HTMLInputElement, v: string) => { if (force || document.activeElement !== box) box.value = v; };
    put(floor.box, model.project.baseZ.toFixed(2));
    for (const f of fields) {
      if (f.key !== 'margin') f.box.min = String(held({ margin: 0, fill: LIMITS.fill[0], cut: LIMITS.cut[0] }, soil)[f.key]);
      put(f.box, String(rules[f.key]));
    }
    const { steps } = inUse();
    shapes.show(steps ? 'paliers' : 'un');
    stepBox.hidden = !steps;
    for (const f of stepFields) put(f.box, String((steps ?? lastSteps)[f.key]));
    words.textContent = full ? 'Réglages du terrain non enregistrés : mémoire du navigateur pleine.'
      : note || (!ground ? 'Terrain IGN non reçu : rien à terrasser.' : variants ? 'Chaque variante a son niveau ; la façon de terrasser et les talus sont les mêmes pour les deux.' : '');
    draw();
  }

  // --- words near the hand ---------------------------------------------------
  const tip = el('div', { class: 'vw-tip mono tr-tip', hidden: true, 'aria-hidden': 'true' });
  const ring = el('div', { class: 'tr-pin', hidden: true, 'aria-hidden': 'true' });
  o.view.append(tip, ring);
  /** The ring on the place of the line that was touched last. */
  function place(): void {
    const at = pin && root.offsetParent ? o.seen(pin) : null;
    ring.hidden = !at;
    if (at) ring.style.transform = `translate(${at.x}px, ${at.y}px)`;
  }
  let hand: { x: number; y: number; touch: boolean } | null = null;
  let from: Block[] | null = null;
  const stop = new AbortController();
  const at = (e: PointerEvent) => { const b = o.view.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top, touch: e.pointerType === 'touch' }; };
  o.view.addEventListener('pointerdown', (e) => { if (!hand) { hand = at(e); from = model.project.blocks; } }, { capture: true, signal: stop.signal });
  window.addEventListener('pointermove', (e) => { if (hand && e.buttons) hand = at(e); }, { capture: true, signal: stop.signal });
  for (const end of ['pointerup', 'pointercancel'] as const) window.addEventListener(end, () => { hand = null; tip.hidden = true; }, { capture: true, signal: stop.signal });
  /** After each image: figures of the ground on screen. */
  function tell(): void {
    place();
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
    key: (): string => (way === 'aucun' || !plotNow() ? '' : JSON.stringify([way, inUse()])),
    /** The trial was switched on or off. Off, the building keeps its level, the ground is natural again, and what was saved stays saved. */
    toggle(): void {
      note = '';
      model.preview(null);
      if (trialOn('terrain')) return open();
      [way, level, typed, soil] = ['aucun', 'fixe', RULES, undefined];
      hold();
      follow(false);
    },
    dispose(): void { stop.abort(); offer.dispose(); model.follow(null); },
  };
}
