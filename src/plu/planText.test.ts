import { describe, expect, it } from 'vitest';
import { groupServitudes, planText } from './planText';
import { besideRules, planRulesOf } from './trust';

describe('what the plan writes about a rule', () => {
  const typed = [
    { type: '39', text: 'Hauteur Max-22' }, { type: '39', text: 'Hauteur Max-16 — en limite de parcelle' },
    { type: '44', text: 'Secteur de stationnement-Aa' }, { type: '11', text: 'Zone non aedificandi' },
  ];
  it('goes to the rule of the same official type, never from a neighbour or an ambiguous type', () => {
    expect(planRulesOf(typed)).toEqual([
      { key: 'hauteur_max_m', text: 'Hauteur Max-22' }, { key: 'stationnement_per_logement', text: 'Secteur de stationnement-Aa' },
    ]);
  });
  it('is quoted, never turned into a value', () => {
    const t = planText(planRulesOf(typed), 'hauteur_max_m')!;
    expect(t).toContain('«\u00a0Hauteur Max-22\u00a0»');
    expect(t).not.toMatch(/22 m/);
    expect(planText(undefined, 'ces')).toBeNull();
  });
});

describe('heights of a city that publishes its own', () => {
  const gpu = [{ key: 'hauteur_max_m' as const, text: 'hauteur par niveaux, hors tout (R+1+C)' }, { key: 'ces' as const, text: 'x' }];
  const fact = { label: 'Hauteur au plan, construction sur rue', value: 'R+3+C', source: 's', url: 'u', beside: ['hauteur_max_m' as const, 'niveaux_max' as const] };
  it('takes the place of the GPU, for metres and for levels', () => {
    const got = besideRules(gpu, [fact], true);
    expect(planText(got, 'hauteur_max_m')).toBe('Hauteur au plan, construction sur rue : R+3+C. À vérifier au plan.');
    expect(planText(got, 'niveaux_max')).toContain('R+3+C');
    expect(planText(got, 'ces')).toContain('x');
  });
  it('says so when the city does not answer, rather than half of it', () => expect(planText(besideRules(gpu, null, true), 'hauteur_max_m')).toBe('Hauteurs au plan : non récupérées. À vérifier au plan.'));
  it('elsewhere adds to the GPU', () => expect(besideRules(gpu, [fact])).toHaveLength(4));
});

describe('long lists of servitudes', () => {
  it('groups one kind together and drops nothing', () => {
    const items = ['AC1 · Hôtel de Ville · Périmètre des abords', 'AC1 · Eglise · Périmètre des abords — 3 % de la parcelle', 'AC1 · Immeuble', 'PM1 · PPRNi · Enveloppe', 'non récupéré : linéaires'];
    const g = groupServitudes(items);
    expect(g[0]).toMatchObject({ title: 'AC1 · Périmètre des abords' });
    expect(g[0].names.map((n) => n.short)).toEqual(['Hôtel de Ville', 'Eglise — 3 % de la parcelle']);
    expect(g.flatMap((x) => x.names.map((n) => n.full)).sort()).toEqual([...items].sort());
  });
});
