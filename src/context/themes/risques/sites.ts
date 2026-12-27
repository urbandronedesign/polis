/** Polluted or possibly polluted ground, and classified installations (ICPE). */

import type { Pt } from '../../../volume/frame';
import { INK, type Klass } from '../../classes';
import type { Box, Poly } from '../../geo';
import { theme } from '../../theme';
import { features, shapesOf, type Raw } from './brgm';
import { blank, BLUE, dots, GEORISQUES_UNREAD, GREEN, INDICATIVE, inside, NOTHING, onParcel, ORANGE, paint, RAMP, row, say, veil, type Answer } from './common';
import { atPlace, atPoint, type Test } from './eau';
import { place, pointGap, share } from './shapes';

const NEAR = 50;
/** On screen, a point is read when the pointer comes this close, in metres. */
const REACH = 12;
const str = (v: unknown): string => (v === null || v === undefined || v === 'None' ? '' : String(v).trim());
const many = (n: number, one: string, more: string): string => (n === 1 ? `un ${one}` : `${n} ${more}`);

export interface Dot { at: Pt; name: string; kind: string; adrift?: boolean }
/** Said by the record itself (CASIAS): it stands at the centre of its commune. */
export const adrift = (p: Record<string, unknown>): boolean => /centro[iï]de|non g[eé]o?localis/i.test(String(p.nature_localisation ?? ''));
/**
 * Other records without a real position are all put on one point, such as the centre of an arrondissement
 * (66 on the same spot in Paris 11e). Drawn, they would accuse whoever stands there.
 */
export function placed<T extends { at: Pt; adrift?: boolean }>(all: T[], most = 4): { sure: T[]; unplaced: T[] } {
  const key = (d: T) => d.at.map((v) => v.toFixed(1)).join();
  const n = new Map<string, number>();
  for (const d of all) n.set(key(d), (n.get(key(d)) ?? 0) + 1);
  const ok = (d: T) => !d.adrift && n.get(key(d))! < most;
  return { sure: all.filter(ok), unplaced: all.filter((d) => !ok(d)) };
}
const pointOf = (f: Raw): number[] => {
  if (f.geometry!.type !== 'Point') throw new Error('réponse inattendue de Géorisques (BRGM)');
  return f.geometry!.coordinates as number[];
};

const lost = (n: number) => (n ? [row({ id: 'sans-position', label: 'Recensés dans le secteur, position inconnue : non dessinés', fill: 'none', unknown: true }, String(n), 'dot')] : []);

// ---- Soils ----

export interface SoilData {
  view: Box; parcel: Poly[];
  areas: { kind: 'sis' | 'sup' | 'instruction'; name: string; polys: Poly[] }[];
  dots: Dot[]; unplaced: number;
}
const SOILS: (Klass & { kind: string; short: string })[] = [
  { id: 'instruction', kind: 'instruction', short: 'site suivi pour pollution (ex-BASOL)', label: 'Site suivi pour pollution (ex-BASOL), suivi en cours ou clos', fill: BLUE },
  { id: 'sup', kind: 'sup', short: 'servitude d’utilité publique pour pollution', label: 'Servitude pour pollution', fill: GREEN, hatch: { color: INK, kind: 'cross' } },
  { id: 'sis', kind: 'sis', short: 'secteur d’information sur les sols (SIS)', label: 'Secteur d’information sur les sols (SIS)', fill: ORANGE, hatch: { color: INK, kind: 'diagonal' } },
];
const OLD: Klass = { id: 'casias', label: 'Ancien site industriel ou de service (CASIAS) : pollution possible, non constatée', fill: INK };

export function soilAnswer(d: SoilData, test: Test, away: (p: Pt) => number, reach: number): Answer {
  const out = SOILS.flatMap((s) => {
    const names = [...new Set(d.areas.filter((a) => a.kind === s.kind && test(a.polys)).map((a) => a.name).filter(Boolean))];
    return d.areas.some((a) => a.kind === s.kind && test(a.polys)) ? [`${s.short}${names.length ? ` : ${names.join(', ')}` : ''}`] : [];
  });
  const near = d.dots.filter((x) => away(x.at) <= reach);
  if (near.length) {
    const what = [...new Set(near.map((x) => x.name).filter(Boolean))].slice(0, 3).join(', ');
    out.push(`${many(near.length, 'site recensé', 'sites recensés')} à moins de ${reach} m${what ? ` (${what})` : ''}`);
  }
  const lost = d.unplaced ? `. ${d.unplaced} sites du secteur n’ont pas de position précise` : '';
  return out.length ? { is: 'zone', text: `${out.join(' + ')}${lost}` } : { is: 'non-couvert', text: `${NOTHING}${lost}` };
}

