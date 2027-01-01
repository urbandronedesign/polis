import { describe, expect, it } from 'vitest';
import { keptRules } from '../document/facts';
import { confirmRule, type PluRule, type RuleKey } from '../plu/rules';
import type { ParcelDossier } from '../plu/fetch';
import { readParts } from '../project/parts';
import { asksOf, cautions, limitsPart, mark, type Limits } from './limits';
import { gapsOf, wordsOf } from './recul';
import { oneBlock } from './model';

const none: Limits = { corners: 'c', voie: [], voisin: [] };
const rule = (key: RuleKey, value: number, quote: string, more: Partial<PluRule> = {}): PluRule =>
  ({ key, label: key, tier: 'B', value, unit: 'm', provenance: 'confirmed', confirmed: false, citation: { quote, article: 'UB.7', page: 12, url: 'https://gpu.example/doc' }, ...more });
const from = (...rules: PluRule[]) => { const kept = keptRules({ rules } as unknown as ParcelDossier); return (key: RuleKey) => kept.find((k) => k.rule.key === key); };
const PLAIN = 'Les constructions sont implantées à 3 mètres au moins des limites séparatives.';
const noPlan = () => null;

describe('only what the person confirmed is drawn', () => {
  const l = mark(mark(none, 'voisin', 1), 'voie', 0);
  it('a confirmed value, with its article; the other kind stays not determined', () => {
    const [voie, side] = asksOf(l, from(confirmRule(rule('retrait_limites_m', 3, PLAIN))), noPlan);
    expect([voie.side, voie.need, voie.who]).toEqual([0, null, 'Voie']);
    expect([side.side, side.need!(0), side.need!(30), side.who]).toEqual([1, 3, 3, 'Séparative, art. UB.7']);
    expect(side.title).toContain(PLAIN);
  });
  it('found but not confirmed, withdrawn, or without its quote: nothing', () => {
    for (const r of [
      rule('retrait_limites_m', 3, PLAIN),
      { ...confirmRule(rule('retrait_limites_m', 3, PLAIN)), review: { value: 3, why: 'x' } },
      { ...rule('retrait_limites_m', 3, ''), confirmed: true },
      { ...rule('retrait_limites_m', 3, PLAIN), confirmed: true, citation: { quote: PLAIN } },
    ]) expect(asksOf(l, from(r), noPlan).every((a) => a.need === null)).toBe(true);
  });
  it('nothing is measured where nothing is asked', () => {
    const parcel: [number, number][] = [[0, 0], [20, 0], [20, 30], [0, 30]];
    const gaps = gapsOf(oneBlock([[2, 2], [18, 2], [18, 20], [2, 20]], 5, 3), parcel, asksOf(l, from(confirmRule(rule('retrait_limites_m', 3, PLAIN))), noPlan));
    expect(gaps.map((g) => [g.side, wordsOf(g)])).toEqual([[1, { short: 'Manque 1,00 m', long: 'Séparative, art. UB.7 : 2,00 m sur 3,00 m', bad: true }]]);
  });
});

describe('a figure never goes without its conditions', () => {
  const said = (r: PluRule, plan: string | null = null) => cautions(from(confirmRule(r))(r.key)!, plan);
  it('half the height with a minimum: said to be only a part', () => {
    const r = rule('retrait_limites_m', 3, 'Le retrait est au moins égal à la moitié de la hauteur, avec un minimum de 3 mètres.');
    expect(said(r).join()).toMatch(/parle aussi de la hauteur/);
    expect(asksOf(mark(none, 'voisin', 2), from(confirmRule(r)), noPlan)[0].who).toBe('Séparative, art. UB.7 · à lire');
    expect(said(rule('retrait_limites_m', 3, 'L = H/2, minimum 3 mètres'))).toHaveLength(1);
  });
  it('on the limit, or at a distance: a wall on the limit may be allowed', () => {
    for (const q of ['Les constructions sont implantées soit en limite séparative, soit à 3 mètres au moins.', 'Implantation à l’alignement ou en recul de 3 mètres.', 'Elles peuvent être édifiées sur une limite, ou à 3 mètres.', 'soit jusqu’aux limites latérales, soit à 3 mètres'])
      expect(said(rule('retrait_limites_m', 3, q)).join(), q).toMatch(/construire en limite/);
  });
  it('a case, a formula beside, the plan', () => {
    expect(said(rule('retrait_limites_m', 6, 'Lorsqu’une façade comporte des baies, elle est à 6 mètres au moins de la limite.')).join()).toMatch(/sous condition.*baies/);
    expect(said({ ...rule('retrait_limites_m', 3, PLAIN), readings: [{ key: 'retrait_limites_m', kind: 'formula', quote: 'L ≥ H/2', article: 'UB.7.2' }] }).join()).toMatch(/règle calculée, non dessinée.*UB\.7\.2/);
    expect(said(rule('retrait_limites_m', 3, PLAIN), 'Voir au plan')).toEqual(['Voir au plan']);
    expect(said(rule('retrait_limites_m', 3, PLAIN))).toEqual([]);
    expect(said(rule('recul_voie_m', 5, 'Les constructions sont en recul de 5 mètres par rapport à l’alignement.'))).toEqual([]);
  });
});

it('one limit has one kind, and a second touch takes it back', () => {
  const a = mark({ ...none, off: true }, 'voie', 4);
  expect(a).toEqual({ ...none, voie: [4] });
  expect(mark(a, 'voisin', 4)).toEqual({ ...none, voisin: [4] });
  expect(mark(a, 'voie', 4)).toEqual(none);
});
it('is saved with the project, and a damaged one is not read', () => {
  const data = { corners: 'c', voie: [0], voisin: [1, 2] };
  expect(readParts([{ name: 'limites', version: 1, data: { ...data, x: 1 } }]).parts).toEqual([{ name: 'limites', version: 1, data }]);
  for (const bad of [null, {}, { ...data, voie: [-1] }, { ...data, voie: [1] }, { ...data, voisin: ['1'] }, { ...data, corners: 3 }]) expect(limitsPart.read(bad)).toBeNull();
});
