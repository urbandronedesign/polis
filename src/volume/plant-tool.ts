/**
 * « Planter »: what a tap, a drag and the form do to the student's own trees, for the plan, both 3D views and the panel. One
 * planter per model, so that every view shows the same tree picked and the same species to plant next.
 */

import { keep } from '../data/keep';
import { el } from '../ui/dom';
import { usesFingers } from '../ui/touch';
import type { Pt } from './frame';
import type { Model, Project } from './model';
import { KINDS, MAX_PLANTS, PLANT_LIMITS, coveredBy, kindOf, offLand, plantsOf, plantsSlot, readPlants, sizeOf, sizeText, treeOf, withPlants, writePlants, type Plant } from './plant';
import { inside } from './shape';
import { HALF, groundAt, type Ground } from './site3d';
import type { Tree } from './maquette';

/** Words when it cannot be done, else null. */
type Done = string | null;
/** What the planter must know of the place. */
export interface PlantSite {
  /** Every ring of the parcel. */
  land: Pt[][];
  ground(): Ground | null;
  /** Buildings that stand: nobody plants inside. */
  buildings(): Pt[][];
}
type Next = Pick<Plant, 'kind' | 'h' | 'd'>;

function createPlanter(model: Model) {
  const subs = new Set<() => void>();
  const tell = () => subs.forEach((f) => f());
  let on = false;
  let picked: number | null = null;
  let next: Next = { kind: 'tilia cordata' };
  let site: PlantSite | null = null;
  const list = () => plantsOf(model.project);
  const find = (id: number | null) => list().find((p) => p.id === id);
  const refused = (at: Pt): Done => {
    if (Math.max(...at.map(Math.abs)) > HALF - 1) return 'Trop loin : on plante sur la maquette du site.';
    if (coveredBy(at, model.project.blocks)) return 'Un volume est ici : on plante au sol.';
    return site?.buildings().some((r) => inside(at, r)) ? 'Un bâtiment est ici : on plante au sol.' : null;
  };
  const round = (p: Pt): Pt => [Math.round(p[0] * 20) / 20, Math.round(p[1] * 20) / 20];
  const put = (l: Plant[]): Done => (model.edit(withPlants(model.project, l)) ? null : model.why());

  // The same number is another tree in the other variant.
  let variant = model.project.variants?.on;
  model.subscribe(() => {
    if (variant === model.project.variants?.on) return;
    variant = model.project.variants?.on;
    if (picked !== null) { picked = null; tell(); }
  });

  const self = {
    get on() { return on; },
    get picked(): number | null { return find(picked) ? picked : null; },
    /** Of the tree picked, else of the next one. */
    get now(): Next { return find(picked) ?? next; },
    setOn(v: boolean): void {
      if (on === v) return;
      on = v;
      if (!v) picked = null;
      tell();
    },
    pick(id: number | null): void {
      if (picked === id) return;
      picked = id;
      tell();
    },
    plant(at: Pt): Done {
      const l = list();
      const no = l.length >= MAX_PLANTS ? `${MAX_PLANTS} arbres au plus.` : refused(at);
      if (no) return no;
      const { kind, h, d } = self.now;
      next = { kind, ...(h === undefined ? {} : { h }), ...(d === undefined ? {} : { d }) };
      const id = l.reduce((m, p) => Math.max(m, p.id), 0) + 1;
      const wrong = put([...l, { id, at: round(at), ...next }]);
      if (!wrong) self.pick(id);
      return wrong;
    },
    /** `null`: back to the supposed size. */
    change(patch: { kind?: string; h?: number | null; d?: number | null }): Done {
      for (const k of ['h', 'd'] as const) {
        const [v, [min, max]] = [patch[k], PLANT_LIMITS[k]];
        if (v !== undefined && v !== null && !(v >= min && v <= max)) return `${k === 'h' ? 'Hauteur' : 'Couronne'} : de ${String(min).replace('.', ',')} à ${max} m.`;
      }
      const changed = (p: Next): Next => {
        const out: Next = { kind: patch.kind ?? p.kind };
        for (const k of ['h', 'd'] as const) {
          const v = patch[k] === undefined ? p[k] : patch[k];
          if (v !== undefined && v !== null) out[k] = v;
        }
        return out;
      };
      const p = find(picked);
      if (p) {
        const wrong = put(list().map((x) => (x === p ? { id: x.id, at: x.at, ...changed(x) } : x)));
        if (wrong) return wrong;
      }
      next = changed(p ?? next);
      tell();
      return null;
    },
    remove(): Done {
      const p = find(picked);
      if (!p) return 'Touchez d’abord un arbre planté.';
      const wrong = put(list().filter((x) => x !== p));
      if (!wrong) self.pick(null);
      return wrong;
    },
    /** The planted tree under a point of the ground: within its trunk's reach, else within its crown. The nearest wins. */
    at(p: Pt, reach: number): number | null {
      let [best, far]: [number | null, number] = [null, Infinity];
      for (const t of list()) {
        const d = Math.hypot(t.at[0] - p[0], t.at[1] - p[1]);
        if (d < far && d <= Math.max(reach, sizeOf(t).crown / 4)) [best, far] = [t.id, d];
      }
      return best;
    },
    /** Holds a tree: `to` moves it and says why when it cannot stand there; `end` makes one step of the whole move. */
    grab(id: number, finger: boolean): { from: Pt; to(p: Pt): Done; end(): void } | null {
      const p = find(id);
      if (!p || holds.has(id)) return null;
      holds.add(id);
      const start = model.project.plants;
      const letGo = model.hold(-id, finger); // no volume has this number: undo and « Supprimer » wait
      let mine = start;
      let over = false;
      self.pick(id);
      return {
        from: p.at,
        to(q) {
          if (over) return null;
          const at = round(q);
          const no = refused(at);
          if (no) return no;
          const now = model.project;
          if (!find(id)) return 'Cet arbre n’est plus là.';
          // Brought back, with nothing else moved meanwhile: the very same list, so that there is nothing to undo.
          const back = start && now.plants === mine && at[0] === p.at[0] && at[1] === p.at[1];
          const plants = back ? start : withPlants(now, plantsOf(now).map((x) => (x.id === id ? { ...x, at: back ? p.at : at } : x))).plants;
          mine = plants;
          return model.drag({ plants }) ? null : model.why();
        },
        end() {
          if (over) return;
          over = true;
          holds.delete(id);
          letGo();
          model.endDrag();
        },
      };
    },
    setSite(s: PlantSite): void { site = s; },
    /** Height of the ground above the lowest floor, from IGN's ground; 0 while it is unknown. */
    level(p: Pt): number {
      const g = site?.ground();
      return g ? groundAt(g, p) - model.project.baseZ : 0;
    },
    /** Those that can stand, as drawn. */
    trees: (): Tree[] => list().filter((p) => !coveredBy(p.at, model.project.blocks)).map(treeOf),
    /** The tree picked, in a sentence. */
    words(): string {
      const p = find(picked);
      if (!p) return '';
      return `${kindOf(p.kind).name}, ${sizeText(p)}.${site && offLand(p.at, site.land) ? ' Hors de la parcelle.' : ''}`;
    },
    /** How many, and what must be said of them. */
    facts(): { count: number; out: number; covered: number; supposed: number } {
      const l = list();
      return {
        count: l.length, out: site ? l.filter((p) => offLand(p.at, site!.land)).length : 0,
        covered: l.filter((p) => coveredBy(p.at, model.project.blocks)).length, supposed: l.filter((p) => p.h === undefined || p.d === undefined).length,
      };
    },
    subscribe(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; },
  };
  const holds = new Set<number>();
  return self;
}
export type Planter = ReturnType<typeof createPlanter>;
const planters = new WeakMap<Model, Planter>();
export function planterOf(model: Model): Planter {
  let p = planters.get(model);
  if (!p) planters.set(model, p = createPlanter(model));
  return p;
}

