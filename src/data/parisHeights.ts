/**
 * Paris only: what the règlement leaves to its graphic documents (ceilings, HMC,
 * filets de couleur, sectors, OAP), from the City's open data (ODbL). The City
 * publishes it "sans valeur réglementaire": shown as cited facts to check on the
 * plan, never turned into confirmed rules.
 */

import type { Geometry, ParcelFeature, Position } from './apicarto';
import { cached } from './cache';
import { coveredShare } from './geometry';
import { filetText, type Filet } from '../plu/parisRules';
import type { RuleKey } from '../plu/rules';

const API = 'https://opendata.paris.fr/api/explore/v2.1/catalog/datasets';
const DAY = 24 * 60 * 60 * 1000;
const SOURCE = 'Ville de Paris, open data PLU bioclimatique';

export interface PlanFact {
  label: string;
  value: string;
  source: string;
  url: string;
  /** Rules it must be read with: also written beside them. */
  beside?: RuleKey[];
}

export interface ParisSector {
  name: string;
  /** Règlement articles with special provisions for this sector, e.g. "UG.3.2.4". */
  articles: string;
}

/** Plan data used by the Paris calculations and the volume workshop. */
export interface ParisPlan {
  facts: PlanFact[];
  plafonds: number[];
  filets: (Filet & { lengthM: number; line: Position[] })[];
  hmc: boolean;
  ecm: boolean;
  /** Heights the plan writes in them, in metres. */
  ecmHeights?: number[];
  moderne: boolean;
  sectors: ParisSector[];
  /** Share (0..1) of the parcel in the secteur de renforcement du végétal or the ceinture verte. */
  greenShare: number;
}

const pageUrl = (dataset: string) => `https://opendata.paris.fr/explore/dataset/${dataset}/`;
const fact = (label: string, value: string, dataset: string): PlanFact => ({ label, value, source: SOURCE, url: pageUrl(dataset) });

export function toWkt(g: Geometry): string | null {
  const ring = (r: number[][]) => `(${r.map(([x, y]) => `${x} ${y}`).join(',')})`;
  const poly = (p: number[][][]) => `(${p.map(ring).join(',')})`;
  if (g.type === 'Polygon') return `POLYGON${poly(g.coordinates as number[][][])}`;
  if (g.type === 'MultiPolygon') return `MULTIPOLYGON(${(g.coordinates as number[][][][]).map(poly).join(',')})`;
  return null;
}

