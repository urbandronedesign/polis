/** The City of Paris's own trees, one by one: species, height, girth. */

import type { Geometry } from '../../../data/apicarto';
import { polygons, type Frame, type Pt } from '../../../volume/frame';
import { PAPER, type Klass } from '../../classes';
import type { Poly } from '../../geo';
import { NotCovered, theme, type ThemeRequest } from '../../theme';
import { fr, GREEN, json, lonLat, meets, plural, rank, rectangle, steps, unknown } from './shared';

export const LIMITS = [5, 10, 15, 20];
const CLASSES: Klass[] = [...steps('arbre', GREEN, ['Moins de 5 m', '5 à 9 m', '10 à 14 m', '15 à 19 m', '20 m et plus']), unknown('arbre-inconnu', 'Hauteur non renseignée')];
const OUT = unknown('hors-paris', 'Hors de Paris : pas dans cet inventaire');
/** Radius of the dot, in metres on the ground: it follows the height class, not the real crown. */
const SIZE = [1.5, 2, 2.6, 3.2, 3.8, 1.5];

export interface Tree { at: Pt; height: number | null; girth: number | null; name: string | null; latin: string | null; age: string | null; place: string | null; remarkable: boolean }

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
/** 0 means "not measured"; the inventory also holds a few trees of 65 to 112 m. */
const between = (v: unknown, max: number): number | null => (typeof v === 'number' && v > 0 && v <= max ? v : null);

export function readTrees(rows: unknown, frame: Frame): Tree[] {
  if (!Array.isArray(rows)) throw new Error('Ville de Paris : réponse inattendue');
  return (rows as Record<string, unknown>[]).map((p) => {
    const g = p.geo_point_2d as { lon?: number; lat?: number } | null;
    if (typeof g?.lon !== 'number' || typeof g.lat !== 'number') throw new Error('Ville de Paris : arbre sans position');
    return {
      at: frame.toLocal([g.lon, g.lat]),
      height: between(p.hauteurenm, 45), girth: between(p.circonferenceencm, 900),
      name: text(p.libellefrancais),
      latin: [text(p.genre), text(p.espece)].filter(Boolean).join(' ') || null,
      age: text(p.stadedeveloppement)?.replace('Jeune (arbre)Adulte', 'jeune adulte').replace('Jeune (arbre)', 'jeune').toLowerCase() ?? null,
      place: text(p.domanialite), remarkable: p.remarquable === 'OUI',
    };
  });
}

export const classOf = (h: number | null): number => (h === null ? 5 : rank(h, LIMITS));

export function describe(t: Tree): string {
  return [
    `${t.name ?? 'Espèce non renseignée'}${t.latin ? ` (${t.latin})` : ''}`,
    t.height ? `${t.height} m de haut` : 'hauteur non renseignée',
    t.girth ? `tronc de ${fr((t.girth / Math.PI))} cm de diamètre` : 'tronc non renseigné',
    ...(t.age ? [t.age] : []),
    ...(t.remarkable ? ['arbre remarquable'] : []),
  ].join(' · ');
}

interface Trees { trees: Tree[]; outside: Poly | null }

const PARIS = { w: 2.224, s: 48.815, e: 2.47, n: 48.903 };
const NOWHERE = 'Cet inventaire s’arrête à Paris. Ailleurs, voyez « Arbres et haies vus du ciel ».';
const SET = 'https://opendata.paris.fr/api/explore/v2.1/catalog/datasets/les-arbres';

