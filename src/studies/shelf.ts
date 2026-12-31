/**
 * The drawings of one parcel: « Volume », and the proposals of « Études ». One of them is in the model at a time; the others wait
 * here. Opening another starts a new « Annuler »: a deleted proposal is found again in « Corbeille ». Pure, no page.
 */

import type { Block } from '../volume/blocks';
import type { Model, Project } from '../volume/model';
import type { Plant } from '../volume/plant';
import { NAME_MAX } from '../volume/variants-part';
import { MAX_PROPOSALS, MAX_STUDIES, plain, TEXT_MAX, type Proposal, type Studies } from './part';

/** What one drawing has of its own. Buildings taken away, rules and soil belong to the site. */
export interface Drawn { blocks: Block[]; z: number; plants: Plant[] }
/** `studies` null: nobody has made a proposal here. */
export interface Drawings { volume: Drawn; studies: Studies | null }
/** The number of a proposal; null: « Volume ». */
export type Which = number | null;
/** Words when it cannot be done, else null. */
export type Done = string | null;
export interface Card { id: Which; name: string; from?: number; drawn: Drawn }

const NONE: Plant[] = [];
export const drawnOf = (p: Project): Drawn => ({ blocks: p.blocks, z: p.baseZ, plants: p.plants ?? NONE });
/** The project with another drawing in it. */
export const withDrawn = (p: Project, d: Drawn): Project => ({ ...p, blocks: d.blocks, baseZ: d.z, plants: d.plants });
const same = (a: Drawn, b: Drawn) => a.blocks === b.blocks && a.z === b.z && a.plants === b.plants;
const own = ({ blocks, z, plants }: Drawn): Drawn => ({ blocks, z, plants });
/** « 2 · Cour », as people say it. */
export const called = ({ id, name }: Pick<Card, 'id' | 'name'>): string => (id === null ? name : `${id} · ${name}`);
/** « copie de 2 ». Empty when it began on the empty site. */
export const originOf = ({ from }: Pick<Card, 'from'>): string => (from === undefined ? '' : from ? `copie de ${from}` : 'copie de « Volume »');

const texts = new WeakMap<Proposal, string>();
const textOf = (p: Proposal): string => { let t = texts.get(p); if (t === undefined) texts.set(p, t = JSON.stringify(p)); return t; };
/** The same as `JSON.stringify`, without writing again the proposals that did not change: it is asked at every step of a hand. */
export function studiesText(s: Studies): string {
  const { list, bin, ...rest } = s;
  const [head, ...tail] = [JSON.stringify({ next: rest.next, ...(rest.open === undefined ? {} : { open: rest.open }) }).slice(0, -1), `"list":[${list.map(textOf).join()}]`, `"bin":[${bin.map(textOf).join()}]`,
    ...(['unread', 'unreadBin'] as const).flatMap((k) => (rest[k] ? [`"${k}":${JSON.stringify(rest[k])}`] : []))];
  return `${[head, ...tail].join()}}`;
}

/** Kept free: a name grows, a level follows the slope, after the size was looked at. Above the limit, none of them could be read again. */
const ROOM = MAX_STUDIES - 10_000;
const FULL = 'Les propositions sont trop détaillées pour en garder une de plus : videz la corbeille, ou simplifiez des contours.';

/**
 * `closed`: why no proposal can be made here, in words (a newer Polis wrote them, or they are damaged).
 * `first`: the drawing that is in the model. `studies.open` is another thing: the one « Études » comes back to, even while « Volume » is shown.
 */
