/**
 * The published values of one building, each with its source and how it is known. What is not published stays « non
 * renseigné », what did not arrive « non récupéré ». Two sources that disagree are both shown: Polis does not choose. Pure.
 */

import type { Building, Group } from './load';

/** `mesuré`: read on the ground or in the heights. `déclaré`: written by an owner, a town or an expert, not checked. `calculé`: by Polis, from the values above. */
export type Kind = 'mesuré' | 'déclaré' | 'estimé' | 'calculé';
export interface Fact { text: string; kind: Kind; source: string; note?: string }
export interface Row { label: string; facts: Fact[]; /** Said when there is no fact, or beside them. */ missing?: string }

/** Heights of the roof read in the LiDAR (volume/lod2.ts), one per piece of the building. */
export interface Measured { area: number; gutter: number; ridge: number | null }

export const TOPO_SOURCE = 'IGN, BD TOPO';
export const BDNB_SOURCE = 'CSTB, BDNB';
export const LIDAR_SOURCE = 'IGN, LiDAR HD';
export const SOURCES = 'IGN, BD TOPO et LiDAR HD ; cadastre, DGFiP ; CSTB, BDNB, avec les diagnostics de l’ADEME. Licence Ouverte 2.0.';
export const bdnbDate = (asked: string | null): string => (asked ? `BDNB : millésime non indiqué par le service ; demandée le ${asked.split('-').reverse().join('/')}.` : 'BDNB : non récupérée.');
export const NONE = 'non renseigné';
export const LOST = 'non récupéré';

export const fr = (v: number, d = 0): string => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−');
/** No false precision: an approximate volume to the nearest 10 m³, 100 m³ above 5,000. */
export const roundVolume = (v: number): number => { const step = v >= 5000 ? 100 : v >= 100 ? 10 : 1; return Math.round(v / step) * step; };

const year = (v: string | number | null | undefined): number | null => {
  const y = Number(/^\d{4}/.exec(String(v ?? ''))?.[0]);
  return y >= 1000 && y <= new Date().getFullYear() + 1 ? y : null;
};
/** The tax files' code: up to two materials, one digit each. "0": not declared. */
const WALLS: Record<string, string> = { 1: 'pierre', 2: 'meulière', 3: 'béton', 4: 'briques', 5: 'aggloméré', 6: 'bois', 9: 'autre' };
const ROOFS: Record<string, string> = { 1: 'tuiles', 2: 'ardoises', 3: 'zinc ou aluminium', 4: 'béton', 9: 'autre' };
export const materials = (code: string | null | undefined, names: Record<string, string>): string | null =>
  [...new Set((code ?? '').split('').map((d) => names[d]).filter(Boolean))].join(' et ') || null;
const words = (v: string | null | undefined): string | null => {
  const t = (v ?? '').trim();
  return !t || /ind[ée]termin|inconnu|non renseign/i.test(t) ? null : t.toLowerCase();
};
const positive = (v: number | null | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null);
const many = (v: number, one: string, more = `${one}s`): string => `${fr(v)} ${v > 1 ? more : one}`;
/** Zero is an answer here: a workshop or an office has no dwelling. Elsewhere (year, floors, height) it means that nothing was given. */
const homes = (v: number | null | undefined): string | null => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? many(v, 'logement') : null);
const range = (list: number[]): string => {
  const [a, b] = [fr(Math.min(...list), 1), fr(Math.max(...list), 1)];
  return a === b ? `${a} m` : `de ${a} à ${b} m`;
};

export interface Given {
  building: Building;
  /** Null: none matches. `undefined`: the BDNB did not answer. */
  group: Group | null | undefined;
  /** Buildings of the parcel that the same BDNB group covers. */
  shared: number;
  /** Null until every piece has been read in the LiDAR. */
  measured: Measured[] | null;
}

