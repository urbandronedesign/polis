import { describe, expect, it } from 'vitest';
import { choicesOf, forZone, withChoices } from './choices';
import { Kb, MemoryBackend } from './store';
import { retainReading, type Reading } from '../plu/readings';
import { isUsableForLogic, type PluRule } from '../plu/rules';

const reading = (value: number, more: Partial<Reading> = {}): Reading => ({ key: 'ces', kind: 'value', value, quote: `L’emprise est limitée à ${value}.`, article: 'UG.2', ...more });
const rule = (...readings: Reading[]): PluRule => ({ key: 'ces', label: 'Emprise au sol', tier: 'B', value: null, provenance: 'undetermined', confirmed: false, readings });

describe('a kept rule belongs to one parcel', () => {
  it('refuses a passage about another sector unless the parcel is said to be in it', () => {
    const r = rule(reading(0.3, { otherSector: true, scope: 'Dans le secteur SMV 17-04' }));
    expect(retainReading(r, 0)).toBe(r);
    expect(retainReading(r, 0, {}, true)).toMatchObject({ value: 0.3, confirmed: true, special: true, note: 'Dans le secteur SMV 17-04' });
  });
  it('comes back to be confirmed on the neighbour, and stays kept on its own parcel', async () => {
    const kb = new Kb(new MemoryBackend());
    const kept = [retainReading(rule(reading(0.6)), 0)];
    await kb.saveZone('doc', 'UG', kept);
    await kb.saveParcel('A', 'doc', 'UG', choicesOf(kept));
    const zone = (await kb.getZone('doc', 'UG'))!.rules;
    const b = withChoices(zone, await kb.choices('B', 'doc', 'UG'))[0];
    expect(b).toMatchObject({ value: 0.6, confirmed: false });
    expect(isUsableForLogic(b)).toBe(false);
    expect(withChoices(zone, await kb.choices('A', 'doc', 'UG'))[0]).toMatchObject({ value: 0.6, confirmed: true });
    expect(await kb.choices('A', 'doc-2', 'UG')).toBeUndefined();
  });
  it('never offers a special case to the next parcel, and one parcel does not undo another', async () => {
    const kb = new Kb(new MemoryBackend());
    const special = [retainReading(rule(reading(0.6), reading(0.3, { otherSector: true })), 1, {}, true)];
    await kb.saveZone('doc', 'UG', special);
    await kb.saveParcel('A', 'doc', 'UG', choicesOf(special));
    await kb.saveParcel('A', 'doc', 'UG');
    expect(forZone(special)[0]).toMatchObject({ value: null, confirmed: false });
    const other = [retainReading(special[0], 0)];
    await kb.saveZone('doc', 'UG', other);
    expect(withChoices((await kb.getZone('doc', 'UG'))!.rules, await kb.choices('A', 'doc', 'UG'))[0]).toMatchObject({ value: 0.3, special: true, confirmed: true });
  });
  it('keeps the mark of a choice made at the table, on its own parcel only', async () => {
    const kb = new Kb(new MemoryBackend());
    const kept = [retainReading(rule(reading(0.6)), 0, {}, false, true)];
    await kb.saveParcel('A', 'doc', 'UG', choicesOf(kept));
    expect(withChoices(kept, await kb.choices('A', 'doc', 'UG'))[0]).toMatchObject({ confirmed: true, atTable: true });
    expect(withChoices(kept, undefined)[0]).toMatchObject({ confirmed: false, atTable: undefined });
    expect(retainReading(kept[0], 0)).toMatchObject({ confirmed: true, atTable: undefined });
  });
  it('asks again for what older versions saved as confirmed for the whole zone', () => {
    expect(withChoices([{ ...retainReading(rule(reading(0.6)), 0) }], undefined)[0].confirmed).toBe(false);
  });
});
