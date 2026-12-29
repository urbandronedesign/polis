/**
 * « Comparer »: variants A and B side by side in the one 3D view, from the same point, on the same date and hour, with a small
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
import { both } from './variants';

/** Sun hours are worked out for the variant shown only: each result is kept with the volumes it is for. */
/** `earth`: how the ground is worked, in one word; another way of doing it makes another sun. */
export function createSunMemory(model: Model, sun: () => SunReading, earth: () => string = () => '') {
  type Known = { baseZ: number; earth: string; hidden: string; trees: Plant[]; read: SunReading };
  /** One volume can have been worked out with other trees: a variant may differ by its trees alone. */
  const known = new WeakMap<Block[], Known[]>();
  const NONE: Plant[] = [];
  const woods = (l: Plant[] | undefined) => (l?.length ? l : NONE);
  const site = (p: Project) => ({ baseZ: p.baseZ, earth: earth(), hidden: JSON.stringify(p.hidden ?? []) });
  return {
    /** Before the variant shown changes, or when the two are compared. */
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
/** Earth moved by one variant (m³), or null when the ground is left as it is. */
export type Moved = (blocks: Block[], z: number) => { dug: number; brought: number } | null;
export function differences(p: Project, [a, b]: [Block[], Block[]], land: Pt[][], sun: (blocks: Block[], trees?: Plant[], z?: number) => SunReading | null, moved: Moved = () => null): { rows: Row[]; day: string | null; limits: string } {
  const other = p.variants?.z ?? p.baseZ;
  const [za, zb] = p.variants?.on ? [other, p.baseZ] : [p.baseZ, other];
  const [pa, pb] = [{ ...p, blocks: a, baseZ: za }, { ...p, blocks: b, baseZ: zb }];
  const [ma, mb] = [moved(a, za), moved(b, zb)];
  const row = (label: string, unit: string, digits: number, f: (q: Project) => number | null): Row => ({ label, unit, digits, a: f(pa), b: f(pb) });
  // Platforms: how many levels, and the lowest one, from which the heights are counted.
  const steps = uneven(a) || uneven(b) || lowOf(a) !== 0 || lowOf(b) !== 0;
  const from = steps ? ', depuis la plateforme la plus basse' : '';
  const count = (q: Project) => { const on = grounded(q.blocks); return new Set(q.blocks.filter((x) => on.has(x.id)).map((x) => x.from.toFixed(2))).size; };
  const pitched = [...a, ...b].some((x) => x.roof);
  const out = (q: Project) => { const v = outsideOf(q.blocks, land); return v > OUT_M2 ? v : 0; };
  const [sa, sb] = [sun(a, p.plants?.[0], za), sun(b, p.plants?.[1], zb)];
  // Another day, or other things counted: two figures that cannot be set side by side.
  const same = !sa || !sb || (sa.day === sb.day && sa.limits === sb.limits);
  const hours = (get: (s: SunReading) => number | undefined): Pick<Row, 'a' | 'b'> => ({ a: (same && sa ? get(sa) : null) ?? null, b: (same && sb ? get(sb) : null) ?? null });
  return {
    day: same ? (sa ?? sb)?.day ?? null : null, limits: same ? (sa ?? sb)?.limits ?? '' : '',
    rows: [
      row(pitched ? `Hauteur au point le plus haut (faîtage compris)${from}` : `Hauteur${from}`, 'm', 2, heightOf),
      ...(pitched ? [row(`Hauteur en haut des murs (égout)${from}`, 'm', 2, eavesOf)] : []),
      ...(za !== zb ? [row(steps ? '±0,00 du projet' : 'Sol fini', 'm NGF', 2, (q) => q.baseZ)] : []),
      ...(steps ? [row('Plateforme la plus basse', 'm NGF', 2, (q) => (count(q) ? q.baseZ + lowOf(q.blocks) : null)), row('Niveaux de plateforme', '', 0, count)] : []),
      row('Emprise', 'm²', 1, footprintOf),
      row('Somme des planchers', 'm²', 1, floorAreaOf),
      ...(p.plants?.some((l) => l.length) ? [{ label: 'Arbres plantés', unit: '', digits: 0, a: p.plants[0].length, b: p.plants[1].length }] : []),
      ...(out(pa) || out(pb) ? [row('Hors de la parcelle', 'm²', 1, out)] : []),
      // As they are read in the panel: to 10 m³, or a difference would look measured.
      ...(ma || mb ? (['dug', 'brought'] as const).map((k): Row => ({ label: k === 'dug' ? 'Déblai' : 'Remblai', unit: 'm³', digits: 0, a: ma && Math.round(ma[k] / 10) * 10, b: mb && Math.round(mb[k] / 10) * 10 })) : []),
      { label: 'Soleil au sol, parcelle', unit: 'h', digits: 1, ...hours((s) => s.parcel?.mean) },
      { label: 'Soleil au sol, autour', unit: 'h', digits: 1, ...hours((s) => s.around?.with) },
    ],
  };
}

const n = (v: number, d: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
function table(d: ReturnType<typeof differences>, names: [string, string]): HTMLElement {
  const cell = (v: number | null, r: Row) => el('td', { class: v === null ? 'muted' : 'mono' }, v === null ? 'non calculé' : `${n(v, r.digits)} ${r.unit}`);
  return el('table', {},
    el('thead', {}, el('tr', {}, ...['', `A · ${names[0]}`, `B · ${names[1]}`, 'B − A'].map((t) => el('th', { scope: 'col' }, t)))),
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
  scene: Pick<ReturnType<typeof createScene>, 'setRival'>;
  land: Pt[][];
  sun: ReturnType<typeof createSunMemory>;
  moved?: Moved;
  /** Shows the 3D view alone and puts away the maps worked out for one variant only. Returns how to come back. */
  onOpen(): () => void;
}
export function createCompare(o: CompareOptions) {
  let close: (() => void) | null = null;
  let again: (() => void) | null = null;
  function open(): void {
    if (close || !o.model.project.variants) return;
    o.sun.keep();
    const labels = [0, 1].map((i) => el('p', { class: `cmp cmp-name cmp-${'ab'[i]}` }));
    const box = el('div', { class: 'cmp-table' });
    const note = el('p', { class: 'srcline' });
    const card = el('section', { class: 'cmp cmp-card', 'aria-label': 'Comparaison des deux variantes' }, box, note,
      el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: () => close?.() }, 'Fermer la comparaison')));
    let seen: Project | null = null;
    function draw(): void {
      const p = o.model.project;
      const pair = both(p);
      if (!pair || !p.variants) { close?.(); return; }
      if (seen === p) return;
      seen = p;
      const { on, names } = p.variants;
      labels.forEach((l, i) => { l.textContent = `${'AB'[i]} · ${names[i]}`; });
      const d = differences(p, pair, o.land, o.sun.of, o.moved);
      box.replaceChildren(table(d, names));
      note.textContent = [
        'Même point de vue, même date et même heure. Surfaces brutes du dessin ; volumes non vérifiés au PLU.',
        d.day ? `Soleil : moyenne du ${new Date(`${d.day}T12:00`).toLocaleDateString('fr-FR')}. ${d.limits}` : 'Soleil : pour l’avoir, affichez A, calculez la carte « Soleil » de la journée, puis de même pour B, le même jour.',
        'Les arbres sous l’une ou l’autre variante sont enlevés des deux côtés.',
      ].join(' ');
      o.scene.setRival({ blocks: p.variants.other, z: p.variants.z ?? p.baseZ, right: on === 1, names: [`A · ${names[0]}`, `B · ${names[1]}`] });
    }
    again = () => { seen = null; draw(); };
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
      back();
    };
    unhear = o.model.subscribe(draw);
    draw();
    card.querySelector('button')?.focus({ preventScroll: true });
  }
  return {
    open, isOpen: () => !!close, close: () => close?.(),
    /** The earth is worked in another way: the drawing itself has not changed. */
    refresh: () => again?.(),
  };
}