// --- kept in the browser -------------------------------------------------------

/** What the drawing itself may hold of them is not trusted: only their own place is read, and checked. */
export function withTrees(p: Project, parcelId: string): Project {
  const { plants: _, ...rest } = p;
  try {
    const got = readPlants(JSON.parse(localStorage.getItem(plantsSlot(parcelId)) ?? 'null'));
    if (got) return { ...rest, plants: got };
  } catch { /* damaged: left where it is */ }
  return rest;
}
/** Trees first, then drawing and variants by `keepWork`: all, or none. What could not be read at opening stays until trees are planted. */
export function keepTrees(parcelId: string, opened: Project, keepWork: (p: Project) => boolean): (p: Project) => boolean {
  const slot = plantsSlot(parcelId);
  let had = !!opened.plants;
  return (p) => {
    const before = localStorage.getItem(slot);
    const some = !!p.plants?.some((l) => l.length);
    if (some) {
      if (!keep(slot, JSON.stringify(writePlants(p.plants!)))) return false;
    } else if (had) localStorage.removeItem(slot);
    if (keepWork(p)) {
      had ||= some;
      return true;
    }
    if (before === null) localStorage.removeItem(slot); else keep(slot, before);
    return false;
  };
}

// --- the form ------------------------------------------------------------------