/** Cadastre idu "75111000BL0057" → the City's parcel key "11-BL-0057". */
export function parisParcelKey(idu: string | undefined): string | null {
  const m = /^751(\d\d)\d{3}([0-9A-Z]{2})(\d{4})$/.exec(idu ?? '');
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

const CEILING = 'Plafond des hauteurs';
const HMC = 'Hauteur maximale des constructions (HMC)';
/** Names the GPU gives to the same two limits; it writes the ceiling without its height. */
const TWINS: [gpu: RegExp, city: string][] = [[/^Hauteur plafond/i, CEILING], [/^Hauteur maximale des constructions/i, HMC]];
/** The GPU's texts, less those the city says with their height. One the city does not give stays. */
export const withoutTwins = <T extends { text: string }>(gpu: T[] = [], facts: PlanFact[]): T[] =>
  gpu.filter((r) => !TWINS.some(([name, label]) => name.test(r.text) && facts.some((f) => f.label === label && f.beside)));

/** Pure: API rows → facts. Several values are all listed, never reduced to one. */
export function heightFacts(plafonds: { hauteur: number | null }[], hmc: { hmc: string | null; ht_hmc: number | null }[]): PlanFact[] {
  const hs = [...new Set(plafonds.map((r) => r.hauteur).filter((h): h is number => h != null))].sort((a, b) => a - b);
  // A height that was found is also written beside the "Hauteur maximale" rule: the lowest limit alone would mislead.
  const height = (label: string, value: string, dataset: string): PlanFact => ({ ...fact(label, value, dataset), beside: ['hauteur_max_m'] });
  const out = [hs.length ? height(CEILING, hs.map((h) => `${h} m`).join(' / '), 'plub_hauteur') : fact(CEILING, 'aucun plafond trouvé sur la parcelle', 'plub_hauteur')];
  for (const r of hmc) {
    if (r.ht_hmc == null) continue;
    const ref = r.hmc === 'NGF' ? ' NGF' : r.hmc === 'SOL' ? ' depuis le sol' : '';
    out.push(height(HMC, `${r.ht_hmc} m${ref}`, 'plub_hmc'));
  }
  return out;
}

/** Pure: filets of one parcel, grouped by colour and line type. */
export function filetFacts(filets: (Filet & { lengthM: number })[]): PlanFact[] {
  if (!filets.length) return [fact('Filet de couleur', 'aucun filet rattaché à la parcelle', 'plub_filet')];
  const groups = new Map<string, number>();
  for (const f of filets) {
    const t = filetText(f);
    groups.set(t, (groups.get(t) ?? 0) + f.lengthM);
  }
  return [...groups].map(([t, len]) => ({ ...fact('Filet de couleur', `${t} — sur ${len.toFixed(0)} m`, 'plub_filet'), beside: ['hauteur_max_m'] }));
}

export interface Ecm { emprise: number | null; hauteur: number | null }
const metres = (v: number) => `${v.toLocaleString('fr-FR')} m`;
const times = (n: number) => (n > 1 ? ` (${n} emprises)` : '');
/** Pure. In these data 0 means "not written on the plan", never a height of zero. */
export function ecmFact(all: Ecm[]): PlanFact {
  const by = new Map<number, number>();
  for (const { hauteur: h } of all) if (h) by.set(h, (by.get(h) ?? 0) + 1);
  const bare = all.filter((r) => !r.hauteur).length;
  const ces = [...new Set(all.map((r) => r.emprise).filter((v): v is number => !!v))];
  const said = [
    ...[...by].sort(([a], [b]) => a - b).map(([h, n]) => `hauteur maximale inscrite au plan « ${metres(h)} »${times(n)}`),
    ...(bare ? [`hauteur non inscrite dans les données${by.size ? times(bare) || ' (1 emprise)' : ''}`] : []),
    ...(ces.length ? [`emprise au sol maximale inscrite « ${ces.join(' % », « ')} % »`] : []),
  ];
  return { ...fact('Emprise constructible maximale (ECM)', `${all.length} emprise${all.length > 1 ? 's' : ''} sur la parcelle : ${said.join(' ; ')}. En zone UG, la hauteur se mesure depuis la surface de nivellement de l’îlot (UG.3.2.7, p. 81)`, 'plub_ecm'), beside: ['hauteur_max_m'] };
}

async function query<T>(dataset: string, where: string, select: string): Promise<T[]> {
  const q = new URLSearchParams({ where, select, limit: '100' });
  const res = await fetch(`${API}/${dataset}/records?${q}`);
  if (!res.ok) throw new Error(`Paris open data HTTP ${res.status}`);
  return ((await res.json()) as { results: T[] }).results;
}

type Shaped = { geo_shape?: { geometry: Geometry } | null };

/** Localised protections that shape what can be built, listed when they cover the parcel. */
const PROTECTIONS: [dataset: string, label: string][] = [
  ['plub_evp', 'Espace vert protégé (EVP)'],
  ['plub_elpv', 'Espace libre protégé à végétaliser (ELPV)'],
  ['plub_ebc', 'Espace boisé classé (EBC)'],
  ['plub_eal', 'Espace à libérer (EAL)'],
  ['plub_vec', 'Volumétrie existante à conserver (VEC)'],
  ['plub_surf_pvp', 'Bâtiment protégé (PVP)'],
  ['plub_res_equi', 'Emplacement réservé pour équipement'],
  ['plub_res_logt', 'Emplacement réservé pour logements'],
  ['plub_res_voie', 'Emplacement réservé pour voie'],
];

const pct = (s: number) => (s > 0.995 ? 'toute la parcelle' : `${Math.max(1, Math.round(s * 100))} % de la parcelle`);

/** Null outside Paris. Throws when the service cannot answer (≠ "no limit"). */
export async function parisPlan(parcel: ParcelFeature): Promise<ParisPlan | null> {
  if (!parcel.codeInsee.startsWith('75')) return null;
  const wkt = toWkt(parcel.geometry);
  const key = parisParcelKey(parcel.idu);
  if (!wkt || !key) throw new Error('référence cadastrale parisienne non reconnue');
  return cached(`paris-plan3:${key}`, DAY, async () => {
    const touching = `intersects(geo_shape, geom'${wkt}')`;
    // `intersects` also returns a layer that only shares a limit with the parcel.
    const covering = async <T>(dataset: string, fields: string): Promise<{ row: T; share: number }[]> => {
      const rows = await query<T & Shaped>(dataset, touching, [fields, 'geo_shape'].filter(Boolean).join(','));
      return rows
        .map((row) => ({ row, share: row.geo_shape ? coveredShare(parcel.geometry, [row.geo_shape.geometry]) : 1 }))
        .filter((r) => r.share >= 0.005);
    };
    const [plaf, hmc, filetRows, ecm, moderne, sect, oap, daev, mce, belt, fuseaux, ...prot] = await Promise.all([
      covering<{ hauteur: number | null }>('plub_hauteur', 'hauteur'),
      covering<{ hmc: string | null; ht_hmc: number | null }>('plub_hmc', 'hmc,ht_hmc'),
      query<Filet & { st_length_shape: number | null; geo_shape?: { geometry: { type: string; coordinates: unknown } } | null }>('plub_filet', `c_asp="${key}"`, 'haut,cour,st_length_shape,geo_shape'),
      covering<Ecm>('plub_ecm', 'emprise,hauteur'),
      covering('plub_batmodrn', ''),
      covering<{ texte_sp: string | null; a01_dp: string | null }>('plub_sectpart', 'texte_sp,a01_dp'),
      covering<{ nom_oap: string | null }>('plub_oap_perim', 'nom_oap'),
      covering('plub_srv_daev', ''),
      covering('plub_srv_mce', ''),
      covering('plub_ceinture', ''),
      query<{ fuseau: string | null; h_min: number | null; h_max: number | null }>('plub_fuseau', touching, 'fuseau,h_min,h_max'),
      ...PROTECTIONS.map(([d]) => covering(d, '')),
    ]);

    const filets = filetRows.map((f) => ({
      haut: f.haut,
      cour: f.cour,
      lengthM: f.st_length_shape ?? 0,
      line: (f.geo_shape?.geometry.type === 'LineString' ? f.geo_shape.geometry.coordinates : []) as Position[],
    }));
    const green = [...daev, ...mce, ...belt].map((r) => (r.row as Shaped).geo_shape?.geometry).filter((g): g is Geometry => !!g);
    const greenShare = green.length ? coveredShare(parcel.geometry, green) : 0;
    const sectors = sect.map(({ row }) => ({ name: row.texte_sp ?? 'secteur sans nom', articles: row.a01_dp ?? '' }));

    const facts = [
      ...heightFacts(plaf.map((r) => r.row), hmc.map((r) => r.row)),
      ...filetFacts(filets),
      fact('Secteur de renforcement du végétal / ceinture verte', greenShare < 0.005 ? 'hors secteur' : pct(greenShare), daev.length || mce.length ? 'plub_srv_daev' : 'plub_ceinture'),
    ];
    if (ecm.length) facts.push(ecmFact(ecm.map((r) => r.row)));
    if (moderne.length) facts.push(fact('Bâtiments et ensembles modernes', pct(Math.max(...moderne.map((m) => m.share))), 'plub_batmodrn'));
    for (const s of sectors) facts.push(fact('Secteur à dispositions particulières', s.articles ? `${s.name} (${s.articles})` : s.name, 'plub_sectpart'));
    for (const o of oap) facts.push(fact('OAP sectorielle', `${o.row.nom_oap ?? 'sans nom'} — à lire`, 'plub_oap_perim'));
    if (fuseaux.length) {
      facts.push(fact('Fuseau de protection', `fuseau ${[...new Set(fuseaux.map((f) => f.fuseau ?? '?'))].join(', ')} — cote NGF à lire au plan`, 'plub_fuseau'));
    }
    prot.forEach((rows, i) => {
      if (rows.length) facts.push(fact(PROTECTIONS[i][1], pct(Math.min(1, rows.reduce((s, r) => s + r.share, 0))), PROTECTIONS[i][0]));
    });

    return {
      facts,
      plafonds: [...new Set(plaf.map((r) => r.row.hauteur).filter((h): h is number => h != null))],
      filets,
      hmc: hmc.length > 0,
      ecm: ecm.length > 0,
      ecmHeights: [...new Set(ecm.map((r) => r.row.hauteur).filter((h): h is number => !!h))],
      moderne: moderne.length > 0,
      sectors,
      greenShare,
    };
  });
}
