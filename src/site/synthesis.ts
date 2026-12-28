/**
 * "À retenir": the site in a few lines, read before any brief or drawing. Each line only repeats
 * data shown in full elsewhere in the analysis; what is missing or still loading says so.
 */

import { mainSectors, roseOf } from '../data/wind';
import type { StopKind } from '../data/transport';
import type { ParcelDossier } from '../plu/fetch';
import { WAITS_WHY } from '../plu/reread';
import { rulesOf } from '../plu/typed';
import { climateSentences } from '../ui/climate';
import type { SiteData } from './site';

export interface Point {
  label: string;
  text: string;
  /** Not retrieved, or not there yet: never shown like a finding. */
  state?: 'missing' | 'loading';
}

const fr = (v: number, digits = 1) => v.toLocaleString('fr-FR', { maximumFractionDigits: digits });
const FACING = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
const STATION: Partial<Record<StopKind, string>> = { subway: 'Métro', rail: 'Gare', tram: 'Tram' };
const LOADING = { text: 'Chargement…', state: 'loading' } as const;
const missing = (text: string) => ({ text, state: 'missing' }) as const;

function relief(site: SiteData): Omit<Point, 'label'> {
  if (!site.topography) return missing('Non récupéré : le service IGN ne répond pas.');
  const { elevationM, slope, steady } = site.topography;
  const lie = slope.slopePct < 2 ? 'terrain presque plat' : steady === false ? `pente de ${fr(slope.slopePct, 0)} % environ, sans direction nette` : `pente de ${fr(slope.slopePct, 0)} % environ vers le ${FACING[Math.round(slope.aspectDeg / 45) % 8]}`;
  return { text: `Altitude ${fr(elevationM, 0)} m, ${lie}.`.replace('le est', 'l’est').replace('le ouest', 'l’ouest') };
}

function sun({ sun: s }: SiteData): Omit<Point, 'label'> {
  const low = Math.min(s.winterSolsticeNoonAltitudeDeg, s.summerSolsticeNoonAltitudeDeg);
  const shadow = 10 / Math.tan((low * Math.PI) / 180);
  return { text: `Au plus bas de l’année, le soleil de midi est à ${fr(low, 0)}° : sur sol plat, 10 m de haut font environ ${fr(shadow, 0)} m d’ombre.` };
}

function climate(site: SiteData): Omit<Point, 'label'> {
  const c = site.climate;
  if (c === undefined) return LOADING;
  if (c === null) return missing('Mesures non récupérées.');
  if (c.kind === 'none') return missing('Pas de station de mesure assez proche.');
  // The first figure of each season is its mean temperature.
  const mean = (name: string) => /^\S+ \([^)]*\) : (-?[\d,]+)\s*°C en moyenne/.exec(climateSentences(c).find((l) => l.startsWith(name)) ?? '')?.[1];
  const [summer, winter] = [mean('Été'), mean('Hiver')];
  if (!summer || !winter) return { text: `Mesuré à ${c.main.name}, à ${fr(c.main.km)} km : voir le détail.` };
  return { text: `En moyenne, ${summer} °C l’été et ${winter} °C l’hiver (station ${c.main.name}, à ${fr(c.main.km)} km).` };
}

function wind(site: SiteData): Omit<Point, 'label'> {
  if (site.wind === undefined) return LOADING;
  if (!site.wind) return missing('Non récupéré.');
  const main = mainSectors(roseOf(site.wind, null)).map((x) => `${x.name} (${fr(x.share, 0)} %)`);
  return { text: `Vient surtout de : ${main.join(', ')}.` };
}

function access(site: SiteData): Omit<Point, 'label'> {
  const stops = site.transport;
  if (!stops) return missing('Arrêts non récupérés : OpenStreetMap ne répond pas.');
  if (!stops.length) return { text: 'Aucun arrêt trouvé à moins de 500 m.' };
  const rail = stops.find((x) => STATION[x.kind]);
  const first = rail ?? stops[0];
  const others = stops.length - 1;
  return { text: `${STATION[first.kind] ?? 'Arrêt'} ${first.name} à ${first.distanceM} m${others ? `, et ${others} autre${others > 1 ? 's' : ''} arrêt${others > 1 ? 's' : ''} proche${others > 1 ? 's' : ''}` : ''}.` };
}

