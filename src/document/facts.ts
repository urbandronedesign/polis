/**
 * What Polis holds about the site, as a numbered list of short facts: value, unit, source, date and kind. The model that
 * drafts the conclusion may only write from this list, and `check.ts` compares each of its sentences with it.
 *
 * This file is also the door for the other parts of Polis: the survey and the one-page synthesis (`offerStudentWork`),
 * the layers and analyses on show (`offerShown`). They hand over plain data; nothing here reads their folders.
 *
 * Never in a fact: the names, the course or the logo of the cover. They are not sent to any model.
 */

import { seasonOf } from '../data/climate';
import type { StopKind } from '../data/transport';
import { mainSectors, roseOf } from '../data/wind';
import type { ParcelDossier } from '../plu/fetch';
import { AT_TABLE, onlyWhere, type PluRule } from '../plu/rules';
import { rulesOf, typedMark } from '../plu/typed';
import type { SiteData } from '../site/site';
import { siteSynthesis } from '../site/synthesis';
import type { FactKind } from './sections';

// --- what other parts of Polis hand over ------------------------------------------

/** One observation of the student, on site or on the table. */
export interface StudentNote {
  /** Stays the same when the note is edited. */
  id: string;
  /** In the student's own words. Never a name of a person. */
  text: string;
  /** « Façade nord », « angle de la rue »… */
  place?: string;
  /** Day of the observation, YYYY-MM-DD. */
  date?: string;
  /** Said by the student: measured with an instrument, or only seen. */
  measured?: boolean;
}
/** One line of the student's one-page synthesis. */
export interface StudentPoint {
  id: string;
  kind: 'atout' | 'contrainte' | 'question' | 'piste';
  text: string;
}
/** The one-page synthesis as drawn, to be put in the document as it is: an SVG in millimetres. */
export interface StudentSheet { title: string; svg: string; format: 'A4' | 'A3' }
export interface StudentWork { notes: StudentNote[]; points: StudentPoint[]; sheet?: StudentSheet | null }

/** A layer of the map, or an analysis of the model, that is on show. Text only: what the legend or the result says. */
export interface Shown {
  id: string;
  title: string;
  /** What it says of this parcel, in a sentence, with its figures. Without one there is nothing to cite. */
  text: string;
  kind: 'officiel' | 'mesure' | 'modele' | 'calcul' | 'contribue';
  source: string;
  /** Year of the data, or day of the calculation. */
  date?: string;
}

type Give<T> = (parcelId: string) => T | Promise<T>;
const student: Give<StudentWork | null>[] = [];
const shown: Give<Shown[]>[] = [];
const offer = <T>(list: Give<T>[], give: Give<T>) => {
  list.push(give);
  return () => void list.splice(list.indexOf(give), 1);
};
/** Called once by the survey and by the synthesis sheet. Returns how to stop. */
export const offerStudentWork = (give: Give<StudentWork | null>) => offer(student, give);
/** Called once by the map's layers and by each analysis: what is on show at this moment. */
export const offerShown = (give: Give<Shown[]>) => offer(shown, give);

/** One part that fails must not take the others with it; it is said, not hidden. */
async function collect<T>(list: Give<T>[], id: string): Promise<{ got: T[]; failed: number }> {
  const all = await Promise.allSettled(list.map(async (give) => give(id)));
  return { got: all.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : [])), failed: all.filter((r) => r.status === 'rejected').length };
}
export async function studentWork(parcelId: string): Promise<StudentWork & { failed: number }> {
  const { got, failed } = await collect(student, parcelId);
  const all = got.filter((x): x is StudentWork => !!x);
  return { notes: all.flatMap((x) => x.notes), points: all.flatMap((x) => x.points), sheet: all.find((x) => x.sheet)?.sheet ?? null, failed };
}
export async function shownNow(parcelId: string): Promise<{ items: Shown[]; failed: number }> {
  const { got, failed } = await collect(shown, parcelId);
  return { items: got.flat(), failed };
}

// --- the facts --------------------------------------------------------------------

export { KINDS, type FactKind } from './sections';

