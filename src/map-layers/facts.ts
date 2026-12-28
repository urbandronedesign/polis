/** Findings with no shape of their own, said beside the map with the ground they apply to. Pure. */

import { seasonOf, type Climate } from '../data/climate';
import { REACH } from '../data/topography';
import { mainSectors, roseOf } from '../data/wind';
import type { ParcelDossier } from '../plu/fetch';
import type { PluRule } from '../plu/rules';
import { rulesOf } from '../plu/typed';
import { givesFigures } from '../plu/unchecked';
import type { SiteData } from '../site/site';

export type Scope = 'Parcelle' | 'Secteur' | 'Commune';
export interface Fact {
  id: string;
  label: string;
  value: string;
  scope: Scope;
  /** `none`: looked, nothing there. `missing`: no answer. `uncovered`: no data for this place. */
  state: 'known' | 'loading' | 'missing' | 'none' | 'uncovered';
  /** What it is, where it comes from and when. */
  detail: string;
  /** Where the right panel says it in full: the step, and what to look for there. */
  step: 'site' | 'rules';
  row: string;
}

const fr = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
const FACING = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'];

const CLAY_PARIS = {
  value: 'non couvert', state: 'uncovered' as const,
  detail: 'La carte nationale des argiles s’arrête aux limites de Paris. Cela ne veut pas dire « aucun risque » : voyez « Carrières et mouvements de terrain », et demandez une étude de sol.',
};
/** "Parcelle : Exposition moyenne au retrait-gonflement des argiles." → "exposition moyenne". */
export const clayWord = (said: string): string => (/aucune zone/i.test(said) ? 'aucune zone' : said.replace(/^[^:]*:\s*/, '').replace(/\s+au retrait-gonflement.*$/i, '').replace(/^exposition\s+/i, '').toLowerCase());

export type RuleState = 'retenue' | 'a-confirmer' | 'lue' | 'a-revoir' | 'non-determinee';
/** Only a rule the user confirmed may look like one. */
export function ruleState(r: PluRule): RuleState {
  if (r.review) return 'a-revoir';
  if (r.confirmed && r.value !== null && r.provenance === 'confirmed') return 'retenue';
  if (r.provenance === 'confirmed' && r.value !== null) return 'a-confirmer';
  return r.readings?.length ? 'lue' : 'non-determinee';
}

