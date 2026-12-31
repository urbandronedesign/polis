/**
 * « Comparer »: two drawings of the project side by side in the one 3D view, from the same point, on the same date and hour, with a small
 * table of what differs. One screen for everybody: turning the view turns both, and nobody has controls of their own.
 */

import { el } from '../ui/dom';
import { grounded, lowOf, outsideOf, uneven, type Block } from './blocks';
import type { Pt } from './frame';
import type { SunReading } from './handle';
import { eavesOf, floorAreaOf, footprintOf, heightOf, type Model, type Project } from './model';
import { plantsOf, type Plant } from './plant';
import { OUT_M2 } from './refs';
import type { createScene } from './scene3d';
import { called, drawnOf, withDrawn, type Card, type Drawn, type Shelf, type Which } from '../studies/shelf';

/** Sun hours are worked out for the drawing shown only: each result is kept with the volumes it is for. */
/** `earth`: how the ground is worked, in one word; another way of doing it makes another sun. */
export function createSunMemory(model: Model, sun: () => SunReading, earth: () => string = () => '') {
  type Known = { baseZ: number; earth: string; hidden: string; trees: Plant[]; read: SunReading };
  /** One volume can have been worked out with other trees: a proposal may differ by its trees alone. */
  const known = new WeakMap<Block[], Known[]>();
  const NONE: Plant[] = [];
  const woods = (l: Plant[] | undefined) => (l?.length ? l : NONE);
  const site = (p: Project) => ({ baseZ: p.baseZ, earth: earth(), hidden: JSON.stringify(p.hidden ?? []) });
  return {
    /** Before another drawing is shown, or when two are compared. */
    keep(): void {
      const read = sun();
      if (read.state !== 'ready') return;
      const trees = woods(plantsOf(model.project));
      known.set(model.project.blocks, [...(known.get(model.project.blocks) ?? []).filter((k) => k.trees !== trees), { ...site(model.project), trees, read }]);
    },
    /** Null when it was not worked out, or not for this site as it is now. */
    of(blocks: Block[], trees?: Plant[], z = model.project.baseZ): SunReading | null {
      const k = known.get(blocks)?.find((x) => x.trees === woods(trees));
      const now = site(model.project);
      return k && k.baseZ === z && k.earth === now.earth && k.hidden === now.hidden ? k.read : null;
    },
  };
}

