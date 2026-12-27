/** Parks, gardens, woods and lawns from OpenStreetMap, and above all who may enter. */

import { ccw, open, type Frame, type Pt } from '../../../volume/frame';
import { firstAnswer } from '../../../data/hedge';
import { PAPER, type Klass } from '../../classes';
import { areaIn, clipRing, joinLines, type Poly } from '../../geo';
import { theme, type ThemeRequest } from '../../theme';
import { at, fr, GREEN, gridOver, json, lonLat, paint, percent, share, unknown, type Grid } from './shared';

/** Drawn in this order: a public park covers the lawns and woods it holds. */
export const CLASSES: Klass[] = [
  { id: 'pelouse', label: 'Pelouse, prairie, massif (accès non dit)', fill: '#b9e3ba' },
  { id: 'bois', label: 'Bois, fourré (accès non dit)', fill: GREEN[1], hatch: { color: GREEN[4], kind: 'dots' } },
  { id: 'cimetiere', label: 'Cimetière', fill: '#c8c1ae', hatch: { color: GREEN[4], kind: 'cross' } },
  { id: 'partage', label: 'Jardins partagés ou familiaux', fill: '#b9e3ba', hatch: { color: GREEN[4], kind: 'horizontal' } },
  { ...unknown('jardin', 'Jardin, accès non renseigné'), hatch: { color: GREEN[2], kind: 'dots' } },
  { id: 'prive', label: 'Parc ou jardin privé, ou réservé', fill: PAPER, hatch: { color: GREEN[2], kind: 'diagonal' } },
  { id: 'public', label: 'Parc ou jardin public', fill: GREEN[3] },
];

export type Tags = Record<string, string>;
export interface Green { kind: string; name: string | null; polys: Poly[] }

/** Null for what is not a green space. In OSM, a park is open unless told otherwise; a garden is not. */
export function kindOf(t: Tags): string | null {
  const closed = /^(private|no|customers|residents|permit)$/.test(t.access ?? '') || t['garden:type'] === 'residential';
  const isOpen = /^(yes|public|permissive)$/.test(t.access ?? '');
  if (t.leisure === 'park') return closed ? 'prive' : 'public';
  if (t.landuse === 'allotments' || t['garden:type'] === 'community') return 'partage';
  if (t.leisure === 'garden') return closed ? 'prive' : isOpen ? 'public' : 'jardin';
  if (t.landuse === 'cemetery' || t.amenity === 'grave_yard') return 'cimetiere';
  if (t.natural === 'wood' || t.landuse === 'forest' || t.natural === 'scrub') return 'bois';
  if (/^(grass|meadow|village_green|flowerbed|recreation_ground)$/.test(t.landuse ?? '') || /^(grassland|heath|shrubbery)$/.test(t.natural ?? '')) return 'pelouse';
  return null;
}

type Line = ({ lat: number; lon: number } | null)[];
interface Element { type: string; id: number; tags?: Tags; geometry?: Line; members?: { type: string; role: string; geometry?: Line }[] }
interface Answer { greens: Green[]; day: string }

/** Overpass says 200 even when it gave up half-way: the reason is then in `remark`. */
export function readGreens(j: unknown, frame: Frame): Answer {
  const a = j as { elements?: Element[]; remark?: string; osm3s?: { timestamp_osm_base?: string } } | null;
  const day = a?.osm3s?.timestamp_osm_base?.slice(0, 10);
  if (!Array.isArray(a?.elements) || !day) throw new Error('OpenStreetMap : réponse inattendue');
  if (a.remark) throw new Error('OpenStreetMap : réponse incomplète');
  const local = (l: Line | undefined): Pt[] => {
    if (!l?.length || l.some((p) => !p)) throw new Error('OpenStreetMap : contour incomplet');
    return l.map((p) => frame.toLocal([p!.lon, p!.lat]));
  };
  const closed = (l: Pt[]) => Math.hypot(l[0][0] - l[l.length - 1][0], l[0][1] - l[l.length - 1][1]) < 0.5;
  const greens = a.elements.flatMap((e): Green[] => {
    const kind = kindOf(e.tags ?? {});
    if (!kind) return [];
    const rings = (role: 'inner' | 'outer') => joinLines((e.members ?? []).filter((m) => m.type === 'way' && (m.role || 'outer') === role).map((m) => local(m.geometry)), 0.05);
    const [out, holes] = e.type === 'way' ? [[local(e.geometry)], []] : [rings('outer'), rings('inner')];
    // An open line is a row of plants or a broken contour: it has no area to draw.
    const good = [...out, ...holes].filter((l) => l.length > 3 && closed(l)).map((l) => ccw(open(l)));
    const n = out.filter((l) => l.length > 3 && closed(l)).length;
    if (!n) return [];
    // Even-odd: a hole needs no owner, only not to come first.
    return [{ kind, name: e.tags?.name ?? null, polys: [{ ring: good[0], holes: good.slice(1) }] }];
  });
  return { greens, day: day.split('-').reverse().join('/') };
}

