import { describe, it, expect } from 'vitest';
import {
  validateRule,
  isUsableForLogic,
  confirmRule,
  markUndetermined,
  type PluRule,
} from './rules';
import { toFeasibilityPluRules, pendingConfirmations } from './trust';

function ruleB(partial: Partial<PluRule> = {}): PluRule {
  return {
    key: 'hauteur_max_m',
    label: 'Hauteur maximale',
    tier: 'B',
    value: 12,
    unit: 'm',
    provenance: 'confirmed',
    citation: {
      quote: 'La hauteur maximale des constructions est fixée à 12 mètres.',
      article: 'UA 10',
      documentTitle: 'PLU — Règlement zone UA',
      page: 24,
    },
    confirmed: false,
    ...partial,
  };
}

describe('legal-trust validator', () => {
  it('keeps a well-sourced Tier-B rule', () => {
    const v = validateRule(ruleB());
    expect(v.provenance).toBe('confirmed');
    expect(v.value).toBe(12);
  });

  it('coerces a value with NO quote to not determined', () => {
    const v = validateRule(ruleB({ citation: { quote: '   ', article: 'UA 10' } }));
    expect(v.provenance).toBe('undetermined');
    expect(v.value).toBeNull();
  });

  it('coerces a value with no citation at all to not determined', () => {
    const noCite = ruleB();
    delete (noCite as Partial<PluRule>).citation;
    const v = validateRule(noCite);
    expect(v.provenance).toBe('undetermined');
    expect(v.value).toBeNull();
  });

  it('requires an article reference for Tier B', () => {
    const v = validateRule(ruleB({ citation: { quote: 'La hauteur est de 12 m.' } }));
    expect(v.provenance).toBe('undetermined');
  });

  it('does NOT require an article for Tier A (machine-sourced fact)', () => {
    const a = ruleB({ tier: 'A', citation: { quote: 'Zone UA', documentId: 'gpu-1' } });
    const v = validateRule(a);
    expect(v.provenance).toBe('confirmed');
  });

  it('rejects a negative numeric value', () => {
    const v = validateRule(ruleB({ value: -3 }));
    expect(v.provenance).toBe('undetermined');
  });

  it('rejects a CES above 1', () => {
    const v = validateRule(
      ruleB({ key: 'ces', value: 1.4, unit: '', citation: { quote: 'CES = 1,4', article: 'UA 9' } }),
    );
    expect(v.provenance).toBe('undetermined');
  });

  it('leaves an assumption untouched', () => {
    const asmp = ruleB({ provenance: 'assumption', citation: undefined, value: 4500 });
    const v = validateRule(asmp);
    expect(v.provenance).toBe('assumption');
    expect(v.value).toBe(4500);
  });
});

describe('logic gate (only confirmed rules feed the engine)', () => {
  it('an unconfirmed sourced rule is NOT usable', () => {
    expect(isUsableForLogic(ruleB({ confirmed: false }))).toBe(false);
  });

  it('a confirmed sourced rule IS usable', () => {
    expect(isUsableForLogic(confirmRule(ruleB()))).toBe(true);
  });

  it('an undetermined rule is never usable', () => {
    expect(isUsableForLogic(markUndetermined(ruleB()))).toBe(false);
  });

  it('confirmRule refuses to confirm an unsourced rule', () => {
    const bad = confirmRule(ruleB({ citation: { quote: '', article: '' } }));
    expect(bad.provenance).toBe('undetermined');
    expect(bad.confirmed).toBe(false);
  });
});

describe('feasibility payload emits only confirmed, determined rules', () => {
  it('includes confirmed rules and omits undetermined/unconfirmed ones', () => {
    const rules: PluRule[] = [
      confirmRule(ruleB({ key: 'ces', value: 0.5, unit: '', citation: { quote: 'CES 0,5', article: 'UA 9' } })),
      confirmRule(ruleB({ key: 'hauteur_max_m', value: 12 })),
      ruleB({ key: 'pleine_terre_pct', value: 0.2, confirmed: false, citation: { quote: '20 %', article: 'UA 13' } }), // sourced but NOT confirmed
      markUndetermined(ruleB({ key: 'emprise_max_m2' })), // undetermined
    ];
    const payload = toFeasibilityPluRules(rules);
    expect(payload.ces).toBe(0.5);
    expect(payload.hauteur_max_m).toBe(12);
    expect(payload.pleine_terre_pct).toBeUndefined(); // unconfirmed → excluded
    expect(payload.emprise_max_m2).toBeUndefined(); // undetermined → excluded
  });

  it('counts pending confirmations', () => {
    const rules = [ruleB(), confirmRule(ruleB({ key: 'ces', value: 0.5, unit: '', citation: { quote: 'CES 0,5', article: 'UA 9' } }))];
    expect(pendingConfirmations(rules)).toBe(1);
  });
});
