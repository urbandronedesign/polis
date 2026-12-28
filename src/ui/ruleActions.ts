/**
 * What a click does to a PLU rule: read it, keep it, set it aside, type it with its proof. The checks are those of
 * src/plu; nothing here decides what a rule says.
 */

import { kb } from '../kb/store';
import type { ParcelDossier } from '../plu/fetch';
import { reglementFromGpu } from '../plu/gpu';
import { retainReading } from '../plu/readings';
import { reglementReader } from '../plu/reglement';
import { confirmRule, markUndetermined } from '../plu/rules';
import { cannotType, checkTyped, keepScan, scanText, type KeptRule } from '../plu/typed';
import { judge, setTyped, typedOf } from '../project/kept';
import { workKey } from '../project/pointer';
import type { DossierHandlers } from './render';

export interface RuleHost {
  current(): ParcelDossier | null;
  /** The rules changed: draw them again. */
  changed(): void;
  /** Writes the rules of the parcel. */
  persist(): void;
  /** Another project is being opened: what is on the screen is still the one before. */
  replacing(): boolean;
}

export function createRuleActions(o: RuleHost) {
  /** The last document read: the browser may still be saving it. */
  let lastText: { id: string; text: string } | null = null;
  async function textOf(d: ParcelDossier): Promise<string | undefined> {
    const id = d.tierA.gpuDocId;
    if (!id) return undefined;
    return lastText?.id === id ? lastText.text : (await kb.getCachedText(id)) ?? scanText(id);
  }
  /** False, and nothing changed, when the browser is full. */
  async function keepTyped(d: ParcelDossier, entries: KeptRule[]): Promise<boolean> {
    // While another project is being opened, what is on the screen is still the one before.
    if (o.replacing() || !(await setTyped(d, entries, textOf))) return false;
    if (o.current() === d) o.changed();
    return true;
  }
  async function textArrived(): Promise<void> {
    const d = o.current();
    if (!d?.typed?.length) return;
    await judge(d, typedOf(d), textOf);
    if (o.current() === d) o.changed();
  }

  /** Fetching and reading the règlement, always for the dossier it started with. */
  const reader = reglementReader({
    current: o.current,
    cachedText: async (id) => (lastText?.id === id ? lastText.text : kb.getCachedText(id)),
    saveText: (id, text) => { lastText = { id, text }; void kb.saveCachedText(id, text); void textArrived(); },
    saveScan: (id, pages) => { keepScan(id, pages); void textArrived(); },
    fromGpu: reglementFromGpu,
    say: (message) => alert(message),
    changed: () => { o.persist(); o.changed(); },
  });

  const handlers = {
    onFetchFromGpu: () => reader.fetchFromGpu(),
    onFindPassage: (words) => reader.find(words),
    onRetain(key, index, applies, atTable) {
      const d = o.current();
      if (!d) return;
      const source = { documentTitle: d.tierA.partition, url: d.tierA.citation.url };
      d.rules = d.rules.map((r) => (r.key === key ? retainReading(r, index, source, applies, atTable) : r));
      o.persist();
      o.changed();
    },
    onConfirm(key, atTable) {
      const d = o.current();
      if (!d) return;
      d.rules = d.rules.map((r) => (r.key === key ? confirmRule(r, atTable) : r));
      o.persist();
      o.changed();
    },
    onUndetermined(key) {
      const d = o.current();
      if (!d) return;
      d.rules = d.rules.map((r) => (r.key === key ? markUndetermined(r) : r));
      o.persist();
      o.changed();
    },
    async onCheckTyped(f) {
      const d = o.current()!;
      return checkTyped(f, await textOf(d), d);
    },
    async onSaveTyped(f, atTable, ticked) {
      const d = o.current();
      const { gpuDocId, zoneCode } = d?.tierA ?? {};
      if (!d || !gpuDocId || !zoneCode || cannotType(d)) return 'Aucune règle ne peut être saisie sur cette parcelle.';
      const key = workKey(d.parcel.id);
      const { errors, ticks, scan } = checkTyped(f, await textOf(d), d);
      if (o.current() !== d || workKey(d.parcel.id) !== key) return 'Un autre projet a été ouvert.';
      const [error] = Object.values(errors);
      if (error) return error;
      if (ticks.some((t) => !ticked.includes(t.said))) return 'Un point à vérifier a changé. Contrôlez de nouveau la règle.';
      const entry = { ...f, documentId: gpuDocId, zoneCode, confirmed: !scan, ticks: ticks.map((t) => t.said), ...(atTable ? { atTable: true } : {}) } as KeptRule;
      return (await keepTyped(d, [...typedOf(d).filter((t) => t.key !== entry.key), entry])) ? null : 'Mémoire du navigateur pleine : la règle n’a pas pu être enregistrée.';
    },
    onConfirmTyped(key, atTable, ticked) {
      const d = o.current();
      if (d) void keepTyped(d, typedOf(d).map((t) => (t.key === key ? { ...t, confirmed: true, atTable: atTable || undefined, ticks: ticked } : t)));
    },
    onRemoveTyped(key) {
      const d = o.current();
      if (d) void keepTyped(d, typedOf(d).filter((t) => t.key !== key));
    },
  } satisfies Partial<DossierHandlers>;

  return { handlers, textOf };
}
