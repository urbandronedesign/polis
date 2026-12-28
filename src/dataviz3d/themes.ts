/**
 * What can be read on the model, one theme at a time. A theme is a layer of the main map (`src/map-layers`): same data,
 * same classes, same colours. Added here: the form it takes in 3D, how wide the ground must be, and how fine it really is.
 * Pure.
 */

import { ageClass, AGES, heightClass, HEIGHTS, useClass, USES, type Klass } from '../context/classes';
import type { MapBuilding } from '../context/data';
import { YEAR } from '../context/themes/environnement/air';
import { existsIn, layerById } from '../map-layers/registry';

/** Half sides of the ground shown (m): the workshop's own model, and a square kilometre. */
export const EXTENTS = { site: 200, quartier: 500 } as const;
export type Extent = keyof typeof EXTENTS;
/** What the layers are asked for: half side of the square, the same as the main map, so that one answer serves both. */
export const GROUPS = ['Bâtiments', 'Habitants', 'Air, bruit, nature', 'Sol et eau', 'Règles du plan', 'Se déplacer'] as const;

export interface Theme {
  id: string;
  group: (typeof GROUPS)[number];
  title: string;
  /** Colour goes on the buildings only when the datum is known building by building. All else lies on the ground. */
  form: 'batiments' | 'sol';
  /** The first is the one it opens with. The site only for what bears 1:1000 or closer (src/map-layers/catalog.ts). */
  extents: Extent[];
  /** How fine it really is, in one sentence. */
  grain: string;
  /** The value holds for a whole square or zone: it can be read through a roof. Else only where the ground is seen. */
  zone?: boolean;
  classes?: Klass[];
  of?(b: MapBuilding): string;
  /** The one thing that would be misread. Always in sight, not in the closed details. */
  warn: string;
  /** Year the data speak of, for the subtitle. Without it: the year they were served. */
  year?: string;
  /** Texts of the plan are written on the model. */
  names?: true;
  /** Said in bold, always in sight. */
  advice?: string;
}

/** design/MASTER.md §5: under everything that comes from a PLU. */
export const ADVICE = 'Aide à la décision, pas un avis juridique. Vérifiez chaque règle dans le document officiel.';
export const SLOPE = 'pente';

