/** « Où va l'eau » as a sheet, a legend and shapes laid on the model: one drawing for all three. Pure. */

import { INK, PAPER, type Klass } from '../../context/classes';
import { contour } from '../../context/themes/environnement/shared';
import { theme, type ThemeRow, type ThemeTools } from '../../context/theme';
import type { Poly } from '../../context/geo';
import type { Shown } from '../../document/facts';
import type { Pt } from '../../volume/frame';
import type { Relief } from './relief';
import { grid, STEADY, WAYS, type Answer, type Crossing } from './site';

/** One blue, light to dark; greener than the blue of the project. */
export const BLUES = ['#5aa9cf', '#1f7fb0', '#0a4a72'];
const EARTH = '#7a4a1c';
const ABOVE: Klass = { id: 'amont', label: 'Sol dont l’eau vient sur la parcelle', fill: '#d3eaf5' };
const BEHIND: Klass = { id: 'amont-creux', label: 'Idem, mais un creux la retient d’abord', fill: '#eaf4f9', hatch: { color: '#5aa9cf', kind: 'diagonal' } };
const LOW: Klass = { id: 'creux', label: 'Creux du sol (20 cm ou plus)', fill: '#b9cfe0', hatch: { color: '#0a4a72', kind: 'dots' } };
const STOP = 'Fin du tracé contre un bâtiment : sortie de l’eau non connue';
const COURT: Klass = { id: 'cour', label: 'Sol fermé par des bâtiments : sortie de l’eau non connue', fill: 'none', hatch: { color: '#8a8473', kind: 'horizontal' } };

export interface WaterData {
  a: Answer;
  source: string;
  relief: Relief | null;
  /** With the volume drawn by the student as an obstacle. */
  project: boolean;
  /** The earth moved by the project is counted. */
  earth?: boolean;
  /** Written with the map: levels and slopes. */
  levels: boolean;
}

export const fr = (v: number, d = 0): string => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
/** No false precision: two figures. */
export function about(v: number): string {
  if (v < 10) return fr(Math.round(v));
  const p = 10 ** (Math.floor(Math.log10(v)) - 1);
  return fr(Math.round(v / p) * p);
}
export const widthClass = (area: number): number => WAYS.filter((w) => area >= w).length - 1;
const WIDTH = [0.55, 1, 1.7];

const cells = (a: Answer, own: (i: number) => boolean): Poly[] => {
  const g = grid(a.n, a.half);
  for (let i = 0; i < g.z.length; i++) g.z[i] = +own(i);
  const got = contour(g, 0.5, 2 * g.cell ** 2);
  return got ? [got] : [];
};

/** Drawn before the errors of the survey were tried, or not found again often enough: never a full line. */
const steady = (w: { sure: number }): boolean => w.sure >= STEADY;
const unchecked = (a: Answer): boolean => a.ways.some((w) => Number.isNaN(w.sure));

const compass = ([x, y]: Pt): string => ['est', 'nord-est', 'nord', 'nord-ouest', 'ouest', 'sud-ouest', 'sud', 'sud-est'][Math.round((Math.atan2(y, x) * 4) / Math.PI + 8) % 8];
export const where = (c: Pick<Crossing, 'at' | 'street'>): string => c.street ?? `côté ${compass(c.at)}`;
const areaText = (c: { area: number; more: boolean }): string => `${c.more ? 'au moins ' : ''}${about(c.area)} m²`;

/** What a student must take away, in full sentences. */
export function sentences({ a }: Pick<WaterData, 'a'>): { total: string; facts: string[] } {
  const { own, catchment: c, arrivals, exits, lows } = a;
  const facts: string[] = [];
  if (own.free < 0.05 * own.area || own.free < 12) {
    const near = a.ways.filter((w) => w.pts.some((p) => Math.hypot(...p) < 30)).sort((x, y) => y.area - x.area)[0];
    return { total: 'La parcelle est presque entièrement bâtie : pas de sol où suivre l’eau.', facts: near ? [`Le plus grand chemin de l’eau à moins de 30 m rassemble environ ${about(near.area)} m² de sol.`] : [] };
  }
  const range = c.range && c.range[1] - c.range[0] > 0.2 * Math.max(c.area, 50) ? ` Avec l’erreur du relevé : de ${about(c.range[0])} à ${about(c.range[1])} m².` : '';
  const total = c.area < 20 ? `D’après la pente, presque aucune eau n’arrive des voisins ou de la rue.${range}` : `L’eau d’environ ${areaText(c)} de sol arrive sur la parcelle, qui a ${about(own.free)} m² de sol libre.${range}`;
  if (c.area >= 20 && c.behind > 0.2 * c.area) facts.push(`${fr((100 * c.behind) / c.area)} % de ce sol est derrière un creux : son eau n’arrive que si le creux déborde.`);
  const list = (l: Crossing[]) => {
    const by = new Map<string, Crossing>();
    for (const x of l) { const was = by.get(where(x)); by.set(where(x), was ? { ...was, area: was.area + x.area, more: was.more || x.more } : x); }
    return [...by.values()].sort((x, y) => y.area - x.area).slice(0, 3).map((x) => `${where(x)} (${areaText(x)})`).join(' ; ');
  };
  if (arrivals.length && c.area >= 20) facts.push(`Elle arrive par : ${list(arrivals)}.`);
  if (exits.length) facts.push(`Elle repart par : ${list(exits)}.`);
  if (own.shut > 0.2 * own.free) facts.push(`${about(own.shut)} m² du sol libre sont fermés par des bâtiments : le calcul ne voit ni porche, ni évacuation.`);
  const near = lows.filter((l) => Math.hypot(...l.at) < 100);
  if (near.length) facts.push(`${near.length > 1 ? `${near.length} creux du sol` : 'Un creux du sol'} à moins de 100 m ; le plus profond : environ ${fr(near[0].depth, 1)} m sous ses bords.`);
  return { total, facts };
}

