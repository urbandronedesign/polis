import { describe, expect, it } from 'vitest';
import { solarProfile } from '../data/sun';
import { blankRuleSet } from '../plu/catalog';
import type { ParcelDossier } from '../plu/fetch';
import { buildDossier, toMarkdown } from '../report/dossier';
import type { SiteData } from './site';
import { siteSynthesis } from './synthesis';

const dossier = (over: object = {}) => ({
  parcel: { id: '75111 BL 0012', codeInsee: '75056', commune: 'Paris' }, terrainAreaM2: 184, rules: blankRuleSet(),
  tierA: { documentType: 'PLU', zoneCode: 'UG', citation: { quote: 'UG' }, prescriptions: [], servitudes: [], isRnu: false }, ...over,
}) as unknown as ParcelDossier;
const site = (over: Partial<SiteData> = {}): SiteData => ({ sun: solarProfile(48.86), risks: null, transport: null, topography: null, environment: null, ...over });
const line = (label: string, s: SiteData | null, d = dossier()) => siteSynthesis(d, s).find((p) => p.label === label)!;
const stop = (kind: string, name: string, distanceM: number) => ({ kind, name, distanceM, lon: 0, lat: 0 }) as never;

describe('siteSynthesis', () => {
  it('says what is loading or missing, never a finding in its place', () => {
    expect(line('Relief', null)).toMatchObject({ state: 'loading' });
    expect(line('Climat', site())).toMatchObject({ state: 'loading' });
    for (const label of ['Relief', 'Accès', 'Risques']) expect(line(label, site()).state).toBe('missing');
    for (const label of ['Climat', 'Vent']) expect(line(label, site({ climate: null, wind: null })).state).toBe('missing');
    expect(line('Risques', site()).text).toContain('ne veut pas dire « aucun risque »');
  });
  it('looked and found nothing is a different sentence', () => {
    expect(line('Accès', site({ transport: [] }))).toEqual({ label: 'Accès', text: 'Aucun arrêt trouvé à moins de 500 m.' });
  });
  it('gives the station before the nearer bus stop', () => {
    expect(line('Accès', site({ transport: [stop('bus', 'Sedaine', 60), stop('subway', 'Voltaire', 122)] })).text).toBe('Métro Voltaire à 122 m, et 1 autre arrêt proche.');
  });
  it('slope and winter shadow', () => {
    expect(line('Relief', site({ topography: { elevationM: 40.2, slope: { slopePct: 8, aspectDeg: 90 } } as never })).text).toBe('Altitude 40 m, pente de 8 % environ vers l’est.');
    expect(line('Relief', site({ topography: { elevationM: 40, slope: { slopePct: 1, aspectDeg: 90 } } as never })).text).toContain('presque plat');
    expect(line('Soleil', site()).text).toMatch(/à 18° .* 10 m de haut font environ 31 m/);
  });
  it('heritage: counted, and a failed answer is never "none"', () => {
    const of = (servitudes: string[]) => line('Protections', site(), dossier({ tierA: { ...dossier().tierA, servitudes } }));
    expect(of(['AC1 · Boulangerie · Périmètre des abords', 'AC1 · Église Saint-Ambroise · Périmètre des abords — 3 % de la parcelle', 'AC2 · Ensemble urbain à Paris · Site', 'PT2 · x · y']).text)
      .toMatch(/^2 protections de monuments historiques ou de leurs abords \(AC1\), 1 site inscrit ou classé \(AC2\)\. .*ABF/);
    expect(of(['⚠ non vérifiées : surfaciques (API Carto indisponible)']).state).toBe('missing');
    expect(of([]).text).toMatch(/pas complet/);
  });
  it('a withdrawn rule is announced here, since the rules are now one step further', () => {
    const rules = blankRuleSet().map((r, i) => (i === 1 ? { ...r, review: { value: 2, why: 'x' } } : r));
    expect(line('Règles', site(), dossier({ rules })).text).toContain('1 valeur retirée, à revoir');
  });
});

it('the export puts the site before the rules', () => {
  const md = toMarkdown(buildDossier(dossier(), site(), new Date(0)));
  const at = ['À retenir', 'Ensoleillement', 'Transport', 'Zonage', 'Règlement ('].map((h) => md.indexOf(`## ${h}`));
  expect(at.every((x) => x > 0)).toBe(true);
  expect([...at].sort((a, b) => a - b)).toEqual(at);
});