export function rowsOf({ building, group, shared, measured }: Given): Row[] {
  const { topo, area, onParcel } = building;
  const lost = group === undefined ? `BDNB : ${LOST}` : undefined;
  const all = shared > 1 ? `valeur commune à ${shared} bâtiments de la parcelle` : undefined;
  const row = (label: string, facts: (Fact | null | false)[], bdnb = true): Row => ({ label, facts: facts.filter((f): f is Fact => !!f), missing: bdnb ? lost : undefined });
  const declared = (text: string | null, source: string, note?: string): Fact | null => (text ? { text, kind: 'déclaré', source, note } : null);
  const g = group ?? null;

  const [y1, y2, y3] = [year(topo.date_d_apparition), year(g?.annee_construction), year(g?.annee_construction_dpe)];
  const [f1, f2] = [positive(topo.nombre_d_etages), positive(g?.nb_niveau)];
  const height = positive(topo.hauteur);
  const guessed = /interpol|estim/i.test(topo.methode_d_acquisition_altimetrique ?? '');
  const off = positive(topo.precision_altimetrique);
  // A count common to several buildings says nothing of the height of this one's floors.
  const floors = f1 ?? (shared > 1 ? null : f2);
  const lidar = measured?.length ? measured : null;
  const lidarVolume = lidar?.reduce((s, m) => s + m.area * m.gutter, 0);
  const tall = lidar ? lidarVolume! / lidar.reduce((s, m) => s + m.area, 0) : height;

  const volume = (): Fact | null => {
    if (lidar) return { text: `environ ${fr(roundVolume(lidarVolume!))} m³`, kind: 'calculé', source: `Polis, d’après ${LIDAR_SOURCE} et ${TOPO_SOURCE}`, note: 'emprise × hauteur jusqu’à la gouttière ; combles et sous-sol non comptés' };
    if (!height) return null;
    const span = off && off < height ? ` ; avec l’écart possible sur la hauteur, de ${fr(roundVolume(area * (height - off)))} à ${fr(roundVolume(area * (height + off)))} m³` : '';
    return { text: `environ ${fr(roundVolume(area * height))} m³`, kind: 'calculé', source: `Polis, d’après ${TOPO_SOURCE}`, note: `${fr(area)} m² × ${fr(height, 1)} m, jusqu’à la gouttière ; combles et sous-sol non comptés${span}` };
  };
  const uses = [topo.usage_1, topo.usage_2].map(words).filter((u): u is string => !!u && u !== 'indifférencié');
  const label = /^[A-G]$/.test(g?.classe_bilan_dpe ?? '') ? g!.classe_bilan_dpe! : null;
  const filed = g?.date_reception_dpe && !Number.isNaN(Date.parse(g.date_reception_dpe)) ? new Date(g.date_reception_dpe).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : null;

  return [
    row('Année de construction', [
      declared(y1 ? String(y1) : null, TOPO_SOURCE), declared(y2 ? String(y2) : null, BDNB_SOURCE, all),
      declared(y3 ? String(y3) : null, `${BDNB_SOURCE}, diagnostic d’énergie`, 'souvent approchée'),
    ]),
    row('Murs', [
      declared(materials(topo.materiaux_des_murs, WALLS), TOPO_SOURCE), declared(words(g?.mat_mur_txt), BDNB_SOURCE, all),
      declared(words(g?.materiaux_structure_mur_exterieur), `${BDNB_SOURCE}, diagnostic d’énergie`),
    ]),
    row('Toit', [declared(materials(topo.materiaux_de_la_toiture, ROOFS), TOPO_SOURCE), declared(words(g?.mat_toit_txt), BDNB_SOURCE, all)]),
    row('Niveaux', [
      declared(f1 ? many(f1, 'niveau', 'niveaux') : null, TOPO_SOURCE, 'avec le rez-de-chaussée'), declared(f2 ? many(f2, 'niveau', 'niveaux') : null, BDNB_SOURCE, all),
    ]),
    row('Hauteur', [
      !!lidar && { text: `${range(lidar.map((m) => m.gutter))} à la gouttière`, kind: 'mesuré', source: LIDAR_SOURCE, note: lidar.some((m) => m.ridge !== null) ? `point le plus haut : ${fr(Math.max(...lidar.map((m) => m.ridge ?? 0)), 1)} m` : undefined },
      !!height && { text: `${fr(height, 1)} m à la gouttière`, kind: guessed ? 'estimé' : 'mesuré', source: TOPO_SOURCE, note: off ? `à ${fr(off, 1)} m près` : 'précision non renseignée' },
    ], false),
    row('Hauteur moyenne d’un niveau', [!!floors && !!tall && { text: `environ ${fr(tall / floors, 1)} m`, kind: 'calculé', source: 'Polis', note: `${fr(tall, 1)} m à la gouttière ÷ ${many(floors, 'niveau déclaré', 'niveaux déclarés')}, planchers compris. ${tall / floors < 2 || tall / floors > 6 ? 'Douteux : la hauteur et le nombre de niveaux ne vont pas ensemble. ' : ''}À mesurer sur place` }], false),
    row('Emprise au sol', [{
      text: `${fr(area)} m²`, kind: 'calculé', source: `Polis, sur le contour de ${TOPO_SOURCE}`,
      note: `cours déduites${area - onParcel > Math.max(5, 0.05 * area) ? ` ; ${fr(onParcel)} m² sur la parcelle : ce contour réunit sans doute plusieurs immeubles, ou dépasse la limite` : ''}. Ce n’est pas l’emprise au sens du PLU`,
    }], false),
    row('Volume approché', [volume()], false),
    row('Usage', [
      declared(uses.join(', puis ') || null, TOPO_SOURCE), declared(words(g?.usage_principal_bdnb_open), BDNB_SOURCE, all),
    ]),
    row('Logements', [
      declared(homes(topo.nombre_de_logements), TOPO_SOURCE), declared(homes(g?.nb_log), BDNB_SOURCE, all),
    ]),
    row('Étiquette énergie', [
      !!label && {
        text: `classe ${label}`, kind: 'estimé', source: `ADEME, par la BDNB`,
        note: [g!.type_batiment_dpe === 'appartement' ? 'diagnostic d’un appartement, pas de tout l’immeuble' : g!.type_batiment_dpe ? `diagnostic : ${g!.type_batiment_dpe}` : '', filed ? `déposé en ${filed}` : 'date non renseignée', all ?? ''].filter(Boolean).join(' ; '),
      },
    ]),
  ];
}

