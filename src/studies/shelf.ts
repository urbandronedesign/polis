/**
 * The drawings of one parcel: « Volume », and the proposals of « Études ». One of them is in the model at a time; the others wait
 * here. Opening another starts a new « Annuler »: a deleted proposal is found again in « Corbeille ». Pure, no page.
 */

import type { Block } from '../volume/blocks';
import type { Model, Project } from '../volume/model';
import type { Plant } from '../volume/plant';
import { NAME_MAX } from '../volume/variants-part';
import { CRITERION_MAX, MAX_CRITERIA, MAX_PROPOSALS, MAX_STUDIES, plain, SAY_MAX, TEXT_MAX, type Choice, type Criterion, type Mark, type Proposal, type Studies } from './part';
import { signOf } from './suns';

/** What one drawing has of its own. Buildings taken away, rules and soil belong to the site. */
export interface Drawn { blocks: Block[]; z: number; plants: Plant[] }
/** `studies` null: nobody has made a proposal here. */
export interface Drawings { volume: Drawn; studies: Studies | null }
/** The number of a proposal; null: « Volume ». */
export type Which = number | null;
/** Words when it cannot be done, else null. */
export type Done = string | null;
/** What people wrote to judge, without the drawings: to put it back after a press too many. */
export interface Said { criteria?: Criterion[]; choice?: Choice; marks: [number, Mark[]][] }
export interface Card { id: Which; name: string; from?: number; drawn: Drawn }

const NONE: Plant[] = [];
export const drawnOf = (p: Project): Drawn => ({ blocks: p.blocks, z: p.baseZ, plants: p.plants ?? NONE });
/** The project with another drawing in it. */
export const withDrawn = (p: Project, d: Drawn): Project => ({ ...p, blocks: d.blocks, baseZ: d.z, plants: d.plants });
const same = (a: Drawn, b: Drawn) => a.blocks === b.blocks && a.z === b.z && a.plants === b.plants;
const own = ({ blocks, z, plants }: Drawn): Drawn => ({ blocks, z, plants });
/** « 2 · Cour », as people say it. */
export const called = ({ id, name }: Pick<Card, 'id' | 'name'>): string => (id === null ? name : `${id} · ${name}`);
/** « copie de 2 ». Empty when it began on the empty site. « Volume » is developed from the one it came from. */
export const originOf = ({ id, from }: Pick<Card, 'from'> & { id?: Which }): string => (from === undefined ? '' : id === null ? `issu de ${from}` : from ? `copie de ${from}` : 'copie de « Volume »');

