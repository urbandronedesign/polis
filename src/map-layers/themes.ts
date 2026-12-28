/** Puts the themed maps of src/context on the live map, and turns the six "Bâti" sheets into themes of the same kind. */

import {
  ageClass, AGES, DENSITIES, densityClass, doubtfulHeight, HEIGHTS, heightClass, SOLID, solidClass, useClass, USES, widthClass, WIDTHS, type Klass,
} from '../context/classes';
import { fetchContext, fetchStreetsAndWater, type MapBuilding, type Street } from '../context/data';
import { densityGrid, lengthIn, type Box, type Cell } from '../context/geo';
import { theme, type ThemeMap, type ThemeRow } from '../context/theme';
import { inAny } from '../context/themes/risques/shapes';
import { pieces } from '../context/themes/transports/draw';
import type { Pt } from '../volume/frame';
import { capture } from './capture';
import { flattened } from './geometry';
import { settled, type Drawing, type Group, type Loaded, type MapLayer, type Place } from './model';

const fr = (v: number, digits = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: digits });

export interface ThemeOptions {
  group: Group;
  form?: MapLayer['form'];
  slot?: MapLayer['slot'];
  title?: string;
  reach?: number;
  /** Ids of the drawn groups to leave out. */
  skip?: string[];
  /** Shapes that never overlap and must stay one by one, such as buildings or squares. */
  apart?: boolean;
  /** Adds or changes what the sheet draws. */
  more?(drawing: Drawing, data: unknown, view: Box): void;
  where?: MapLayer['where'];
  family?: MapLayer['family'];
}

/** Datasets of the City of Paris reach its neighbours, no further: elsewhere they are neither used nor named. */
export const nearParis = (codeInsee: string): boolean => /^(75|92|93|94)/.test(codeInsee);
export const idf = (codeInsee: string): boolean => /^(75|77|78|91|92|93|94|95)/.test(codeInsee);
/** Sheets name both sources of the stops: "X in the Paris region; OpenStreetMap elsewhere". The map names the one that answered. */
const STOPS = /Île-de-France Mobilités (\([^)]*\)) en Île-de-France ; (© contributeurs d’OpenStreetMap \(ODbL\)) ailleurs/;
export function sourceAt(source: string, codeInsee: string, from: 'idfm' | 'osm' = idf(codeInsee) ? 'idfm' : 'osm'): string {
  const s = source.replace(STOPS, (_, licence: string, osm: string) => (from === 'idfm' ? `Île-de-France Mobilités ${licence}` : osm));
  return nearParis(codeInsee) ? s : s.split(/\s*;\s*/).filter((x) => !/Ville de Paris/.test(x)).join(' ; ') || s;
}

/** Text a sheet gives when nothing is under the pointer. */
const NOTHING_SAID = /^(Passez |$)/;

/** Which service gave the stops of a transport sheet; undefined for the other sheets. */
const stopsFrom = (data: unknown): 'idfm' | 'osm' | undefined => {
  const d = data as { from?: unknown; net?: { from?: unknown } } | null;
  const from = d?.net?.from ?? d?.from;
  return from === 'idfm' || from === 'osm' ? from : undefined;
};

export function fromTheme(map: ThemeMap, o: ThemeOptions): MapLayer {
  const form = o.form ?? 'surface';
  return {
    id: map.id, group: o.group, title: o.title ?? map.title, source: map.source, where: o.where, family: o.family, missing: map.missing, form,
    slot: o.slot ?? (form === 'surface' ? 'surface' : undefined), reach: o.reach ?? 600,
    async load({ frame, parcel, codeInsee }: Place, view: Box): Promise<Loaded> {
      const at = new Date();
      const data = await map.load({ frame, lon: frame.lon0, lat: frame.lat0, view, parcel, codeInsee });
      const drawing = capture(map, data, view, map.scale ?? 2000, o.skip);
      drawing.edges = o.apart;
      if (!o.apart) drawing.fills = flattened(drawing.fills, view);
      o.more?.(drawing, data, view);
      return {
        drawing, at, source: sourceAt(drawing.source ?? map.source, codeInsee, stopsFrom(data)),
        read: map.read && ((p) => {
          const text = map.read!(data, p);
          return NOTHING_SAID.test(text) ? null : { text };
        }),
      };
    },
  };
}

