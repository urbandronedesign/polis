/** What everyday life asks for, in seven families, and which source says where it is. Pure. */

import type { Pt } from '../../volume/frame';
import type { Net } from './network';

export type FamilyId = 'ecoles' | 'sante' | 'courses' | 'parcs' | 'sport' | 'culture' | 'arrets';
export interface Family {
  id: FamilyId;
  title: string;
  /** « 3 écoles… »: what the count is a count of. */
  unit: string;
  source: 'bpe' | 'osm';
  /** What the source does not hold, or how it counts. Always in sight. */
  gap: string;
}
export const FAMILIES: Family[] = [
  { id: 'ecoles', title: 'Crèches, écoles, collèges, lycées', unit: 'établissements', source: 'bpe', gap: 'Ni les places libres, ni la carte scolaire : être proche ne veut pas dire être inscrit.' },
  { id: 'sante', title: 'Santé', unit: 'professionnels et lieux de soin', source: 'bpe', gap: 'Chaque professionnel compte, même à la même adresse. Rien ne dit s’il prend de nouveaux patients.' },
  { id: 'courses', title: 'Courses alimentaires', unit: 'commerces', source: 'bpe', gap: 'Les hypermarchés sont confondus avec les grands magasins dans la source : ni les uns ni les autres ne sont comptés. Les marchés de rue n’y sont pas. Un commerce ouvert ou fermé depuis janvier 2025 peut manquer.' },
  { id: 'parcs', title: 'Parcs et jardins publics', unit: 'parcs', source: 'osm', gap: 'Distance au bord du parc, pas à son entrée. Parcs de plus de 500 m². Horaires : à voir sur place.' },
  { id: 'sport', title: 'Sport', unit: 'équipements', source: 'bpe', gap: 'Un gymnase peut compter plusieurs équipements. Certains sont réservés à des clubs ou à des écoles.' },
  { id: 'culture', title: 'Culture', unit: 'lieux', source: 'bpe', gap: 'Bibliothèques, cinémas, théâtres, conservatoires, lieux d’exposition. Ni librairies, ni cafés-concerts.' },
  { id: 'arrets', title: 'Arrêts de transport', unit: 'arrêts', source: 'osm', gap: 'Un arrêt compte une fois : quais, lignes et entrées du même nom sont réunis. Deux noms différents comptent deux fois, même côte à côte. Rien sur la fréquence : voir « Transports ».' },
];

const TYPE: Record<string, [FamilyId, string]> = {
  C107: ['ecoles', 'École maternelle'], C108: ['ecoles', 'École primaire'], C109: ['ecoles', 'École élémentaire'], C201: ['ecoles', 'Collège'], C301: ['ecoles', 'Lycée général ou technologique'], C302: ['ecoles', 'Lycée professionnel'],
  D502: ['ecoles', 'Crèche ou accueil du jeune enfant'], D509: ['ecoles', 'Micro-crèche'],
  D101: ['sante', 'Hôpital ou clinique'], D106: ['sante', 'Urgences'], D108: ['sante', 'Centre de santé'], D113: ['sante', 'Maison de santé'], D265: ['sante', 'Médecin généraliste'], D272: ['sante', 'Pédiatre'],
  D276: ['sante', 'Gynécologue'], D277: ['sante', 'Dentiste'], D278: ['sante', 'Sage-femme'], D281: ['sante', 'Infirmier ou infirmière'], D302: ['sante', 'Laboratoire d’analyses'], D307: ['sante', 'Pharmacie'],
  B105: ['courses', 'Supermarché'], B201: ['courses', 'Supérette'], B202: ['courses', 'Épicerie'], B204: ['courses', 'Boucherie, charcuterie'], B205: ['courses', 'Surgelés'],
  B206: ['courses', 'Poissonnerie'], B207: ['courses', 'Boulangerie, pâtisserie'], B208: ['courses', 'Fruits et légumes'], B210: ['courses', 'Autre commerce alimentaire'],
  F101: ['sport', 'Piscine'], F102: ['sport', 'Boulodrome'], F103: ['sport', 'Tennis'], F107: ['sport', 'Athlétisme'], F109: ['sport', 'Parcours sportif'], F111: ['sport', 'Terrain de jeux extérieur'], F113: ['sport', 'Grand terrain'],
  F114: ['sport', 'Salle de combat'], F116: ['sport', 'Salle non spécialisée'], F120: ['sport', 'Salle de remise en forme'], F121: ['sport', 'Gymnase, salle multisports'], F127: ['sport', 'Mur d’escalade'], F129: ['sport', 'Salle spécialisée'], F130: ['sport', 'Skatepark'],
  F303: ['culture', 'Cinéma'], F305: ['culture', 'Conservatoire'], F307: ['culture', 'Bibliothèque'], F312: ['culture', 'Exposition, musée'], F315: ['culture', 'Théâtre, salle de spectacle'],
};