function risks(site: SiteData): Omit<Point, 'label'> {
  const r = site.risks;
  if (!r) return missing('Non récupérés : cela ne veut pas dire « aucun risque ».');
  const names = r.risks.slice(0, 3).map((x) => x.label).join(', ');
  const more = r.risks.length > 3 ? ` et ${r.risks.length - 3} autres` : '';
  const clay = r.clayHazard ? ` Argiles : ${r.clayHazard}.` : r.clayUnavailable ? ' Argiles : non récupéré.' : '';
  return { text: (r.risks.length ? `Recensés dans la commune : ${names}${more}.` : 'Aucun recensé à l’échelle de la commune.') + clay };
}

function rules(d: ParcelDossier): Omit<Point, 'label'> {
  if (d.tierA.isRnu) return { text: 'Pas de document local : le Règlement National d’Urbanisme s’applique.' };
  if (d.tierA.documentType === 'CC') return { text: 'Carte communale : pas de règlement écrit.' };
  const all = rulesOf(d);
  const waits = all.filter((r) => r.review?.why === WAITS_WHY).length;
  const review = all.filter((r) => r.review).length - waits;
  const kept = all.filter((r) => r.tier === 'B' && r.confirmed).length;
  const typed = all.filter((r) => r.typed).length;
  return {
    text: `${d.tierA.zoneCode ? `Zone ${d.tierA.zoneCode}` : 'Zone non déterminée'}, ${kept ? `${kept} règle${kept > 1 ? 's' : ''} retenue${kept > 1 ? 's' : ''}` : 'aucune règle retenue pour l’instant'}${typed ? `, dont ${typed} saisie${typed > 1 ? 's' : ''} par une personne` : ''}.` +
      (review ? ` ${review} valeur${review > 1 ? 's' : ''} retirée${review > 1 ? 's' : ''}, à revoir.` : '') +
      (waits ? ` ${waits} règle${waits > 1 ? 's' : ''} à vérifier : ouvrez les règles, puis « Récupérer via le GPU ».` : ''),
  };
}

/** Heritage: the first thing to know on a French parcel, since the ABF then has a say. Counted from the published servitudes, never from the map. */
const FAILED = /non vérifiées/;
const HERITAGE: [RegExp, string, string][] = [
  [/^AC1\b/, 'protection de monument historique ou de ses abords (AC1)', 'protections de monuments historiques ou de leurs abords (AC1)'],
  [/^AC2\b/, 'site inscrit ou classé (AC2)', 'sites inscrits ou classés (AC2)'],
  [/^AC4\b/, 'site patrimonial remarquable (AC4)', 'sites patrimoniaux remarquables (AC4)'],
];
function protections({ tierA }: ParcelDossier): Omit<Point, 'label'> {
  const found = HERITAGE.flatMap(([code, one, many]) => {
    const n = tierA.servitudes.filter((s) => code.test(s)).length;
    return n ? [`${n} ${n > 1 ? many : one}`] : [];
  });
  if (found.length) return { text: `${found.join(', ')}. Avis ou accord de l’architecte des Bâtiments de France (ABF) à vérifier : voir « Servitudes ».` };
  if (tierA.servitudes.some((s) => FAILED.test(s))) return missing('Servitudes non récupérées : cela ne veut pas dire « aucune protection ».');
  return { text: 'Aucune publiée au Géoportail de l’urbanisme pour cette parcelle. Il n’est pas complet partout : à vérifier en mairie.' };
}

export function siteSynthesis(d: ParcelDossier, site: SiteData | null): Point[] {
  const of = (label: string, read: (s: SiteData) => Omit<Point, 'label'>): Point => ({ label, ...(site ? read(site) : LOADING) });
  return [
    { label: 'Terrain', text: `${d.terrainAreaM2.toLocaleString('fr-FR')} m² au cadastre.` },
    of('Relief', relief), of('Soleil', sun), of('Climat', climate), of('Vent', wind), of('Accès', access), of('Risques', risks),
    { label: 'Protections', ...protections(d) },
    { label: 'Règles', ...rules(d) },
  ];
}