export function createShelf(model: Model, opened: Drawings, closed: string | null = null, first: Which = opened.studies?.open ?? null) {
  let kept = opened;
  let shown = first;
  let beside: Which | undefined;
  const subs = new Set<() => void>();
  const tell = () => subs.forEach((f) => f());

  /** With what is in the model now, without what is only shown. The same object as long as nothing changed. */
  function now(): Drawings {
    const live = drawnOf(model.settled);
    const s = kept.studies;
    const open = s?.list.find((p) => p.id === shown);
    if (!s || !open) { if (!same(kept.volume, live)) kept = { ...kept, volume: live }; } else if (!same(open, live)) {
      kept = { ...kept, studies: { ...s, list: s.list.map((p) => (p === open ? { ...open, ...live } : p)) } };
    }
    return kept;
  }
  const studies = (): Studies => now().studies ?? { next: 1, list: [], bin: [] };
  const drawn = (id: Which): Drawn | null => (id === null ? now().volume : studies().list.find((p) => p.id === id) ?? null);
  const fits = (s: Studies): boolean => studiesText(s).length <= ROOM;

  /** All at once: what is kept, and what the model shows. */
  function put(next: Drawings, show: Which = shown): Done {
    const p = next.studies?.list.find((x) => x.id === show);
    const d = p ?? next.volume;
    const was = { kept, shown };
    const to = p ? show : null;
    if (same(d, drawnOf(model.settled)) && to === shown) { kept = next; tell(); return null; }
    [kept, shown] = [next, to]; // the model tells at once, and what is heard then is read here
    if (!model.load(withDrawn(model.settled, own(d)))) { ({ kept, shown } = was); return model.why(); }
    tell();
    return null;
  }
  /** A drag, or a solution only shown, is over before anything is worked out. */
  const ready = (): Done => {
    if (!model.preview(null) || model.busy()) return model.why() || 'Quelqu’un tient ce volume.';
    model.endDrag();
    return null;
  };

  // The proposal in the model can always be saved with the others.
  model.limit((patch) => {
    const s = kept.studies;
    const open = s?.list.find((p) => p.id === shown);
    if (!s || !open || !(patch.blocks || patch.plants)) return null;
    const after = { ...open, ...drawnOf({ ...model.settled, ...patch }) };
    const [a, b] = [studiesText(s).length - textOf(open).length + JSON.stringify(after).length, studiesText(s).length];
    return a > ROOM && a > b ? FULL : null;
  });

  const shelf = {
    closed,
    now,
    /** What the model shows. */
    get open(): Which { return shown; },
    /** The proposal « Études » was last on. */
    get last(): number | null { return kept.studies?.open ?? null; },
    /** « Volume » first, then the proposals in the order they were made. */
    cards(): Card[] {
      const { volume, studies: s } = now();
      return [{ id: null, name: 'Volume', drawn: volume }, ...(s?.list ?? []).map((p): Card => ({ id: p.id, name: p.name, ...(p.from === undefined ? {} : { from: p.from }), drawn: p }))];
    },
    card(id: Which): Card | undefined { return shelf.cards().find((c) => c.id === id); },
    bin: (): Proposal[] => now().studies?.bin ?? [],
    unread: (): number => (kept.studies?.unread?.length ?? 0) + (kept.studies?.unreadBin?.length ?? 0),

    /** A copy of what is shown (or of `of`), or an empty site at the same level. It is opened. */
    add(how: 'copy' | 'empty', of: Which = shown): Done {
      if (closed) return closed;
      const no = ready();
      if (no) return no;
      const s = studies();
      if (s.list.length >= MAX_PROPOSALS) return `${MAX_PROPOSALS} propositions au plus : supprimez-en une.`;
      const at = drawn(how === 'copy' ? of : shown);
      if (!at) return 'Cette proposition n’est plus là.';
      const id = s.next;
      const p: Proposal = { id, name: `Proposition ${id}`, ...(how === 'copy' ? { from: of ?? 0, ...own(at) } : { blocks: [], z: at.z, plants: [] }) };
      const next: Studies = { ...s, next: id + 1, open: id, list: [...s.list, p] };
      return fits(next) ? put({ ...kept, studies: next }, id) : FULL;
    },
    show(id: Which): Done {
      if (id === shelf.open) return null;
      const no = ready();
      if (no) return no;
      if (!drawn(id)) return 'Cette proposition n’est plus là.';
      if (id === null) return put(now(), null);
      return put({ ...now(), studies: { ...studies(), open: id } }, id);
    },
    rename(id: number, name: string): Done {
      const text = name.trim().slice(0, NAME_MAX).trim();
      if (!text) return 'Donnez un nom.';
      const s = studies();
      if (s.list.find((p) => p.id === id)?.name === text) return null;
      const next = { ...s, list: s.list.map((p) => (p.id === id ? { ...p, name: text } : p)) };
      return put({ ...kept, studies: next });
    },
    /** The idea behind it, and what was said of it. */
    write(id: number, what: 'idea' | 'critique', words: string): Done {
      const text = words.trim().slice(0, TEXT_MAX).trim();
      const s = studies();
      const p = s.list.find((x) => x.id === id);
      if (!p) return 'Cette proposition n’est plus là.';
      if ((p[what] ?? '') === text) return null;
      const { [what]: _, ...rest } = p;
      const next = { ...s, list: s.list.map((x): Proposal => (x === p ? { ...rest, ...(text ? { [what]: text } : {}) } : x)) };
      return text.length <= (p[what] ?? '').length || fits(next) ? put({ ...kept, studies: next }) : FULL;
    },
    /** To « Corbeille ». When it was the one shown, « Volume » takes its place. */
    remove(id: number): Done {
      const no = ready();
      if (no) return no;
      const { open, ...s } = studies();
      const p = s.list.find((x) => x.id === id);
      if (!p) return null;
      return put({ ...kept, studies: { ...s, ...(open === undefined || open === id ? {} : { open }), list: s.list.filter((x) => x !== p), bin: [...s.bin, p] } });
    },
    restore(id: number): Done {
      const s = studies();
      const p = s.bin.find((x) => x.id === id);
      if (!p) return null;
      if (s.list.length >= MAX_PROPOSALS) return `${MAX_PROPOSALS} propositions au plus : supprimez-en une d’abord.`;
      return put({ ...kept, studies: { ...s, list: [...s.list, p].sort((a, b) => a.id - b.id), bin: s.bin.filter((x) => x !== p) } });
    },
    empty(): Done { const s = studies(); return put({ ...kept, studies: { ...s, bin: [] } }); },
    /** « Volume » becomes a copy of the proposal shown, which stays as it is. The drawing it had goes to « Corbeille », unless it is one of the proposals. */
    toVolume(day = ''): Done {
      const no = ready();
      if (no) return no;
      const s = studies();
      const p = s.list.find((x) => x.id === shown);
      if (!p) return null;
      const had = now().volume;
      const alike = [...s.list, ...s.bin].some((x) => plain(own(x)) === plain(own(had)));
      const next: Studies = alike || !(had.blocks.length || had.plants.length) ? s
        : { ...s, next: s.next + 1, bin: [...s.bin, { id: s.next, name: `Volume, avant ${p.id}${day && ` (${day})`}`.slice(0, NAME_MAX), ...own(had) }] };
      return fits(next) ? put({ volume: own(p), studies: next }, null) : FULL;
    },
    /** The altitude of the site has come: drawings made before it are at 0. Nothing to undo. */
    level(z: number): void {
      if ([now().volume, ...(now().studies?.list ?? []), ...(now().studies?.bin ?? [])].every((d) => d.z)) return model.forgetDrag();
      const at = <T extends Drawn>(d: T): T => (d.z ? d : { ...d, z });
      const { volume, studies: s } = now();
      kept = { volume: at(volume), studies: s && { ...s, list: s.list.map(at), bin: s.bin.map(at) } };
      if (!model.project.baseZ) model.drag({ baseZ: z });
      model.forgetDrag();
    },

    /** The one set beside what is shown, in « Comparer ». */
    setBeside(id: Which | undefined): void { beside = id; },
    beside(): Card | null { return beside === undefined || beside === shelf.open ? null : shelf.card(beside) ?? null; },

    /** After a change of the list. The drawing itself tells through the model. */
    subscribe(f: () => void): () => void { subs.add(f); return () => { subs.delete(f); }; },
  };
  return shelf;
}
export type Shelf = ReturnType<typeof createShelf>;
