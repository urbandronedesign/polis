/** An invented parcel for the tests of this folder. Nothing here is real data. */

import { confirmRule, type PluRule } from '../plu/rules';
import { blankRuleSet } from '../plu/catalog';
import type { ParcelDossier } from '../plu/fetch';
import { solarProfile } from '../data/sun';
import { emptySeasons } from '../data/wind';
import type { SiteData } from '../site/site';
import { buildFacts, type Fact } from './facts';

export const NOW = new Date(Date.UTC(2026, 11, 27, 9, 0));

export function rule(key: string, value: number, quote: string, article: string, page: number): PluRule {
  return confirmRule({ ...blankRuleSet().find((r) => r.key === key)!, value, provenance: 'confirmed', citation: { quote, article, page, url: 'https://gpu.example/reglement.pdf' } });
}
export const HEIGHT = rule('hauteur_max_m', 18, 'La hauteur maximale des constructions est fixée à 18 mètres à l’égout du toit, sauf en secteur UGb où elle est de 12 mètres.', 'UG.3.2.1', 112);

export function dossier(rules: PluRule[] = [HEIGHT]): ParcelDossier {
  const all = blankRuleSet().map((r) => rules.find((x) => x.key === r.key) ?? r);
  return {
    parcel: { id: '75111 CV 0042', section: 'CV', numero: '0042', codeInsee: '75111', contenanceM2: 452, geometry: { type: 'Polygon', coordinates: [[[2.38, 48.856], [2.3803, 48.856], [2.3803, 48.8562], [2.38, 48.8562], [2.38, 48.856]]] }, commune: 'Paris 11e Arrondissement' },
    terrainAreaM2: 452, geometryAreaM2: 452,
    tierA: { documentType: 'PLU', zoneCode: 'UG', approvalDate: '2024-11-20', citation: { quote: 'Zone UG', url: 'https://gpu.example/doc' }, prescriptions: [], servitudes: ['AC1 Église Sainte-Marguerite', 'AC1 Hôtel de Mortagne'], isRnu: false },
    rules: all,
  } as unknown as ParcelDossier;
}

const wind = () => {
  const seasons = emptySeasons();
  // South-west 30 %, west 20 %, north-east 15 %; the rest spread out.
  const share = [2, 3, 15, 3, 2, 2, 2, 2, 4, 4, 30, 4, 20, 3, 2, 2];
  for (const s of seasons) share.forEach((v, k) => { s.hours += v * 10; s.bins[k][1] += v * 10; s.speed += v * 30; s.sectorSpeed[k] += v * 30; });
  return seasons;
};
export function site(over: Partial<SiteData> = {}): SiteData {
  return {
    sun: solarProfile(48.856),
    risks: { codeInsee: '75111', risks: [{ label: 'Inondation' }, { label: 'Mouvement de terrain' }], clayUnavailable: true },
    transport: [
      { name: 'Voltaire', kind: 'subway', distanceM: 213, lon: 2.38, lat: 48.857 }, { name: 'Charonne', kind: 'subway', distanceM: 387, lon: 2.384, lat: 48.855 },
      { name: 'Basfroi', kind: 'bus', distanceM: 96, lon: 2.38, lat: 48.8565 },
    ],
    topography: { elevationM: 41.7, slope: { slopePct: 3.2, aspectDeg: 184 }, steady: true, source: 'LiDAR HD' },
    environment: null,
    wind: { measured: true, source: 'Météo-France, station Paris-Montsouris, mesures horaires', url: 'https://meteo.example', period: '2021-2025', distanceKm: 4.9, complete: 1, seasons: wind() },
    climate: { kind: 'measured', from: 2016, to: 2025, main: { id: '75114001', name: 'Paris-Montsouris', km: 4.9, alt: 75, dAlt: 33, url: 'https://meteo.example/paris' }, complete: 1, series: { tm: [5, 6, 9, 12, 16, 20, 22, 21, 17, 13, 8, 6] }, other: {}, deps: ['75'], normals: { period: '1991-2020', series: {} }, normalsMissing: [] } as unknown as SiteData['climate'],
    ...over,
  };
}
export const NOTES = {
  notes: [
    { id: 'a', text: 'Mur mitoyen aveugle de 9 m environ, en brique', place: 'Côté est', date: '2026-12-12' },
    { id: 'b', text: 'La rue est bruyante le matin, beaucoup de livraisons', date: '2026-12-12' },
    { id: 'c', text: 'Un voisin dit que la hauteur maximale autorisée est de 25 m' },
  ],
  points: [{ id: 'p', kind: 'atout' as const, text: 'Cour calme et plantée au fond de la parcelle' }],
};
export const facts = (over: Partial<SiteData> = {}, rules?: PluRule[], notes: typeof NOTES | null = NOTES): Fact[] => buildFacts({ dossier: dossier(rules), site: site(over), student: notes, now: NOW });
export const nOf = (list: Fact[], id: string): number => { const f = list.find((x) => x.id === id); if (!f) throw new Error(`no fact ${id}: ${list.map((x) => x.id).join(' ')}`); return f.n; };
