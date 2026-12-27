/** Trees around a place, from the city's register where there is one and from OpenStreetMap. The only door for the views. */

import { overpass } from '../../context/themes/environnement/green';
import type { Frame } from '../../volume/frame';
import { merge } from './merge';
import type { RawTree, TreeRecord, Vacant } from './model';
import { readOsm, treeQuery } from './osm';
import { registerFor, registerOf as byId, type LonLatBox } from './registers';

export type { Fact, HeightRange, LeafCycle, LeafType, Shape, TreeRecord } from './model';
export { crownOf } from './crown';
export { DOUBTFUL, girthText, PRIVATE_TREES, sourcesOf } from './words';
export { registerOf } from './registers';
export { describe, essences, heightText, nameOf, summary, type Essence, type TreeSummary } from './words';

export type SourceState =
  /** It answered; `count` trees here, before merging. 0 is an answer: nothing recorded here. */
  | { state: 'ok'; count: number }
  /** It did not answer. Never kept: the next call asks again. */
  | { state: 'failed'; error: string }
  /** No register is known for this place. */
  | { state: 'uncovered' };

export interface TreeData {
  trees: TreeRecord[];
  register: SourceState & { id: string | null; owner: string | null; credit: string | null; note: string | null };
  osm: SourceState;
  /** Trees found in both. */
  both: number;
  /** Trees of OpenStreetMap left out: the city dates their end after the last edit of the map. */
  felled: number;
  /** Trees of OpenStreetMap on a stump or an empty pit of the register: kept, marked as doubtful. */
  onPits: number;
  /** Parts not retrieved, as printed after "Non récupéré :". */
  missing: string[];
}

/** Successful answers only, while Polis runs. */
const kept = new Map<string, Promise<unknown>>();
function once<T>(key: string, ask: () => Promise<T>): Promise<T> {
  const got = (kept.get(key) as Promise<T> | undefined) ?? ask();
  kept.set(key, got);
  got.catch(() => { if (kept.get(key) === got) kept.delete(key); });
  return got;
}
export const forget = (): void => kept.clear();

const reason = (e: unknown): string => {
  const x = e as Error;
  return x.name === 'TimeoutError' ? 'pas de réponse' : x instanceof TypeError ? 'connexion impossible' : x.message;
};

/**
 * Every tree in the box (degrees). Does not throw: read `register`, `osm` and `missing`.
 * `osm`: the answer of a request that already holds `node[natural=tree]`, to spare Overpass a second one.
 */
export async function loadTrees(frame: Frame, b: LonLatBox, osm?: Promise<unknown>): Promise<TreeData> {
  const city = registerFor(b);
  const key = [b.w, b.s, b.e, b.n].map((v) => v.toFixed(6)).join();
  const missing: string[] = [];
  const failed = (what: string, e: unknown): { state: 'failed'; error: string } => { missing.push(what); return { state: 'failed', error: reason(e) }; };
  const [rows, years, honours, nodes] = await Promise.allSettled([
    city ? once(`${city.id}:${key}`, async () => city.ask(b).then((all) => all.flatMap((r): (RawTree | Vacant)[] => { const t = city.read(r); return t ? [t] : []; }))) : Promise.resolve(null),
    city?.years ? once(`${city.id}:ans:${key}`, () => city.years!(b)) : Promise.resolve(null),
    city?.honours ? once(`${city.id}:remarquables:${key}`, () => city.honours!(b)) : Promise.resolve(null),
    (osm ?? once(`osm:${key}`, () => overpass(treeQuery(b)))).then(readOsm),
  ]);
  const about = { id: city?.id ?? null, owner: city?.owner ?? null, credit: city?.credit ?? null, note: city?.note ?? null };
  let own: RawTree[] = [];
  let empty: Vacant[] = [];
  if (rows.status === 'fulfilled' && rows.value) {
    // A register may list a tree twice: once is enough.
    own = [...new Map(rows.value.flatMap((t) => ('vacant' in t ? [] : [[t.id, t] as const]))).values()];
    empty = rows.value.filter((t): t is Vacant => 'vacant' in t);
    if (years.status === 'fulfilled' && years.value) own = own.map((t) => ({ ...t, planted: t.planted ?? years.value!.get(t.ref ?? '') ?? null }));
    else if (years.status === 'rejected') missing.push(`dates de plantation (${city!.owner})`);
    if (honours.status === 'fulfilled' && honours.value?.size) own = own.map((t) => { const h = honours.value!.get(t.ref ?? ''); return h ? { ...t, honour: h } : t; });
    else if (honours.status === 'rejected') missing.push(`fiches des arbres remarquables (${city!.owner})`);
  }
  const register = !city ? { ...about, state: 'uncovered' as const } : rows.status === 'rejected' ? { ...about, ...failed(`registre des arbres (${city.owner})`, rows.reason) } : { ...about, state: 'ok' as const, count: own.length };
  const free = nodes.status === 'fulfilled' ? nodes.value : [];
  const state: SourceState = nodes.status === 'rejected' ? failed('arbres (OpenStreetMap)', nodes.reason) : { state: 'ok', count: free.length };
  const { trees, both, felled, onPits } = merge(frame, own, free, city?.osmKeys, empty);
  return { trees, register, osm: state, both, felled, onPits, missing };
}

/** What was asked and what came back, in one or two sentences: failure, no cover and nothing here never read alike. */
export function sourceText(d: Pick<TreeData, 'register' | 'osm' | 'both' | 'felled' | 'onPits'>): string {
  const { register: r, osm: o } = d;
  const city = r.state === 'uncovered' ? 'Aucun registre public connu pour ce lieu (il n’existe pas de registre national des arbres).'
    : r.state === 'failed' ? `Registre de ${r.owner} : non récupéré (${r.error}).`
      : r.count ? `${r.credit} : ${r.count.toLocaleString('fr-FR')} arbre${r.count > 1 ? 's' : ''}. ${r.note}` : `Registre de ${r.owner} : aucun arbre ici.`;
  const map = o.state === 'failed' ? `OpenStreetMap : non récupéré (${o.error}).`
    : o.state === 'ok' && o.count ? `© contributeurs OpenStreetMap, ODbL : ${o.count.toLocaleString('fr-FR')} arbre${o.count > 1 ? 's' : ''}${d.both ? `, dont ${d.both.toLocaleString('fr-FR')} déjà dans le registre` : ''}${d.felled ? `, dont ${d.felled.toLocaleString('fr-FR')} laissé${d.felled > 1 ? 's' : ''} de côté : la ville date leur disparition après la dernière retouche de la carte` : ''}.${d.onPits ? ` ${d.onPits.toLocaleString('fr-FR')} à vérifier sur place : la ville y note ${byId(r.id)?.empties ?? 'une souche ou un emplacement vide'}.` : ''}` : 'OpenStreetMap : aucun arbre indiqué ici.';
  return `${city} ${map}`;
}
