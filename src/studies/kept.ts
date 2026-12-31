/**
 * The drawings of a parcel in this browser: « Volume », its trees, and the proposals, each in its place. `textsOf` says what must be
 * in each of them; what is written here and what is saved with the project (src/project/work.ts) both come from it.
 * Variants A and B of an older project become proposals 1 and 2 with the first change, never by opening it only.
 */

import { keep } from '../data/keep';
import type { Project } from '../volume/model';
import { plantsSlot, readPlants, writePlants, type Plant } from '../volume/plant';
import { readVariants, variantsSlot } from '../volume/variants-part';
import { fromVariants, readStudies, studiesSlot } from './part';
import { drawnOf, studiesText, withDrawn, type Drawings } from './shelf';

/** By key. Null: nothing must be there. A key that is absent is left alone. */
export type Texts = Record<string, string | null>;

const json = (key: string): unknown => { try { return JSON.parse(localStorage.getItem(key) ?? 'null'); } catch { return null; } };
const text = (key: string) => localStorage.getItem(key);
/** The drawing alone, as every Polis reads it. */
const alone = ({ plants: _, ...p }: Project): Project => p;

const NEWER = 'Une version plus récente de Polis a écrit les propositions de ce projet : mettez Polis à jour pour les voir et en ajouter.';
const DAMAGED = 'Les propositions de ce projet sont illisibles. Elles sont gardées telles quelles : on ne peut pas en ajouter.';
const PAIR = 'Les variantes A et B de ce projet n’ont pas pu devenir des propositions. Elles sont gardées dans le projet ; le dessin affiché est ici.';

/** `volume`: the drawing kept here, or the first one. `own`: « Volume » is asked for, not the proposal last open. `aside`: key of what is kept without being understood. */
export function openKept(id: string, key: string, corners: string, volume: Project, own = false, aside = `polis.parts-aside.${id}`) {
  const [plantsAt, pairAt, studiesAt] = [plantsSlot(id), variantsSlot(id), studiesSlot(id)];
  const trees = readPlants(json(plantsAt));
  /** There, and it cannot be read: not erased until there is something to write in its place. */
  let treesUnread = !trees && text(plantsAt) !== null;
  const pair = readVariants(json(pairAt));
  const read = text(studiesAt) === null ? null : readStudies(json(studiesAt));
  const list = json(aside);
  const closed = Array.isArray(list) && list.some((w: { name?: unknown } | null) => w?.name === 'etudes') ? NEWER : text(studiesAt) !== null && !read ? DAMAGED : null;

  const base = alone(volume);
  const made = pair && !closed && !read && !treesUnread ? fromVariants({ blocks: base.blocks, baseZ: base.baseZ, variants: pair, plants: trees ?? undefined }) : null;
  /** The trees of the drawing are in the first list, or in the second when variant B was shown. */
  const on = pair?.on ?? 0;
  const others: Plant[] = made ? [] : trees?.[1 - on] ?? [];
  const at = made ? 0 : on;
  const opened: Drawings = { volume: { ...drawnOf(base), plants: trees?.[on] ?? [] }, studies: closed ? null : read ?? made };
  const open = own ? undefined : opened.studies?.list.find((p) => p.id === opened.studies!.open);
  // What is in the model is the very same object as what is kept: `now` then finds nothing changed.
  const start = withDrawn(base, open ?? opened.volume);
  let begun = !made;

  /** `p`: the project in the model, for what belongs to the site. Empty while an old project is only looked at. */
  function textsOf(d: Drawings, p: Project): Texts {
    if (!begun && d === opened && p === start) return {};
    const [mine, both] = [d.volume.plants, others.length || d.volume.plants.length];
    return {
      ...(closed || (!d.studies && text(studiesAt) === null) ? {} : { [studiesAt]: d.studies && studiesText(d.studies) }),
      ...(both ? { [plantsAt]: JSON.stringify(writePlants(at ? [others, mine] : [mine, others])) } : treesUnread ? {} : { [plantsAt]: null }),
      [key]: JSON.stringify({ corners, project: alone({ ...p, blocks: d.volume.blocks, baseZ: d.volume.z }) }),
      ...(made ? { [pairAt]: null } : {}),
    };
  }
  return {
    start, opened, closed,
    /** The drawing that is in `start`. */
    shown: open?.id ?? null,
    /** To be said: something of the project is kept but not shown. */
    note: closed ?? (pair && !made ? PAIR : null),
    textsOf,
    /** All, or nothing: false when the browser is full, and everything is then as it was. */
    save(d: Drawings, p: Project): boolean {
      const next = Object.entries(textsOf(d, p)).filter(([k, v]) => text(k) !== v);
      const before = next.map(([k]) => [k, text(k)] as const);
      // What goes, goes last: stopped in between, a drawing is there twice rather than nowhere.
      const done = next.filter(([, v]) => v !== null).every(([k, v]) => keep(k, v!));
      if (!done) {
        for (const [k, v] of before) if (v === null) localStorage.removeItem(k);
        for (const [k, v] of before) if (v !== null && text(k) !== v) keep(k, v);
        return false;
      }
      for (const [k, v] of next) if (v === null) localStorage.removeItem(k);
      if (next.length) begun = true;
      if (d.volume.plants.length) treesUnread = false;
      return true;
    },
  };
}
export type KeptDrawings = ReturnType<typeof openKept>;