/** What a family looks for among schools: a crèche next door says nothing of the lycée. A primary school holds both first levels. */
export const LEVELS: [string, string[]][] = [
  ['Crèche', ['Crèche ou accueil du jeune enfant', 'Micro-crèche']], ['École maternelle', ['École maternelle', 'École primaire']],
  ['École élémentaire', ['École élémentaire', 'École primaire']], ['Collège', ['Collège']], ['Lycée', ['Lycée général ou technologique', 'Lycée professionnel']],
];

export interface Place { family: FamilyId; kind: string; name: string | null; at: Pt; /** Placed roughly by the source: somewhere along its street. */ vague: boolean; /** Edge of a park, to find where a street meets it. */ ring?: Pt[]; /** Entrances or platforms of a stop: the nearest one counts. */ gates?: Pt[] }

export interface Extract { source: string; year: string; published: string; licence: string; page: string; types: string[]; lost: Record<string, number>; count: number; places: string }

/** Places of the prepared extract within `most` metres of the origin, as the crow flies. */
export function readExtract(x: Extract, toLocal: (p: number[]) => Pt, most: number): Place[] {
  const out: Place[] = [];
  let [lon, lat, n] = [0, 0, 0];
  for (const row of x.places.split('\n')) {
    const [t, dx, dy, vague, ...name] = row.split(',');
    lon += Number(dx);
    lat += Number(dy);
    n++;
    const kind = TYPE[x.types[Number(t)]];
    if (!kind) continue;
    const at = toLocal([lon / 1e5, lat / 1e5]);
    if (Math.hypot(...at) <= most) out.push({ family: kind[0], kind: kind[1], name: name.join(',') || null, at, vague: vague === '1' });
  }
  if (n !== x.count) throw new Error('extrait de l’Insee incomplet');
  return out;
}
/** Places the source lists in the whole city without a position. */
export const lostOf = (x: Extract, f: FamilyId): number => Object.entries(x.lost).reduce((t, [k, v]) => t + (TYPE[k]?.[0] === f ? v : 0), 0);

// --- OpenStreetMap -----------------------------------------------------------

/** Made by scripts/osm-extract.mjs: public parks, stops already joined by name, and other places to set beside INSEE's count. */
export interface OsmExtract { licence: string; day: string; families: string[]; count: number[]; parks: string; stops: string; others: string }
const LINES: [string, string][] = [['M', 'métro'], ['G', 'train'], ['T', 'tramway'], ['B', 'bus']];
export const stopKind = (codes: string): string => {
  const all = LINES.filter(([c]) => codes.includes(c)).map(([, w]) => w).join(', ');
  return all[0].toUpperCase() + all.slice(1);
};
export function readOsm(x: OsmExtract, toLocal: (p: number[]) => Pt, most: number): Place[] {
  const reader = () => {
    let [lon, lat] = [0, 0];
    return (v: number[]): Pt[] => Array.from({ length: v.length / 2 }, (_, i): Pt => { lon += v[2 * i]; lat += v[2 * i + 1]; return toLocal([lon / 1e5, lat / 1e5]); });
  };
  const near = (l: Pt[]) => l.some((p) => Math.hypot(...p) <= most);
  const rows = (s: string, n: number) => { const l = s.split('\n'); if (l.length !== n) throw new Error('extrait d’OpenStreetMap incomplet'); return l; };
  const [a, b, c] = [reader(), reader(), reader()];
  return [
    ...rows(x.parks, x.count[0]).flatMap((r): Place[] => { const [v, name] = r.split(';'); const ring = a(v.split(',').map(Number)); return near(ring) ? [{ family: 'parcs', kind: 'Parc ou jardin public', name: name || null, at: ring[0], vague: false, ring }] : []; }),
    ...rows(x.stops, x.count[1]).flatMap((r): Place[] => { const [k, v, name] = r.split(';'); const gates = b(v.split(',').map(Number)); return near(gates) ? [{ family: 'arrets', kind: stopKind(k), name: name || null, at: gates[0], vague: false, gates }] : []; }),
    ...rows(x.others, x.count[2]).flatMap((r): Place[] => { const [f, ...v] = r.split(',').map(Number); const [at] = c(v); return near([at]) ? [{ family: x.families[f] as FamilyId, kind: '', name: null, at, vague: false }] : []; }),
  ];
}

