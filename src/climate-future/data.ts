/**
 * What the climate of the commune may be, following the official French trajectory (TRACC): +2 °C in 2030, +2.7 °C in
 * 2050, +4 °C in 2100, in mainland France, compared with 1850-1900.
 *
 * Source: Météo-France, Climadiag Commune, published as open data by the ministry (Ecolab) on data.gouv.fr, one file per
 * indicator. The free tabular service of data.gouv.fr answers for one commune: no account, no key, a few hundred bytes.
 * Only the number of the commune is sent.
 *
 * Read on the official pages on 27 December 2026: Licence Ouverte; past value = 1976-2005; "valeur" = median of the
 * projections; "scenario_bas" and "scenario_haut" = low and high values given by Météo-France, whose exact place in the
 * set of models is not said. The publisher marks these files as being under review.
 */

import { cached } from '../data/cache';

export const HORIZONS = [2030, 2050, 2100] as const;
export type Horizon = (typeof HORIZONS)[number];
/** Warming in mainland France since 1850-1900, by definition of the TRACC. */
export const WARMING: Record<Horizon, string> = { 2030: '+2 °C', 2050: '+2,7 °C', 2100: '+4 °C' };
export const PAST = '1976-2005';
export const SEASONS = ['hiver', 'printemps', 'été', 'automne'] as const;
export type Season = (typeof SEASONS)[number];

export interface Range { low: number; mid: number; high: number }
export interface Row { season: Season | null; past: number; next: Record<Horizon, Range> }
export type IndicatorId = 'jours' | 'nuits' | 'pluie' | 'sec';
export interface Indicator {
  id: IndicatorId;
  title: string;
  /** What is counted, exactly. */
  means: string;
  unit: [one: string, many: string];
  resource: string;
  page: string;
  seasonal: boolean;
}
const PAGE = 'https://www.data.gouv.fr/datasets/';
export const INDICATORS: Indicator[] = [
  { id: 'jours', title: 'Jours très chauds', means: 'Jours par an où il fait 35 °C ou plus', unit: ['jour', 'jours'], seasonal: false, resource: 'cb689d5a-2cb5-4bf7-9585-825f77534da8', page: `${PAGE}nombre-annuel-de-jours-tres-chauds` },
  { id: 'nuits', title: 'Nuits chaudes', means: 'Nuits par an où il fait toujours plus de 20 °C (« nuits tropicales »)', unit: ['nuit', 'nuits'], seasonal: false, resource: '9daed482-9da2-437d-be6a-13d79d1c1ebd', page: `${PAGE}nombre-annuel-de-nuits-chaudes` },
  { id: 'pluie', title: 'Jours de forte pluie', means: 'Jours par saison où il tombe plus de 20 mm d’eau', unit: ['jour', 'jours'], seasonal: true, resource: 'fb4d5a08-17ad-468e-9a04-801f060a2b02', page: `${PAGE}nombre-de-jours-avec-fortes-precipitations` },
  { id: 'sec', title: 'Jours de suite sans pluie', means: 'La plus longue période sans pluie de chaque saison', unit: ['jour', 'jours'], seasonal: true, resource: '45626aa0-21e1-4e0f-b49d-d5107e9dbf9e', page: `${PAGE}nombre-maximal-de-jours-consecutifs-sans-precipitations` },
];

export type Answer = { is: 'ready'; commune: string; rows: Row[] } | { is: 'failed' } | { is: 'uncovered' };
export type FutureClimate = Record<IndicatorId, Answer>;

/** The three cities with arrondissements are one commune in these files. */
export function communeOf(insee: string): string {
  if (/^751(0[1-9]|1\d|20)$/.test(insee)) return '75056';
  if (/^132(0[1-9]|1[0-6])$/.test(insee)) return '13055';
  if (/^6938[1-9]$/.test(insee)) return '69123';
  return insee;
}
/** The thresholds above are those of mainland France; overseas ones differ and are not all published. */
export const covered = (insee: string): boolean => /^(\d{2}|2[AB])\d{3}$/.test(insee) && !/^9[78]/.test(insee);

/** A count of days: null for anything else, an empty cell included. */
const days = (v: unknown): number | null => {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 366 ? n : null;
};

/** Checks every figure: an answer with a hole, or with bounds in the wrong order, is refused whole. */
export function readAnswer(json: unknown, commune: string, ind: Pick<Indicator, 'seasonal'>): Extract<Answer, { is: 'ready' | 'uncovered' }> {
  const list = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(list)) throw new Error('réponse inattendue');
  if (!list.length) return { is: 'uncovered' };
  const cells = new Map<string, Record<string, unknown>>();
  let name = '';
  for (const r of list as Record<string, unknown>[]) {
    if (!r || String(r.geocode_commune) !== commune) throw new Error('réponse d’une autre commune');
    name = typeof r.libelle_commune === 'string' ? r.libelle_commune.slice(0, 80) : name;
    const key = `${String(r.date_mesure).slice(0, 4)} ${ind.seasonal ? String(r.saison) : ''}`;
    if (cells.has(key)) throw new Error('deux valeurs pour la même date');
    cells.set(key, r);
  }
  const rows = (ind.seasonal ? SEASONS : [null]).map((season): Row => {
    const at = (year: number) => cells.get(`${year} ${season ?? ''}`);
    const past = days(at(2005)?.valeur);
    if (past === null) throw new Error('valeur passée absente');
    const next = Object.fromEntries(HORIZONS.map((h) => {
      const [low, mid, high] = [days(at(h)?.scenario_bas), days(at(h)?.valeur), days(at(h)?.scenario_haut)];
      if (low === null || mid === null || high === null || low > mid || mid > high) throw new Error(`valeurs de ${h} absentes ou incohérentes`);
      return [h, { low, mid, high }];
    })) as Record<Horizon, Range>;
    return { season, past, next };
  });
  return { is: 'ready', commune: name, rows };
}