interface Row { label: string; unit: string; digits: number; a: number | null; b: number | null }
/** Earth moved by one of them (m³), or null when the ground is left as it is. */
export type Moved = (blocks: Block[], z: number) => { dug: number; brought: number } | null;
export function differences(p: Project, [a, b]: [Drawn, Drawn], land: Pt[][], sun: (blocks: Block[], trees?: Plant[], z?: number) => SunReading | null, moved: Moved = () => null): { rows: Row[]; day: string | null; limits: string } {
  const [pa, pb] = [withDrawn(p, a), withDrawn(p, b)];
  const [ma, mb] = [moved(a.blocks, a.z), moved(b.blocks, b.z)];
  const row = (label: string, unit: string, digits: number, f: (q: Project) => number | null): Row => ({ label, unit, digits, a: f(pa), b: f(pb) });
  // Platforms: how many levels, and the lowest one, from which the heights are counted.
  const steps = [a, b].some((d) => uneven(d.blocks) || lowOf(d.blocks) !== 0);
  const from = steps ? ', depuis la plateforme la plus basse' : '';
  const count = (q: Project) => { const on = grounded(q.blocks); return new Set(q.blocks.filter((x) => on.has(x.id)).map((x) => x.from.toFixed(2))).size; };
  const pitched = [...a.blocks, ...b.blocks].some((x) => x.roof);
  const out = (q: Project) => { const v = outsideOf(q.blocks, land); return v > OUT_M2 ? v : 0; };
  const [sa, sb] = [sun(a.blocks, a.plants, a.z), sun(b.blocks, b.plants, b.z)];
  // Another day, or other things counted: two figures that cannot be set side by side.
  const same = !sa || !sb || (sa.day === sb.day && sa.limits === sb.limits);
  const hours = (get: (s: SunReading) => number | undefined): Pick<Row, 'a' | 'b'> => ({ a: (same && sa ? get(sa) : null) ?? null, b: (same && sb ? get(sb) : null) ?? null });
  return {
    day: same ? (sa ?? sb)?.day ?? null : null, limits: same ? (sa ?? sb)?.limits ?? '' : '',
    rows: [
      row(pitched ? `Hauteur au point le plus haut (faîtage compris)${from}` : `Hauteur${from}`, 'm', 2, heightOf),
      ...(pitched ? [row(`Hauteur en haut des murs (égout)${from}`, 'm', 2, eavesOf)] : []),
      ...(a.z !== b.z ? [row(steps ? '±0,00 du projet' : 'Sol fini', 'm NGF', 2, (q) => q.baseZ)] : []),
      ...(steps ? [row('Plateforme la plus basse', 'm NGF', 2, (q) => (count(q) ? q.baseZ + lowOf(q.blocks) : null)), row('Niveaux de plateforme', '', 0, count)] : []),
      row('Emprise', 'm²', 1, footprintOf),
      row('Somme des planchers', 'm²', 1, floorAreaOf),
      ...(a.plants.length || b.plants.length ? [{ label: 'Arbres plantés', unit: '', digits: 0, a: a.plants.length, b: b.plants.length }] : []),
      ...(out(pa) || out(pb) ? [row('Hors de la parcelle', 'm²', 1, out)] : []),
      // As they are read in the panel: to 10 m³, or a difference would look measured.
      ...(ma || mb ? (['dug', 'brought'] as const).map((k): Row => ({ label: k === 'dug' ? 'Déblai' : 'Remblai', unit: 'm³', digits: 0, a: ma && Math.round(ma[k] / 10) * 10, b: mb && Math.round(mb[k] / 10) * 10 })) : []),
      { label: 'Soleil au sol, parcelle', unit: 'h', digits: 1, ...hours((s) => s.parcel?.mean) },
      { label: 'Soleil au sol, autour', unit: 'h', digits: 1, ...hours((s) => s.around?.with) },
    ],
  };
}