const soils = theme<SoilData>({
  id: 'sols-pollues',
  title: 'Sols pollués, anciens sites',
  legend: 'Pollution connue ou possible · nombre',
  source: `${GEORISQUES_UNREAD} : SIS, SUP, sites et sols pollués (instructions), CASIAS (anciens sites industriels et de service).`,
  missing: 'Sols pollués : non récupérés. Cela ne veut pas dire « aucune pollution »',
  async load({ frame, view, parcel }) {
    const [sis, sup, inst, points, old, oldAreas] = await Promise.all([
      features('risques', 'SSP_CLASSIF_SIS_GE', frame, view), features('risques', 'SSP_CLASSIF_SUP_GE', frame, view),
      features('risques', 'SSP_INSTR_GE_POLYGON', frame, view), features('risques', 'SSP_INSTR_GE_POINT', frame, view),
      features('georisques_dl', 'etablissement_point', frame, view), features('georisques_dl', 'etablissement_polygon', frame, view),
    ]);
    const area = (kind: SoilData['areas'][number]['kind'], raw: Raw[]) => raw.map((f) => ({
      kind, polys: shapesOf(f, frame), name: [str(f.properties.nom_site) || str(f.properties.nom_etablissement), str(f.properties.statut_instruction).toLowerCase()].filter(Boolean).join(', '),
    }));
    const dot = (f: Raw, c: number[], kind: string): Dot => ({ at: frame.toLocal(c), kind, adrift: adrift(f.properties), name: str(f.properties.activite_principale) || str(f.properties.nom_etablissement) || str(f.properties.nom_site) });
    const { sure, unplaced } = placed([
      ...points.map((f) => dot(f, pointOf(f), 'instruction')),
      ...old.map((f) => dot(f, pointOf(f), 'casias')),
      ...oldAreas.map((f) => { const r = shapesOf(f, frame)[0].ring; return { ...dot(f, [0, 0], 'casias'), at: [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length] as Pt }; }),
    ]);
    return { view, parcel, areas: [...area('instruction', inst), ...area('sup', sup), ...area('sis', sis)], dots: sure, unplaced: unplaced.length };
  },
  draw(d, t) {
    const at = (kind: string) => d.dots.filter((x) => x.kind === kind && inside(x.at, d.view)).map((x) => x.at);
    const of = (kind: string) => d.areas.filter((a) => a.kind === kind && share(a.polys, d.view) !== 'absente');
    const follow = at('instruction');
    return {
      body: veil(SOILS.map((s) => paint(t, s, of(s.kind).flatMap((a) => a.polys))).join('')) + dots(t, OLD, at('casias'), 0.7) + dots(t, SOILS[0], follow, 1.3),
      rows: [...[...SOILS].reverse().map((s) => row(s, String(of(s.kind).length + (s.kind === 'instruction' ? follow.length : 0)))), row(OLD, String(at('casias').length), 'dot'), ...lost(d.unplaced),
        blank('Rien de publié ici. Ne veut pas dire « aucune pollution »')],
      total: onParcel(soilAnswer(d, atPlace(d.parcel), (p) => pointGap(place(d.parcel), p), NEAR), d.parcel),
      notes: [
        INDICATIVE,
        'CASIAS vient d’archives : adresses parfois approximatives, et liste incomplète. Un point signale une activité passée, pas une pollution.',
        ...(d.unplaced ? [`${many(d.unplaced, 'site est placé', 'sites sont placés')} au centre d’une commune ou d’un arrondissement, faute d’adresse précise : non dessiné${d.unplaced > 1 ? 's' : ''}.`] : []),
        'Seule une étude de sol dit l’état du terrain.',
      ],
    };
  },
  read: (d, p) => say(soilAnswer(d, atPoint(p), (q) => Math.hypot(q[0] - p[0], q[1] - p[1]), REACH)),
});