async function load(r: ThemeRequest): Promise<Trees> {
  const b = lonLat(r.frame, r.view);
  if (!meets(PARIS, b)) throw new NotCovered(NOWHERE);
  const where = `in_bbox(geo_point_2d,${b.s},${b.w},${b.n},${b.e})`;
  const [rows, count, city] = await Promise.all([
    json('Ville de Paris', `${SET}/exports/json?${new URLSearchParams({ where, select: 'geo_point_2d,hauteurenm,circonferenceencm,libellefrancais,genre,espece,stadedeveloppement,domanialite,remarquable' })}`),
    json('Ville de Paris', `${SET}/records?${new URLSearchParams({ where, limit: '0' })}`) as Promise<{ total_count?: number }>,
    json('Découpage administratif', 'https://geo.api.gouv.fr/communes/75056?fields=contour&format=geojson&geometry=contour') as Promise<{ geometry?: Geometry }>,
  ]);
  const trees = readTrees(rows, r.frame);
  if (trees.length !== count.total_count) throw new Error('Ville de Paris : réponse incomplète');
  const limits = city.geometry ? polygons(city.geometry, r.frame) : [];
  if (!limits.length) throw new Error('Découpage administratif : réponse inattendue');
  const { ring } = rectangle(r.view);
  const inside = (p: Pt) => limits.some((l) => l.ring.reduce((odd, a, i) => {
    const c = l.ring[(i + 1) % l.ring.length];
    return a[1] > p[1] !== c[1] > p[1] && p[0] < a[0] + ((p[1] - a[1]) / (c[1] - a[1])) * (c[0] - a[0]) ? !odd : odd;
  }, false));
  const cut = ring.some((p) => !inside(p)) || limits.some((l) => l.ring.some(([x, y]) => x > r.view.x0 && x < r.view.x1 && y > r.view.y0 && y < r.view.y1));
  if (cut && !trees.length && !inside([0, 0])) throw new NotCovered(NOWHERE);
  // The sheet minus the city: its outline is a hole.
  return { trees, outside: cut ? { ring, holes: limits.map((l) => l.ring) } : null };
}

/** The most frequent species, named. */
export function commonest(trees: Tree[], n = 3): [string, number][] {
  const by = new Map<string, number>();
  for (const { name } of trees) if (name) by.set(name, (by.get(name) ?? 0) + 1);
  return [...by].sort((a, b) => b[1] - a[1]).slice(0, n);
}

export const trees = theme<Trees>({
  id: 'arbres-paris',
  title: 'Arbres de la Ville de Paris',
  legend: 'Hauteur · nombre d’arbres',
  source: 'Ville de Paris, « Les arbres », ODbL.',
  scale: 2000,
  missing: 'Arbres : non récupérés',
  load,
  draw(d, t) {
    const dot = (c: Klass, x: number, y: number, r: number) => `<circle cx="${+x.toFixed(2)}" cy="${+y.toFixed(2)}" r="${+r.toFixed(2)}"${c.unknown ? ` fill="${c.fill}" stroke="${GREEN[4]}" stroke-width="${+(0.2 * t.k).toFixed(2)}"` : ''}/>`;
    const radius = (i: number) => Math.max(0.35 * t.k, SIZE[i] * t.mm);
    const here = d.trees.filter(({ at: [x, y] }) => x >= t.view.x0 && x <= t.view.x1 && y >= t.view.y0 && y <= t.view.y1);
    const top = commonest(here);
    return {
      body: (d.outside ? t.areas(OUT, [{ ring: d.outside.ring, holes: d.outside.holes }]) : '') + CLASSES.map((c, i) => {
        const own = here.filter((a) => classOf(a.height) === i);
        return own.length ? `<g id="${c.id}" fill="${c.fill}" stroke="${PAPER}" stroke-width="0.1">${own.map((a) => dot(c, ...t.put(a.at), radius(i))).join('')}</g>` : '';
      }).join(''),
      rows: [
        ...CLASSES.map((c, i) => ({
          c, value: fr(here.filter((a) => classOf(a.height) === i).length),
          swatch: (x: number, y: number, w: number, h: number) => `<g fill="${c.fill}">${dot(c, x + w / 2, y + h / 2, Math.min(h / 2, Math.max(0.8 * t.k, radius(i))))}</g>`,
        })),
        ...(d.outside ? [{ c: OUT, value: '' }] : []),
      ],
      total: here.length ? `${plural(here.length, 'arbre')}, surtout ${top.map(([name, n]) => `${name.toLowerCase()} (${fr(n)})`).join(', ')}` : undefined,
      notes: [
        ...(here.length ? [] : ['L’inventaire ne contient aucun arbre ici.']),
        'Arbres gérés par la Ville : rues, jardins, écoles, cimetières. Ni arbres privés, ni bois, ni jardins de l’État (Luxembourg, Tuileries).',
        'La taille du rond suit la hauteur, pas le feuillage. Hauteurs souvent arrondies à 5 m. La Ville signale de grands décalages possibles avec la réalité : vérifiez sur place.',
      ],
    };
  },
  read(d, p) {
    let [best, near]: [number, Tree | null] = [6, null];
    for (const a of d.trees) {
      const l = Math.hypot(a.at[0] - p[0], a.at[1] - p[1]);
      if (l < best) [best, near] = [l, a];
    }
    return near ? describe(near) : 'Passez sur un arbre pour lire son espèce et sa taille.';
  },
});
