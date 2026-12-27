/** Trees on the main map, one by one. Colours, outlines and codes: `tree-style.ts`; rules: design/pages/data-representation.md §1. */

import { INK, PAPER, type Klass } from '../context/classes';
import type { Frame, Pt } from '../volume/frame';
import { blankDrawing, type Drawing, type LegendRow, type MapLayer, type Place } from './model';
import type { Box } from '../context/geo';
import { crownText, type Crown } from '../data/trees/crown';
import { DOUBTFUL, PRIVATE_TREES } from '../data/trees/words';
import { textPicture } from './pictures';
import { crownLines, groupOf, HABITS, plantingCodes, speciesKey, TREE_GROUPS, treeGroup, type Habit, type TreeGroupId } from './tree-style';

/** What the map needs of a tree. Sizes as text: some cities publish "6 à 10 m". */
export interface TreeItem {
  id: string;
  at: Pt;
  name: string | null;
  latin: string | null;
  height: string | null;
  girth: string | null;
  habit: Habit;
  crown: Crown | null;
  remarkable: boolean;
  /** The city says that no tree stands there: an empty ring, out of every count. */
  doubtful?: boolean;
  /** Year, age, place… already worded. */
  more: string[];
  source: string;
}

/** Zoom from which crowns, then codes, are drawn. */
export const CROWNS = 17;
export const CODES = 18.5;
const TRUNK = 3.4;
const fr = (v: number, digits = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: digits });
const upper = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** What a legend row selects: "platane", then "platane/platanus hispanica". */
export const pickOf = (latin: string | null): string => `${groupOf(latin)}/${speciesKey(latin)}`;

const inkOf = (g: TreeGroupId) => (g === 'inconnu' ? INK : treeGroup(g).light);
const dotOf = (g: TreeGroupId) => ({ color: treeGroup(g).light, ring: g === 'inconnu' ? INK : PAPER });

export function describeTree(t: TreeItem, code?: string): string {
  const [first, ...rest] = [
    `${t.name || t.latin ? 'Essence déclarée : ' : 'Essence non renseignée'}${t.name ?? ''}${t.latin ? (t.name ? ` (${t.latin})` : t.latin) : ''}${code && code !== '?' ? ` ${code}` : ''}`,
    t.height ? `${t.height} de haut` : 'hauteur non renseignée',
    t.girth ? `tronc de ${t.girth}` : 'tronc non renseigné',
    t.crown ? `couronne ${crownText(t.crown)}` : 'couronne non renseignée',
    HABITS.find((h) => h.id === t.habit)!.label.toLowerCase(),
    ...(t.remarkable ? ['arbre remarquable'] : []), ...t.more,
  ];
  // Perhaps no tree at all: its sizes would only mislead.
  return [first, ...(t.doubtful ? t.more : rest)].join(' · ');
}

const klass = (id: string, label: string, fill: string): Klass => ({ id, label, fill });
const paths = (lines: Pt[][]) => lines.map((l) => `M${l.map((p) => p.map((v) => v.toFixed(2)).join(' ')).join('L')}`).join('');
/** Legend symbol on its own paper, since inks are those of the map in both themes. */
const symbol = (body: (r: number) => string): LegendRow['swatch'] => (x, y, w, h) => `<g transform="translate(${x + w / 2} ${y + h / 2})">${body(h / 2)}</g>`;
const dotSymbol = (g: TreeGroupId) => symbol((r) => `<circle r="${r * 0.7}" fill="${dotOf(g).color}" stroke="${dotOf(g).ring}" stroke-width="${r * 0.14}"/>`);