// ---- Classified installations ----

export interface PlantData { view: Box; parcel: Poly[]; dots: Dot[]; unplaced: number }
const REGIMES: (Klass & { code: string })[] = [
  { id: 'icpe-autre', code: '', label: 'Autres régimes', fill: RAMP[0] },
  { id: 'icpe-e', code: 'E', label: 'Enregistrement', fill: RAMP[2] },
  { id: 'icpe-a', code: 'A', label: 'Autorisation, dont Seveso', fill: RAMP[3] },
];
export const regimeOf = (code: string): string => (REGIMES.find((r) => r.code === code) ?? REGIMES[0]).id;
export function toPlant(p: Record<string, unknown>, at: Pt): Dot | null {
  const code = str(p.cd_regime);
  if (code === 'NEANT') return null; // "Non ICPE"
  const activity = str(p.lib_naf);
  const state = str(p.etat_activite);
  const seveso = str(p.lib_seveso);
  return { at, kind: regimeOf(code), name: [activity ? activity.charAt(0).toLowerCase() + activity.slice(1) : 'activité non précisée', `régime : ${str(p.lib_regime).toLowerCase() || 'non précisé'}`, /seuil/i.test(seveso) ? seveso : '', state.toLowerCase()].filter(Boolean).join(', ') };
}
export function plantAnswer(d: PlantData, away: (p: Pt) => number, reach: number, long: boolean): Answer {
  const near = d.dots.filter((x) => away(x.at) <= reach).sort((a, b) => away(a.at) - away(b.at));
  const lost = d.unplaced ? `. ${d.unplaced} autres sont recensées dans le secteur sans position précise` : '';
  if (!near.length) return { is: 'non-couvert', text: `aucune installation située à moins de ${reach} m par cette base, cela ne veut pas dire aucun risque${lost}` };
  return { is: 'zone', text: `${many(near.length, 'installation recensée', 'installations recensées').replace('un inst', 'une inst')} à moins de ${reach} m${long ? ` (${near.slice(0, 3).map((x) => x.name).join(' ; ')})` : ''}${lost}` };
}
const AROUND = 100;
const plants = theme<PlantData>({
  id: 'installations-classees',
  title: 'Installations classées',
  legend: 'Installations (ICPE) situées, par régime · nombre',
  source: `${GEORISQUES_UNREAD} : installations classées pour la protection de l’environnement.`,
  scale: 5000,
  missing: 'Installations classées : non récupérées. Cela ne veut pas dire « aucune installation »',
  async load({ frame, view, parcel }) {
    const raw = await features('georisques_dl', 'InstallationsClassees_France', frame, view);
    const { sure, unplaced } = placed(raw.flatMap((f) => toPlant(f.properties, frame.toLocal(pointOf(f))) ?? []));
    return { view, parcel, dots: sure, unplaced: unplaced.length };
  },
  draw(d, t) {
    const by = REGIMES.map((c) => ({ c, at: d.dots.filter((x) => x.kind === c.id && inside(x.at, d.view)).map((x) => x.at) }));
    return {
      body: by.map(({ c, at }, i) => dots(t, c, at, 1 + i * 0.35)).join(''),
      rows: [...by.map(({ c, at }) => row(c, String(at.length), 'dot')).reverse(), ...lost(d.unplaced), blank('Aucun point : aucune installation située ici. La base peut être incomplète')],
      total: onParcel(plantAnswer(d, (p) => pointGap(place(d.parcel), p), AROUND, false), d.parcel),
      notes: [
        INDICATIVE,
        'Une installation classée est une activité que l’État encadre pour ses nuisances ou ses dangers : pressing, chaufferie, usine. Certaines sont à l’arrêt.',
        ...(d.unplaced ? [`${many(d.unplaced, 'installation', 'installations').replace('un inst', 'une inst')} sans position précise (mises ensemble au centre de la commune ou de l’arrondissement) : non dessinée${d.unplaced > 1 ? 's' : ''}.`] : []),
        'Les périmètres de danger (PPRT) ne sont pas montrés.',
      ],
    };
  },
  read: (d, p) => say(plantAnswer(d, (q) => Math.hypot(q[0] - p[0], q[1] - p[1]), REACH, true)),
});

export const maps = [soils, plants];
export const ofSites = { soils, plants };
