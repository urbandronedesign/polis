import { describe, it, expect } from 'vitest';
import { roughCapacity } from './capacity';
import { buildFeasibilityConfig, engineMode } from './feasibilityConfig';
import { blankBrief, validateBrief, type Brief } from './brief';

describe('roughCapacity mirrors capacity.py', () => {
  it('golden envelope: ces 0.5, h 12/ftf 3 → footprint 500, 4 levels, sdp 2000', () => {
    const r = roughCapacity({
      rules: { ces: 0.5, hauteur_max_m: 12 },
      terrainAreaM2: 1000,
      targetGfaM2: 1800,
    });
    expect(r.footprintM2).toBe(500);
    expect(r.nLevels).toBe(4);
    expect(r.sdpMaxM2).toBe(2000);
    expect(r.programFit).toBe(0.9);
    expect(r.verdict).toBe('fits');
  });

  it('emprise_max overrides ces; niveaux overrides hauteur', () => {
    const r = roughCapacity({
      rules: { ces: 0.5, emprise_max_m2: 300, hauteur_max_m: 30, niveaux_max: 3 },
      terrainAreaM2: 1000,
      targetGfaM2: 800,
    });
    expect(r.footprintM2).toBe(300);
    expect(r.nLevels).toBe(3);
    expect(r.sdpMaxM2).toBe(900);
  });

  it('flags infeasible when GFA exceeds envelope', () => {
    const r = roughCapacity({ rules: { ces: 0.5, hauteur_max_m: 12 }, terrainAreaM2: 1000, targetGfaM2: 2500 });
    expect(r.verdict).toBe('infeasible');
  });

  it('flags tight within the 10% band', () => {
    const r = roughCapacity({ rules: { ces: 0.5, hauteur_max_m: 12 }, terrainAreaM2: 1000, targetGfaM2: 2100 });
    expect(r.verdict).toBe('tight'); // fit 1.05
  });

  it('is indeterminate when a rule is undetermined (never guesses)', () => {
    const r = roughCapacity({ rules: { hauteur_max_m: 12 }, terrainAreaM2: 1000, targetGfaM2: 1800 });
    expect(r.verdict).toBe('indeterminate');
    expect(r.sdpMaxM2).toBeNull();
    expect(r.missing).toContain('emprise au sol (CES)');
  });

  it('applies a PLU sdp_max cap', () => {
    const r = roughCapacity({ rules: { ces: 0.5, niveaux_max: 4, sdp_max_m2: 1500 }, terrainAreaM2: 1000, targetGfaM2: 1400 });
    expect(r.sdpMaxM2).toBe(1500);
  });
});

describe('feasibility config export', () => {
  const brief: Brief = { ...blankBrief('75056 AB 1'), targetGfaM2: 1800, landPriceEur: 900000 };

  it('infers sale mode for residential_sale and sets target_sdp', () => {
    expect(engineMode('residential_sale')).toBe('sale');
    const cfg = buildFeasibilityConfig({ ces: 0.5, hauteur_max_m: 12 }, brief, 1000);
    expect(cfg.mode).toBe('sale');
    expect(cfg.parcel.terrain_area_m2).toBe(1000);
    expect(cfg.plu.ces).toBe(0.5);
    expect(cfg.program.products[0].target_sdp_m2).toBe(1800);
    expect(cfg.finance.land_price_asking).toBe(900000);
    expect(cfg.market).toHaveProperty('sale_price_per_m2_by_product');
  });

  it('infers investment mode + rental market for rental use', () => {
    const cfg = buildFeasibilityConfig({ ces: 0.5, niveaux_max: 3 }, { ...brief, use: 'residential_rent' }, 1000);
    expect(cfg.mode).toBe('investment');
    expect(cfg.market).toHaveProperty('rent_per_m2_yr_by_product');
  });

  it('only confirmed rules reach plu (whatever the caller passed through)', () => {
    const cfg = buildFeasibilityConfig({ ces: 0.5 }, brief, 1000);
    expect(cfg.plu).toEqual({ ces: 0.5 }); // no fabricated height/etc.
  });
});

describe('brief validation', () => {
  it('flags missing GFA and height/storeys', () => {
    const issues = validateBrief(blankBrief('p1'));
    expect(issues.some((i) => i.field === 'targetGfaM2')).toBe(true);
    expect(issues.some((i) => i.field === 'targetStoreys')).toBe(true);
  });
});