// ---- Bâti: buildings, density and streets, from the classes of the printed sheets ----

const SOURCE = 'IGN, BD TOPO, Licence Ouverte 2.0.';
const uses = (b: MapBuilding) => [b.usage1, b.usage2].filter((u) => u && u !== 'Indifférencié').join(' + ');
export function describeBuilding(b: MapBuilding): string {
  return [
    uses(b) || 'Usage non renseigné',
    b.height && b.height > 0 ? `${fr(b.height, 1)} m à la gouttière` : 'hauteur non renseignée',
    b.floors && b.floors > 0 ? `${b.floors} niveau${b.floors > 1 ? 'x' : ''} avec le rez-de-chaussée` : 'étages non renseignés',
    ...(doubtfulHeight(b) ? ['à vérifier : hauteur et étages ne concordent pas'] : []),
    b.since ? `construit en ${b.since.slice(0, 4)}` : 'date non renseignée',
  ].join(' · ');
}

function buildings(id: string, title: string, legend: string, classes: Klass[], of: (b: MapBuilding) => string, notes: string[], total?: (all: MapBuilding[]) => string | undefined): ThemeMap {
  return theme<MapBuilding[]>({
    id, title, legend, source: SOURCE, scale: 5000, missing: 'Bâtiments : non récupérés',
    async load({ frame, view }) {
      const { buildings: got } = await fetchContext(frame, view, 0);
      if (!got.ok) throw new Error(got.error);
      return got.items;
    },
    draw: (all, t) => ({
      body: classes.map((c) => t.areas(c, all.filter((b) => of(b) === c.id).flatMap((b) => b.polys))).join(''),
      rows: classes.map((c): ThemeRow => ({ c, value: fr(all.filter((b) => of(b) === c.id).length) })),
      total: total?.(all),
      notes: [...notes, ...(all.length ? [] : ['La BD TOPO n’indique aucun bâtiment ici.'])],
    }),
    read: (all, p) => { const b = all.find((x) => inAny(p, x.polys)); return b ? describeBuilding(b) : ''; },
  });
}

const CELL = 100;
const density = theme<Cell[]>({
  id: 'bati-densite', title: 'Densité bâtie', legend: 'Part du sol couverte, rues et cours comprises', source: SOURCE, scale: 5000, missing: 'Bâtiments : non récupérés',
  async load({ frame, view }) {
    const { buildings: got } = await fetchContext(frame, view, 0);
    if (!got.ok) throw new Error(got.error);
    // Whole squares only: one cut by the edge would look emptier than it is.
    const inner = { x0: view.x0 + CELL, y0: view.y0 + CELL, x1: view.x1 - CELL, y1: view.y1 - CELL };
    return densityGrid(got.items.flatMap((b) => b.polys), inner, CELL);
  },
  draw: (cells, t) => ({
    body: DENSITIES.map((c) => (c.id === 'vide' ? '' : t.areas(c, cells.filter((x) => densityClass(x.share) === c.id).map(({ box: b }) => ({ ring: [[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]] as Pt[], holes: [] }))))).join(''),
    rows: DENSITIES.map((c) => ({ c, value: fr(cells.filter((x) => densityClass(x.share) === c.id).length) })),
    notes: [`Carrés de ${CELL} m. Ce n’est pas l’emprise au sol au sens du PLU, qui se calcule sur la parcelle.`],
  }),
  read: (cells, [x, y]) => { const c = cells.find(({ box: b }) => x >= b.x0 && x < b.x1 && y >= b.y0 && y < b.y1); return c ? `Carré de ${CELL} m : ${fr(c.share * 100)} % du sol couvert par des bâtiments` : ''; },
});