export interface FactRule { key: string; label: string; value: string; article: string; page?: number; quote: string; url?: string; mark?: string }
export interface Fact {
  /** The number the model cites: [3]. */
  n: number;
  id: string;
  kind: FactKind;
  label: string;
  /** One sentence with its figures and units. */
  text: string;
  source: string;
  date?: string;
  url?: string;
  /** Whole commune, not the parcel: a sentence must keep that. */
  commune?: true;
  /** Words (folded, as a pattern) one of which a sentence must have to use this fact. */
  about: string;
  /** Its proper name, when several facts are of one sort (folded). */
  named?: string;
  /** Words that would say the opposite (folded, as a pattern). */
  never?: string;
  /** A rule the student retained, with its proof. */
  rule?: FactRule;
}

export const fold = (s: string): string => s.normalize('NFKD').replace(/[\u0300-\u036f\u00ad\u200b-\u200f\u2060\ufeff]/g, '').toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').replace(/[^a-z0-9]+/g, ' ').trim();
const fr = (v: number, digits = 1) => v.toLocaleString('fr-FR', { maximumFractionDigits: digits }).replace(/[\u00a0\u202f]/g, ' ');
const frDay = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10).split('-').reverse().join('/') : iso);

const WAY = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
const SECTOR: Record<string, string> = {
  N: 'nord', NNE: 'nord-nord-est', NE: 'nord-est', ENE: 'est-nord-est', E: 'est', ESE: 'est-sud-est', SE: 'sud-est', SSE: 'sud-sud-est',
  S: 'sud', SSO: 'sud-sud-ouest', SO: 'sud-ouest', OSO: 'ouest-sud-ouest', O: 'ouest', ONO: 'ouest-nord-ouest', NO: 'nord-ouest', NNO: 'nord-nord-ouest',
};
const STOP: Record<StopKind, [string, string]> = {
  subway: ['Station de métro', 'metro|station'], rail: ['Gare', 'gare|train|rer'], tram: ['Arrêt de tram', 'tram'], bus: ['Arrêt de bus', 'bus|arret'], stop: ['Arrêt', 'arret'],
};

const EMPTY = new Set(`avec sans sous pour dans entre vers chez cette cela celui celle leur leurs elle elles nous vous mais donc aussi plus moins tres bien etre sont etait avoir fait faire comme dont tout tous toute toutes site parcelle terrain quand depuis pendant apres avant`.split(' '));
/** The words of a free text that carry its subject, cut to their stem. */
export const stems = (text: string): string[] => [...new Set(fold(text).split(' ').filter((w) => w.length > 3 && !/^\d/.test(w) && !EMPTY.has(w)).map((w) => (w.length > 6 ? w.slice(0, 6) : w.replace(/[sx]$/, ''))))];

export interface FactInput {
  dossier: ParcelDossier;
  site: SiteData | null;
  shown?: Shown[];
  /** Null: the person does not want them sent. */
  student?: Pick<StudentWork, 'notes' | 'points'> | null;
  now?: Date;
}

/** Only a rule confirmed here, whose quote and article are there, is ever one. */
export function keptRules(d: ParcelDossier): { rule: PluRule; fact: FactRule }[] {
  return rulesOf(d).flatMap((r) => {
    const c = r.citation;
    if (r.tier !== 'B' || !r.confirmed || r.provenance !== 'confirmed' || r.review || r.value === null || !c?.quote.trim() || !c.article) return [];
    const value = Array.isArray(r.value) ? r.value.join(', ') : r.unit === '%' ? `${fr(Number(r.value) * 100)} %` : `${typeof r.value === 'number' ? fr(r.value, 2) : r.value}${r.unit ? ` ${r.unit}` : ''}`;
    const mark = [typedMark(r), r.atTable && AT_TABLE, r.special && 'secteur ou cas particulier, déclaré applicable par l’utilisateur'].filter(Boolean).join(' ; ');
    return [{ rule: r, fact: { key: r.key, label: r.label, value: `${value}${onlyWhere(r)}`, article: c.article, page: c.page, quote: c.quote.replace(/\s+/g, ' ').trim(), url: c.url, ...(mark ? { mark } : {}) } }];
  });
}