/** For the synthesis and the document: what holds once the errors of the survey are counted. The rest is not handed over. */
export function proofOf(d: WaterData, at: Date): Shown[] {
  const { own, catchment: { area, behind, range } } = d.a;
  const date = at.toLocaleDateString('fr-FR');
  const source = `Polis, d’après IGN (altitudes ${d.source}, BD TOPO)`;
  const out: Shown[] = [];
  const free = own.free >= 0.05 * own.area && own.free >= 12;
  // From one calculation to the next the ground above may change tenfold: then nothing is said of it.
  if (free && range && range[1] < 50) {
    out.push({ id: 'eau-amont', title: 'Eau de pluie sur le sol', kind: 'calcul', source, date, text: 'd’après la pente seule, presque aucune eau n’arrive des voisins ou de la rue. Égouts, caniveaux et murs non connus ; ce n’est pas une carte d’inondation.' });
  } else if (free && range && range[1] <= 3 * Math.max(range[0], 1) && behind < 0.5 * area) {
    out.push({ id: 'eau-amont', title: 'Eau de pluie sur le sol', kind: 'calcul', source, date, text: `d’après la pente seule, l’eau de ${about(range[0])} à ${about(range[1])} m² de sol voisin arrive sur la parcelle. Égouts, caniveaux et murs non connus ; ce n’est pas une carte d’inondation.` });
  }
  const steep = (d.relief?.slopes ?? []).filter((s) => !s.flat).sort((x, y) => y.pct - x.pct)[0];
  if (steep) out.push({ id: 'eau-rue', title: 'Pente de la rue', kind: 'calcul', source: `Polis, d’après IGN (altitudes ${d.source})`, date, text: `${steep.name}, pente d’environ ${fr(steep.pct, steep.pct < 3 ? 1 : 0)} % sur ${fr(steep.long)} m ; elle descend vers ${where({ at: [steep.to[0] - steep.from[0], steep.to[1] - steep.from[1]], street: null }).replace('côté ', 'le côté ')}.` });
  return out;
}

export const NOTES = [
  'Calcul de Polis : l’eau suit la pente du sol et contourne les bâtiments. Rien d’autre.',
  'Non connus : caniveaux, bordures, égouts, grilles, murs, porches, caves. En ville, une grande partie de l’eau part à l’égout.',
  'Un creux de plus de 50 cm garde l’eau dans ce calcul. Quand un bâtiment barre la pente, le tracé s’arrête là : en vrai, l’eau passe par un porche, une grille ou un égout que les données ne montrent pas.',
  'Les trous étroits du relevé (escaliers, rampes de parking, chantiers) sont bouchés avant le calcul.',
  'L’eau des toits n’est pas comptée : ses descentes ne sont pas connues.',
  'Ce n’est pas une carte d’inondation : ni hauteur d’eau, ni volume de pluie. Pour le risque, voir les plans officiels dans « Cartes ».',
];

