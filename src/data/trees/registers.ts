/**
 * Official registers of trees, city by city. Each was asked for real on 27 December 2026: it answers a browser, its licence is open.
 * To add a city: one entry here, a recorded excerpt in `trees.test.ts`. Elsewhere only OpenStreetMap answers.
 */

import type { Form, HeightRange, Honour, RawTree, Vacant } from './model';

export interface LonLatBox { w: number; s: number; e: number; n: number }
type Row = Record<string, unknown>;

export interface Register {
  id: string;
  /** Whose trees: "Ville de Paris". */
  owner: string;
  /** As credited: dataset and licence. */
  credit: string;
  page: string;
  /** Where it may hold trees. Outside, it is not asked. */
  box: LonLatBox;
  /** OpenStreetMap keys that repeat this register's numbers. */
  osmKeys: string[];
  /** What must be known to read it honestly. */
  note: string;
  ask(b: LonLatBox): Promise<Row[]>;
  /** A tree; a place where the register says there is none now; null for a row that tells nothing (planned). */
  read(r: Row): RawTree | Vacant | null;
  /** What its places without a tree are, all kinds together. */
  empties?: string;
  /** Said when the girth is worked out from a published diameter. */
  girths?: string;
  /** When the city says how it got its crowns. Else they are "given by the source". */
  crowns?: string;
  /** Trees the city calls remarkable, by register number, from a dataset of their own. */
  honours?(b: LonLatBox): Promise<Map<string, Honour>>;
  /** Planting year by register number, from a second dataset. */
  years?(b: LonLatBox): Promise<Map<string, number>>;
}