export function buildFacts({ dossier: d, site, shown: extra = [], student: mine, now = new Date() }: FactInput): Fact[] {
  const out: Omit<Fact, 'n'>[] = [];
  const add = (f: Omit<Fact, 'n'>) => void out.push(f);
  const today = now.toLocaleDateString('fr-FR');
  const points = new Map(siteSynthesis(d, site).map((p) => [p.label, p]));
  /** The line of the synthesis when it says that nothing came. */
  const missing = (label: string, id: string, about: string, source = 'Polis') => {
    const p = points.get(label);
    if (!p?.state) return false;
    add({ id: `manque-${id}`, kind: 'manque', label, text: p.state === 'loading' ? `${label} : pas encore chargé au moment de la rédaction.` : `${label} : ${p.text.charAt(0).toLowerCase()}${p.text.slice(1)}`, source, date: today, about });
    return true;
  };

  const CADASTRE = 'IGN, cadastre (API Carto)';
  const commune = d.parcel.commune ?? `code INSEE ${d.parcel.codeInsee}`;
  add({ id: 'parcelle', kind: 'officiel', label: 'Parcelle', text: `Parcelle ${d.parcel.id}, commune : ${commune}.`, source: CADASTRE, date: today, about: 'parcelle|commune|terrain|site|situe' });
  add({ id: 'surface', kind: 'officiel', label: 'Surface', text: `Surface de la parcelle au cadastre : ${fr(d.terrainAreaM2, 0)} m².`, source: CADASTRE, date: today, about: 'surface|superficie|terrain|parcelle|cadastr' });

  // Ground
  if (!missing('Relief', 'relief', 'relief|pente|altitude|topograph', 'IGN, altimétrie') && site?.topography) {
    const { elevationM, slope, steady, source } = site.topography;
    const from = `IGN${source ? `, ${source}` : ', altimétrie'}`;
    add({ id: 'altitude', kind: 'mesure', label: 'Altitude', text: `Altitude du terrain : ${fr(elevationM, 0)} m.`, source: from, date: today, about: 'altitude' });
    const flat = slope.slopePct < 2;
    add({
      id: 'pente', kind: 'calcul', label: 'Pente', source: `Polis, d’après ${from}`, date: today, about: 'pente|relief|plat|incline|denivel|topograph|descend|monte',
      text: flat ? 'Terrain presque plat (pente de moins de 2 %).' : steady === false ? `Pente d’environ ${fr(slope.slopePct, 0)} %, sans direction nette.` : `Pente d’environ ${fr(slope.slopePct, 0)} %, vers ${/^[eo]/.test(WAY[Math.round(slope.aspectDeg / 45) % 8]) ? 'l’' : 'le '}${WAY[Math.round(slope.aspectDeg / 45) % 8]}.`,
      never: flat ? '\\b(?:forte?s?|raides?|marquees?|importante?s?|pentue?s?|escarpee?s?)\\b' : '\\bplate?s?\\b|\\bhorizonta',
    });
  }

  // Sun
  if (site) {
    const s = site.sun;
    const SUN = 'Polis, calcul astronomique pour cette latitude, sans les masques';
    const low = Math.min(s.winterSolsticeNoonAltitudeDeg, s.summerSolsticeNoonAltitudeDeg);
    add({ id: 'soleil-hiver', kind: 'calcul', label: 'Soleil d’hiver', text: `Le 21 décembre, le soleil de midi est à ${fr(s.winterSolsticeNoonAltitudeDeg, 0)}° de hauteur.`, source: SUN, about: 'hiver|decembre|plus bas' });
    add({ id: 'soleil-ete', kind: 'calcul', label: 'Soleil d’été', text: `Le 21 juin, le soleil de midi est à ${fr(s.summerSolsticeNoonAltitudeDeg, 0)}° de hauteur.`, source: SUN, about: 'l ete|en ete|d ete|juin|plus haut' });
    add({ id: 'ombre', kind: 'calcul', label: 'Ombre d’hiver', text: `Le 21 décembre à midi, sur sol plat, 10 m de haut font environ ${fr(10 / Math.tan((low * Math.PI) / 180), 0)} m d’ombre.`, source: SUN, about: 'ombre' });
    add({ id: 'jour-hiver', kind: 'calcul', label: 'Jour d’hiver', text: `Durée du jour le 21 décembre : ${fr(s.winterDayLengthHours)} h.`, source: SUN, about: 'hiver|decembre|court' });
    add({ id: 'jour-ete', kind: 'calcul', label: 'Jour d’été', text: `Durée du jour le 21 juin : ${fr(s.summerDayLengthHours)} h.`, source: SUN, about: 'l ete|en ete|d ete|juin|long' });
  } else missing('Soleil', 'soleil', 'soleil|ensoleil');

  // Climate and wind
  if (!missing('Climat', 'climat', 'climat|temperature', 'Météo-France') && site?.climate?.kind === 'measured') {
    const c = site.climate;
    const where = `station ${c.main.name}, à ${fr(c.main.km)} km`;
    for (const [id, season, name, about] of [['ete', 2, 'Été', 'l ete|en ete|d ete|estiv'], ['hiver', 0, 'Hiver', 'hiver']] as const) {
      const t = seasonOf('tm', c.series.tm, season);
      if (t !== null) add({ id: `temperature-${id}`, kind: 'mesure', label: `${name}, température`, text: `Température moyenne ${id === 'ete' ? 'en été' : 'en hiver'} : ${fr(t)} °C (${where}).`, source: 'Météo-France, relevés mensuels', date: `${c.from}-${c.to}`, url: c.main.url, about });
    }
  }
  if (!missing('Vent', 'vent', 'vent') && site?.wind) {
    const w = site.wind;
    const main = mainSectors(roseOf(w, null));
    add({ id: 'vent', kind: w.measured ? 'mesure' : 'modele', label: 'Vents dominants', text: `Le vent vient surtout du ${main.map((x) => `${SECTOR[x.name] ?? x.name} (${fr(x.share, 0)} % du temps)`).join(', du ').replace(/du (est|ouest)/g, 'de l’$1')}${w.distanceKm === undefined ? '' : `, station à ${fr(w.distanceKm)} km`}.`, source: w.source, date: w.period, url: w.url, about: 'vent|souffl' });
  }

  // Transport
  if (!missing('Accès', 'acces', 'transport|arret|metro|desserte|acces', 'OpenStreetMap') && site?.transport) {
    const OSM = '© contributeurs d’OpenStreetMap (ODbL)';
    const stops = site.transport;
    if (!stops.length) add({ id: 'arrets', kind: 'contribue', label: 'Transports', text: 'Aucun arrêt trouvé à moins de 500 m.', source: OSM, date: today, about: 'transport|arret|desserte|metro' });
    else {
      add({ id: 'arrets', kind: 'contribue', label: 'Transports', text: `${stops.length} arrêt${stops.length > 1 ? 's' : ''} de transport à moins de 500 m.`, source: OSM, date: today, about: 'transport|arret|desser' });
      const near = [...stops.filter((s) => s.kind !== 'bus' && s.kind !== 'stop'), ...stops.filter((s) => s.kind === 'bus' || s.kind === 'stop')];
      const seen = new Set<string>();
      for (const s of near) {
        const key = `${s.kind} ${fold(s.name)}`;
        if (seen.has(key) || seen.size >= 4) continue;
        seen.add(key);
        add({ id: `arret-${key.replace(/ /g, '-')}`, kind: 'contribue', label: STOP[s.kind][0], text: `${STOP[s.kind][0]} ${s.name} à ${fr(s.distanceM, 0)} m.`, source: OSM, date: today, about: `${STOP[s.kind][1]}|${fold(s.name)}`, named: fold(s.name) });
      }
    }
  }

  // Risks
  if (!missing('Risques', 'risques', 'risque|alea|inond|seism|argile', 'Géorisques') && site?.risks) {
    const r = site.risks;
    add({ id: 'risques', kind: 'officiel', label: 'Risques', commune: true, text: r.risks.length ? `Risques recensés à l’échelle de la commune : ${r.risks.map((x) => x.label).join(', ')}.` : 'Aucun risque recensé à l’échelle de la commune.', source: 'Géorisques (GASPAR)', date: today, about: `risque|alea|${stems(r.risks.map((x) => x.label).join(' ')).join('|') || 'recens'}` });
    if (r.clayHazard) add({ id: 'argiles', kind: 'officiel', label: 'Argiles', text: `Retrait-gonflement des argiles : ${r.clayHazard}.`, source: 'Géorisques', date: today, about: 'argile|retrait gonflement|sol' });
    else if (r.clayUnavailable) add({ id: 'manque-argiles', kind: 'manque', label: 'Argiles', text: 'Retrait-gonflement des argiles : non récupéré.', source: 'Géorisques', date: today, about: 'argile|retrait gonflement|sol' });
  }

  // Official document
  const { tierA } = d;
  const GPU = 'Géoportail de l’urbanisme (GPU)';
  if (!missing('Protections', 'protections', 'protection|patrimoin|monument|servitude|abf', GPU)) add({ id: 'protections', kind: 'officiel', label: 'Protections', text: points.get('Protections')!.text, source: GPU, date: today, about: 'protection|protege|patrimoin|monument|servitude|abf|architecte des batiments|abords' });
  if (tierA.zoneCode) add({ id: 'zone', kind: 'officiel', label: 'Zone du PLU', text: `Zone ${tierA.zoneCode} du document d’urbanisme (${tierA.documentType}).`, source: GPU, date: frDay(tierA.approvalDate), url: tierA.citation.url, about: 'zone|zonage|plu|urbanisme' });
  const kept = keptRules(d);
  for (const { fact } of kept) {
    add({
      id: `regle-${fact.key}`, kind: 'regle', label: fact.label, rule: fact, source: `Règlement, art. ${fact.article}${fact.page ? `, p. ${fact.page}` : ''}`, date: frDay(tierA.approvalDate), url: fact.url ?? tierA.citation.url,
      text: `Règle retenue, ${fact.label} : ${fact.value} (art. ${fact.article}${fact.page ? `, p. ${fact.page}` : ''}). Citation : « ${fact.quote} »${fact.mark ? ` (${fact.mark})` : ''}`,
      about: [...stems(fact.label), fold(fact.article)].join('|'),
    });
  }
  const none = rulesOf(d).filter((r) => r.tier === 'B' && !kept.some((k) => k.rule === r));
  if (none.length && !tierA.isRnu && tierA.documentType !== 'CC') add({ id: 'manque-regles', kind: 'manque', label: 'Règles non retenues', text: `Règles non déterminées ou pas encore retenues : ${none.map((r) => r.label).join(', ')}.`, source: 'Polis', date: today, about: 'regle|reglement|plu' });

  // Layers and analyses on show
  for (const s of extra) if (s.text.trim()) add({ id: `vu-${s.id}`, kind: s.kind, label: s.title, text: `${s.title} : ${s.text.replace(/\s+/g, ' ').trim()}`, source: s.source, date: s.date, about: stems(`${s.title} ${s.text}`).join('|') || fold(s.title) });

  // The student's own words
  const noted = (text: string) => text.replace(/[[\]]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 600);
  for (const x of mine?.notes ?? []) {
    const text = noted(x.text);
    if (text) add({ id: `note-${x.id}`, kind: 'observation', label: x.place ? `Relevé, ${noted(x.place)}` : 'Relevé', text: `${x.place ? `${noted(x.place)} : ` : ''}${text}`, source: x.measured ? 'Mesuré sur place par l’étudiant' : 'Observé sur place par l’étudiant', date: frDay(x.date), about: stems(`${x.place ?? ''} ${text}`).join('|') || fold(text) });
  }
  const SAID = { atout: 'Atout noté', contrainte: 'Contrainte notée', question: 'Question notée', piste: 'Piste notée' };
  for (const p of mine?.points ?? []) {
    const text = noted(p.text);
    if (text) add({ id: `synthese-${p.id}`, kind: 'observation', label: SAID[p.kind], text, source: 'Synthèse de l’étudiant', about: stems(text).join('|') || fold(text) });
  }
  return out.map((f, i) => ({ n: i + 1, ...f }));
}

/**
 * The same facts with the numbers already in use: what is unchanged keeps its number, so that the sentences the person
 * kept still point at the right line. A fact whose value changed takes a new number.
 */
export function renumber(facts: Fact[], used: Fact[]): Fact[] {
  let next = Math.max(0, ...used.map((f) => f.n));
  return facts.map((f) => ({ ...f, n: used.find((u) => sameFact(u, f))?.n ?? ++next }));
}
export const sameFact = (a: Fact, b: Fact): boolean => a.id === b.id && a.text === b.text && a.kind === b.kind;
