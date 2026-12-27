/**
 * Nantes Métropole: what the PLUm leaves to its graphic documents, from the Métropole's open data (Licence Ouverte).
 * The GPU has the same shapes but not the parking norm nor the flood hazard. Quoted as published, to check on the plan
 * sheet linked beside it: never a rule, never a value for a calculation.
 */

import type { Geometry, ParcelFeature } from './apicarto';
import { cached } from './cache';
import { bbox, coveredShare, lengthBeside } from './geometry';
import { toWkt, type PlanFact } from './parisHeights';

const PORTAL = 'https://data.nantesmetropole.fr';
const DATASETS = `${PORTAL}/api/explore/v2.1/catalog/datasets/244400404_plum-`;
const DAY = 24 * 60 * 60 * 1000;
/** The API's own maximum for one answer. */
const LIMIT = 100;

export interface PlumRow {
  libelle: string | null;
  txt?: string | null;
  lib_val3?: string | null;
  lib_val4?: string | null;
  /** CNIG type and sub-type, "44-01". */
  lib_val9: string | null;
  lib_val10?: string | null;
  lib_val11?: string | null;
  /** Share of the parcel under the shape; absent for a line or when it was not measured. */
  share?: number;
  /** Metres of a line that run along the parcel; absent when not measured. */
  alongM?: number;
}

/** One sheet of the plans, for a square of the grid. */
export interface PlumSheet {
  url_f422?: string | null;
  url_f423?: string | null;
  url_f426?: string | null;
}

const HAZARDS = ['Aléa très fort', 'Aléa fort', 'Aléa moyen', 'Aléa faible'];
/** Drawn at the edge of the street, a little off the cadastre: a parcel's own line can miss it by a few centimetres. */
export const LINE_REACH_M = 2;
/** Shorter than this, a line may only turn the corner and be the neighbour's (44109 HS 0019: R+3+C over 2 m). */
export const FRONTAGE_M = 4.5;
const RULEBOOK = 'https://metropole.nantes.fr/files/live/sites/metropolenantesfr/files/plum_appro/4_R%c3%a8glement/4-1_R%c3%a8glement_%c3%a9crit/4-1-1_R%c3%a8glement/R%c3%a8glement.pdf';
/** Read on these pages of the text of 6 February 2026. None of them says how deep the height of a line goes. */
const TWO_HEIGHTS = 'elle vaut pour une construction dont 80 % d’une façade au moins est à moins de 8 m de la voie (p. 18 et 21). Les deux hauteurs peuvent se cumuler ; exception possible en secteur patrimonial (p. 36). Jusqu’à quelle profondeur : ces pages ne le disent pas';
const uniq = (list: (string | null | undefined)[]) => [...new Set(list.filter((s): s is string => !!s?.trim()).map((s) => s.trim()))];
const pct = (s: number) => (s > 0.995 ? 'toute la parcelle' : `${Math.max(1, Math.round(s * 100))} % de la parcelle`);

