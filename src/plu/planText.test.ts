import { describe, expect, it } from 'vitest';
import { groupServitudes, planText } from './planText';
import { planRulesOf } from './trust';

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

describe('long lists of servitudes', () => {
  it('groups one kind together and drops nothing', () => {
    const items = ['AC1 · Hôtel de Ville · Périmètre des abords', 'AC1 · Eglise · Périmètre des abords — 3 % de la parcelle', 'AC1 · Immeuble', 'PM1 · PPRNi · Enveloppe', 'non récupéré : linéaires'];
    const g = groupServitudes(items);
    expect(g[0]).toMatchObject({ title: 'AC1 · Périmètre des abords' });
    expect(g[0].names.map((n) => n.short)).toEqual(['Hôtel de Ville', 'Eglise — 3 % de la parcelle']);
    expect(g.flatMap((x) => x.names.map((n) => n.full)).sort()).toEqual([...items].sort());
  });
});