const texts = new WeakMap<Proposal, string>();
const textOf = (p: Proposal): string => { let t = texts.get(p); if (t === undefined) texts.set(p, t = JSON.stringify(p)); return t; };
/** The same as `JSON.stringify`, without writing again the proposals that did not change: it is asked at every step of a hand. */
export function studiesText(s: Studies): string {
  const { list, bin, ...rest } = s;
  const [head, ...tail] = [JSON.stringify({ next: rest.next, ...(rest.open === undefined ? {} : { open: rest.open }), criteria: rest.criteria, choice: rest.choice, volumeOf: rest.volumeOf }).slice(0, -1), `"list":[${list.map(textOf).join()}]`, `"bin":[${bin.map(textOf).join()}]`,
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

  /** « Volume » as a copy of `p`. The drawing it had goes to « Corbeille », unless it is one of the proposals. */
  const intoVolume = (s: Studies, p: Proposal, day: string): Studies => {
    const had = now().volume;
    return { ...s, volumeOf: p.id, ...(alike(s, had) ? {} : { next: s.next + 1, bin: [...s.bin, { id: s.next, name: `Volume, avant ${p.id}${day && ` (${day})`}`.slice(0, NAME_MAX), ...own(had) }] }) };
  };
  const alike = (s: Studies, d: Drawn) => !(d.blocks.length || d.plants.length) || [...s.list, ...s.bin].some((x) => plain(own(x)) === plain(own(d)));
  /** The same list with other words; the drawings are not touched. */
  const wrote = (next: Studies, longer: boolean): Done => (!longer || fits(next) ? put({ ...kept, studies: next }) : FULL);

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
      return [{ id: null, name: 'Volume', ...(s?.volumeOf ? { from: s.volumeOf } : {}), drawn: volume }, ...(s?.list ?? []).map((p): Card => ({ id: p.id, name: p.name, ...(p.from === undefined ? {} : { from: p.from }), drawn: p }))];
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
      if (s.choice?.id === id) return 'C’est la proposition retenue : retirez d’abord le choix.';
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
      const next = intoVolume(s, p, day);
      return fits(next) ? put({ volume: own(p), studies: next }, null) : FULL;
    },
    /** What is judged, and what was kept. Null: no proposal here. */
    judged: (): Studies | null => now().studies,
    /** `id` null: one more. Its words are the same for all the proposals. */
    criterion(id: number | null, words: string): Done {
      const text = words.trim().slice(0, CRITERION_MAX).trim();
      const s = studies();
      const all = s.criteria ?? [];
      if (!text) return 'Écrivez ce critère en quelques mots.';
      if (all.some((c) => c.id !== id && c.text.toLowerCase() === text.toLowerCase())) return 'Ce critère est déjà dans la liste.';
      if (id !== null) return all.some((c) => c.id === id && c.text !== text) ? wrote({ ...s, criteria: all.map((c) => (c.id === id ? { id, text } : c)) }, true) : null;
      if (all.length >= MAX_CRITERIA) return `${MAX_CRITERIA} critères au plus : retirez-en un.`;
      // Marks of proposals in « Corbeille » count too: a number that comes back would wake them.
      const used = [...all.map((c) => c.id), ...[...s.list, ...s.bin].flatMap((p) => p.marks?.map((m) => m.c) ?? [])];
      return wrote({ ...s, criteria: [...all, { id: Math.max(0, ...used) + 1, text }] }, true);
    },
    /** With what was said under it, for every proposal. */
    dropCriterion(id: number): Done {
      const s = studies();
      const without = (p: Proposal): Proposal => { if (!p.marks?.some((m) => m.c === id)) return p; const { marks, ...rest } = p; const left = marks.filter((m) => m.c !== id); return left.length ? { ...rest, marks: left } : rest; };
      return wrote({ ...s, criteria: (s.criteria ?? []).filter((c) => c.id !== id), list: s.list.map(without), bin: s.bin.map(without) }, false);
    },
    judge(id: number, mark: Mark): Done {
      const s = studies();
      const p = s.list.find((x) => x.id === id);
      if (!p || !s.criteria?.some((c) => c.id === mark.c)) return 'Cette proposition ou ce critère n’est plus là.';
      const say = (mark.say ?? '').trim().slice(0, SAY_MAX).trim();
      const was = p.marks?.find((m) => m.c === mark.c);
      if ((was?.say ?? '') === say && was?.is === mark.is) return null;
      const { marks = [], ...rest } = p;
      const next = [...marks.filter((m) => m.c !== mark.c), ...(mark.is || say ? [{ c: mark.c, ...(mark.is ? { is: mark.is } : {}), ...(say ? { say } : {}) }] : [])];
      return wrote({ ...s, list: s.list.map((x) => (x === p ? { ...rest, ...(next.length ? { marks: next } : {}) } : x)) }, true);
    },
    /** « Volume » can take a copy without anything being put away. */
    volumeFree: (): boolean => alike(studies(), now().volume),
    /** Kept, with the reasons. `copy`: « Volume » becomes a copy of it; what is shown stays. */
    retain(id: number, words: { why: string; less?: string; take?: string }, copy: boolean, day: string): Done {
      const no = copy ? ready() : null;
      if (no) return no;
      const s = studies();
      const p = s.list.find((x) => x.id === id);
      if (!p) return 'Cette proposition n’est plus là.';
      const [why, less, take] = [words.why, words.less ?? '', words.take ?? ''].map((t) => t.trim().slice(0, TEXT_MAX).trim());
      if (!why) return 'Dites pourquoi celle-ci.';
      // Other words on the same choice: it is still the drawing that was chosen then.
      const again = s.choice?.id === id && !copy ? s.choice : null;
      const chosen: Studies = { ...s, choice: { id, why, ...(less ? { less } : {}), ...(take ? { take } : {}), day: again?.day ?? day, sign: again?.sign ?? signOf(p) } };
      if (!copy) return wrote(chosen, true);
      const next = intoVolume(chosen, p, day.split('-').reverse().join('/'));
      return fits(next) ? put({ volume: own(p), studies: next }) : FULL;
    },
    said(): Said {
      const { criteria, choice, list, bin } = studies();
      return { ...(criteria?.length ? { criteria } : {}), ...(choice ? { choice } : {}), marks: [...list, ...bin].flatMap((p): [number, Mark[]][] => (p.marks ? [[p.id, p.marks]] : [])).sort((a, b) => a[0] - b[0]) };
    },
    sayAgain({ criteria, choice, marks }: Said): Done {
      const { criteria: _, choice: __, ...s } = studies();
      if (choice && !s.list.some((p) => p.id === choice.id)) return 'La proposition retenue alors n’est plus dans la liste.';
      const with_ = ({ marks: ___, ...p }: Proposal): Proposal => { const m = marks.find(([id]) => id === p.id)?.[1]; return m ? { ...p, marks: m } : p; };
      return wrote({ ...s, ...(criteria ? { criteria } : {}), ...(choice ? { choice } : {}), list: s.list.map(with_), bin: s.bin.map(with_) }, true);
    },
    unretain(): Done { const { choice: _, ...s } = studies(); return wrote(s, false); },
    /** The altitude of the site has come: drawings made before it are at 0. Nothing to undo. */
    level(z: number): void {
      if ([now().volume, ...(now().studies?.list ?? []), ...(now().studies?.bin ?? [])].every((d) => d.z)) return model.forgetDrag();
      const at = <T extends Drawn>(d: T): T => (d.z ? d : { ...d, z });
      const { volume, studies: s } = now();
      const chosen = s?.list.find((p) => p.id === s.choice?.id);
      const choice = s?.choice && chosen && s.choice.sign === signOf(chosen) ? { ...s.choice, sign: signOf(at(chosen)) } : s?.choice; // the site came, the drawing did not change
      kept = { volume: at(volume), studies: s && { ...s, ...(choice ? { choice } : {}), list: s.list.map(at), bin: s.bin.map(at) } };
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
