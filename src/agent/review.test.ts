import { describe, it, expect } from 'vitest';
import { buildReviewPrompt, reviewBrief, type ReviewContext } from './review';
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

describe('capacity hidden (current default)', () => {
  it('states no capacity or verdict, in the review or in the AI prompt', () => {
    const c = ctx({ brief: { ...blankBrief('p'), targetGfaM2: 99999, targetStoreys: 40 } });
    const r = reviewBrief(c);
    expect(r.capacity).toBeUndefined();
    expect(r.flags.some((f) => /enveloppe/i.test(f.title))).toBe(false);
    expect(buildReviewPrompt(c, r)).not.toMatch(/fit|Enveloppe/);
  });
});

describe('reviewBrief — deterministic red-flags', () => {
  it('a fitting programme raises no envelope flag', () => {
    const r = reviewBrief(ctx(), true);
    expect(r.capacity?.verdict).toBe('fits');
    expect(r.flags.some((f) => f.title.includes('enveloppe'))).toBe(false);
  });

  it('flags GFA over the envelope as high severity', () => {
    const r = reviewBrief(ctx({ brief: { ...blankBrief('p'), targetGfaM2: 2600, targetHeightM: 10 } }), true);
    const f = r.flags.find((x) => x.title.includes('enveloppe'));
    expect(f?.severity).toBe('high');
  });

  it('flags a target height above the confirmed cap', () => {
    const r = reviewBrief(ctx({ brief: { ...blankBrief('p'), targetGfaM2: 1000, targetHeightM: 18 } }), true);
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
    const r = reviewBrief(ctx({ site }), true);
    const flood = r.flags.find((f) => f.title.toLowerCase().includes('risque'));
    expect(flood?.severity).toBe('high');
  });

  it('is honest when rules are undetermined (indeterminate, not guessed)', () => {
    const r = reviewBrief(ctx({ rules: { hauteur_max_m: 12 } }), true); // no CES
    expect(r.capacity?.verdict).toBe('indeterminate');
    expect(r.flags.some((f) => f.title.includes('non calculable'))).toBe(true);
    expect(r.questions.some((q) => q.includes('confirmer'))).toBe(true);
  });

  it('flags RNU communes', () => {
    const r = reviewBrief(ctx({ tierA: tierA({ isRnu: true, zoneCode: null, documentType: 'RNU' }) }), true);
    expect(r.flags.some((f) => f.title.includes('RNU'))).toBe(true);
  });

  it('puts the use beside the words of the règlement, and decides nothing', () => {
    const r = reviewBrief(ctx({ brief: { ...blankBrief('p'), use: 'residential_sale' }, rules: { ces: 0.5, hauteur_max_m: 12, destinations_autorisees: ['habitation', 'commerces'] } }), true);
    const f = r.flags.find((x) => x.title.includes('Destination'))!;
    expect(f).toMatchObject({ severity: 'medium', title: 'Destination à comparer' });
    expect(f.detail).toContain('« Logement (vente) »');
    expect(f.detail).toContain('« habitation, commerces »');
    expect(JSON.stringify(r.flags)).not.toMatch(/non autorisée|residential/);
  });

  it('orders flags high-severity first', () => {
    const r = reviewBrief(ctx({ brief: { ...blankBrief('p'), targetGfaM2: 2600, targetHeightM: 18 }, tierA: tierA({ isRnu: true }) }), true);
    const sevs = r.flags.map((f) => f.severity);
    expect(sevs.indexOf('high')).toBeLessThanOrEqual(sevs.indexOf('medium') === -1 ? 99 : sevs.indexOf('medium'));
  });
});

describe('for a student', () => {
  const kept = (quote: string) => ({ key: 'hauteur_max_m' as const, label: 'Hauteur', tier: 'B' as const, value: 15, unit: 'm', provenance: 'confirmed' as const, confirmed: true, citation: { quote, article: 'UG.3.2.1' } });
  const high = (quote: string) => reviewBrief(ctx({ brief: { ...blankBrief('p'), targetHeightM: 18 }, rules: { hauteur_max_m: 15 }, all: [kept(quote)] })).flags.filter((f) => f.title.startsWith('Hauteur cible'));
  it('a height that holds on one part is to compare, with its condition', () => {
    const [f, ...more] = high('Au-delà de la bande de constructibilité principale, la hauteur est limitée à 15 mètres.');
    expect(more).toEqual([]);
    expect(f.severity).toBe('medium');
    expect(f.detail).toContain('Au-delà de la bande');
  });
  it('a height without condition is still flagged', () => expect(high('La hauteur est limitée à 15 mètres.')[0].severity).toBe('high'));
  it('asks about the place and the people, not the money', () => {
    const r = reviewBrief(ctx({ brief: { ...blankBrief('p'), rooms: [{ name: 'Atelier', areaM2: 120, note: '' }] } }));
    expect(r.flags.some((f) => /Surfaces|Programme/.test(f.title))).toBe(false);
    expect(r.questions.join(' ')).not.toMatch(/foncière|budget/i);
    expect(r.questions.join(' ')).toMatch(/Pour qui/);
  });
});

describe('two heights on the plan', () => {
  const plan = (texts: string[]) => tierA({ planRules: texts.map((text) => ({ key: 'hauteur_max_m' as const, text, said: true as const })) });
  const both = ['Hauteur au plan, construction sur rue : R+3+C', 'Hauteur au plan, reste de l’îlot : R+1+C'];
  it('are both said, without choosing', () => {
    const f = reviewBrief(ctx({ tierA: plan(both) })).flags.find((x) => x.title === 'Deux hauteurs au plan')!;
    expect(f.detail).toContain('R+3+C');
    expect(f.detail).toContain('R+1+C');
  });
  it('are not invented when there is one', () => expect(reviewBrief(ctx({ tierA: plan(both.slice(1)) })).flags.some((x) => x.title === 'Deux hauteurs au plan')).toBe(false));
});
