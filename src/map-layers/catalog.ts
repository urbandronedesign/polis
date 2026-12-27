/**
 * What the map does not need but the other views will: where each layer can be drawn, from which scale, what kind of
 * knowledge it is, its licence and its weight. One entry per layer of `registry.ts`, checked by the tests. The boards
 * read the scale and "same" (design/pages/layers-strategy.md §2). Pure.
 */

/**
 * `producteur`: a model or statistics published by a producer (INSEE, noise, air). `calcul`: worked out by Polis.
 * `contribue`: written by volunteers (OpenStreetMap): neither official nor checked.
 */
export type Family = 'officiel' | 'mesure' | 'producteur' | 'contribue' | 'calcul' | 'etudiant' | 'importe' | 'regard';
/** `same`: same data, colours and legend as on the map. `other`: the subject is there, drawn by other code. `could`: possible, not built. `no`: would mislead or say nothing. */
export type Drawn = 'same' | 'other' | 'could' | 'no';
export type Where = 'plan' | 'volume' | 'coupe' | 'planche' | 'dxf';
export interface Entry {
  family: Family;
  /** Items of a second family in the same layer: OpenStreetMap beside a city's register, or outside Île-de-France. */
  also?: Family;
  /** Part of it that Polis estimates: must be drawn and named as such. */
  estimated?: string;
  /** ODbL: a copy of the data itself (DXF, GeoJSON) stays under ODbL. A picture only needs the credit. `mixte`: by item. `à confirmer`: not read at the source. */
  licence: 'LO' | 'ODbL' | 'mixte' | 'à confirmer';
  /** What is fetched or worked out when it is switched on: 1 light, 2 a second or two, 3 many seconds. */
  weight: 1 | 2 | 3;
  /** Closest view it bears, as 1:n. A professional judgement, not a limit set by the producer. */
  minScale: number;
  drawn: Record<Where, Drawn>;
}

const W = { s: 'same', o: 'other', c: 'could', n: 'no' } as const;
/** `places` in the order plan, volume, coupe, planche, dxf. */
const entry = (family: Family, licence: Entry['licence'], weight: Entry['weight'], minScale: number, places: string, more: Pick<Entry, 'also' | 'estimated'> = {}): Entry => {
  const [plan, volume, coupe, planche, dxf] = [...places].map((x) => W[x as keyof typeof W]);
  return { family, licence, weight, minScale, drawn: { plan, volume, coupe, planche, dxf }, ...more };
};

export const CATALOG: Record<string, Entry> = {
  'plu-zones': entry('officiel', 'LO', 1, 500, 'ccnsc'),
  'plu-prescriptions': entry('officiel', 'LO', 1, 500, 'ccnsc'),
  'plu-servitudes': entry('officiel', 'LO', 1, 500, 'cnnsc'),
  // In a section: only a height or a colour line whose rule the reader confirmed.
  'plu-hauteurs': entry('officiel', 'mixte', 1, 200, 'cncsn'),
  'plu-filets': entry('officiel', 'ODbL', 1, 200, 'occsc'),
  'plu-paris': entry('officiel', 'ODbL', 1, 500, 'cnnsc'),
  'inondation-plan': entry('officiel', 'mixte', 2, 2000, 'ccnsn'),
  'inondation-alea': entry('officiel', 'à confirmer', 2, 5000, 'nnnsn'),
  'inondation-nappe': entry('officiel', 'mixte', 2, 25000, 'nnnsn'),
  'sol-carrieres': entry('officiel', 'mixte', 2, 5000, 'nnnsn'),
  'sol-argiles': entry('officiel', 'LO', 2, 25000, 'nnnsn'),
  'sols-pollues': entry('officiel', 'à confirmer', 2, 2000, 'nnnsn'),
  'installations-classees': entry('officiel', 'à confirmer', 2, 2000, 'nnnsn'),
  'arrets-proches': entry('contribue', 'ODbL', 1, 1000, 'cocon'),
  'transports-arrets': entry('contribue', 'mixte', 2, 1000, 'cocsn', { also: 'officiel' }),
  'transports-a-pied': entry('producteur', 'mixte', 2, 5000, 'nonsn', { also: 'contribue' }),
  'transports-frequence': entry('officiel', 'mixte', 2, 1000, 'consn'),
  'transports-velo': entry('contribue', 'ODbL', 2, 1000, 'cccsn'),
  arbres: entry('mesure', 'mixte', 2, 200, 'ssssc', { also: 'contribue', estimated: 'couronnes, quand la source ne les donne pas (toujours à Paris)' }),
  'relief-courbes': entry('mesure', 'LO', 2, 500, 'oosso'),
  'bruit-lden': entry('producteur', 'LO', 2, 2000, 'nnnsn'),
  'bruit-ln': entry('producteur', 'LO', 2, 2000, 'nnnsn'),
  vegetation: entry('mesure', 'LO', 3, 500, 'cocsn'),
  'espaces-verts': entry('contribue', 'ODbL', 2, 1000, 'oonsn'),
  no2: entry('producteur', 'ODbL', 1, 2000, 'nnnsn'),
  'bati-pleins': entry('officiel', 'LO', 2, 500, 'oonso'),
  'bati-usages': entry('officiel', 'LO', 2, 1000, 'ccnsn'),
  'bati-hauteurs': entry('officiel', 'LO', 2, 500, 'ccosc'),
  'bati-densite': entry('calcul', 'LO', 2, 2000, 'nnnsn'),
  toits: entry('calcul', 'LO', 3, 500, 'cccno'),
  'bati-rues': entry('officiel', 'LO', 2, 500, 'ooosn'),
  'pop-densite': entry('producteur', 'LO', 1, 5000, 'nnnsn'),
  'pop-jeunes': entry('producteur', 'LO', 1, 5000, 'nnnsn'),
  'pop-ages': entry('producteur', 'LO', 1, 5000, 'nnnsn'),
  'pop-menages': entry('producteur', 'LO', 1, 5000, 'nnnsn'),
  'pop-statut': entry('producteur', 'LO', 1, 5000, 'nnnsn'),
  'pop-niveau': entry('producteur', 'LO', 1, 5000, 'nnnsn'),
  soleil: entry('calcul', 'LO', 1, 200, 'concn'),
  'vent-pente': entry('calcul', 'mixte', 1, 200, 'cnncn'),
  'bati-epoques': entry('officiel', 'LO', 2, 1000, 'ccnsn'),
};

const n = (v: number) => v.toLocaleString('fr-FR');
/** Said wherever the layer goes. */
export const scaleText = (id: string): string => (CATALOG[id] ? `Précision : à lire au 1:${n(CATALOG[id].minScale)} ou de plus loin. Avis de cartographe, pas une limite donnée par le producteur.` : '');