const n = (v: number, d: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
function table(d: ReturnType<typeof differences>, [a, b]: [Card, Card]): HTMLElement {
  const short = (c: Card) => (c.id === null ? c.name : String(c.id));
  const cell = (v: number | null, r: Row) => el('td', { class: v === null ? 'muted' : 'mono' }, v === null ? 'non calculé' : `${n(v, r.digits)} ${r.unit}`);
  return el('table', {},
    el('thead', {}, el('tr', {}, ...['', called(a), called(b), `${short(b)} − ${short(a)}`].map((t) => el('th', { scope: 'col' }, t)))),
    el('tbody', {}, ...d.rows.map((r) => {
      const gap = r.a === null || r.b === null ? null : r.b - r.a;
      const none = gap !== null && Math.abs(gap) < 0.5 * 10 ** -r.digits;
      return el('tr', {}, el('th', { scope: 'row' }, r.label), cell(r.a, r), cell(r.b, r),
        el('td', { class: gap === null || none ? 'muted' : 'mono' }, gap === null ? '' : none ? 'égal' : `${gap > 0 ? '+' : '−'}${n(Math.abs(gap), r.digits)} ${r.unit.replace(' NGF', '')}`));
    })));
}

export interface CompareOptions {
  host: HTMLElement;
  model: Model;
  shelf: Shelf;
  scene: Pick<ReturnType<typeof createScene>, 'setRival'>;
  land: Pt[][];
  sun: ReturnType<typeof createSunMemory>;
  moved?: Moved;
  /** Another one was set beside: its trees too must be drawn. */
  changed?(): void;
  /** Shows the 3D view alone and puts away the maps worked out for one drawing only. Returns how to come back. */
  onOpen(): () => void;
}
export function createCompare(o: CompareOptions) {
  let close: (() => void) | null = null;
  let again: (() => void) | null = null;
  /** The last one set beside: asked again, it is the same. */
  let last: Which | undefined;
  /** `beside`: with this one; `after`: once it is closed. */
  function open(beside?: Which, after?: () => void): void {
    if (beside !== undefined) last = beside;
    const others = () => o.shelf.cards().filter((c) => c.id !== o.shelf.open);
    if (close || !others().length) return;
    o.sun.keep();
    const labels = ['a', 'b'].map((x) => el('p', { class: `cmp cmp-name cmp-${x}` }));
    const box = el('div', { class: 'cmp-table' });
    const note = el('p', { class: 'srcline' });
    const which = el('select', { id: 'cmp-avec', class: 'inp', onchange: () => {
      last = which.value === '' ? null : Number(which.value);
      o.shelf.setBeside(last);
      again?.();
    } }) as HTMLSelectElement;
    const card = el('section', { class: 'cmp cmp-card', 'aria-label': 'Comparaison de deux dessins' }, box, note,
      el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: () => close?.() }, 'Fermer la comparaison'), el('label', { for: which.id }, 'Comparer avec'), which));
    let seen: unknown[] = [];
    let there: unknown = null;
    function draw(): void {
      const p = o.model.project;
      const list = others();
      // The one beside is gone, or it is now the one shown.
      if (!list.some((c) => c.id === last)) { last = list[0]?.id; o.shelf.setBeside(last); }
      const beside = o.shelf.beside();
      if (!beside) { close?.(); return; }
      const next = [p, beside.drawn, ...o.shelf.cards().map(called)];
      if (seen.length === next.length && next.every((x, i) => x === seen[i])) return;
      seen = next;
      const mine: Card = { ...o.shelf.card(o.shelf.open)!, drawn: drawnOf(p) };
      // « Volume » first, then by number, whichever is shown.
      const right = beside.id === null || (mine.id !== null && beside.id < mine.id);
      const pair: [Card, Card] = right ? [beside, mine] : [mine, beside];
      labels.forEach((l, i) => { l.textContent = called(pair[i]); });
      which.replaceChildren(...list.map((c) => el('option', { value: c.id ?? '', selected: c.id === beside.id }, called(c))));
      const d = differences(p, [pair[0].drawn, pair[1].drawn], o.land, o.sun.of, o.moved);
      box.replaceChildren(table(d, pair));
      note.textContent = [
        'Même point de vue, même date et même heure. Surfaces brutes du dessin ; volumes non vérifiés au PLU.',
        d.day ? `Soleil : moyenne du ${new Date(`${d.day}T12:00`).toLocaleDateString('fr-FR')}. ${d.limits}` : 'Soleil : pour l’avoir, affichez l’un, calculez la carte « Soleil » de la journée, puis de même pour l’autre, le même jour.',
        'Les arbres existants sous l’un ou l’autre dessin sont enlevés des deux côtés.',
      ].join(' ');
      o.scene.setRival({ blocks: beside.drawn.blocks, z: beside.drawn.z, right, names: [called(pair[0]), called(pair[1])] });
      // Its trees too: they were drawn before it was known which one is beside.
      if (there !== beside.drawn) { there = beside.drawn; o.changed?.(); }
    }
    again = () => { seen = []; draw(); };
    if (!others().some((c) => c.id === last)) last = others()[0].id;
    o.shelf.setBeside(last);
    const back = o.onOpen();
    o.host.classList.add('comparing');
    o.host.append(...labels, card);
    let unhear = (): void => undefined;
    close = () => {
      close = again = null;
      unhear();
      o.host.classList.remove('comparing');
      for (const x of [...labels, card]) x.remove();
      o.scene.setRival(null);
      o.shelf.setBeside(undefined);
      back();
      after?.();
    };
    const stops = [o.model.subscribe(draw), o.shelf.subscribe(draw)];
    unhear = () => { for (const f of stops) f(); };
    draw();
    card.querySelector<HTMLElement>('.btn')?.focus({ preventScroll: true });
  }
  return {
    open, isOpen: () => !!close, close: () => close?.(),
    /** The earth is worked in another way: the drawing itself has not changed. */
    refresh: () => again?.(),
  };
}