export const THEMES: Theme[] = [
  { id: 'bati-usages', group: 'Bâtiments', title: 'Usages', form: 'batiments', extents: ['site', 'quartier'], classes: USES, of: useClass, warn: 'Deux usages au plus par bâtiment, sans dire lequel domine ni à quel étage.', grain: 'Une valeur par bâtiment, deux usages au plus. Pas d’usage par étage.' },
  { id: 'bati-hauteurs', group: 'Bâtiments', title: 'Hauteurs', form: 'batiments', extents: ['site', 'quartier'], classes: HEIGHTS, of: heightClass, warn: 'Hauteur existante jusqu’à la gouttière, toit non compté : ce n’est pas une règle.', grain: 'Une valeur par bâtiment, du sol à la gouttière.' },
  { id: 'bati-epoques', group: 'Bâtiments', title: 'Époques de construction', form: 'batiments', extents: ['site', 'quartier'], classes: AGES, of: ageClass, warn: 'Dates des fichiers fonciers, souvent arrondies : à vérifier avant de dater un immeuble.', grain: 'Une date par bâtiment, souvent approchée.' },
  { id: 'bati-densite', group: 'Bâtiments', title: 'Sol couvert par le bâti', form: 'sol', extents: ['quartier'], zone: true, warn: 'Ce n’est pas l’emprise au sol du PLU, qui se calcule sur la parcelle.', grain: 'Une valeur par carré de 100 m, rues et cours comprises.' },
  { id: 'pop-densite', group: 'Habitants', title: 'Densité de population', form: 'sol', extents: ['quartier'], zone: true, warn: 'Moyenne d’un carré entier : elle ne dit rien d’un immeuble.', grain: 'Une valeur par carré de 200 m, jamais par immeuble.' },
  { id: 'pop-jeunes', group: 'Habitants', title: 'Moins de 18 ans', form: 'sol', extents: ['quartier'], zone: true, warn: 'Moyenne d’un carré entier : elle ne dit rien d’un immeuble.', grain: 'Une valeur par carré de 200 m, jamais par immeuble.' },
  { id: 'pop-ages', group: 'Habitants', title: '65 ans et plus', form: 'sol', extents: ['quartier'], zone: true, warn: 'Moyenne d’un carré entier : elle ne dit rien d’un immeuble.', grain: 'Une valeur par carré de 200 m, jamais par immeuble.' },
  { id: 'pop-menages', group: 'Habitants', title: 'Personnes vivant seules', form: 'sol', extents: ['quartier'], zone: true, warn: 'Moyenne d’un carré entier : elle ne dit rien d’un immeuble.', grain: 'Une valeur par carré de 200 m, jamais par immeuble.' },
  { id: 'prix-appartements', group: 'Habitants', title: 'Prix de vente des appartements', form: 'sol', extents: ['quartier'], zone: true, warn: 'Médiane de tout le secteur cadastral : ni le prix du terrain, ni celui d’un immeuble ou d’un logement.', grain: 'Une valeur par section du cadastre, à partir de 11 ventes en trois ans. Jamais par immeuble.', names: true },
  { id: 'bruit-lden', group: 'Air, bruit, nature', title: 'Bruit routier, jour et nuit', form: 'sol', extents: ['quartier'], warn: 'Seules les grandes voies sont calculées : une rue blanche n’est pas une rue calme.', year: 'cartes de 2022', grain: 'Calcul dehors, pour un point à 4 m au-dessus du sol, dessiné sur le sol. Aucune valeur par façade ni par étage.' },
  { id: 'bruit-ln', group: 'Air, bruit, nature', title: 'Bruit routier, la nuit', form: 'sol', extents: ['quartier'], warn: 'Seules les grandes voies sont calculées : une rue blanche n’est pas une rue calme.', year: 'cartes de 2022', grain: 'Calcul dehors, pour un point à 4 m au-dessus du sol, dessiné sur le sol. Aucune valeur par façade ni par étage.' },
  { id: 'no2', group: 'Air, bruit, nature', title: 'Air : dioxyde d’azote (NO₂)', form: 'sol', extents: ['quartier'], warn: 'Calculé, pas mesuré ici : une moyenne d’un an ne dit rien d’un jour ni d’une heure.', year: `année ${YEAR}`, grain: 'Calcul sur des carrés de 12,5 m, puis interpolé entre leurs centres. Aucune valeur par étage.' },
  { id: 'formes-chaleur', group: 'Air, bruit, nature', title: 'Forme urbaine et chaleur', form: 'sol', extents: ['quartier'], zone: true, warn: 'Un type de forme urbaine, pas une température : aucun degré n’est mesuré ici.', grain: 'Zones de la taille d’un îlot, à lire au 1:10 000 ou de plus loin. Aucune valeur par immeuble.', names: true },
  { id: 'espaces-verts', group: 'Air, bruit, nature', title: 'Parcs et jardins', form: 'sol', extents: ['quartier', 'site'], warn: 'Relevé de volontaires : un jardin qui n’est pas dessiné peut exister.', grain: 'Contours dessinés par des volontaires, le plus souvent sur photo aérienne.' },
  { id: SLOPE, group: 'Sol et eau', title: 'Pente du sol', form: 'sol', extents: ['site'], warn: 'Moyenne sur 15 m : une marche, un quai ou un talus court n’y paraît pas.', grain: 'Pente moyenne sur 15 m, d’après une altitude tous les 2,5 m.' },
  { id: 'inondation-plan', group: 'Sol et eau', title: 'Inondation : plan réglementaire', form: 'sol', extents: ['quartier'], zone: true, warn: 'Blanc ne veut pas dire « aucun risque » : lisez le règlement du plan.', grain: 'Limites du plan de prévention, à lire au 1:2 000 ou de plus loin.', names: true, advice: ADVICE },
  { id: 'inondation-alea', group: 'Sol et eau', title: 'Inondation : zones inondables', form: 'sol', extents: ['quartier'], zone: true, warn: 'Blanc ne veut pas dire « aucun risque » : tout n’a pas été étudié.', grain: 'Étude à l’échelle d’une ville, à lire au 1:5 000 ou de plus loin ; l’enveloppe approchée est au 1:100 000.' },
  { id: 'sol-carrieres', group: 'Sol et eau', title: 'Carrières et mouvements de terrain', form: 'sol', extents: ['quartier'], zone: true, warn: 'Blanc ne veut pas dire « aucune cavité » : l’inventaire est incomplet.', grain: 'Inventaire à l’échelle d’un quartier, à lire au 1:5 000 ou de plus loin.' },
  { id: 'plu-hauteurs', group: 'Règles du plan', title: 'Hauteurs inscrites au plan', form: 'sol', extents: ['site'], zone: true, warn: 'Texte du plan, pas une règle confirmée : d’autres articles peuvent changer cette hauteur.', grain: 'Zones et lignes du plan, telles que publiées.', names: true, advice: ADVICE },
  { id: 'transports-a-pied', group: 'Se déplacer', title: 'Temps à pied depuis la parcelle', form: 'sol', extents: ['quartier'], zone: true, warn: 'Temps approchés, sans la pente, les feux ni la descente aux quais.', grain: 'Par les rues, à 4 km/h, sans la pente ni les feux. Limites approchées.' },
];
export const themeById = (id: string): Theme | undefined => THEMES.find((t) => t.id === id);
/** Where its source exists. */
export const offered = (codeInsee: string): Theme[] => THEMES.filter((t) => { const l = layerById(t.id); return !l || existsIn(l, codeInsee); });