/** What to beware of for this building, in words. */
export function warnings({ building, group, shared }: Given): string[] {
  const { topo } = building;
  const out: string[] = [];
  if (group === null) out.push('La BDNB n’a pas de fiche qui se superpose à ce bâtiment.');
  if (group?.contient_fictive_geom_groupe) out.push('Le contour donné par la BDNB est fictif : ses valeurs peuvent décrire un autre bâtiment.');
  if (group && shared < 2 && positive(group.s_geom_groupe) && Math.abs(group.s_geom_groupe! - building.area) > 0.3 * Math.max(group.s_geom_groupe!, building.area))
    out.push(`La BDNB décrit un bâtiment de ${fr(group.s_geom_groupe!)} m² au sol, la BD TOPO un contour de ${fr(building.area)} m² : les deux fiches ne parlent peut-être pas du même ensemble.`);
  if (group?.fiabilite_cr_adr_niv_1 && !/^données croisées à l.adresse fiables$/.test(group.fiabilite_cr_adr_niv_1)) out.push(`Rapprochement fait par la BDNB : « ${group.fiabilite_cr_adr_niv_1} ».`);
  if (topo.construction_legere) out.push('Construction légère, d’après la BD TOPO.');
  if (topo.etat_de_l_objet && topo.etat_de_l_objet !== 'En service') out.push(`État d’après la BD TOPO : ${topo.etat_de_l_objet.toLowerCase()}.`);
  return out;
}