/** Pure: published rows → facts. Several values are all listed, never reduced to one. */
export function plumFacts(surfaces: PlumRow[], lines: PlumRow[], sheets: PlumSheet[], updated?: string, inNantes = false): PlanFact[] {
  const page = (dataset: string) => `${PORTAL}/explore/dataset/244400404_plum-${dataset}/`;
  const source = `Nantes Métropole, open data PLUm${updated ? `, données du ${updated.slice(8, 10)}/${updated.slice(5, 7)}/${updated.slice(0, 4)}` : ''}`;
  const out: PlanFact[] = [];
  const add = (label: string, values: string[], url: string) => {
    if (values.length) out.push({ label, value: values.join(' / '), source, url });
  };
  const of = (rows: PlumRow[], type: RegExp) => rows.filter((r) => type.test(r.lib_val9 ?? ''));
  const sheet = (key: keyof PlumSheet) => uniq(sheets.map((s) => s[key])).filter((u) => u.startsWith('https://'));
  const hauteurs = sheet('url_f423');
  const eau = sheet('url_f426');

  // The words of the plan: "R+1+C", "19 m", "couronnement imposé (comble)".
  // On a "hauteur de référence" (39-00) `txt` is the highest point allowed and `lib_val10` the average (UMb, B.1.2.1, p. 82-83).
  const height = (r: PlumRow) => (r.lib_val9 === '39-00'
    ? [r.txt && `hauteur maximale hors tout « ${r.txt.trim()} » (m)`, r.lib_val10 && `hauteur de référence, moyenne du projet « ${r.lib_val10.trim()} » (m)`].filter(Boolean).join(' ; ')
    : [r.txt?.trim(), r.txt && r.libelle?.trim() === 'hauteur par niveaux, hors tout' ? '' : r.libelle?.trim()].filter(Boolean).join(' — '));
  const blocks = new Map<string, number>();
  for (const r of of(surfaces, /^39-/)) blocks.set(height(r), (blocks.get(height(r)) ?? 0) + (r.share ?? 0));
  const along = new Map<string, number | undefined>();
  for (const r of of(lines, /^39-/)) along.set(height(r), r.alongM === undefined ? along.get(height(r)) : (along.get(height(r)) ?? 0) + r.alongM);
  const street = [...along].filter(([, m]) => m === undefined || m >= FRONTAGE_M);
  const corner = [...along].filter(([, m]) => m !== undefined && m < FRONTAGE_M);
  // The first two are read together, the street first: one alone would look like the answer. Both go beside the written rule.
  const tall = (label: string, value: string, dataset: string) => out.push({ label, value, source, url: hauteurs[0] ?? page(dataset), beside: ['hauteur_max_m', 'niveaux_max'] });
  if (street.length) tall('Hauteur au plan, construction sur rue', street.map(([t, m]) => `${t}, ligne du plan (épannelage)${m ? ` sur ${Math.round(m)} m` : ''}`).join(' / '), 'prescription-lin');
  if (blocks.size) tall(`Hauteur au plan, ${street.length ? 'reste de l’îlot' : 'îlot'}`, [...blocks].sort((a, b) => b[1] - a[1]).map(([t, s]) => (s ? `${t} (${pct(Math.min(1, s))})` : t)).join(' / '), 'prescription-surf');
  if (corner.length) tall('Hauteur au plan, ligne au coin de la parcelle', corner.map(([t, m]) => `${t}, sur ${Math.max(1, Math.round(m!))} m seulement : peut être celle du voisin`).join(' / '), 'prescription-lin');
  if (street.length) out.push({ label: 'Lire la hauteur sur rue', value: TWO_HEIGHTS, source: 'Nantes Métropole, règlement du PLUm, texte du 6 février 2026', url: RULEBOOK, beside: ['hauteur_max_m', 'niveaux_max'] });
  if (!along.size && !blocks.size) tall('Hauteur au plan', 'aucune hauteur publiée sur la parcelle', 'prescription-surf');
  // Street or neighbours: the data does not say. "Chaque règle d’implantation … est fixée soit par le règlement écrit soit par le règlement graphique" (p. 34).
  const setbacks = uniq(of(lines, /^15-01/).map((r) => (/\d/.test(r.txt ?? '') ? `« ${r.txt!.trim()} »` : 'valeur non publiée')));
  if (setbacks.length) out.push({ label: 'Recul ou retrait minimal au plan', value: `${setbacks.join(' / ')} ; remplace la règle écrite ; voir au plan de quelle limite`, source, url: sheet('url_f422')[0] ?? page('prescription-lin'), beside: ['recul_voie_m', 'retrait_limites_m'] });
  add('Zone non aedificandi au plan de zonage', uniq(of(surfaces, /^15-00/).map((r) => r.libelle)), sheet('url_f422')[0] ?? page('prescription-surf'));
  add('Implantation obligatoire au plan de zonage', uniq(of(lines, /^15-98/).map((r) => r.libelle)), sheet('url_f422')[0] ?? page('prescription-lin'));

  const quoted = (type: RegExp) => uniq(of(surfaces, type).map((r) => r.lib_val10)).map((v) => `« ${v} »`);
  // "À Nantes, la norme applicable au logement individuel est la même que celle définie pour le logement collectif" (p. 48).
  add(`Stationnement au plan, logement collectif${inNantes ? ' et individuel' : ''} (norme plancher, places par logement)`, quoted(/^44-01/), page('prescription-surf'));
  add('Stationnement au plan, bureaux (norme plafond)', quoted(/^44-02/), page('prescription-surf'));
  add('Stationnement au plan, commerce de détail', quoted(/^44-04/), page('prescription-surf'));
  add('Transport structurant à 500 m (change les normes de stationnement)', of(surfaces, /^44-00/).length ? ['parcelle dans le périmètre indicatif'] : [], page('prescription-surf'));

  add('Commerce au plan', uniq([...of(surfaces, /^22-/), ...of(lines, /^22-/)].map((r) => [r.libelle, r.lib_val4 ?? r.lib_val3].filter(Boolean).join(' : '))), page('prescription-surf'));
  add('OAP sectorielle', uniq(of(surfaces, /^18-0[01]/).map((r) => r.lib_val4 ?? r.libelle)), page('prescription-surf'));

  // A strip of strong flow across a large plot is a small share of it and still decides where to build: all are kept.
  const flood = new Map<string, number>();
  for (const r of of(surfaces, /^02-02/)) {
    const t = [r.lib_val10, r.lib_val11 && `(${r.lib_val11})`].filter(Boolean).join(' ');
    flood.set(t, (flood.get(t) ?? 0) + (r.share ?? 0));
  }
  const rank = (s: string) => HAZARDS.findIndex((h) => s.startsWith(h));
  const hazards = [...flood].sort(([a], [b]) => rank(a) - rank(b)).map(([t, s]) => `${t}, ${s === 0 ? 'au bord' : s < 0.01 ? 'moins de 1 % de la parcelle' : pct(Math.min(1, s))}`);
  add('Inondation par ruissellement', hazards.length ? hazards : ['aucun aléa publié sur la parcelle'], eau[0] ?? page('prescription-surf'));

  const files = (urls: string[]) => urls.map((url) => ({ url, name: /_([A-Z]\d{1,2}[^/_.]*)\.pdf$/i.exec(url)?.[1] }));
  for (const [label, key] of [['Plan de zonage (pièce 4-2-2)', 'url_f422'], ['Plan des hauteurs (pièce 4-2-3)', 'url_f423'], ['Plan du cycle de l’eau (pièce 4-2-6)', 'url_f426']] as const) {
    for (const f of files(sheet(key))) out.push({ label, value: f.name ? `feuille ${f.name}` : 'feuille de la parcelle', source: 'Nantes Métropole, règlement graphique du PLUm (PDF)', url: f.url });
  }
  return out;
}