export function rowsOf(d: WaterData): ThemeRow[] {
  const { a } = d;
  const has = (v: number) => a.above.some((x) => x === v);
  const shaky = a.ways.some((w) => !steady(w));
  const line = (w: number, color: string, dash = '') => (x: number, y: number, long: number, h: number) => `<path d="M${x} ${y + h / 2}h${long}" fill="none" stroke="${color}" stroke-width="${w}"${dash && ` stroke-dasharray="${dash}"`}/>`;
  return [
    ...[2, 1, 0].flatMap((k): ThemeRow[] => (a.ways.some((w) => widthClass(w.area) === k) ? [{
      c: { id: `chemin${k}`, label: `Chemin de l’eau : ${['150 à 500', '500 à 2 000', 'plus de 2 000'][k]} m² de sol en amont`, fill: BLUES[k] }, value: '', swatch: line(WIDTH[k], BLUES[k]),
    }] : [])),
    ...(shaky ? [{ c: { id: 'incertain', label: unchecked(a) ? 'Tirets : tracé pas encore vérifié' : 'Tirets : tracé incertain, il change avec l’erreur du relevé', fill: BLUES[1], unknown: true }, value: '', swatch: line(0.7, BLUES[1], '1.4 .9') }] : []),
    ...(has(1) ? [{ c: ABOVE, value: '' }] : []), ...(has(2) ? [{ c: BEHIND, value: '' }] : []),
    ...(a.lows.length ? [{ c: LOW, value: '' }] : []),
    ...(a.stops.length ? [{ c: { id: 'fin', label: STOP, fill: BLUES[2] }, value: '', swatch: (x: number, y: number, w: number, h: number) => cross([x + w / 2, y + h / 2], 1.1, 0.5) }] : []),
    ...(a.shut.some((v) => v === 1) ? [{ c: COURT, value: '' }] : []),
    ...(d.levels && d.relief ? [{ c: { id: 'cote', label: 'Altitude du sol (m NGF) et pente de la rue', fill: EARTH }, value: '', swatch: (x: number, y: number, w: number, h: number) => arrow([x + 0.4, y + h / 2], [x + w - 0.4, y + h / 2], 0.35, 1.2) }] : []),
  ];
}

const cross = ([x, y]: Pt, r: number, width: number): string => { const n = (v: number) => v.toFixed(2); return `<path d="M${n(x - r)} ${n(y - r)}L${n(x + r)} ${n(y + r)}M${n(x - r)} ${n(y + r)}L${n(x + r)} ${n(y - r)}" fill="none" stroke="${BLUES[2]}" stroke-width="${width}"/>`; };

/** An arrow in sheet units, as one path that the model can read back (map-layers/capture.ts). */
function arrow(a: Pt, b: Pt, width: number, head: number, color = EARTH): string {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const [u, v] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  const n = (x: number) => String(+x.toFixed(2));
  const at = (back: number, side: number) => `${n(b[0] - u * back - v * side)} ${n(b[1] - v * back + u * side)}`;
  return `<path d="M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}M${at(head, head * 0.6)}L${n(b[0])} ${n(b[1])}L${at(head, -head * 0.6)}" fill="none" stroke="${color}" stroke-width="${width}"/>`;
}

/** Barbs along a way, so that its direction is read without colour or movement. */
function barbs(pts: Pt[], t: ThemeTools, gap: number): string {
  const out: string[] = [];
  let left = gap / 2;
  for (let i = 1; i < pts.length; i++) {
    const [a, b] = [pts[i - 1], pts[i]];
    left -= Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (left > 0) continue;
    left = gap;
    const from = pts[Math.max(0, i - 3)];
    const l = Math.hypot(b[0] - from[0], b[1] - from[1]);
    if (!l) continue;
    const [u, v] = [(b[0] - from[0]) / l, (b[1] - from[1]) / l];
    const h = (2.2 * t.k) / t.mm;
    out.push(t.line([[b[0] - u * h - v * h * 0.6, b[1] - v * h + u * h * 0.6], b, [b[0] - u * h + v * h * 0.6, b[1] - v * h - u * h * 0.6]]));
  }
  return out.join('');
}