export async function json(who: string, url: string): Promise<unknown> {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`${who} : réponse HTTP ${res.status}`);
  try {
    return JSON.parse(await res.text()) as unknown;
  } catch {
    throw new Error(`${who} : réponse illisible ou coupée`);
  }
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** 0 stands for "not measured" in all of these; numbers may come as text with a comma. */
export function between(v: unknown, low: number, high: number): number | null {
  const x = typeof v === 'number' ? v : typeof v === 'string' && /^\d+([.,]\d+)?$/.test(v.trim()) ? Number(v.replace(',', '.')) : NaN;
  return x >= low && x <= high ? x : null;
}
const metres = (v: unknown): HeightRange | null => { const h = between(v, 0.5, 45); return h === null ? null : { min: h, max: h }; };
const around = (diameter: number | null): number | null => (diameter === null ? null : Math.round(diameter * Math.PI));
export function yearOf(v: unknown): number | null {
  const y = /^(1[6-9]\d\d|20\d\d)\b/.exec(String(v ?? ''))?.[1];
  return y && +y <= new Date().getFullYear() ? +y : null;
}
/** "2021-09-17" from a date, with or without its hour. */
export const dayOf = (v: unknown): string | null => /^\d{4}-\d\d-\d\d/.exec(String(v ?? ''))?.[0] ?? null;
const FROM_DIAMETER = 'calculé d’après le diamètre';
function point(r: Row, who: string): [number, number] {
  const g = r.geo_point_2d as { lon?: number; lat?: number } | null;
  if (typeof g?.lon !== 'number' || typeof g.lat !== 'number') throw new Error(`${who} : arbre sans position`);
  return [g.lon, g.lat];
}
/** "Genus" + "species" + "cultivar" as one name; the cultivar without the quotes and "cv." of the source. */
function named(genus: unknown, species: unknown, cultivar?: unknown): string | null {
  const g = text(genus);
  if (!g) return null;
  const c = text(cultivar)?.replace(/^cv\.?\s*/i, '').replace(/^['’‘"]+|['’‘"]+$/g, '').trim();
  return [g, text(species)?.toLowerCase(), c && `'${c}'`].filter(Boolean).join(' ');
}

/** Opendatasoft portals: everything in the box, in one file. */
const portal = (who: string, host: string, set: string, select: string, place = 'geo_point_2d') => async (b: LonLatBox): Promise<Row[]> => {
  const q = new URLSearchParams({ where: `in_bbox(${place},${b.s},${b.w},${b.n},${b.e})`, select });
  const rows = await json(who, `https://${host}/api/explore/v2.1/catalog/datasets/${set}/exports/json?${q}`);
  if (!Array.isArray(rows)) throw new Error(`${who} : réponse inattendue`);
  return rows as Row[];
};

/** "6-10 m". The first class of a list has no lower limit worth drawing. */
const classed = (v: unknown): HeightRange | null => { const m = /^(\d+)-(\d+) m$/.exec(text(v) ?? ''); return m ? { min: +m[1], max: +m[2] } : null; };
/** Toulouse: "2 - 7 à 12m", "1 - < à 7m", "4 - > à 20m". */
function toulouse(v: unknown): HeightRange | null {
  const s = (text(v) ?? '').replace(/^\d - /, '');
  const [a, b] = (s.match(/\d+/g) ?? []).map(Number);
  return a === undefined ? null : s.startsWith('<') ? { min: 0, max: a } : s.startsWith('>') ? { min: a, max: null } : b ? { min: a, max: b } : null;
}

const GONE = /^(souche|emplacement)/i;
/** Nantes. Said too of a tree OpenStreetMap shows at such a place. */
export const TO_QUALIFY = 'La ville classe cet emplacement « à qualifier » : à vérifier sur place.';
const vacant = (lonLat: [number, number], more: { unsure?: boolean; what?: string; seen?: unknown; gone?: unknown } = {}): Vacant => {
  const [seen, gone] = [dayOf(more.seen), dayOf(more.gone)];
  return { vacant: true, lonLat, ...(more.unsure && { unsure: true }), ...(more.what && { what: more.what }), ...(seen && { seen }), ...(gone && { gone }) };
};
const stump = (genus: unknown): { what?: string } => (/^souche/i.test(text(genus) ?? '') ? { what: 'une souche' } : {});

const ACCENTS: [RegExp, string][] = [[/\btete/g, 'tête'], [/\btetard/g, 'têtard'], [/\bd une\b/g, 'd’une'], [/mutilee/, 'mutilée'], [/delaissee/, 'délaissée'], [/reduite securite/, 'réduite (sécurité)'], [/architecturees/, 'architecturées'],
  [/ecologique/, 'écologique'], [/^emondage/, 'émondage'], [/^chandelle niche/, 'chandelle, niche']];
/** The published pruning form, in its own words. Only a free or half-free tree has a crown that follows its trunk. */
export function formOf(v: unknown): Form | null {
  let s = (text(v) ?? '').replace(/^\d+ - /, '').replace(/_/g, ' ').toLowerCase().trim();
  if (!s || /^(sans (arbre|objet)|non renseign)/.test(s)) return null;
  for (const [a, b] of ACCENTS) s = s.replace(a, b);
  // Reduced heads let grow again are half-free today; "contenu" and "unilatéral" are still held, on all sides or on one.
  return { label: s, cut: !/^((port )?libre|naturelle|semi.libre( issu d’une conversion)?|cépée|demi.tige)$/.test(s) };
}
/** "Jeune (arbre)Adulte" is what Paris writes for a young adult. */
export function stageOf(v: unknown): string | null {
  const s = (text(v) ?? '').replace(/^\d+ - /, '').replace(/\(arbre\)/i, ' ').replace(/\s+/g, ' ').toLowerCase().trim();
  return !s || /sans objet|non renseign/.test(s) ? null : s === 'senescent' ? 'sénescent' : s;
}

/** Several stems from one stump: told besides the form. */
const coppice = (f: Form | null, is: boolean): Form | null => (is ? (f ? { ...f, label: `${f.label}, cépée` } : formOf('cépée')) : f);
const BORDEAUX_EMPTY = 'une souche, un arbre mort ou un emplacement vide';

export const REGISTERS: Register[] = [
  {
    id: 'paris', owner: 'Ville de Paris', credit: 'Ville de Paris, « Les arbres », ODbL', page: 'https://opendata.paris.fr/explore/dataset/les-arbres/',
    box: { w: 2.224, s: 48.815, e: 2.47, n: 48.903 }, osmKeys: ['ref:FR:Paris:arbre'],
    note: 'Arbres gérés par la Ville : rues, jardins, écoles, cimetières. Hauteurs souvent arrondies à 5 m.',
    ask: portal('Ville de Paris', 'opendata.paris.fr', 'les-arbres', 'idbase,geo_point_2d,libellefrancais,genre,espece,varieteoucultivar,circonferenceencm,hauteurenm,stadedeveloppement,remarquable'),
    read: (r) => {
      const id = String(r.idbase);
      return { id: `paris:${id}`, ref: id, lonLat: point(r, 'Ville de Paris'), latin: named(r.genre, r.espece, r.varieteoucultivar), french: text(r.libellefrancais),
        height: metres(r.hauteurenm), girth: between(r.circonferenceencm, 1, 900), stage: stageOf(r.stadedeveloppement), remarkable: r.remarquable === 'OUI' };
    },
    honours: async (b) => {
      const rows = await portal('Ville de Paris, arbres remarquables', 'opendata.paris.fr', 'arbresremarquablesparis', 'arbres_idbase,com_resume,com_qualification_rem,com_url_pdf', 'geom_x_y')(b);
      return new Map(rows.map((r) => [String(r.arbres_idbase), { why: text(r.com_resume) ?? text(r.com_qualification_rem), link: /^https:\/\//.test(text(r.com_url_pdf) ?? '') ? text(r.com_url_pdf) : null }]));
    },
    years: async (b) => {
      const rows = await portal('Ville de Paris, dates de plantation', 'opendata.paris.fr', 'arbres-plantes-hors-peuplement-forestier', 'idbase,dateplantation')(b);
      return new Map(rows.flatMap((r): [string, number][] => { const y = yearOf(r.dateplantation); return y ? [[String(r.idbase), y]] : []; }));
    },
  },
  {
    id: 'lyon', owner: 'Métropole de Lyon', credit: 'Métropole de Lyon, « Arbres d’alignement », Licence Ouverte 2.0', page: 'https://data.grandlyon.com/portail/fr/jeux-de-donnees/arbres-alignement-metropole-lyon/',
    box: { w: 4.69, s: 45.56, e: 5.07, n: 45.95 }, osmKeys: [],
    note: 'Arbres d’alignement des voies et places de la Métropole : ni parcs, ni arbres privés.',
    ask: async (b) => {
      const q = new URLSearchParams({
        SERVICE: 'WFS', VERSION: '2.0.0', REQUEST: 'GetFeature', TYPENAMES: 'metropole-de-lyon:abr_arbres_alignement.abrarbre', OUTPUTFORMAT: 'application/json', SRSNAME: 'EPSG:4326',
        BBOX: `${[b.s, b.w, b.n, b.e].join(',')},urn:ogc:def:crs:EPSG::4326`,
      });
      const j = (await json('Métropole de Lyon', `https://data.grandlyon.com/geoserver/metropole-de-lyon/ows?${q}`)) as { features?: { geometry: { coordinates: [number, number] } | null; properties: Row }[]; numberMatched?: number };
      if (!Array.isArray(j.features) || j.numberMatched !== j.features.length) throw new Error('Métropole de Lyon : réponse incomplète');
      return j.features.map((f) => ({ ...f.properties, geo_point_2d: f.geometry && { lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] } }));
    },
    read: (r) => {
      const at = point(r, 'Métropole de Lyon');
      if (GONE.test(text(r.genre) ?? '') || (r.architecture === 'Sans arbre' && !text(r.genre))) return vacant(at, { ...stump(r.genre), seen: r.datereleve });
      const raw: RawTree = {
      id: `lyon:${String(r.identifiant)}`, ref: String(r.identifiant), lonLat: at, latin: named(r.genre, r.espece, r.variete), french: text(r.essencefrancais),
      height: metres(r.hauteurtotale_m), girth: between(r.circonference_cm, 1, 900), crown: between(r.diametrecouronne_m, 0.5, 40),
      planted: yearOf(r.dateplantation), form: formOf(r.architecture),
      };
      // A species, sometimes sizes, and "no tree": probably felled, its last description left in place.
      return r.architecture === 'Sans arbre' ? { ...raw, height: null, girth: null, crown: null, doubtful: true, note: 'Le registre indique « sans arbre » tout en nommant une essence : abattu ou pas encore planté, à vérifier sur place.' } : raw;
    },
  },
  {
    id: 'bordeaux', owner: 'Bordeaux Métropole', credit: 'Bordeaux Métropole, « Patrimoine arboré », Licence Ouverte', page: 'https://opendata.bordeaux-metropole.fr/explore/dataset/ec_arbre_p/',
    box: { w: -0.9, s: 44.7, e: -0.43, n: 45.06 }, osmKeys: ['ref:FR:bordeaux:tree'],
    note: 'Arbres gérés par Bordeaux Métropole et ses communes ; souches et arbres morts non comptés.',
    empties: BORDEAUX_EMPTY,
    ask: portal('Bordeaux Métropole', 'opendata.bordeaux-metropole.fr', 'ec_arbre_p', 'gid,geo_point_2d,nom_francais,espece,classe,statut,hauteur,circonference_tronc,diametre_couronne,date_plantation,date_disparition,statut_patrimonial,forme,cepee,stade_developpement'),
    read: (r) => (r.statut === 'PROJET' ? null : /^(SOUCHE|MORT)$/.test(text(r.statut) ?? '') || text(r.date_disparition) ? vacant(point(r, 'Bordeaux Métropole'), { what: BORDEAUX_EMPTY, gone: r.date_disparition }) : {
      id: `bordeaux:${String(r.gid)}`, ref: String(r.gid), lonLat: point(r, 'Bordeaux Métropole'), latin: text(r.espece), french: text(r.nom_francais),
      height: metres(r.hauteur), girth: between(r.circonference_tronc, 1, 900), crown: between(r.diametre_couronne, 0.5, 40), planted: yearOf(r.date_plantation),
      leaf: r.classe === 'Conifère' ? 'conifere' : r.classe === 'Feuillu' ? 'feuillu' : null, remarkable: /REMARQUABLE|MONUMENT/.test(String(r.statut_patrimonial ?? '')),
      form: coppice(formOf(r.forme), r.cepee === true || r.cepee === 'true'), stage: stageOf(r.stade_developpement),
    }),
  },
  {
    id: 'nantes', owner: 'Nantes Métropole', credit: 'Nantes Métropole et Ville de Nantes, « Patrimoine arboré », Licence Ouverte', page: 'https://data.nantesmetropole.fr/explore/dataset/244400404_patrimoine-arbore-nantes-metropole/',
    box: { w: -1.87, s: 47.06, e: -1.31, n: 47.38 }, osmKeys: [],
    note: 'Hauteurs publiées par classes. Couronnes estimées par la ville. Souches et emplacements vides non comptés.',
    girths: FROM_DIAMETER,
    ask: portal('Nantes Métropole', 'data.nantesmetropole.fr', '244400404_patrimoine-arbore-nantes-metropole', 'id_emplacement,geo_point_2d,lib_genre,lib_espece,variete,lib_hauteur_totale,diametre,diametre_estime_couronne,annee_plantation,statut,lib_stade_developpement,date_inventaire'),
    crowns: 'estimée par la ville',
    read: (r) => (GONE.test(text(r.lib_genre) ?? '') ? vacant(point(r, 'Nantes Métropole'), { ...stump(r.lib_genre), seen: r.date_inventaire }) : !text(r.lib_genre) && r.statut !== 'Planté' ? vacant(point(r, 'Nantes Métropole'), { unsure: true }) : {
      id: `nantes:${String(r.id_emplacement)}`, ref: String(r.id_emplacement), lonLat: point(r, 'Nantes Métropole'), latin: named(r.lib_genre, r.lib_espece, r.variete),
      height: classed(r.lib_hauteur_totale), girth: around(between(r.diametre, 1, 290)), crown: between(r.diametre_estime_couronne, 0.5, 40), planted: yearOf(r.annee_plantation), stage: stageOf(r.lib_stade_developpement), note: r.statut === 'A qualifier' ? TO_QUALIFY : null,
    }),
  },
  {
    id: 'toulouse', owner: 'Toulouse Métropole', credit: 'Toulouse Métropole, « Arbres urbains », Licence Ouverte 2.0', page: 'https://data.toulouse-metropole.fr/explore/dataset/arbres-urbains/',
    box: { w: 1.18, s: 43.45, e: 1.65, n: 43.79 }, osmKeys: [],
    note: 'Ni tronc ni couronne publiés ; hauteur par classes, pour un arbre sur deux environ.',
    ask: portal('Toulouse Métropole', 'data.toulouse-metropole.fr', 'arbres-urbains', 'id,geo_point_2d,genre,espece,cultivar_variete,hauteur_approx_forestry,remarquable,date_plantation,forme,stade_dev'),
    read: (r) => ({
      id: `toulouse:${String(r.id)}`, ref: String(r.id), lonLat: point(r, 'Toulouse Métropole'), latin: named(r.genre, r.espece, r.cultivar_variete),
      height: toulouse(r.hauteur_approx_forestry), planted: yearOf(r.date_plantation), remarkable: !!text(r.remarquable), form: formOf(r.forme), stage: stageOf(r.stade_dev),
    }),
  },
  {
    id: 'strasbourg', owner: 'Ville de Strasbourg', credit: 'Ville et Eurométropole de Strasbourg, « Patrimoine arboré », Licence Ouverte 2.0', page: 'https://data.strasbourg.eu/explore/dataset/patrimoine_arbore/',
    box: { w: 7.66, s: 48.48, e: 7.85, n: 48.66 }, osmKeys: ['ref'],
    note: 'Arbres gérés par la Ville de Strasbourg.', girths: FROM_DIAMETER,
    ask: portal('Ville de Strasbourg', 'data.strasbourg.eu', 'patrimoine_arbore', 'num_arbre,geo_point_2d,genre,si_essence,si_hauteur,si_largeur_couronne,si_diametre_fut'),
    read: (r) => ({
      id: `strasbourg:${String(r.num_arbre)}`, ref: String(r.num_arbre), lonLat: point(r, 'Ville de Strasbourg'), latin: text(r.si_essence) ?? text(r.genre),
      height: metres(r.si_hauteur), girth: around(between(r.si_diametre_fut, 1, 290)), crown: between(r.si_largeur_couronne, 0.5, 40),
    }),
  },
  {
    id: 'rennes', owner: 'Rennes Métropole', credit: 'Rennes Métropole, « Arbres sur l’espace public », ODbL', page: 'https://data.rennesmetropole.fr/explore/dataset/arbre/',
    box: { w: -1.94, s: 47.94, e: -1.42, n: 48.33 }, osmKeys: [],
    note: 'Dans la métropole, plus d’un arbre sur deux est publié sans essence.', empties: 'un arbre abattu',
    ask: portal('Rennes Métropole', 'data.rennesmetropole.fr', 'arbre', 'id,geo_point_2d,nom_commun,genre,espece,variete,circonference,hauteur,houppier,date_plantation,abattu,type_taille'),
    read: (r) => (r.abattu === 1 ? vacant(point(r, 'Rennes Métropole'), { what: 'un arbre abattu' }) : {
      id: `rennes:${String(r.id)}`, ref: String(r.id), lonLat: point(r, 'Rennes Métropole'), latin: named(r.genre, r.espece, r.variete), french: text(r.nom_commun),
      height: metres(r.hauteur), girth: between(r.circonference, 1, 900), crown: between(r.houppier, 0.5, 40), planted: yearOf(r.date_plantation), form: formOf(r.type_taille),
    }),
  },
];

export const registerOf = (id: string | null): Register | null => REGISTERS.find((r) => r.id === id) ?? null;
/** The register to ask for this area; the nearest when two overlap. */
export function registerFor(b: LonLatBox): Register | null {
  const [x, y] = [(b.w + b.e) / 2, (b.s + b.n) / 2];
  const far = ({ box: k }: Register) => Math.hypot(x - (k.w + k.e) / 2, y - (k.s + k.n) / 2);
  return REGISTERS.filter(({ box: k }) => k.w < b.e && k.e > b.w && k.s < b.n && k.n > b.s).sort((a, c) => far(a) - far(c))[0] ?? null;
}
