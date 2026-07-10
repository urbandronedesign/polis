import { describe, it, expect } from 'vitest';
import { reviewBrief, type ReviewContext } from './review';
import { blankBrief, type Brief } from '../brief/brief';
import type { TierAFacts } from '../plu/trust';

function tierA(over: Partial<TierAFacts> = {}): TierAFacts {
  return {
    documentType: 'PLU',
    zoneCode: 'UA',
    citation: { quote: 'Zone UA' },
    prescriptions: [],
    servitudes: [],
    isRnu: false,
    ...over,
  };
}

function ctx(over: Partial<ReviewContext> = {}): ReviewContext {
  const brief: Brief = { ...blankBrief('75056 AB 1'), targetGfaM2: 1800, targetHeightM: 10 };
  return {
    brief,
    rules: { ces: 0.5, hauteur_max_m: 12 },
    tierA: tierA(),
    terrainAreaM2: 1000,
    site: null,
    ...over,
  };
}

describe('reviewBrief — deterministic red-flags', () => {
  it('a fitting programme raises no envelope flag', () => {
    const r = reviewBrief(ctx());
    expect(r.capacity.verdict).toBe('fits');
    expect(r.flags.some((f) => f.title.includes('enveloppe'))).toBe(false);
  });

  it('flags GFA over the envelope as high severity', () => {
    const r = reviewBrief(ctx({ brief: { ...blankBrief('p'), targetGfaM2: 2600, targetHeightM: 10 } }));
    const f = r.flags.find((x) => x.title.includes('enveloppe'));
    expect(f?.severity).toBe('high');
  });

  it('flags a target height above the confirmed cap', () => {
    const r = reviewBrief(ctx({ brief: { ...blankBrief('p'), targetGfaM2: 1000, targetHeightM: 18 } }));
    expect(r.flags.some((f) => f.title.includes('Hauteur cible'))).toBe(true);
  });

  it('flags flood risk as high and adds a question', () => {
    const site = {
      sun: { latitude: 48, summerSolsticeNoonAltitudeDeg: 60, winterSolsticeNoonAltitudeDeg: 18, equinoxNoonAltitudeDeg: 41, summerDayLengthHours: 16, winterDayLengthHours: 8, months: [] },
      risks: { codeInsee: '75056', risks: [{ label: 'Inondation par débordement' }] },
      transport: [],
      topography: null,
      environment: null,
    };
    const r = reviewBrief(ctx({ site }));
    const flood = r.flags.find((f) => f.title.toLowerCase().includes('risque'));
    expect(flood?.severity).toBe('high');
  });

  it('is honest when rules are undetermined (indeterminate, not guessed)', () => {
    const r = reviewBrief(ctx({ rules: { hauteur_max_m: 12 } })); // no CES
    expect(r.capacity.verdict).toBe('indeterminate');
    expect(r.flags.some((f) => f.title.includes('non calculable'))).toBe(true);
    expect(r.questions.some((q) => q.includes('confirmer'))).toBe(true);
  });

  it('flags RNU communes', () => {
    const r = reviewBrief(ctx({ tierA: tierA({ isRnu: true, zoneCode: null, documentType: 'RNU' }) }));
    expect(r.flags.some((f) => f.title.includes('RNU'))).toBe(true);
  });

  it('flags disallowed destination', () => {
    const r = reviewBrief(ctx({ rules: { ces: 0.5, hauteur_max_m: 12, destinations_autorisees: ['office'] } }));
    expect(r.flags.some((f) => f.title.includes('Destination'))).toBe(true);
  });

  it('orders flags high-severity first', () => {
    const r = reviewBrief(ctx({ brief: { ...blankBrief('p'), targetGfaM2: 2600, targetHeightM: 18 }, tierA: tierA({ isRnu: true }) }));
    const sevs = r.flags.map((f) => f.severity);
    expect(sevs.indexOf('high')).toBeLessThanOrEqual(sevs.indexOf('medium') === -1 ? 99 : sevs.indexOf('medium'));
  });
});
