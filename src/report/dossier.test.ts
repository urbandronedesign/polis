import { describe, it, expect } from 'vitest';
import { buildDossier, toMarkdown, toPrintHtml } from './dossier';
import type { ParcelDossier } from '../plu/fetch';
import { blankRuleSet } from '../plu/catalog';
import { confirmRule } from '../plu/rules';
import type { PluRule } from '../plu/rules';

function dossier(rules: PluRule[], isRnu = false): ParcelDossier {
  return {
    parcel: {
      id: '75056 AB 0123',
      section: 'AB',
      numero: '0123',
      codeInsee: '75056',
      contenanceM2: 1000,
      geometry: { type: 'Point', coordinates: [2.35, 48.85] },
      commune: 'Paris',
    },
    terrainAreaM2: 1000,
    geometryAreaM2: 1000,
    tierA: {
      documentType: isRnu ? 'RNU' : 'PLU',
      zoneCode: isRnu ? null : 'UA',
      approvalDate: '2019-06-01',
      citation: { quote: 'Zone UA', url: 'https://gpu.example/doc' },
      prescriptions: ['EBC'],
      servitudes: [],
      isRnu,
    },
    rules,
  };
}

function confirmedRule(): PluRule {
  const base = blankRuleSet().find((r) => r.key === 'hauteur_max_m')!;
  return confirmRule({
    ...base,
    value: 12,
    provenance: 'confirmed',
    citation: { quote: 'La hauteur maximale est fixée à 12 mètres.', article: 'UA 10', page: 24 },
  });
}

const NOW = new Date(Date.UTC(2026, 6, 10, 9, 0));

it('several servitudes are a list, which can go on to the next column; one stays a row', () => {
  const d = dossier([]);
  d.tierA.servitudes = ['AC1 · Maison, rue du Lac', 'AC4 · Site'];
  const blocks = buildDossier(d, null, NOW).sections.flatMap((s) => s.blocks);
  expect(blocks).toContainEqual({ kind: 'kv', label: 'Servitudes (SUP)', value: '2' });
  expect(blocks).toContainEqual({ kind: 'list', items: d.tierA.servitudes });
  expect(blocks).toContainEqual({ kind: 'kv', label: 'Prescriptions', value: 'EBC' });
});

describe('buildDossier + renderers', () => {
  it('includes confirmed rules with their citation', () => {
    const model = buildDossier(dossier([confirmedRule()]), null, NOW);
    const md = toMarkdown(model);
    expect(md).toContain('Hauteur maximale');
    expect(md).toContain('12 m');
    expect(md).toContain('La hauteur maximale est fixée à 12 mètres.');
    expect(md).toContain('art. UA 10');
  });

  it('lists undetermined rules honestly (never guessed)', () => {
    const rules = blankRuleSet(); // all undetermined
    const model = buildDossier(dossier(rules), null, NOW);
    const md = toMarkdown(model);
    expect(md).toContain('non déterminé');
    // no fabricated number for an undetermined rule
    expect(md).not.toMatch(/Hauteur maximale:\*\* \d/);
  });

  it('reports RNU communes plainly', () => {
    const model = buildDossier(dossier([], true), null, NOW);
    expect(toMarkdown(model)).toContain('Règlement National d’Urbanisme');
  });

  it('always carries the not-legal-advice disclaimer', () => {
    const model = buildDossier(dossier([confirmedRule()]), null, NOW);
    expect(model.disclaimer.toLowerCase()).toContain('pas un avis juridique');
    expect(toMarkdown(model)).toContain('pas un avis juridique');
    expect(toPrintHtml(model)).toContain('pas un avis juridique');
  });

  it('folds in site sections when present', () => {
    const site = {
      sun: {
        latitude: 48.85, summerSolsticeNoonAltitudeDeg: 64.5, winterSolsticeNoonAltitudeDeg: 17.6,
        equinoxNoonAltitudeDeg: 41.2, summerDayLengthHours: 16.1, winterDayLengthHours: 8.2, months: [],
      },
      risks: { codeInsee: '75056', risks: [{ label: 'Inondation' }] },
      transport: [{ name: 'Gare du Nord', kind: 'rail' as const, distanceM: 120, lon: 2.35, lat: 48.88 }],
      topography: { elevationM: 35, slope: { slopePct: 2.1, aspectDeg: 180 } },
      environment: { climate: { meanTempC: 12.5, annualPrecipMm: 640 }, air: { europeanAqi: 30, pm25: 8, pm10: 15 } },
    };
    const md = toMarkdown(buildDossier(dossier([confirmedRule()]), site, NOW));
    expect(md).toContain('Ensoleillement');
    expect(md).toContain('Inondation');
    expect(md).toContain('Gare du Nord');
    expect(md).toContain('12.5 °C');
  });

  it('renders valid standalone HTML for print', () => {
    const html = toPrintHtml(buildDossier(dossier([confirmedRule()]), null, NOW));
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).toContain('<h1>');
    expect(html).toContain('@page');
  });
});