// --- distances ---------------------------------------------------------------

export interface Reached extends Place { /** Metres on foot. */ m: number }
/** Farther than this from any street, a place is not reached: its position or the street is missing. */
const OFF = 80;
/** A park begins where a street comes this near its edge. */
const GATE = 15;

export function walkTo(net: Net, p: Place): Reached | null {
  if (p.ring) {
    let best: { m: number; at: Pt } | null = null;
    p.ring.forEach((a, i) => {
      const b = p.ring![(i + 1) % p.ring!.length];
      const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 10));
      for (let k = 0; k < n; k++) {
        const x = net.snap([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n], GATE);
        const m = x ? net.to(x) + x.off : Infinity;
        if (x && m < (best?.m ?? Infinity)) best = { m, at: x.at };
      }
    });
    return best ? { ...p, m: (best as { m: number; at: Pt }).m, at: (best as { m: number; at: Pt }).at } : null;
  }
  if (p.gates) {
    const all = p.gates.flatMap((at) => walkTo(net, { ...p, at, gates: undefined }) ?? []);
    return all.length ? { ...all.reduce((a, b) => (b.m < a.m ? b : a)), gates: p.gates } : null;
  }
  const x = net.snap(p.at, OFF);
  const m = x ? net.to(x) + x.off : Infinity;
  return Number.isFinite(m) ? { ...p, m } : null;
}

/** Different positions, to the metre: several people or shops may share one address, and one mark on the map. */
export const addresses = (l: Place[]): number => new Set(l.map((p) => `${Math.round(p.at[0])},${Math.round(p.at[1])}`)).size;

export const MINUTES = [5, 10, 15] as const;
/** « Pas ordinaire »: the speed of IGN's own walking service, so that both maps of Polis agree. */
export const SPEEDS = [
  { id: 'ordinaire', label: 'Adulte : 4 km/h', kmh: 4 },
  { id: 'lent', label: 'Enfant ou personne âgée : 3 km/h', kmh: 3 },
] as const;
export const metres = (minutes: number, kmh: number): number => (minutes * kmh * 1000) / 60;
export const minutesFor = (m: number, kmh: number): number => Math.max(1, Math.ceil(m / ((kmh * 1000) / 60) - 1e-9));

export interface Line { family: Family; places: Reached[]; counts: number[]; nearest: Reached | null; /** Counted by OpenStreetMap in the last band. */ osm: number | null }
/** Counts add up: within 10 minutes holds what is within 5. */
export function lines(all: Reached[], osm: Reached[] | null, kmh: number): Line[] {
  const limit = MINUTES.map((m) => metres(m, kmh));
  return FAMILIES.map((family) => {
    const places = (family.source === 'osm' ? osm ?? [] : all).filter((p) => p.family === family.id).sort((a, b) => a.m - b.m);
    return {
      family, places, counts: limit.map((l) => places.filter((p) => p.m <= l).length), nearest: places[0] ?? null,
      osm: family.source === 'bpe' && osm ? osm.filter((p) => p.family === family.id && p.m <= limit[limit.length - 1]).length : null,
    };
  });
}
