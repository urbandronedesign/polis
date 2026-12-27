/**
 * What the map does not need but the other views will: where each layer can be drawn, what kind of knowledge it is,
 * its licence and its weight. One entry per layer of `registry.ts`, checked by the tests. The map does not show it yet:
 * it is what carrying a layer to the plan, the 3D or a board will read (design/pages/layers-strategy.md, step 2). Pure.
 */

export type Family = 'officiel' | 'mesure' | 'calcul' | 'etudiant' | 'importe' | 'regard';
/** `same`: same data, colours and legend as on the map. `other`: the subject is there, drawn by other code. `could`: possible, not built. `no`: would mislead or say nothing. */
export type Drawn = 'same' | 'other' | 'could' | 'no';
export type Where = 'plan' | 'volume' | 'coupe' | 'planche' | 'dxf';
export interface Entry {
  family: Family;
  /** ODbL: a copy of the data itself (DXF, GeoJSON) stays under ODbL. A picture only needs the credit. `mixte`: by item. */
  licence: 'LO' | 'ODbL' | 'mixte';
  /** What is fetched or worked out when it is switched on: 1 light, 2 a second or two, 3 many seconds. */
  weight: 1 | 2 | 3;
  drawn: Record<Where, Drawn>;
}

const W = { s: 'same', o: 'other', c: 'could', n: 'no' } as const;
/** In the order plan, volume, coupe, planche, dxf. */
const entry = (family: Family, licence: Entry['licence'], weight: Entry['weight'], places: string): Entry => {
  const [plan, volume, coupe, planche, dxf] = [...places].map((x) => W[x as keyof typeof W]);
  return { family, licence, weight, drawn: { plan, volume, coupe, planche, dxf } };
};

export const CATALOG: Record<string, Entry> = {
  'plu-zones': entry('officiel', 'LO', 1, 'ccncc'),
  'plu-prescriptions': entry('officiel', 'LO', 1, 'ccncc'),
  'plu-servitudes': entry('officiel', 'LO', 1, 'cnncc'),
  'plu-hauteurs': entry('officiel', 'mixte', 1, 'cnncn'),
  'plu-filets': entry('officiel', 'ODbL', 1, 'ocncc'),
  'plu-paris': entry('officiel', 'ODbL', 1, 'cnncc'),
  'inondation-plan': entry('officiel', 'mixte', 2, 'ccnsn'),
  'inondation-alea': entry('officiel', 'LO', 2, 'cnnsn'),
  'inondation-nappe': entry('officiel', 'mixte', 2, 'nnnsn'),
  'sol-carrieres': entry('officiel', 'mixte', 2, 'cnnsn'),
  'sol-argiles': entry('officiel', 'LO', 2, 'nnnsn'),
  'sols-pollues': entry('officiel', 'LO', 2, 'cnnsn'),
  'installations-classees': entry('officiel', 'LO', 2, 'cnnsn'),
  'arrets-proches': entry('officiel', 'ODbL', 1, 'cocon'),
  'transports-arrets': entry('officiel', 'ODbL', 2, 'cocsn'),
  'transports-a-pied': entry('calcul', 'mixte', 2, 'nonsn'),
  'transports-frequence': entry('officiel', 'mixte', 2, 'consn'),
  'transports-velo': entry('officiel', 'ODbL', 2, 'cccsn'),
  arbres: entry('mesure', 'ODbL', 2, 'sssoc'),
  'relief-courbes': entry('mesure', 'LO', 2, 'oosco'),
  'bruit-lden': entry('calcul', 'LO', 2, 'cnnsn'),
  'bruit-ln': entry('calcul', 'LO', 2, 'cnnsn'),
  vegetation: entry('mesure', 'LO', 3, 'cocsn'),
  'espaces-verts': entry('officiel', 'ODbL', 2, 'oonsn'),
  no2: entry('calcul', 'ODbL', 1, 'nnnsn'),
  'bati-pleins': entry('officiel', 'LO', 2, 'oonso'),
  'bati-usages': entry('officiel', 'LO', 2, 'ccnsn'),
  'bati-hauteurs': entry('officiel', 'LO', 2, 'ccosc'),
  'bati-densite': entry('calcul', 'LO', 2, 'nnnsn'),
  toits: entry('calcul', 'LO', 3, 'cccno'),
  'bati-rues': entry('officiel', 'LO', 2, 'ooosn'),
  'pop-densite': entry('calcul', 'LO', 1, 'nnnsn'),
  'pop-jeunes': entry('calcul', 'LO', 1, 'nnnsn'),
  'pop-ages': entry('calcul', 'LO', 1, 'nnnsn'),
  'pop-menages': entry('calcul', 'LO', 1, 'nnnsn'),
  'pop-statut': entry('calcul', 'LO', 1, 'nnnsn'),
  'pop-niveau': entry('calcul', 'LO', 1, 'nnnsn'),
  'soleil-vent-pente': entry('calcul', 'mixte', 1, 'concn'),
  'bati-epoques': entry('officiel', 'LO', 2, 'ccnsn'),
};