/** Pixels: at this scale a street drawn at its true width would be a hairline. */
const PEN = [1.4, 2.4, 3.6, 5];
const toLine = (l: Pt[], p: Pt): number => {
  let d = Infinity;
  for (let i = 1; i < l.length; i++) {
    const [a, b] = [l[i - 1], l[i]];
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    d = Math.min(d, Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy));
  }
  return d;
};
const streets = theme<Street[]>({
  id: 'bati-rues', title: 'Rues et largeurs', legend: 'Largeur de chaussée · longueur', source: SOURCE, scale: 5000, missing: 'Rues : non récupérées',
  async load({ frame, view }) {
    const { streets: got } = await fetchStreetsAndWater(frame, view);
    if (!got.ok) throw new Error(got.error);
    return got.items;
  },
  draw: (all, t) => {
    const by = WIDTHS.map((c, i) => ({ c, own: all.filter((r) => widthClass(r.width, r.nature) === c.id), pen: ((c.unknown ? 1.4 : PEN[i]) / 3.6) * t.k }));
    const style = ({ c, pen }: (typeof by)[number]) => `fill="none" stroke="${c.fill}" stroke-width="${pen.toFixed(2)}"${c.unknown ? ` stroke-dasharray="${1.4 * t.k} ${0.8 * t.k}"` : ''}`;
    return {
      body: by.map((x) => `<path d="${x.own.flatMap((r) => pieces(r.line, t.view).map(t.line)).join('')}" ${style(x)}/>`).join(''),
      rows: by.map((x) => {
        const m = x.own.reduce((s, r) => s + lengthIn(r.line, t.view), 0);
        return { c: x.c, value: m < 1000 ? `${fr(m)} m` : `${fr(m / 1000, 1)} km`, mark: 'line' };
      }),
      notes: ['Chaussée de trottoir à trottoir. Valeur indicative, parfois déduite du nombre de voies : mesurez sur place. L’épaisseur du trait suit la classe, pas l’échelle. Tunnels non dessinés.'],
    };
  },
  read: (all, p) => {
    const [d, r] = all.reduce<[number, Street | null]>((best, x) => { const e = toLine(x.line, p); return e < best[0] ? [e, x] : best; }, [8, null]);
    return r && d < 8 ? `${r.name ?? 'Voie sans nom'} · ${r.width ? `chaussée de ${fr(r.width, 1)} m` : 'largeur non renseignée'}${r.nature ? ` · ${r.nature.toLowerCase()}` : ''}` : '';
  },
});

/** Without it, the coloured part would read as the whole district. */
export function undated(all: MapBuilding[]): string | undefined {
  const n = all.filter((b) => ageClass(b) === 'inconnu').length;
  const share = (100 * n) / (all.length || 1);
  return all.length ? `Sans date : ${fr(n)} bâtiments sur ${fr(all.length)}, soit ${n && share < 1 ? 'moins de 1' : fr(share)} %` : undefined;
}

export const BUILT = {
  plein: buildings('bati-pleins', 'Pleins et vides', 'Nombre de bâtiments', SOLID, solidClass, ['Emprises au sol. Les bâtiments très récents peuvent manquer.']),
  usage: buildings('bati-usages', 'Usages du bâti', 'Nombre de bâtiments', USES, useClass, ['Deux usages au plus par bâtiment, sans dire lequel domine.']),
  hauteur: buildings('bati-hauteurs', 'Hauteurs du bâti', 'Du sol à la gouttière · bâtiments', HEIGHTS, heightClass, ['Hauteur existante, pas une règle. Le toit au-dessus de la gouttière n’est pas compté.']),
  age: buildings('bati-epoques', 'Époques du bâti', 'Construction · bâtiments', AGES, ageClass, ['Dates issues des fichiers fonciers. L’année 1900 peut être une date arrondie.'], undated),
  density, streets,
};
export { settled, toLine };