/** `lost`: the site data will not come. `clay`: what the clay map says of the parcel, when the point service does not answer. */
export function factsOf(d: ParcelDossier, site: SiteData | null, lost = false, clay?: string): Fact[] {
  const fact = (id: string, label: string, scope: Scope, row: string, got: { value: string; detail: string; state?: Fact['state'] }): Fact =>
    ({ id, label, scope, state: 'known', step: id === 'regles' ? 'rules' : 'site', row, ...got });
  const loading = { value: 'chargement…', detail: 'En cours de récupération.', state: 'loading' as const };
  const missing = (detail: string) => ({ value: 'non récupéré', detail, state: 'missing' as const });
  const of = (read: (s: SiteData) => { value: string; detail: string; state?: Fact['state'] }) => (site ? read(site) : lost ? missing('Données du site non récupérées.') : loading);

  const b = rulesOf(d).filter((r) => r.tier === 'B');
  const typed = b.filter((r) => r.typed).length;
  const kept = b.filter((r) => ruleState(r) === 'retenue').length;
  const wait = b.filter((r) => ['a-confirmer', 'a-revoir', 'lue'].includes(ruleState(r))).length;
  const { tierA } = d;

  const all = [
    fact('regles', 'Règles retenues', 'Parcelle', '[data-gate]', tierA.isRnu ? { value: 'RNU', detail: 'Pas de document local : le Règlement National d’Urbanisme s’applique.' }
      : tierA.documentType === 'CC' ? { value: 'carte communale', detail: 'Carte communale : pas de règlement écrit.' }
        : { value: `${kept} sur ${b.length}`, detail: `${kept} règle${kept > 1 ? 's' : ''} confirmée${kept > 1 ? 's' : ''} sur cet ordinateur${typed ? `, dont ${typed} saisie${typed > 1 ? 's' : ''} par une personne` : ''}, ${wait} ${givesFigures(d) ? `lue${wait > 1 ? 's' : ''} mais à confirmer` : 'à lire dans le règlement'}, ${b.length - kept - wait} non déterminée${b.length - kept - wait > 1 ? 's' : ''}.`, state: kept ? 'known' : 'none' }),
    fact('relief', 'Relief', 'Parcelle', '[data-map="fait#relief"]', of((s) => {
      if (!s.topography) return missing('Le service altimétrique de l’IGN ne répond pas.');
      const { elevationM, slope, steady, source } = s.topography;
      const way = steady === false ? '' : ` ${FACING[Math.round(slope.aspectDeg / 45) % 8]}`;
      return {
        value: `${fr(elevationM)} m · ${slope.slopePct < 2 ? 'plat' : `≈ ${fr(slope.slopePct)} %${way}`}`,
        detail: `Altitude ${fr(elevationM, 1)} m. Pente moyenne du sol sur ${2 * REACH} m autour du centre de la parcelle : environ ${fr(slope.slopePct)} %${steady === false ? ', sans direction nette' : ''}. Elle change selon la distance de mesure : voyez les courbes de niveau. IGN${source ? `, ${source}` : ''}.`,
      };
    })),
    fact('soleil', 'Soleil de midi', 'Parcelle', '[data-map="soleil#soleil"]', of(({ sun }) => ({
      value: `${fr(sun.winterSolsticeNoonAltitudeDeg)}° à ${fr(sun.summerSolsticeNoonAltitudeDeg)}°`,
      detail: `Hauteur du soleil à midi solaire : ${fr(sun.winterSolsticeNoonAltitudeDeg, 1)}° le 21 décembre, ${fr(sun.summerSolsticeNoonAltitudeDeg, 1)}° le 21 juin. Calculé pour cette latitude, sans les masques.`,
    }))),
    fact('argiles', 'Argiles', 'Parcelle', '[data-map="sol-argiles#"]', d.parcel.codeInsee.startsWith('75') ? CLAY_PARIS : clay && (!site?.risks || site.risks.clayUnavailable) ? { value: clayWord(clay), detail: `${clay} Lu sur la carte de Géorisques, à la parcelle.`, state: /^(aucune|non)/.test(clayWord(clay)) ? 'none' : 'known' } : of(({ risks }) => {
      if (!risks || risks.clayUnavailable) return missing('Géorisques ne répond pas. Cela ne veut pas dire « aucun risque ».');
      return risks.clayHazard ? { value: risks.clayHazard.replace(/^exposition\s+/i, '').toLowerCase(), detail: `Retrait-gonflement des argiles, au centre de la parcelle : ${risks.clayHazard}. Géorisques.` }
        : { value: 'rien de publié', detail: 'Géorisques ne donne aucune exposition à ce point. Cela ne veut pas dire « aucun risque ».', state: 'none' };
    })),
    fact('vent', 'Vent dominant', 'Secteur', '[data-part="climat"]', of(({ wind }) => {
      if (wind === undefined) return loading;
      if (!wind) return missing('Ni la station ni le modèle n’ont répondu.');
      const [m] = mainSectors(roseOf(wind, null));
      return { value: `${m.name} · ${fr(m.share)} %`, detail: `Le vent vient du ${m.name} pendant ${fr(m.share)} % du temps. ${wind.source}${wind.distanceKm === undefined ? '' : `, à ${fr(wind.distanceKm, 1)} km`}, ${wind.period}.` };
    })),
    fact('climat', 'Hiver · été', 'Secteur', '[data-part="climat"]', of(({ climate }) => {
      if (climate === undefined) return loading;
      if (climate === null) return missing('Météo-France ne répond pas.');
      if (climate.kind === 'none') return { value: 'pas de station', detail: 'Aucune station de mesure assez proche et assez complète.', state: 'uncovered' };
      const t = (season: number) => seasonOf('tm', (climate as Climate).series.tm, season);
      const [winter, summer] = [t(0), t(2)];
      return winter === null || summer === null ? missing('Températures incomplètes à cette station.')
        : { value: `${fr(winter, 1)} · ${fr(summer, 1)} °C`, detail: `Températures moyennes, ${climate.from}-${climate.to}, mesurées à ${climate.main.name}, à ${fr(climate.main.km, 1)} km. Météo-France.` };
    })),
    fact('air', 'Air ce jour', 'Secteur', '[data-map="fait#air"]', of(({ environment: e }) => (!e || e.air.europeanAqi === null ? missing('Open-Meteo ne répond pas.')
      : { value: `indice ${fr(e.air.europeanAqi)}`, detail: `Indice européen de qualité de l’air (plus il est bas, mieux c’est)${e.air.pm25 === null ? '' : `, PM2.5 : ${fr(e.air.pm25, 1)} µg/m³`}. Modèle à maille de plusieurs kilomètres, valeur des trois derniers jours au plus. Open-Meteo.` }))),
    fact('risques', 'Risques recensés', 'Commune', '[data-part="risques"]', of(({ risks }) => (!risks ? missing('Géorisques ne répond pas. Cela ne veut pas dire « aucun risque ».')
      : risks.risks.length ? { value: fr(risks.risks.length), detail: `Pour toute la commune, pas pour la parcelle : ${risks.risks.map((r) => r.label).join(', ')}. Géorisques (GASPAR).` }
        : { value: 'aucun', detail: 'Géorisques ne recense aucun risque pour la commune entière.', state: 'none' as const }))),
  ];
  // What did not answer comes first: the strip must not hide it in « +N ».
  return all.sort((a, b) => Number(b.state === 'missing') - Number(a.state === 'missing'));
}