let forms = 0;
/** Species, height and crown of the tree picked, or of the next one. The same in the panel and under the tools. */
export function plantForm(model: Model): { root: HTMLElement; dispose(): void } {
  const planter = planterOf(model);
  const id = `vw-arbre-${++forms}`;
  const said = el('p', { class: 'srcline', role: 'status' });
  const head = el('p', { class: 'srcline' });
  const say = (wrong: Done) => { said.textContent = wrong ?? ''; draw(true); };
  const kind = el('select', { id: `${id}-k`, class: 'inp', onchange: () => say(planter.change({ kind: kind.value })) },
    ...KINDS.map((k) => el('option', { value: k.id }, k.name))) as HTMLSelectElement;
  const size = (k: 'h' | 'd', label: string) => {
    const input = el('input', { id: `${id}-${k}`, class: 'inp mono', type: 'number', min: PLANT_LIMITS[k][0], max: PLANT_LIMITS[k][1], step: 0.5, onchange: () => {
      // An empty box: the supposed size again. A box the browser cannot read is not empty.
      if (input.validity.badInput) return say('Tapez un nombre de mètres.');
      const v = input.value === '' ? null : Number(input.value);
      say(planter.change(k === 'h' ? { h: v } : { d: v }));
    } }) as HTMLInputElement;
    return { input, row: el('div', { class: 'vw-field' }, el('label', { for: input.id }, label), input, el('span', { class: 'muted' }, 'm')) };
  };
  const [high, wide] = [size('h', 'Hauteur'), size('d', 'Couronne')];
  const guess = el('button', { class: 'btn', type: 'button', onclick: () => say(planter.change({ h: null, d: null })) }, 'Taille supposée');
  const drop = el('button', { class: 'btn', type: 'button', onclick: () => say(planter.remove()) }, 'Supprimer cet arbre');
  const note = el('p', { class: 'srcline' }, 'Case vide : taille supposée par Polis pour un arbre adulte, un ordre de grandeur et pas une donnée. Tapez la vôtre.');
  const root = el('div', { class: 'vw-plant' }, head,
    el('div', { class: 'vw-field' }, el('label', { for: kind.id }, 'Essence'), kind, el('span', { class: 'muted' }, '')), high.row, wide.row,
    el('div', { class: 'actions' }, guess, drop), note, said);
  function draw(all = false): void {
    const p = planter.now;
    const s = sizeOf(p);
    const mine = planter.picked !== null;
    head.textContent = mine ? 'Arbre choisi' : 'Prochain arbre';
    if (!KINDS.some((k) => k.id === p.kind)) kind.value = '';
    else if (kind.value !== p.kind) kind.value = p.kind;
    for (const [{ input }, v, now] of [[high, p.h, s.height], [wide, p.d, s.crown]] as const) {
      input.placeholder = `≈ ${now.toLocaleString('fr-FR')}`;
      input.title = v === undefined ? `Taille supposée : ${now.toLocaleString('fr-FR')} m` : '';
      if (all || document.activeElement !== input) input.value = v === undefined ? '' : String(v);
    }
    guess.disabled = (p.h === undefined && p.d === undefined) || model.busy();
    drop.disabled = !mine || model.busy();
  }
  const stops = [planter.subscribe(() => draw()), model.subscribe(() => draw())];
  draw(true);
  return { root, dispose() { stops.forEach((f) => f()); } };
}

/** In the panel: works with the plan alone too, where the tools of the 3D view are not on screen. */
export function plantSection(model: Model): { root: HTMLElement; dispose(): void } {
  const planter = planterOf(model);
  const form = plantForm(model);
  const go = el('button', { class: 'btn', type: 'button', onclick: () => planter.setOn(!planter.on) }, 'Planter');
  const facts = el('div', {});
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Arbres plantés par vous'), facts, el('div', { class: 'actions' }, go), form.root);
  function draw(): void {
    go.textContent = planter.on ? 'Terminer' : 'Planter';
    go.classList.toggle('on', planter.on);
    go.setAttribute('aria-pressed', String(planter.on));
    form.root.hidden = !planter.on;
    const { count, out, covered, supposed } = planter.facts();
    const s = (n: number) => (n > 1 ? 's' : '');
    facts.replaceChildren(
      el('p', { class: 'srcline' }, planter.on ? PLANT_HINT() : count ? `${count} arbre${s(count)} dans ce projet, en bleu comme votre volume. Les arbres existants gardent leur dessin.` : 'Aucun. Plantez des arbres dans votre projet, sur le plan ou au sol de la vue 3D.'),
      ...(supposed ? [el('p', { class: 'srcline' }, `${supposed} avec une taille supposée.`)] : []),
      ...(out ? [el('p', { class: 'vw-alert' }, `${out} arbre${s(out)} hors de la parcelle.`)] : []),
      ...(covered ? [el('p', { class: 'vw-alert' }, `${covered} arbre${s(covered)} sous un volume : ni dessiné${s(covered)} en 3D, ni compté${s(covered)}. Déplacez-${covered > 1 ? 'les' : 'le'} sur le plan.`)] : []));
  }
  const stops = [planter.subscribe(draw), model.subscribe(draw)];
  draw();
  return { root, dispose() { stops.forEach((f) => f()); form.dispose(); } };
}
export const PLANT_HINT = (): string => (usesFingers() ? 'Touchez le sol pour planter, un arbre planté pour le choisir ; glissez pour le déplacer. Deux doigts : la vue.' : 'Cliquez le sol pour planter, un arbre planté pour le choisir ; tirez-le pour le déplacer. Suppr : le retirer.');