export function drawTrees(all: TreeItem[]): Drawing {
  const d = blankDrawing();
  const codes = plantingCodes(all.filter((t) => !t.doubtful).map((t) => t.latin));
  // With no species anywhere, a "?" on each tree would only be noise.
  const known = all.some((t) => !t.doubtful && speciesKey(t.latin) !== '?');
  for (const t of all) {
    if (t.doubtful) { d.dots.push({ at: t.at, r: TRUNK, color: PAPER, ring: INK, key: t.id, pick: pickOf(null) }); continue; }
    const g = groupOf(t.latin);
    const own = { key: t.id, pick: pickOf(t.latin) };
    if (t.crown) {
      const { radius: r, basis } = t.crown;
      const lines = crownLines(t.habit, r, t.at);
      if (basis === 'given') d.fills.push({ color: inkOf(g), opacity: 0.35, from: CROWNS, over: true, polys: [{ ring: crownLines('caduc', r, t.at)[0].slice(0, -1), holes: [] }], ...own });
      // A pale edge, for the aerial photo.
      const thin = basis === 'estimated'; // an estimate must not look surveyed
      d.strokes.push({ color: PAPER, width: (t.remarkable ? 4 : 3) - (thin ? 0.8 : 0), opacity: thin ? 0.5 : 0.7, from: CROWNS, lines, pick: own.pick });
      d.strokes.push({ color: inkOf(g), width: thin ? (t.remarkable ? 1.3 : 0.8) : t.remarkable ? 2.2 : 1.4, opacity: thin ? 0.6 : 1, from: CROWNS, lines, ...own });
    }
    d.dots.push({ at: t.at, r: t.remarkable ? TRUNK * 1.4 : TRUNK, ...dotOf(g), ...own });
    if (known && speciesKey(t.latin) !== '?') d.marks.push({ at: t.at, svg: textPicture(codes.get(speciesKey(t.latin))!, { size: 11 }), anchor: 'top', shift: [0, 4], from: CODES, rank: t.remarkable ? 0 : 1, ...own });
    if (t.remarkable && t.name) d.marks.push({ at: t.at, svg: textPicture(t.name, { size: 12, bold: true }), anchor: 'bottom', shift: [0, -5], from: 16, rank: 0, ...own });
  }

  d.legend = known ? 'Couleur : groupe d’essences · nombre d’arbres. Cliquez une ligne pour ne garder qu’elle.' : 'Aucune essence n’est renseignée autour de ce site.';
  for (const { id, label } of TREE_GROUPS) {
    const own = all.filter((t) => !t.doubtful && groupOf(t.latin) === id);
    if (!own.length) continue;
    const species = new Map<string, TreeItem[]>();
    for (const t of own) species.set(speciesKey(t.latin), [...(species.get(speciesKey(t.latin)) ?? []), t]);
    d.rows.push({
      c: klass(id, label, inkOf(id)), value: fr(own.length), swatch: dotSymbol(id), pick: known ? id : undefined,
      under: id === 'inconnu' ? [] : [...species].sort((a, b) => b[1].length - a[1].length || (a[0] < b[0] ? -1 : 1)).map(([key, l]) => ({
        code: codes.get(key)!, name: l.find((t) => t.name)?.name ?? upper(key), latin: upper(key), value: fr(l.length), pick: `${id}/${key}`,
      })),
    });
  }
  const unsure = all.filter((t) => t.doubtful).length;
  if (unsure) d.rows.push({ c: klass('doute', DOUBTFUL, INK), value: fr(unsure), swatch: symbol((r) => `<circle r="${r * 0.5}" fill="none" stroke="${INK}" stroke-width="${r * 0.2}"/>`) });
  // Outlines are only explained when some are drawn.
  const crowned = all.filter((t) => t.crown);
  for (const h of HABITS) {
    const n = crowned.filter((t) => t.habit === h.id).length;
    if (n) d.rows.push({ c: klass(`feuillage-${h.id}`, h.label, INK), value: fr(n), swatch: symbol((r) => `<path transform="scale(1 -1)" d="${paths(crownLines(h.id, r))}" fill="none" stroke="${INK}" stroke-width="${r * 0.12}"/>`) });
  }
  for (const [basis, label] of [['given', 'Couronne donnée par la source (pleine)'], ['estimated', 'Couronne estimée (vide, trait fin)']] as const) {
    const n = crowned.filter((t) => t.crown!.basis === basis).length;
    if (n) d.rows.push({ c: klass(`couronne-${basis}`, label, INK), value: fr(n), swatch: symbol((r) => `<circle r="${r * 0.92}" fill="${basis === 'given' ? INK : 'none'}" fill-opacity=".35" stroke="${INK}" stroke-opacity="${basis === 'given' ? 1 : 0.6}" stroke-width="${r * (basis === 'given' ? 0.12 : 0.07)}"/>`) });
  }
  const bare = all.length - crowned.length - unsure;
  if (bare) d.rows.push({ c: klass('tronc', 'Couronne non renseignée (tronc seul)', INK), value: fr(bare), swatch: symbol((r) => `<circle r="${r * 0.35}" fill="${INK}"/>`) });
  const count = all.length - unsure;
  if (count) d.total = `${fr(count)} arbre${count > 1 ? 's' : ''}${known ? `, ${fr([...codes.keys()].filter((k) => k !== '?').length)} essences` : ''}`;
  d.notes = ['Le point est la place du tronc. Couronnes à partir du zoom 17, codes des essences de plus près : trois lettres du genre, trois de l’espèce.', PRIVATE_TREES, ...(crowned.some((t) => t.crown!.basis === 'estimated') ? ['Couronne estimée : largeur déduite de la hauteur ou du tronc, un ordre de grandeur seulement.'] : [])];
  return d;
}

/** The tree whose trunk or crown is under the pointer, the nearest trunk first. */
export function treeAt(all: TreeItem[], [x, y]: Pt, reach: number): TreeItem | null {
  let [best, hit]: [number, TreeItem | null] = [Infinity, null];
  for (const t of all) {
    const m = Math.hypot(t.at[0] - x, t.at[1] - y);
    if (m < best && m <= Math.max(reach, t.crown?.radius ?? 0)) [best, hit] = [m, t];
  }
  return hit;
}

/** `lead`: said above the legend. `lost`: what did not come, while the rest did. */
export interface TreeAnswer { trees: TreeItem[]; notes: string[]; source?: string; lead?: string; lost?: string }
export const treeLayer = (source: string, get: (place: Place & { frame: Frame }, view: Box) => Promise<TreeAnswer>): MapLayer => ({
  id: 'arbres', group: 'Environnement', title: 'Arbres et essences', source, form: 'point', reach: 400, on: true, missing: 'Arbres : non récupérés',
  async load(place, view) {
    const { trees, notes, source: from, lead, lost } = await get(place, view);
    const inside = trees.filter(({ at: [x, y] }) => x >= view.x0 && x <= view.x1 && y >= view.y0 && y <= view.y1);
    const drawing = drawTrees(inside);
    drawing.notes.push(...notes);
    drawing.lost = lost || undefined;
    if (lead) drawing.legend = `${lead} ${drawing.legend ?? ''}`;
    const codes = plantingCodes(inside.filter((t) => !t.doubtful).map((t) => t.latin));
    return {
      drawing, at: new Date(), source: from,
      read(p, reach) {
        const t = treeAt(inside, p, reach);
        return t && { text: `${describeTree(t, codes.get(speciesKey(t.latin)))} · source : ${t.source}`, key: t.id };
      },
    };
  },
});
