/**
 * What is kept, laid over the dossier shown: the zone's reading, and what was confirmed, measured and typed in the project
 * open here. The project may be replaced during any wait: each function remembers whose work it began with (`workKey`) and
 * writes nothing once it is another's.
 */

import { choicesOf, withChoices } from '../kb/choices';
import { kb } from '../kb/store';
import { keyDefinitions } from '../plu/definitions';
import type { ParcelDossier } from '../plu/fetch';
import { setsAside } from '../plu/unchecked';
import { restoreRules } from '../plu/reread';
import { judgeTyped, loadTyped, saveTyped, type KeptRule } from '../plu/typed';
import { workKey } from './pointer';

/** The rules as they arrived, before anything a person kept: another project of the parcel starts from them. */
const arrived = new WeakMap<ParcelDossier, Pick<ParcelDossier, 'rules' | 'readerVersion'>>();

export type TextOf = (d: ParcelDossier) => Promise<string | undefined>;
export const typedOf = (d: ParcelDossier): KeptRule[] => (d.typed ?? []).map((t) => t.entry);

/** `mine`: the person here has chosen this project. Otherwise nothing of the one before is laid. */
export async function applyKept(d: ParcelDossier, mine: boolean, textOf: TextOf): Promise<void> {
  if (!arrived.has(d)) arrived.set(d, { rules: d.rules, readerVersion: d.readerVersion });
  // Before any wait: until the new ones are there, nobody's are shown.
  Object.assign(d, arrived.get(d), { typed: undefined, kbReused: undefined, streetWidthM: undefined, definitions: undefined });
  const { id } = d.parcel;
  const key = workKey(id);
  const same = () => workKey(id) === key;
  // Knowledge base: if this (document, zone) has been extracted before, reuse
  // those rules — no re-download, no re-extraction (process each PLU once).
  const { gpuDocId, zoneCode } = d.tierA;
  if (gpuDocId && zoneCode) {
    const known = await kb.getZone(gpuDocId, zoneCode);
    if (known && known.rules.some((r) => r.provenance === 'confirmed' || r.review || r.readings?.length)) {
      const own = mine ? await kb.choices(id, gpuDocId, zoneCode) : undefined;
      const text = await kb.getCachedText(gpuDocId);
      if (!same()) return;
      const fresh = restoreRules(d, withChoices(known.rules, own), known.readerVersion, text);
      d.rules = fresh.rules;
      d.readerVersion = fresh.readerVersion;
      d.kbReused = !setsAside(d);
      if (fresh.readerVersion !== known.readerVersion) void kb.saveZone(gpuDocId, zoneCode, fresh.rules, known.libelong, fresh.readerVersion);
    }
    if (!same()) return;
    if (mine) void kb.saveParcel(id, gpuDocId, zoneCode, d.kbReused ? choicesOf(d.rules) : undefined);
  }
  if (d.paris) {
    if (mine) d.streetWidthM = Number(localStorage.getItem(`polis.voie.${id}`)) || undefined;
    const text = d.kbReused && gpuDocId ? await kb.getCachedText(gpuDocId) : undefined;
    if (text) d.definitions = keyDefinitions(text);
  }
  if (mine && same()) await judge(d, loadTyped(id), textOf);
}

/** Checked again against the document, each time: nothing typed counts on its own word. */
export async function judge(d: ParcelDossier, entries: KeptRule[], textOf: TextOf): Promise<void> {
  const key = workKey(d.parcel.id);
  const text = entries.length ? await textOf(d) : undefined;
  if (workKey(d.parcel.id) === key) d.typed = judgeTyped(d, entries, text);
}

/** False, and nothing changed, when the browser is full. `key`: whose work the person was looking at when they began. */
export async function setTyped(d: ParcelDossier, entries: KeptRule[], textOf: TextOf, key = workKey(d.parcel.id)): Promise<boolean> {
  if (workKey(d.parcel.id) !== key || !saveTyped(d.parcel.id, entries)) return false;
  await judge(d, entries, textOf);
  return true;
}
