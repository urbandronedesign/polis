import { constraintOf } from '../ui/brief';
import type { PluRule } from '../plu/rules';

const rule = (more: Partial<PluRule>): PluRule => ({ key: 'hauteur_max_m', label: 'Hauteur maximale', tier: 'B', value: null, unit: 'm', provenance: 'undetermined', confirmed: false, ...more });
const reading = { key: 'hauteur_max_m', kind: 'value', value: 20, quote: '20 m', article: 'UG.3' } as const;

describe('constraints shown beside the brief', () => {
  it('shows no figure before the rule is retained', () => {
    expect(constraintOf(rule({ readings: [reading] }))).toMatchObject({ mark: '?', status: '1 valeur' });
    expect(constraintOf(rule({ value: 20, provenance: 'confirmed' }))).toMatchObject({ mark: '?', status: 'à confirmer' });
  });
  it('says non déterminé without a source', () => expect(constraintOf(rule({}))).toMatchObject({ mark: '—', status: 'non déterminé' }));
  it('shows the value once retained', () => {
    const c = constraintOf(rule({ value: 20, provenance: 'confirmed', confirmed: true }));
    expect(c.mark).toBe('✓');
    expect(c.status).toContain('20');
  });
});