const MONTH = 30 * 24 * 60 * 60 * 1000;
async function ask(ind: Indicator, commune: string): Promise<Answer> {
  try {
    // A failure is not kept: the next opening tries again.
    return await cached(`tracc1:${ind.id}:${commune}`, MONTH, async () => {
      const res = await fetch(`https://tabular-api.data.gouv.fr/api/resources/${ind.resource}/data/?geocode_commune__exact=${commune}&page_size=50`, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`data.gouv.fr répond HTTP ${res.status}`);
      return readAnswer(await res.json(), commune, ind);
    });
  } catch (e) {
    console.warn('Climat demain', ind.id, e);
    return { is: 'failed' };
  }
}
/** Never rejects: each indicator says for itself whether it came. */
export async function futureClimateAt(insee: string): Promise<FutureClimate> {
  const commune = communeOf(insee);
  const all = await Promise.all(INDICATORS.map(async (i) => [i.id, covered(insee) ? await ask(i, commune) : { is: 'uncovered' }] as const));
  return Object.fromEntries(all) as FutureClimate;
}

// --- in words -------------------------------------------------------------------

const count = (v: number, [one, many]: [string, string]) => `${v.toLocaleString('fr-FR')} ${v >= 2 ? many : one}`;
export const rangeText = ({ low, high }: Range, unit: [string, string]): string => (low === high ? count(low, unit) : `${low.toLocaleString('fr-FR')} à ${count(high, unit)}`);
/** Compares the past value with the whole range, never with the middle alone. */
export function change(row: Row, h: Horizon): 'more' | 'less' | 'unclear' {
  const { low, high } = row.next[h];
  return low > row.past ? 'more' : high < row.past ? 'less' : 'unclear';
}
export const CHANGE_TEXT = { more: 'Tous les niveaux de la fourchette dépassent le passé.', less: 'Tous les niveaux de la fourchette sont sous le passé.', unclear: 'La valeur passée est dans la fourchette : pas de changement net.' } as const;

export const RAIN: IndicatorId = 'pluie';
/** The source gives whole days. */
export const ROUNDING = 'Les valeurs sont des jours entiers : un écart de 1 ou 2 jours est à peu près de la taille de l’arrondi.';

export const LIMITS = [
  'Ce ne sont pas des prévisions pour une année précise, ni pour la parcelle : une valeur par commune, tirée de modèles du climat dont les mailles font 8 km de côté.',
  'Ces modèles ne voient ni les rues, ni les cours, ni la chaleur gardée par la ville la nuit (îlot de chaleur urbain).',
  'Ne les comparez pas aux mesures d’une station, comme Paris-Montsouris : comparez seulement le passé et le futur des mêmes modèles.',
  'La fourchette montre l’écart entre les modèles. La source ne dit pas comment ses deux bornes sont choisies.',
];
export const METHOD = 'Trajectoire officielle TRACC : on suppose +2 °C en France vers 2030, +2,7 °C vers 2050 et +4 °C vers 2100, par rapport à 1850-1900. Météo-France la décrit avec 17 simulations du climat (ensemble Explore2, scénario d’émissions fortes RCP8.5).';
export const SOURCE = 'Météo-France, Climadiag Commune, publié par Ecolab (ministère de la Transition écologique) sur data.gouv.fr, Licence Ouverte. Indicateurs « en cours de revue » d’après leur page.';
export const METHOD_PAGE = 'https://drias-climat.fr/document/Rapport-TRACC-Partie1-V8-web-72DPI.pdf';

/** One sentence per indicator, for the synthesis and the document: always the range, the past, and "whole commune". Only what came. */
export interface FutureLine { id: string; title: string; text: string; kind: 'modele'; source: string; date: string }
export function futureLines(all: FutureClimate, h: Horizon = 2050): FutureLine[] {
  return INDICATORS.flatMap((ind) => {
    const got = all[ind.id];
    if (got.is !== 'ready') return [];
    // Of the seasonal ones, summer: the four together are in the panel.
    const row = got.rows.find((r) => r.season === 'été') ?? got.rows[0];
    return [{
      id: `climat-demain-${ind.id}`, title: `${ind.title}${row.season ? ', en été' : ''}, vers ${h}`, kind: 'modele' as const,
      text: `${ind.means.replace(' de chaque saison', '').replace(' par saison', '')} : ${rangeText(row.next[h], ind.unit)} vers ${h}, contre ${row.past.toLocaleString('fr-FR')} en ${PAST}, pour toute la commune${row.season ? ', en été' : ''}. ${CHANGE_TEXT[change(row, h)]}${ind.id === RAIN ? ` ${ROUNDING}` : ''}`,
      source: 'Météo-France, Climadiag Commune (TRACC), data.gouv.fr, indicateur en cours de revue', date: `modèles, vers ${h}`,
    }];
  });
}