export const water = theme<WaterData>({
  id: 'eau-ruissellement',
  title: 'Où va l’eau',
  legend: 'D’après la pente du sol · calcul approché',
  source: 'IGN, altitudes (LiDAR HD ou RGE ALTI) et BD TOPO, Licence Ouverte 2.0. Calcul : Polis.',
  scale: 1000,
  streetNames: true,
  missing: 'Chemins de l’eau : non calculés',
  load: () => Promise.reject(new Error('le calcul se lance dans l’étape Volume')),
  draw(d, t) {
    const { a, relief } = d;
    const said = sentences(d);
    const seen = (p: Pt) => p[0] > t.view.x0 && p[0] < t.view.x1 && p[1] > t.view.y0 && p[1] < t.view.y1;
    const low = new Set(a.lows.flatMap((l) => l.cells));
    const ways = a.ways.filter((w) => w.pts.some(seen)).sort((x, y) => x.area - y.area);
    const way = (w: (typeof ways)[number]) => {
      const k = widthClass(w.area);
      const dash = !steady(w) ? ` stroke-dasharray="${2.2 * t.k} ${1.4 * t.k}"` : '';
      return `<path d="${t.line(w.pts)}" fill="none" stroke="${BLUES[k]}" stroke-width="${WIDTH[k] * t.k}" stroke-linejoin="round"${dash}/>`
        + (k ? `<path d="${barbs(w.pts, t, k === 2 ? 34 : 26)}" fill="none" stroke="${BLUES[k]}" stroke-width="${0.6 * t.k}"/>` : '');
    };
    const gate = (c: Crossing, name: string) => {
      const [x, y] = t.put(c.at);
      return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${1.1 * t.k}" fill="${name === 'Arrive' ? PAPER : INK}" stroke="${INK}" stroke-width="${0.4 * t.k}"/>${t.label([x, y - 2 * t.k], 2.4 * t.k, name, 'text-anchor="middle" font-weight="600"')}`;
    };
    // Names too close to be read are left out: the largest crossings first, then the altitudes.
    const taken: Pt[] = [];
    const clear = (at: Pt, room = 7): boolean => { const ok = taken.every((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) > room * t.k); if (ok) taken.push(at); return ok; };
    const free = a.own.free >= 12 && a.own.free >= 0.05 * a.own.area;
    const gates = free ? [...(a.catchment.area >= 20 ? a.arrivals.slice(0, 3).map((c) => ({ c, name: 'Arrive' })) : []), ...a.exits.slice(0, 3).map((c) => ({ c, name: 'Sort' }))]
      .sort((x, y) => y.c.area - x.c.area).filter(({ c }) => clear(c.at)).map(({ c, name }) => gate(c, name)).join('') : '';
    const levels = d.levels && relief ? relief.slopes.map((s) => {
      const [p, q] = [t.put(s.from), t.put(s.to)];
      // Off the middle, where an altitude is written.
      const mid: Pt = [p[0] * 0.7 + q[0] * 0.3, p[1] * 0.7 + q[1] * 0.3];
      const words = s.flat ? 'presque plat' : `pente ${fr(s.pct, s.pct < 3 ? 1 : 0)} %`;
      return (s.flat ? '' : arrow(p, q, 0.5 * t.k, 2.4 * t.k)) + (clear([s.from[0] * 0.7 + s.to[0] * 0.3, s.from[1] * 0.7 + s.to[1] * 0.3]) ? t.label([mid[0], mid[1] - 1.2 * t.k], 2.4 * t.k, words, 'text-anchor="middle"') : '');
    }).join('') + relief.spots.filter((s) => seen(s.at) && clear(s.at)).map((s) => {
      const [x, y] = t.put(s.at);
      const r = 0.9 * t.k;
      return `<path d="M${(x - r).toFixed(2)} ${y.toFixed(2)}h${(2 * r).toFixed(2)}M${x.toFixed(2)} ${(y - r).toFixed(2)}v${(2 * r).toFixed(2)}" fill="none" stroke="${EARTH}" stroke-width="${0.3 * t.k}"/>${t.label([x + 1.2 * t.k, y - 0.8 * t.k], 2.2 * t.k, fr(s.z, 1))}`;
    }).join('') : '';
    return {
      body: t.areas(ABOVE, cells(a, (i) => a.above[i] === 1)) + t.areas(BEHIND, cells(a, (i) => a.above[i] === 2)) + t.areas(COURT, cells(a, (i) => a.shut[i] === 1)) + t.areas(LOW, cells(a, (i) => low.has(i)))
        + ways.map(way).join('') + a.stops.filter((s) => seen(s.at)).map((s) => cross(t.put(s.at), 1.1 * t.k, 0.5 * t.k)).join('') + gates + levels,
      rows: rowsOf(d),
      total: said.total,
      facts: said.facts,
      notes: [
        ...(unchecked(a) ? ['Tracés pas encore vérifiés avec l’erreur du relevé : attendez la fin du calcul avant d’enregistrer.'] : []),
        `${d.project ? 'État dessiné : avec votre projet.' : 'État dessiné : aujourd’hui.'} Altitudes : IGN, ${d.source}, une tous les ${fr((2 * a.half) / (a.n - 1), 1)} m ; sous les bâtiments, le sol est déduit. Erreur prise en compte : ${d.source === 'LiDAR HD' ? '10 cm (annoncée par l’IGN)' : '20 cm (supposée)'}.`,
        ...(d.earth ? ['Avec le projet : le terrain fini de la parcelle est compté (remblais, déblais, soutènements).'] : []),
        ...NOTES,
      ],
      source: `IGN, altitudes ${d.source} et BD TOPO, Licence Ouverte 2.0. Calcul : Polis.`,
    };
  },
});