async function json<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Nantes Métropole open data HTTP ${res.status}`);
  return (await res.json()) as T;
}

/** A little more than the parcel: its bounding box, 5 m wider on each side. */
function around(g: Geometry): string {
  const [w, s, e, n] = bbox(g);
  const dy = 5 / 111_320;
  const dx = dy / Math.cos((s * Math.PI) / 180);
  const [x0, y0, x1, y1] = [w - dx, s - dy, e + dx, n + dy];
  return `POLYGON((${x0} ${y0},${x1} ${y0},${x1} ${y1},${x0} ${y1},${x0} ${y0}))`;
}

type Shaped = { geo_shape?: { geometry: Geometry } | null };

/** Published facts for a parcel of Nantes Métropole. Throws when the service cannot answer (≠ "nothing here"). */
export async function nantesPlan(parcel: ParcelFeature): Promise<PlanFact[]> {
  const wkt = toWkt(parcel.geometry);
  if (!wkt) throw new Error('géométrie de la parcelle non reconnue');
  return cached(`nantes-plan3:${parcel.idu ?? wkt}`, DAY, async () => {
    const rows = async <T>(dataset: string, select: string, where = '', area = wkt): Promise<T[]> => {
      const q = new URLSearchParams({ select, where: `${where && `${where} and `}intersects(geo_shape, geom'${area}')`, limit: String(LIMIT) });
      const { total_count, results } = await json<{ total_count: number; results: T[] }>(`${DATASETS}${dataset}/records?${q}`);
      if (total_count > results.length) throw new Error('réponse incomplète de l’open data de Nantes Métropole');
      return results;
    };
    const fields = 'libelle,txt,lib_val3,lib_val4,lib_val9,lib_val10,lib_val11';
    const [shaped, zones, near, sheets, meta] = await Promise.all([
      rows<PlumRow & Shaped>('prescription-surf', `${fields},geo_shape`, '(startswith(lib_val9, "39-") or startswith(lib_val9, "02-02") or startswith(lib_val9, "18-0") or startswith(lib_val9, "22-") or startswith(lib_val9, "15-"))'),
      // Areas as large as the city: their outline is megabytes, and touching one is enough to list it.
      rows<PlumRow>('prescription-surf', fields, 'startswith(lib_val9, "44-")'),
      rows<PlumRow & Shaped>('prescription-lin', 'libelle,txt,lib_val3,lib_val9,geo_shape', '(startswith(lib_val9, "39-") or startswith(lib_val9, "15-") or startswith(lib_val9, "22-"))', around(parcel.geometry)),
      rows<PlumSheet>('grille-numerique', 'url_f422,url_f423,url_f426'),
      json<{ metas?: { default?: { data_processed?: string } } }>(`${DATASETS}prescription-surf`).catch(() => undefined),
    ]);
    // `intersects` also returns a shape that only shares a limit with the parcel.
    const surfaces = shaped
      .map(({ geo_shape, ...r }): PlumRow => ({ ...r, share: geo_shape ? coveredShare(parcel.geometry, [geo_shape.geometry]) : undefined }))
      .filter((r) => r.share === undefined || r.share >= 0.005 || r.lib_val9?.startsWith('02-'));
    const lines = near.map(({ geo_shape, ...r }): PlumRow => ({ ...r, alongM: geo_shape ? lengthBeside(parcel.geometry, geo_shape.geometry, LINE_REACH_M) : undefined })).filter((r) => r.alongM !== 0);
    return plumFacts([...surfaces, ...zones], lines, sheets, meta?.metas?.default?.data_processed, parcel.codeInsee === '44109');
  });
}
