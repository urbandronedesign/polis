import { describe, it, expect } from 'vitest';
import { parseGasparRisks } from './risks';

// Real GASPAR shape, verified live against georisques.gouv.fr for Lyon (69123):
// risks live nested under data[].risques_detail[], NOT flat on data[].
const LIVE_LYON = {
  data: [
    {
      code_insee: '69123',
      libelle_commune: 'LYON',
      risques_detail: [
        { libelle_risque_long: 'Inondation', num_risque: '111' },
        { libelle_risque_long: "Par une crue à débordement lent de cours d'eau", num_risque: '112' },
        { libelle_risque_long: 'Séisme', num_risque: '400' },
        { libelle_risque_long: 'Séisme', num_risque: '400' }, // duplicate → deduped
      ],
    },
  ],
};

describe('parseGasparRisks (live shape)', () => {
  it('reads the nested risques_detail and commune name', () => {
    const r = parseGasparRisks(LIVE_LYON, '69123');
    expect(r.commune).toBe('LYON');
    expect(r.risks.map((x) => x.label)).toContain('Inondation');
    expect(r.risks.map((x) => x.label)).toContain('Séisme');
  });

  it('dedupes repeated risk labels', () => {
    const r = parseGasparRisks(LIVE_LYON, '69123');
    expect(r.risks.filter((x) => x.label === 'Séisme')).toHaveLength(1);
  });

  it('handles an empty / missing response safely', () => {
    expect(parseGasparRisks({}, '00000').risks).toEqual([]);
    expect(parseGasparRisks({ data: [] }, '00000').commune).toBeUndefined();
  });
});