export async function overpass(query: string): Promise<unknown> {
  // Same two servers as src/data/transport.ts, through the local server.
  return firstAnswer(['/api/overpass', '/api/overpass-fallback'].map((base) => async (signal) => {
    const j = await json('OpenStreetMap', `${base}/api/interpreter`, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: query, signal });
    if ((j as { remark?: string }).remark) throw new Error('OpenStreetMap : réponse incomplète');
    return j;
  }));
}

/** `more`: other things to ask for in the same request. */
export const greenQuery = (b: { s: number; w: number; n: number; e: number }, more = ''): string => `[out:json][timeout:80][bbox:${[b.s, b.w, b.n, b.e].map((v) => v.toFixed(6)).join(',')}];
(wr[leisure~"^(park|garden)$"];
wr[landuse~"^(allotments|cemetery|forest|grass|meadow|village_green|flowerbed|recreation_ground)$"];
wr[natural~"^(wood|scrub|grassland|heath|shrubbery)$"];
wr[amenity=grave_yard];${more});
out geom;`;

interface Greens extends Answer { grid: Grid }

async function load(r: ThemeRequest): Promise<Greens> {
  const b = lonLat(r.frame, r.view);
  const got = readGreens(await overpass(greenQuery(b)), r.frame);
  const grid = gridOver(r.view, Math.max(1, (r.view.x1 - r.view.x0) / 900));
  CLASSES.forEach((c, i) => paint(grid, got.greens.filter((g) => g.kind === c.id).flatMap((g) => g.polys), i + 1));
  return { ...got, grid };
}

const hectares = (m2: number): string => (m2 ? `${m2 < 1000 ? '< 0,1' : fr(m2 / 10000, m2 < 1e5 ? 1 : 0)} ha` : '0');

export const green = theme<Greens>({
  id: 'espaces-verts',
  title: 'Espaces verts et accès',
  legend: 'Surface visible sur la carte',
  source: '© contributeurs OpenStreetMap, ODbL.',
  scale: 5000,
  missing: 'Espaces verts : non récupérés',
  load,
  draw(d, t) {
    const all = (t.view.x1 - t.view.x0) * (t.view.y1 - t.view.y0);
    const size = 2.3 * t.k;
    const taken: { x0: number; y0: number; x1: number; y1: number }[] = [];
    const names = d.greens.filter((g) => g.name && /^(public|cimetiere|prive)$/.test(g.kind))
      .map((g) => ({ g, area: g.polys.reduce((s, p) => s + areaIn(p, t.view), 0) })).sort((a, b) => b.area - a.area)
      .flatMap(({ g }) => {
        const ring = clipRing(g.polys[0].ring, t.view).map(t.put);
        if (ring.length < 3) return [];
        const [xs, ys] = [ring.map((p) => p[0]), ring.map((p) => p[1])];
        const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
        const half = (g.name!.length * size * 0.54) / 2;
        const [x, y] = [(x0 + x1) / 2, (y0 + y1) / 2];
        // Only where the name says which park it is: no longer than twice the park.
        if (half > x1 - x0 || y1 - y0 < size) return [];
        const box = { x0: x - half, y0: y - size, x1: x + half, y1: y + size };
        const [a, b] = [t.put([t.view.x0, t.view.y1]), t.put([t.view.x1, t.view.y0])];
        if (box.x0 < a[0] || box.x1 > b[0] || taken.some((o) => o.x0 < box.x1 && o.x1 > box.x0 && o.y0 < box.y1 && o.y1 > box.y0)) return [];
        taken.push(box);
        return [t.label([x, y + size * 0.35], size, g.name!, 'text-anchor="middle"')];
      });
    const area = CLASSES.map((_, i) => share(d.grid, t.view, (v) => v === i + 1) * all);
    return {
      body: CLASSES.map((c) => t.areas(c, d.greens.filter((g) => g.kind === c.id).flatMap((g) => g.polys))).join('') + names.join(''),
      rows: CLASSES.map((c, i) => ({ c, value: hectares(area[i]) })).reverse(),
      total: `Parcs et jardins publics : ${percent(area[6] / all)} de la carte`,
      notes: [
        ...(d.greens.length ? [] : ['OpenStreetMap n’indique aucun espace vert ici.']),
        `Dessiné par des bénévoles, état du ${d.day}. Un oubli est possible : un blanc ne prouve pas l’absence de verdure, surtout dans les cours.`,
        'Un parc est compté comme public sauf mention contraire. Horaires et règles d’accès : à vérifier sur place.',
      ],
    };
  },
  read(d, p) {
    const v = at(d.grid, p);
    if (!v) return 'Pas d’espace vert indiqué ici';
    const c = CLASSES[v - 1];
    const inside = d.greens.find((g) => g.name && g.kind === c.id && areaIn(g.polys[0], { x0: p[0], y0: p[1], x1: p[0] + 0.1, y1: p[1] + 0.1 }) > 0);
    return `${inside?.name ? `${inside.name} · ` : ''}${c.label}`;
  },
});
