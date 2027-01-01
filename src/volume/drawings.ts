/**
 * Architect's drawings of the site: the plan masse (roofs, shadows, trees, streets) and a section through the parcel.
 * Pure. Bodies are written in metres, y upwards, and scaled by whoever shows them: the plan on screen, or a sheet.
 */

import { ACCENT, HAIRLINE, INK, MUTED, PAPER } from '../context/classes';
import { layout, scaleBar, type Format, type Poly } from '../context/geo';
import { glue, streetNames, text, wrap } from '../context/sheet';
import { grounded, lowOf, signedLevel } from './blocks';
import type { Pt } from './frame';
import { clipLines, contours, contourStep } from '../dxf/geometry';
import { CARD, type Decor, type Tree } from './maquette';
import { heightText, PRIVATE_TREES, sourcesOf } from '../data/trees';
import type { Project } from './model';
import { castOnGround, onGround, onRoof, projectSolids, runOf, type Solid } from './shade';
import { inside } from './shape';
import { roofLines, type P3 } from './lod2';
import { TEST, type Ask } from './recul';
import { reculCut } from './recul-cut';
import { placeFigure, textRect, type Figure, type Rect, type Seg } from './figure-places';
import { axes, crossings, nearestOn, onBoard, outlines, sliceSite, type Cut } from './section';
import { cubic, type Finished } from './terrain/grade';
import { BROUGHT, DUG } from './terrain/mesh';
import { groundAt, HALF, spacingOf, type Ground } from './site3d';
import { groundWith } from './terrain/grade';
import { codesOf, colourOf, DOUBT, habitsOf, isBare, isUnsure, joined, existing, keyOf, LIDAR, plantMarks, named, oneInk, paler, rootOf, ROOTS_NOTE, runsOf, silhouette, speciesList, roadsOf, symbol, treeMarks, type LegendSpecies, type Road } from './tree-draw';

export const DRAWING_SCALES = [200, 500, 1000] as const;
export type DrawingScale = (typeof DRAWING_SCALES)[number];

/** Pen width in the drawing's own units, from millimetres on paper. */
type Pen = (mm: number) => string;
const n = (v: number): string => String(+v.toFixed(2));
const ring = (r: Pt[]): string => (r.length > 2 ? `M${r.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}Z` : '');
const rings = (rs: Pt[][]): string => rs.map(ring).join('');
const polys = (ps: Poly[]): string => ps.map((p) => rings([p.ring, ...p.holes])).join('');
const SHADE = 'fill="#23211c" fill-rule="nonzero" stroke="none"';
const ROOF = '#ffffff';
const OURS = '#dfe8f0';
/** Roadway: lighter than the ground, so that a shadow on it still reads as a shadow. */
const ROAD = '#fcfbf8';
const EDGE = '#8f8878';
/** Demolished: yellow, as on French permit drawings. */
const GONE = '#c79a00';
const GONE_FILL = '#fff3bf';
/** The limit that a setback asks for, and what stands too near. */
const ASKED = '#9a5b00';
const NEAR = '#b3261e';
/** Shadows by convention: from the north-west, at 45°. */
export const CONVENTION: [number, number, number] = [-0.5, 0.5, Math.SQRT1_2];

const disc = ([x, y]: Pt, r: number): string => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;

/** What the project stands on: the finished ground where there is one. */
const soilOf = (o: Pick<DrawingInput, 'ground' | 'finished'>): Ground | null => (o.finished ? groundWith(o.finished) : o.ground);
const known = new WeakMap<Ground, ReturnType<typeof linesOf>>();
/** Kept with the terrain: they take a tenth of a second and never change. */
export function reliefLines(ground: Ground, only?: Only): ReturnType<typeof linesOf> {
  if (only) return linesOf(ground, only);
  const found = known.get(ground) ?? linesOf(ground);
  known.set(ground, found);
  return found;
}
/** Contour lines for drawings: every half metre where the land is nearly flat. `main`: the heavier ones. */
type Only = { land: Pt[][]; keep: 'inside' | 'outside' };
function linesOf(ground: Ground, only?: Only): { step: number; lines: { z: number; pts: Pt[]; main: boolean }[] } {
  const range = ground.z.reduce((m, v) => Math.max(m, v), -Infinity) - ground.z.reduce((m, v) => Math.min(m, v), Infinity);
  const step = range <= 8 ? 0.5 : contourStep(ground);
  const every = step < 1 ? 2 : 5;
  return { step, lines: (only ? clipLines(contours(ground, step), only.land, only.keep) : contours(ground, step)).map(({ z, pts, closed }) => ({ z, pts: closed ? [...pts, pts[0]] : pts, main: Math.round(z / step) % every === 0 })) };
}

function relief(ground: Ground | null, pen: Pen): string {
  if (!ground) return '';
  const { lines } = reliefLines(ground);
  const draw = (main: boolean) => lines.filter((l) => l.main === main)
    .map((l) => `M${l.pts.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}`).join('');
  return `<g fill="none" stroke="#a5875a" stroke-linejoin="round"><path d="${draw(false)}" stroke-width="${pen(0.13)}"/><path d="${draw(true)}" stroke-width="${pen(0.25)}"/></g>`;
}

/** What does not move while the project is drawn. `live`: shadows left as many shapes, quick to work out and the same to the eye. */
export function siteLayers(solids: Solid[], decor: Decor | null, trees: Tree[], ground: Ground | null, sun: [number, number, number], pen: Pen, live = false, wood: { dot: number; trunk?: number; least?: number; mass?: boolean; roots?: boolean; winter?: boolean } = { dot: 0.25 }) {
  const run = runOf(sun);
  const known = solids.filter((s) => s.top > s.base);
  const widths = new Map<number, string>();
  for (const s of decor?.streets ?? []) if (s.width) widths.set(s.width, `${widths.get(s.width) ?? ''}M${s.line.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}`);
  return {
    base: `<path d="${ring([[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]])}" fill="${CARD.base}"/>`
      + `<path d="${polys((decor?.greens ?? []).flatMap((g) => g.polys))}" fill="${CARD.green}" fill-rule="evenodd"/>`
      + `<path d="${polys(decor?.water ?? [])}" fill="${CARD.water}" fill-rule="evenodd"/>`
      + `<g fill="none" stroke-linecap="round" stroke-linejoin="round" class="art-streets">${[...widths].map(([w, d]) => `<path d="${d}" stroke="${EDGE}" stroke-width="${n(w + 0.2)}"/>`).join('')}${[...widths].map(([w, d]) => `<path d="${d}" stroke="${ROAD}" stroke-width="${w}"/>`).join('')}</g>${relief(ground, pen)}`,
    ground: run ? `${live ? known.map((s) => `<path d="${rings(castOnGround(s, run, ground))}" ${SHADE}/>`).join('') : `<path d="${rings(onGround(known, run, ground))}" ${SHADE}/>`}<path d="${trees.filter((t) => !isUnsure(t, !!wood.winter)).map((t) => {
      // Without leaves, or of unknown size, only the trunk darkens the ground.
      const [x, y] = [run[0] * t.height, run[1] * t.height];
      if (!t.crown || isBare(t, !!wood.winter)) {
        const w = 0.2 / (Math.hypot(x, y) || 1);
        return t.known ? ring([[t.at[0] - y * w, t.at[1] + x * w], [t.at[0] + y * w, t.at[1] - x * w], [t.at[0] + x + y * w, t.at[1] + y - x * w], [t.at[0] + x - y * w, t.at[1] + y + x * w]]) : '';
      }
      return disc([t.at[0] + x * 0.64, t.at[1] + y * 0.64], t.crown.radius);
    }).join('')}" ${SHADE}/><path d="${trees.filter((t) => t.known && isUnsure(t, !!wood.winter)).map((t) => disc([t.at[0] + run[0] * t.height * 0.64, t.at[1] + run[1] * t.height * 0.64], t.crown!.radius)).join('')}" ${SHADE} fill-opacity="0.45"/>` : '',
    roofs: `<path d="${solids.map((s) => rings(s.rings)).join('')}" fill="${ROOF}" fill-rule="evenodd" stroke="${INK}" stroke-width="${pen(0.18)}" stroke-linejoin="round"/>`,
    ridges: `<path d="${solids.flatMap((s) => (s.roof ? roofLines(s.roof).filter((l) => l.kind !== 'egout' && l.kind !== 'rive') : [])).map((l) => `M${n(l.a[0])} ${n(l.a[1])}L${n(l.b[0])} ${n(l.b[1])}`).join('')}" fill="none" stroke="${EDGE}" stroke-width="${pen(0.1)}"/>`,
    roofShade: run ? `<path d="${known.map((s) => rings(onRoof(s, known, run))).join('')}" ${SHADE}/>` : '',
    trees: live ? '' : treeMarks(trees, { line: pen(wood.mass ? 0.13 : 0.25), thin: { line: pen(0.18) }, dot: wood.dot, trunk: wood.trunk, least: wood.least, mass: wood.mass, roots: wood.roots ? `${pen(0.8)} ${pen(0.6)}` : undefined }),
  };
}

export function projectLayers(project: Project, solids: Solid[], ground: Ground | null, sun: [number, number, number], pen: Pen, fill = OURS) {
  const run = runOf(sun);
  const own = projectSolids(project);
  const known = solids.filter((s) => s.top > s.base);
  return {
    ground: run && own.length ? `<path d="${rings(onGround(own, run, ground))}" ${SHADE}/>` : '',
    roofShade: run && own.length ? `<path d="${known.map((s) => rings(onRoof(s, own, run))).join('')}" ${SHADE}/>` : '',
    body: own.map((s) => `<path d="${rings(s.rings)}" fill="${fill}" fill-rule="evenodd" stroke="${ACCENT}" stroke-width="${pen(0.5)}" stroke-linejoin="round"/>`
      + (s.roof ? `<path d="${roofLines(s.roof).filter((l) => l.kind === 'faitage').map((l) => `M${n(l.a[0])} ${n(l.a[1])}L${n(l.b[0])} ${n(l.b[1])}`).join('')}" fill="none" stroke="${ACCENT}" stroke-width="${pen(0.25)}"/>` : '')
      + (s.free?.edges.length ? `<path d="${s.free.edges.map(([a, b]) => `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`).join('')}" fill="none" stroke="${ACCENT}" stroke-width="${pen(0.25)}"/>` : '')
      + (run ? `<path d="${rings(onRoof(s, [...known, ...own], run))}" ${SHADE} fill-opacity="0.3"/>` : '')).join(''),
  };
}

/** One group per kind of surface, so that shadows meeting never add up. */
export const shadeGroup = (d: string): string => `<g opacity="0.25">${d}</g>`;

/** A model brought from Rhino or Blender, as the drawings need it. */
export interface DrawnModel {
  footprint(): { ring: Pt[]; holes: Pt[][] }[];
  solids(): Solid[];
  slice(o: Pt, u: Pt): [Pt, Pt][];
  top(): number;
  /** False when its outline in plan is a simplified one, too large. */
  exact?(): boolean;
}

export const HULL_NOTE = 'Emprise approchée du modèle importé : contour extérieur simplifié, creux et cours remplis.';

/** Imported models in plan: outline, and the shadow they cast. The shadow they receive is not drawn. */
export function modelLayers(models: DrawnModel[], solids: Solid[], ground: Ground | null, sun: [number, number, number], pen: Pen) {
  const run = runOf(sun);
  const own = models.flatMap((m) => m.solids());
  return {
    ground: run && own.length ? `<path d="${rings(onGround(own, run, ground))}" ${SHADE}/>` : '',
    roofShade: run && own.length ? `<path d="${solids.filter((s) => s.top > s.base).map((s) => rings(onRoof(s, own, run))).join('')}" ${SHADE}/>` : '',
    body: models.length ? `<path d="${models.flatMap((m) => m.footprint()).map((f) => rings([f.ring, ...f.holes])).join('')}" fill="${OURS}" fill-rule="evenodd" stroke="${ACCENT}" stroke-width="${pen(0.5)}" stroke-linejoin="round"/>` : '',
  };
}

export interface DrawingInput {
  format: Format;
  scale: DrawingScale;
  /** Parcel number, as printed. */
  label: string;
  parcel: Pt[][];
  project: Project;
  solids: Solid[];
  decor: Decor | null;
  trees: Tree[];
  /** Natural, as measured. */
  ground: Ground | null;
  /** The ground once the project is built (terrain/): the section shows both, everything else stands on this one. */
  finished?: Finished | null;
  sun: [number, number, number];
  /** "27/12/2026 à 12:00, heure légale". Null: shadows by convention, not the sun's. */
  hour: string | null;
  /** Address, for the title block. */
  place?: string;
  /** Typed by the student (src/context/titleblock.ts). */
  title?: string;
  author?: string;
  group?: string;
  models?: DrawnModel[];
  /** Existing buildings taken away in this drawing. */
  gone?: Solid[];
  /** Where the section is cut. */
  cut?: Cut | null;
  /** Leaves are down at the date of the shadows. */
  winter?: boolean;
  /** Species pointed at: the others fade (on screen only). */
  pick?: string | null;
  /** Black and greys only, for a one-ink print. */
  mono?: boolean;
  /** Circles of the root zones, where the girth is known. */
  roots?: boolean;
  /** Setbacks on the section (a trial, recul-cut.ts): the exercise, or the rules that were confirmed. */
  recul?: { parcel: Pt[]; asks: Ask[] };
}

/** Volumes on a platform; none when the project has a single level. */
const platformsIn = ({ blocks }: Project) => { const on = grounded(blocks); return blocks.some((b) => b.ground) ? blocks.filter((b) => on.has(b.id)) : []; };
const fr = (v: number, d = 2): string => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const halo = (x: number, y: number, size: number, s: string, more = ''): string =>
  text(x, y, size, s, `${more.replace(/ ?fill="[^"]*"/, '')} fill="${PAPER}" stroke="${PAPER}" stroke-width="${n(size * 0.32)}" stroke-linejoin="round"`) + text(x, y, size, s, more);

/** Heights of the words on a sheet, mm times `k`: at A3, 3 mm for the notes and 3,5 mm for the key and the title block. */
export const NOTE = 2.62;
export const LABEL = 3.06;

type Area = { x: number; y: number; w: number; h: number };
/** What goes round a drawing, once the drawing's window is known. */
interface Around { body: string; rows: [string, string][]; notes: string[]; woods?: Tree[]; missed?: number }

/** The notes under the drawing, in columns: their lines, and the height they take. A paragraph is never cut in two. */
function noteColumns(notes: string[], width: number, k: number): { h: number; w: number; columns: string[][][] } {
  const gap = 5 * k;
  const count = Math.max(2, Math.floor(width / (85 * k)));
  const w = (width - gap * (count - 1)) / count;
  // « : » and the like stay with their word.
  const paras = notes.map((s) => wrap(glue(s), NOTE * k, w).map((l) => l.replace(/\u00a0/g, ' ')));
  const tall = (p: string[]) => p.length * NOTE * 1.32 * k + 1.2 * k;
  for (let h = paras.reduce((a, p) => a + tall(p), 0) / count; ; h += k) {
    const columns: string[][][] = [[]];
    let y = 0;
    for (const p of paras) {
      if (y && y + tall(p) > h) { columns.push([]); y = 0; }
      columns[columns.length - 1].push(p);
      y += tall(p);
    }
    if (columns.length <= count) return { h: Math.max(...columns.map((c) => c.reduce((a, p) => a + tall(p), 0))) + k, w, columns };
  }
}

/** The sheet around a drawing: frame, title, key, scale and north on the right; the notes and the sources under it. */
function page(o: DrawingInput, title: string, draw: (map: Area) => Around, north: boolean, mass = false): string {
  const { w, h, k, map: full, col: side } = layout(o.format);
  // Wider than on the maps: the words are larger.
  const extra = 14 * k;
  const col = { ...side, x: side.x - extra, w: side.w + extra };
  const wide = { ...full, w: full.w - extra };
  // Only who answered, and with something drawn here.
  const sources = (woods: Tree[]) => {
    const drawn = sourcesOf(woods.flatMap((t) => t.record ?? []));
    const map0 = o.decor?.greens.length && !drawn.some((s) => s.includes('OpenStreetMap')) ? ['© contributeurs OpenStreetMap (ODbL)'] : [];
    return `Sources : IGN BD TOPO, IGN LiDAR HD et cadastre (Licence Ouverte 2.0)${[...drawn, ...map0].map((s) => ` ; ${s}`).join('')}. Dessin : Polis.`;
  };
  // The window is what the notes leave: they depend a little on what it shows, so it is drawn again if they grow.
  let taken = 0;
  let map = wide;
  let around = draw(map);
  let said = noteColumns([...around.notes, sources(around.woods ?? [])], wide.w, k);
  for (let i = 0; i < 4 && said.h > taken; i++) {
    taken = said.h;
    map = { ...wide, h: wide.h - taken - 3 * k };
    around = draw(map);
    said = noteColumns([...around.notes, sources(around.woods ?? [])], wide.w, k);
  }
  const { body, rows, woods = [], missed = 0 } = around;
  const out: string[] = [];
  let y = col.y;
  const para = (s: string, size: number, more = '', x = col.x, width = col.w) => {
    for (const l of wrap(s, size, width)) { y += size * 1.32; out.push(text(x, y, size, l, more)); }
  };
  if (o.title) { para(o.title, 6 * k, 'font-weight="600"'); y += k; }
  para(title, (o.title ? 4.2 : 6) * k, 'font-weight="600"');
  y += k;
  para(`Parcelle ${o.label}`, LABEL * k, `fill="${MUTED}"`);
  y += 5 * k;
  for (const [swatch, label] of rows) {
    const top = y;
    out.push(`<g transform="translate(${n(col.x)} ${n(top)}) scale(${k})">${swatch}</g>`);
    y -= 0.35 * k;
    para(label, LABEL * k, '', col.x + 9 * k, col.w - 9 * k);
    y = Math.max(y + 1.2 * k, top + 5.4 * k);
  }
  // From the bottom: scale and north, then the title block above them. It is never left out.
  const bar = scaleBar(o.scale, 44 * k);
  const bottom = col.y + col.h;
  const by = bottom - 12.5 * k;
  // What is known is written, the rest is left for the student's pen.
  const today = new Date().toLocaleDateString('fr-FR');
  const fields = ([['Adresse', o.place ?? ''], ['Auteur', o.author ?? ''], ['Groupe, date', o.group ?? ''], ['Cours', ''], ['Imprimé le', today], ['Planche', '']] as const)
    .map(([name, value]) => ({ name, lines: wrap(value.trim(), LABEL * k, col.w - 23 * k) }));
  const tall = (f: { lines: string[] }) => 5.4 * k + (Math.max(1, f.lines.length) - 1) * LABEL * 1.2 * k;
  const start = by - 13 * k - fields.reduce((a, f) => a + tall(f), 0);
  let fy = start;
  for (const f of fields) {
    out.push(text(col.x, fy + 4.2 * k, LABEL * k, f.name, `fill="${MUTED}"`), ...f.lines.map((l, i) => text(col.x + 23 * k, fy + 4.2 * k + i * LABEL * 1.2 * k, LABEL * k, l)));
    fy += tall(f);
    out.push(`<path d="M${n(col.x)} ${n(fy)}h${n(col.w)}" stroke="${HAIRLINE}" stroke-width="${n(0.18 * k)}"/>`);
  }
  // Trees: in the column when the title block still fits, else in a corner of the drawing.
  let corner = '';
  if (woods.length) {
    const list = speciesList(woods, codesOf(o.trees));
    const room = start - y - 3 * k;
    const inside = room > 45 * k;
    let key = treeKey(woods, list, col.w, k, inside ? room : Math.min(75 * k, map.h * 0.45), mass, missed);
    if (inside && key.h <= room) out.push(`<g transform="translate(${n(col.x)} ${n(y + k)})">${key.svg}</g>`);
    else {
      if (inside) key = treeKey(woods, list, col.w, k, Math.min(75 * k, map.h * 0.45), mass, missed);
      const [w0, h0] = [col.w + 4 * k, key.h + 3 * k];
      corner = `<g transform="translate(${n(map.x)} ${n(map.y + map.h - h0)})"><rect width="${n(w0)}" height="${n(h0)}" fill="${PAPER}" stroke="${INK}" stroke-width="${n(0.2 * k)}"/><g transform="translate(${n(2 * k)} ${n(k)})">${key.svg}</g></g>`;
    }
  }
  said.columns.forEach((c, i) => {
    let ny = map.y + map.h + 3 * k;
    for (const p of c) {
      for (const l of p) { ny += NOTE * 1.32 * k; out.push(text(map.x + i * (said.w + 5 * k), ny - 0.3 * NOTE * k, NOTE * k, l, `fill="${MUTED}"`)); }
      ny += 1.2 * k;
    }
  });
  const q = bar.mm / 4;
  out.push(`<g id="echelle"><rect x="${n(col.x)}" y="${n(by)}" width="${n(bar.mm)}" height="${n(1.4 * k)}" fill="${PAPER}" stroke="${INK}" stroke-width="0.2"/>${[0, 2].map((i) => `<rect x="${n(col.x + i * q)}" y="${n(by)}" width="${n(q)}" height="${n(1.4 * k)}" fill="${INK}"/>`).join('')}${
    text(col.x, by - 1.2 * k, LABEL * k, '0')}${text(col.x + bar.mm, by - 1.2 * k, LABEL * k, `${bar.metres} m`, 'text-anchor="middle"')}</g>`,
  text(col.x, by + 6 * k, LABEL * k, `Échelle 1:${o.scale} · 1 cm = ${fr(o.scale / 100, 0)} m`, 'font-weight="600"'),
  text(col.x, by + 10.8 * k, LABEL * k, `Juste si la feuille ${o.format} est imprimée à 100 %.`, `fill="${MUTED}"`));
  if (north) {
    const nx = col.x + col.w - 4 * k;
    out.push(`<g id="nord"><path d="M${n(nx)} ${n(by - 7.5 * k)}l${n(2.4 * k)} ${n(8.5 * k)}l${n(-2.4 * k)} ${n(-1.8 * k)}l${n(-2.4 * k)} ${n(1.8 * k)}Z" fill="${INK}"/>${text(nx, by - 8.6 * k, LABEL * k, 'N', 'text-anchor="middle" font-weight="600"')}</g>`);
  }
  const sheet = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" font-family="'Segoe UI', Inter, Arial, sans-serif" role="img" aria-label="${title}, échelle 1:${o.scale}">`
    + `<defs><clipPath id="fenetre"><rect x="${map.x}" y="${map.y}" width="${n(map.w)}" height="${n(map.h)}"/></clipPath></defs><rect width="${w}" height="${h}" fill="${PAPER}"/>`
    + `<g id="dessin" clip-path="url(#fenetre)">${body}</g>${corner}<rect x="${map.x}" y="${map.y}" width="${n(map.w)}" height="${n(map.h)}" fill="none" stroke="${INK}" stroke-width="${n(0.2 * k)}"/><g id="textes">${out.join('')}</g></svg>`;
  return o.mono ? oneInk(sheet) : sheet;
}

/** Key of the trees: outlines, then species with their code and number, the unknown last. `room`: height to stay under. */
function treeKey(trees: Tree[], list: LegendSpecies[], w: number, k: number, room: number, mass: boolean, missed: number): { svg: string; h: number } {
  const [size, line] = [LABEL * k, 4.5 * k];
  let y = 0;
  let svg = '';
  const put = (x: number, s: string, more = '') => { svg += text(x, y, size, s, more); };
  y += line;
  const listed = trees.filter((t) => t.record && !t.record.doubtful).length;
  put(0, `Arbres existants : ${listed.toLocaleString('fr-FR')}`, 'font-weight="600"');
  const all = list.filter((s) => named(s.key));
  const others = list.filter((s) => !named(s.key));
  const mark = (x: number, inner: string) => { svg += `<g transform="translate(${n(x + 1.5 * k)} ${n(y - 0.75 * k)})">${inner}</g>`; };
  const sign = (s: { colour: string; habit: LegendSpecies['habit'] }) => (mass ? `<circle r="${n(1.25 * k)}" fill="${s.colour === '#ffffff' ? PAPER : paler(s.colour)}" stroke="${s.colour === '#ffffff' ? MUTED : s.colour}" stroke-width="${n(0.13 * k)}"/><circle r="${n(0.3 * k)}" fill="${s.colour}" stroke="${s.colour === '#ffffff' ? INK : s.colour}" stroke-width="${n(0.08 * k)}"/>` : symbol(s.colour, s.habit, 1.35 * k, 0.18 * k));
  if (mass) {
    for (const l of wrap('Couronnes réunies par groupe d’essences, données par la source ou estimées. Point : le tronc.', size, w)) { y += line * 0.85; put(0, l, `fill="${MUTED}"`); }
  } else {
    let x = 0;
    y += line;
    for (const h of habitsOf(trees)) {
      const label = h.label.replace('Feuillage non renseigné', 'inconnu (?)').replace('Feuillage ', '').replace(/ \(.*\)/, '').replace(' à aiguilles persistantes', '');
      const wide = 4.2 * k + label.length * size * 0.52 + 2.4 * k;
      if (x + wide > w + 2 * k) { x = 0; y += line; }
      mark(x, symbol(MUTED, h.id, 1.35 * k, 0.18 * k));
      put(x + 4 * k, label, `fill="${MUTED}"`);
      x += wide;
    }
    const [full, empty] = [trees.some((t) => t.crown?.basis === 'given'), trees.some((t) => t.crown?.basis === 'estimated')];
    const by = trees.find((t) => t.crown?.by)?.crown?.by ?? 'donnée par la source';
    const said = full && empty ? `Couronne pleine : ${by}. Vide : estimée${by.startsWith('estimée') ? ' ici' : ''}.` : full ? `Couronne : ${by}.` : empty ? 'Couronnes estimées d’après la taille : ordre de grandeur.' : '';
    if (said) { y += line; put(0, said, `fill="${MUTED}"`); }
  }
  const lines = Math.max(3, Math.floor((room - y) / line) - others.length - (missed ? 1 : 0));
  const shown = all.length > Math.min(24, lines) ? all.slice(0, Math.min(24, lines) - 1) : all;
  const letters = Math.floor((w - 19 * k) / (size * 0.5));
  for (const s of shown) {
    y += line;
    mark(0, sign(s));
    put(4 * k, s.code, 'font-weight="600"');
    // Latin first, as on a planting plan; the French name where it fits.
    const [latin, french] = [s.latin ?? s.name, s.latin && s.name !== s.latin ? s.name : ''];
    const left = letters - latin.length - 2;
    svg += `<text x="${n(14.5 * k)}" y="${n(y)}" font-size="${n(size)}" fill="${INK}"><tspan font-style="italic">${safe(latin.length > letters ? `${latin.slice(0, letters - 1)}…` : latin)}</tspan>${left > 6 && french ? `<tspan fill="${MUTED}">  ${safe(french.length > left ? `${french.slice(0, left - 1)}…` : french)}</tspan>` : ''}</text>`;
    put(w, String(s.count), 'text-anchor="end"');
  }
  const rest = all.slice(shown.length);
  if (rest.length) { y += line; put(4 * k, `et ${rest.length} autre${rest.length > 1 ? 's' : ''} essence${rest.length > 1 ? 's' : ''}`, `fill="${MUTED}"`); put(w, String(rest.reduce((m, s) => m + s.count, 0)), 'text-anchor="end"'); }
  for (const s of others) {
    y += line;
    mark(0, s.key === DOUBT ? `<circle r="${n(0.4 * k)}" fill="${PAPER}" stroke="${INK}" stroke-width="${n(0.12 * k)}"/>` : sign(s));
    put(4 * k, s.name);
    put(w, String(s.count), 'text-anchor="end"');
  }
  if (missed) { y += line; put(0, `${missed} code${missed > 1 ? 's' : ''} sans place sur le dessin : prendre une échelle plus grande.`, `fill="${MUTED}"`); }
  return { svg, h: y };
}
const safe = (s: string): string => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

const box = (fill: string, stroke = 'none', wide = 0.2): string => `<rect width="7" height="3.8" fill="${fill}" stroke="${stroke}" stroke-width="${wide}"/>`;
const NOT_CHECKED = 'Volume dessiné, non vérifié au PLU. Cadastre indicatif : ce n’est pas un bornage.';

const centreOf = (o: DrawingInput): Pt => {
  const all = o.parcel.flat();
  const mid = (i: 0 | 1) => (Math.min(...all.map((p) => p[i])) + Math.max(...all.map((p) => p[i]))) / 2;
  return [mid(0), mid(1)];
};

export function planMasse(o: DrawingInput): string {
  return page(o, 'Plan masse', (map) => planAround(o, map), true, o.scale >= 1000);
}

function planAround(o: DrawingInput, map: Area): Around {
  const { k } = layout(o.format);
  const mm = 1000 / o.scale;
  const [cx, cy] = centreOf(o);
  const put = ([x, y]: Pt): Pt => [map.x + map.w / 2 + (x - cx) * mm, map.y + map.h / 2 - (y - cy) * mm];
  const pen: Pen = (v) => n((v * k) / mm);
  const reach = { x0: cx - map.w / 2 / mm - 80, x1: cx + map.w / 2 / mm + 80, y0: cy - map.h / 2 / mm - 80, y1: cy + map.h / 2 / mm + 80 };
  // Far buildings only make the file heavy.
  const solids = o.solids.filter((s) => s.box[2] > reach.x0 && s.box[0] < reach.x1 && s.box[3] > reach.y0 && s.box[1] < reach.y1);
  const trees = o.trees.filter((t) => t.at[0] > reach.x0 && t.at[0] < reach.x1 && t.at[1] > reach.y0 && t.at[1] < reach.y1);
  // At 1:1000 outlines are blots: one mass of crowns per group, from 2 mm across; smaller ones keep their trunk alone.
  const far = o.scale >= 1000;
  const s = siteLayers(solids, o.decor, trees, soilOf(o), o.sun, pen, false, { mass: far, least: far ? 1 / mm : 0, dot: (0.3 * k) / mm, trunk: o.scale <= 200 ? (0.2 * k) / mm : undefined, roots: o.roots, winter: o.winter && o.hour !== null });
  const all = trees.filter((t) => { const [x, y] = put(t.at); return x > map.x && x < map.x + map.w && y > map.y && y < map.y + map.h; });
  const onSheet = existing(all);
  const planted = all.filter((t) => t.planted);
  const p = projectLayers(o.project, solids, soilOf(o), o.sun, pen);
  const models = o.models ?? [];
  const m = modelLayers(models, solids, soilOf(o), o.sun, pen);
  const [ox, oy] = put([0, 0]);
  const parcel = rings(o.parcel);
  const own = projectSolids(o.project);
  const top = own[own.length - 1];
  const level = top ? (() => {
    const r = top.rings[0];
    const at = put([r.reduce((a, q) => a + q[0], 0) / r.length, r.reduce((a, q) => a + q[1], 0) / r.length]);
    return halo(at[0], at[1], 2.4 * k, signedLevel(top.top - o.project.baseZ), 'text-anchor="middle" font-weight="600"') + halo(at[0], at[1] + 3 * k, 2 * k, `${fr(top.top)} NGF`, 'text-anchor="middle"');
  })() : '';
  // One level mark for each platform, clear of the one at the highest point.
  const kept0: Pt[] = top ? [put([(top.box[0] + top.box[2]) / 2, (top.box[1] + top.box[3]) / 2])] : [];
  const steps = platformsIn(o.project).map((b) => {
    const [x, y0] = put([b.outline.reduce((a, q) => a + q[0], 0) / b.outline.length, b.outline.reduce((a, q) => a + q[1], 0) / b.outline.length]);
    let y = y0;
    while (kept0.some((q) => Math.abs(q[0] - x) < 22 * k && y > q[1] - 4 * k && y < q[1] + 6.5 * k)) y += k;
    kept0.push([x, y]);
    return halo(x, y, 2 * k, `sol ${fr(o.project.baseZ + b.from)} (${signedLevel(b.from)})`, 'text-anchor="middle"');
  }).join('');
  const names = streetNames({ format: o.format, scale: o.scale }, (o.decor?.streets ?? []).flatMap((r) => (r.name ? [{ name: r.name, line: r.line }] : [])), put,
    { x0: cx - map.w / 2 / mm, x1: cx + map.w / 2 / mm, y0: cy - map.h / 2 / mm, y1: cy + map.h / 2 / mm });
  const { step, lines } = o.ground ? reliefLines(soilOf(o)!) : { step: 0, lines: [] };
  // Altitudes on the heavier lines, along the middle of the longest ones shown.
  const taken: Pt[] = top ? [put([(top.box[0] + top.box[2]) / 2, (top.box[1] + top.box[3]) / 2])] : [];
  const open = (p: Pt) => solids.every((b) => p[0] < b.box[0] || p[0] > b.box[2] || p[1] < b.box[1] || p[1] > b.box[3] || !inside(p, b.rings[0]));
  const shown = ([x, y]: Pt) => x > map.x + 8 * k && x < map.x + map.w - 8 * k && y > map.y + 5 * k && y < map.y + map.h - 5 * k;
  const heights = lines.filter((l) => l.main && l.pts.length > 12)
    .sort((a, b) => b.pts.length - a.pts.length).slice(0, 12).flatMap((l) => {
      const spot = l.pts.filter(open)
        .map(put).find((p) => p[0] > map.x + 8 * k && p[0] < map.x + map.w - 8 * k && p[1] > map.y + 5 * k && p[1] < map.y + map.h - 5 * k && taken.every((q) => Math.hypot(p[0] - q[0], p[1] - q[1]) > 18 * k));
      if (!spot) return [];
      taken.push(spot);
      return [halo(spot[0], spot[1] + 0.7 * k, 2 * k, `${fr(l.z, 0)} NGF`, 'text-anchor="middle" fill="#7a5f35"')];
    }).join('');
  // Spot levels: the parcel's corners, and each street where it passes nearest.
  const wanted: Pt[] = [...o.parcel.flat(), ...[...new Map((o.decor?.streets ?? []).filter((r) => r.name).map((r) => {
    const all = (o.decor?.streets ?? []).filter((q) => q.name === r.name).flatMap((q) => q.line);
    return [r.name, all.reduce((a, b) => (Math.hypot(b[0] - cx, b[1] - cy) < Math.hypot(a[0] - cx, a[1] - cy) ? b : a))] as [string, Pt];
  })).values()]];
  const spots = (o.ground ? wanted : []).flatMap((p) => {
    const at = put(p);
    if (!shown(at) || taken.some((q) => Math.hypot(at[0] - q[0], at[1] - q[1]) < 11 * k)) return [];
    taken.push(at);
    return [`<path d="M${n(at[0] - k)} ${n(at[1])}h${n(2 * k)}M${n(at[0])} ${n(at[1] - k)}v${n(2 * k)}" stroke="${INK}" stroke-width="${n(0.2 * k)}"/>`
      + halo(at[0] + 1.3 * k, at[1] - 0.8 * k, 1.9 * k, fr(groundAt(soilOf(o)!, p), 1))];
  }).join('');
  const coded = treeCodes(onSheet, codesOf(o.trees), put, k, o.scale, map, textBoxes(names + level + steps), roadsOf(o.decor?.streets ?? []));
  const gone = o.gone ?? [];
  const cutMark = o.cut ? cutSign(o.cut, put, map, k) : '';
  const body = `<g transform="matrix(${n(mm)} 0 0 ${n(-mm)} ${n(ox)} ${n(oy)})">${s.base}${shadeGroup(s.ground + p.ground + m.ground)}${s.roofs}${s.ridges}${shadeGroup(s.roofShade + p.roofShade + m.roofShade)}`
    + (gone.length ? `<path d="${gone.map((g) => rings(g.rings)).join('')}" fill="${GONE_FILL}" fill-opacity="0.6" fill-rule="evenodd" stroke="${GONE}" stroke-width="${pen(0.35)}" stroke-dasharray="${pen(1.6)} ${pen(1)}"/>` : '')
    + `<path d="${parcel}" fill="none" stroke="${ACCENT}" stroke-width="${pen(0.35)}" stroke-dasharray="${pen(3)} ${pen(1)} ${pen(0.6)} ${pen(1)}"/>${m.body}${p.body}${s.trees}${plantMarks(planted, (0.25 * k) / mm, ACCENT)}</g>${coded.svg}${names}${heights}${spots}${level}${steps}${cutMark}`;
  const flat = o.solids.filter((x) => x.top <= x.base).length;
  const rows: [string, string][] = [
    ...(own.length ? [[box(OURS, ACCENT, 0.5), 'Projet'] as [string, string]] : []),
    ...(models.length ? [[box(OURS, ACCENT, 0.5), 'Modèle importé (contour)'] as [string, string]] : []),
    ...(planted.length ? [[PLANT_SIGN, `Arbre planté par vous (${planted.length})`] as [string, string]] : []),
    [box(ROOF, INK), 'Bâtiments voisins'],
    [`<path d="M0 1.9h7" stroke="${ACCENT}" stroke-width="0.35" stroke-dasharray="3 1 0.6 1"/>`, 'Limite de parcelle'],
    ...(gone.length ? [[`<rect width="7" height="3.8" fill="${GONE_FILL}" stroke="${GONE}" stroke-width="0.35" stroke-dasharray="1.6 1"/>`, 'Existant, supprimé dans ce dessin'] as [string, string]] : []),
    ...(runOf(o.sun) ? [[box('#c6c4be'), 'Ombre portée'] as [string, string]] : []),
    ...(o.cut ? [[`<path d="M0 1.9h7" stroke="${INK}" stroke-width="0.35" stroke-dasharray="3 1 0.6 1"/>`, 'Trait de coupe A–A’'] as [string, string]] : []),
    [box(ROAD, EDGE), 'Chaussée (largeur indicative)'],
    ...(o.ground ? [['<path d="M0 1.9h7" stroke="#a5875a" stroke-width="0.25"/>', `Courbe de niveau, tous les ${step.toLocaleString('fr-FR')} m`] as [string, string]] : []),
    ...(o.decor?.greens.length ? [[box(CARD.green), 'Parc, jardin, pelouse'] as [string, string]] : []),
  ];
  const notes = [
    o.hour === null ? 'Ombres conventionnelles : 45°, du nord-ouest. Une convention de dessin, pas le soleil.' : runOf(o.sun) ? `Ombres du ${o.hour}, ciel dégagé, entre toits plats : combles, cheminées et relief lointain non comptés ; pente du sol approchée.` : `Sans ombres : le ${o.hour}, le soleil est couché ou trop bas.`,
    ...(solids.some((s) => s.roof) ? ['Lignes de toit : calculées d’après le relevé IGN LiDAR HD, sans cheminées ni lucarnes.'] : []),
    ...(o.project.blocks.some((b) => b.roof) ? ['Toit en pente du projet : altitude au faîtage, ombre portée selon la pente ; l’ombre qu’il reçoit est dessinée à plat, à l’égout.'] : []),
    `Hauteurs voisines : IGN, à la gouttière, approximatives. Points cotés : terrain IGN, au décimètre${flat ? ` ; ${flat} bâtiment${flat > 1 ? 's' : ''} sans hauteur connue, sans ombre` : ''}.`,
    ...(o.project.blocks.some((b) => b.shape) ? ['Forme libre du projet : altitude au point le plus haut, ombre portée selon ses faces ; l’ombre qu’elle reçoit est dessinée à plat, au niveau du dernier étage.'] : []),
    ...(models.length ? ['Modèle importé : l’ombre qu’il reçoit n’est pas dessinée.'] : []),
    ...(models.some((x) => x.exact?.() === false) ? [`${HULL_NOTE} Son ombre est donc trop grande.`] : []),
    ...(onSheet.length ? [`${PRIVATE_TREES}${onSheet.some((t) => keyOf(t) === LIDAR) ? ' Sommets de végétation vus par le LiDAR : pas forcément des arbres.' : ''}${winterText(o, onSheet)}`,
      ...(o.roots && onSheet.some(rootOf) ? [`Tirets autour des troncs : zone racinaire, douze fois le diamètre du tronc (usage britannique BS 5837). ${ROOTS_NOTE} Indicatif, à faire vérifier par un arboriste. Troncs de taille connue seulement, cépées exclues.`] : [])] : []),
    ...(planted.length ? [`${plantText(planted)}${onSheet.length ? '' : winterText(o, planted)}`] : []),
    ...(o.decor?.missing.length ? [`Non récupéré : ${o.decor.missing.join(', ')}.`] : !o.decor ? ['Rues, parcs et arbres : non récupérés.'] : []),
    NOT_CHECKED,
  ];
  return { body, rows, notes, woods: onSheet, missed: coded.missed };
}

const PLANT_SIGN = `<g transform="translate(3.5 1.9)" fill="none" stroke="${ACCENT}" stroke-width="0.25"><circle r="1.8" fill="${ACCENT}" fill-opacity="0.16"/><circle r="1.3"/><path d="M-0.4 0h0.8M0 -0.4v0.8"/></g>`;
/** Which ones, and what of their size is only supposed. */
function plantText(trees: Tree[]): string {
  const names = new Map<string, number>();
  for (const t of trees) names.set(t.record?.name ?? '', (names.get(t.record?.name ?? '') ?? 0) + 1);
  const guess = trees.filter((t) => t.planted!.supposed.height || t.planted!.supposed.crown).length;
  return `Arbres plantés par vous : ${[...names].map(([name, c]) => `${name} (${c})`).join(', ')}.${guess ? ` Taille supposée pour ${guess} : arbre adulte, ordre de grandeur.` : ''}`;
}

function winterText(o: DrawingInput, trees: Tree[]): string {
  if (!o.winter || o.hour === null) return '';
  return `${trees.some((t) => isBare(t, true)) ? ' Caducs sans feuilles à cette date : ombre du tronc seul.' : ''}${trees.some((t) => isUnsure(t, true)) ? ' Feuillage inconnu : ombre plus claire, l’arbre peut être nu.' : ''}`;
}

type Box4 = [number, number, number, number];
/** Where words already stand on the sheet: halos doubled, which costs nothing. */
export function textBoxes(svg: string): Box4[] {
  return [...svg.matchAll(/<text x="([-\d.]+)" y="([-\d.]+)" font-size="([-\d.]+)"([^>]*)>([^<]*)</g)].flatMap(([, x0, y0, size, more, s]): Box4[] => {
    const [half, tall] = [(s.length * +size * 0.54) / 2, +size];
    const turn = /translate\(([-\d.]+) ([-\d.]+)\) rotate\(([-\d.]+)\)/.exec(more);
    if (!turn) return [[+x0 - half, +y0 - tall, +x0 + half, +y0 + tall * 0.2]];
    const [c, d] = [Math.cos((+turn[3] * Math.PI) / 180), Math.sin((+turn[3] * Math.PI) / 180)];
    // A slanted name: small boxes along it, so that the room beside it stays free.
    return Array.from({ length: Math.ceil((2 * half) / tall) + 1 }, (_, i): Box4 => {
      const [x, y] = [+turn[1] + c * (i * tall - half), +turn[2] + d * (i * tall - half)];
      return [x - tall * 0.55, y - tall * 0.55, x + tall * 0.55, y + tall * 0.55];
    });
  });
}

/**
 * Codes as on a planting plan: a line joins the trunks of a row, on its side of the street, and goes on to its code and number. A code that finds no place is
 * counted in `missed`, and said in the key. Colours alone would be lost on a black and white print.
 */
export function treeCodes(trees: Tree[], codes: Map<string, string>, put: (p: Pt) => Pt, k: number, scale: number, map: { x: number; y: number; w: number; h: number }, words: Box4[] = [], roads: Road[] = []): { svg: string; missed: number } {
  if (!codes.size) return { svg: '', missed: 0 };
  const size = (scale <= 200 ? 2.2 : scale <= 500 ? 1.75 : 1.6) * k;
  const taken: Box4[] = [...words];
  const trunks = trees.map((t) => put(t.at));
  let [lines, texts, missed] = ['', '', 0];
  for (const run of runsOf(trees, roads)) {
    const s = `${codes.get(run.key) ?? ''}${run.trees.length > 1 ? ` × ${run.trees.length}` : ''}`;
    const { lines: own, ends } = joined(run.trees, roads);
    const mine = new Set(run.trees);
    lines += own.map(([a, b]) => {
      const [p, q] = [put(a), put(b)];
      const long = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
      const [ux, uy] = [(q[0] - p[0]) / long, (q[1] - p[1]) / long];
      // Over the trunk of another species the line would claim it: it goes round.
      const other = trunks.some(([x, y], i) => { const t = (x - p[0]) * ux + (y - p[1]) * uy; return !mine.has(trees[i]) && t > 0 && t < long && Math.abs((x - p[0]) * uy - (y - p[1]) * ux) < 0.9 * k; });
      return `M${n(p[0])} ${n(p[1])}${other ? `Q${n((p[0] + q[0]) / 2 - uy * 4 * k)} ${n((p[1] + q[1]) / 2 + ux * 4 * k)} ` : 'L'}${n(q[0])} ${n(q[1])}`;
    }).join('');
    const [half, tall] = [s.length * size * 0.28, size * 0.42];
    const find = (clear: boolean): { from: Pt; to: Pt; box: Box4 } | null => {
      for (const gap of [1, 2.5, 5, 8.5, 13]) {
        for (const e of ends.slice(0, 6)) {
          const p = put(e.at);
          const back = e.from && put(e.from);
          // The line goes on straight first, then turns more and more.
          const way = back ? Math.atan2(p[1] - back[1], p[0] - back[0]) : -Math.PI / 2;
          for (const turn of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI]) {
            const [c, d] = [Math.cos(way + turn), Math.sin(way + turn)];
            // From the trunk to the edge of the word, whatever the direction.
            const reach = gap * k + Math.min(half / (Math.abs(c) || 1e-6), tall / (Math.abs(d) || 1e-6));
            const [x, y] = [p[0] + c * reach, p[1] + d * reach];
            const box: Box4 = [x - half, y - tall, x + half, y + tall];
            if (box[0] < map.x + 0.5 * k || box[2] > map.x + map.w - 0.5 * k || box[1] < map.y + 0.5 * k || box[3] > map.y + map.h - 0.5 * k) continue;
            if (taken.some((t) => t[0] < box[2] && t[2] > box[0] && t[1] < box[3] && t[3] > box[1])) continue;
            if (clear && trunks.some(([a, b]) => a > box[0] && a < box[2] && b > box[1] && b < box[3])) continue;
            return { from: p, to: [p[0] + c * gap * k, p[1] + d * gap * k], box };
          }
        }
      }
      return null;
    };
    const spot = find(true) ?? find(false);
    if (!spot) { missed++; continue; }
    taken.push(spot.box);
    lines += `M${n(spot.from[0])} ${n(spot.from[1])}L${n(spot.to[0])} ${n(spot.to[1])}`;
    texts += halo((spot.box[0] + spot.box[2]) / 2, spot.box[3] - tall * 0.2, size, s, 'text-anchor="middle"');
  }
  return { svg: `<g id="codes-arbres"><path d="${lines}" fill="none" stroke="${INK}" stroke-width="${n(0.13 * k)}" stroke-linecap="round"/>${texts}</g>`, missed };
}

/** How far behind the cut buildings are still drawn. */
const DEPTH = 80;


/** Factors of the vertical scale: a flat town shows nothing at 1. */
export const RELIEFS = [1, 2, 5] as const;

/**
 * The section itself, in the units of `area`. `mm`: units per metre; `k`: size of pens and texts; `ex`: vertical factor.
 * Also says where a point of the drawing lies, for reading altitudes under the pointer.
 */
type SectionInput = Omit<DrawingInput, 'format' | 'scale'>;
/** Lowest and highest altitudes that a section draws; null when its line is off the site. */
export function sectionSpan(o: SectionInput, cut: Cut): [number, number] | null {
  const { u, length } = axes(cut);
  const board = onBoard(cut);
  const range: [number, number] = [Math.max(0, board?.[0] ?? 0), Math.min(length, board?.[1] ?? length)];
  return board && range[1] - range[0] >= 1 ? measured(o, cut, u, range).span : null;
}
function measured(o: SectionInput, cut: Cut, u: Pt, range: [number, number]) {
  const met = sliceSite(cut, range, o.solids, o.project, o.ground, o.finished);
  const { earth, natural, neighbours, own } = met;
  const floor = o.project.baseZ;
  // With several platforms: from the lowest one under the volumes that are cut, even when the line passes beside it.
  const several = o.project.blocks.some((b) => b.ground);
  const under = own.flatMap((b) => b.level ?? []);
  const foot = several ? (under.length ? Math.min(...under) : floor + lowOf(o.project.blocks)) : floor;
  const drawn = (o.models ?? []).flatMap((m) => m.slice(cut.a, u)).filter(([p, q]) => Math.min(p[0], q[0]) >= range[0] && Math.max(p[0], q[0]) <= range[1]);
  const peak = drawn.reduce((z, [p, q]) => Math.max(z, p[1], q[1]), -Infinity);
  const soils = [...earth, ...(natural ?? [])].map((p) => p[1]);
  const span: [number, number] = [Math.min(foot, ...soils), Math.max(foot, peak, ...soils, ...neighbours.map((b) => b.z1), ...own.map((b) => b.z1))];
  return { ...met, several, foot, drawn, span };
}

/** `span`: from this altitude to that one, instead of what is cut: several sections then share one frame. */
export function sectionBody(o: SectionInput & { span?: [number, number] }, cut: Cut, area: { x: number; y: number; w: number; h: number }, mm: number, k: number, ex: number): string {
  const pen: Pen = (v) => n(v * k);
  const { u, look, length } = axes(cut);
  const board = onBoard(cut);
  const range: [number, number] = [Math.max(0, board?.[0] ?? 0), Math.min(length, board?.[1] ?? length)];
  if (!board || range[1] - range[0] < 1) return text(area.x + area.w / 2, area.y + area.h / 2, 3 * k, 'La ligne de coupe est hors du terrain chargé.', 'text-anchor="middle"');
  const { earth, natural, neighbours, own, several, foot, drawn, span } = measured(o, cut, u, range);
  const floor = o.project.baseZ;
  const [lowest, highest] = o.span ?? span;
  // The drawing sits in the middle, on five metres of earth, or what the names of the streets need.
  const tall = (highest - lowest) * mm * ex;
  const soilH = Math.min(area.h * 0.3, Math.max(5 * mm * ex, 15 * k));
  // The setbacks are written above the letters A and A’.
  const asked = !!o.recul?.asks.some((a) => a.need);
  const ground0 = Math.min(area.y + area.h - soilH, Math.max(area.y + (area.h + tall - soilH + 9 * k) / 2, asked ? area.y + tall + 13.5 * k : 0));
  const X = (t: number) => area.x + area.w / 2 + (t - length / 2) * mm;
  const Y = (z: number) => ground0 - (z - lowest) * mm * ex;
  const deep = ground0 + soilH;
  const rect = (a: number, b: number, z0: number, z1: number) => `M${n(X(a))} ${n(Y(z0))}H${n(X(b))}V${n(Y(z1))}H${n(X(a))}Z`;
  const zAt = (t: number) => nearestOn(earth, t);
  const local = (p: Pt): Pt => [(p[0] - cut.a[0]) * u[0] + (p[1] - cut.a[1]) * u[1], (p[0] - cut.a[0]) * look[0] + (p[1] - cut.a[1]) * look[1]];

  const mine = new Set([...projectSolids(o.project), ...(o.models ?? []).flatMap((m) => m.solids())]);
  const aloft = (b: Solid) => mine.has(b) && (b.aloft ?? b.base > floor + 0.5);
  // A known roof is seen in elevation: each slope hides what is behind it.
  const elevation = (faces: P3[][], base: number, own = false, up = false, walls = true): { near: number; svg: string } | null => {
    const seen = faces.flatMap((ring) => {
      const q = ring.map((p): P3 => { const [t, d] = local([p[0], p[1]]); return [t, d, p[2]]; });
      const pts = q.flatMap((p, i): P3[] => {
        const e = q[(i + 1) % q.length];
        const k = p[1] / (p[1] - e[1]);
        const mid: P3[] = p[1] > 0 !== e[1] > 0 ? [[p[0] + k * (e[0] - p[0]), 0, p[2] + k * (e[2] - p[2])]] : [];
        return p[1] > 0 ? [p, ...mid] : mid;
      });
      return pts.length > 2 ? [{ pts, near: Math.min(...pts.map((p) => p[1])) }] : [];
    }).sort((a, b) => b.near - a.near);
    if (!seen.length) return null;
    const near = seen[seen.length - 1].near;
    if (near >= DEPTH) return null;
    const ts = seen.flatMap((f) => f.pts.map((p) => p[0]));
    if (Math.max(...ts) < range[0] || Math.min(...ts) > range[1]) return null;
    const pencil = `stroke="${own ? ACCENT : near > DEPTH / 2 ? EDGE : MUTED}" stroke-width="${pen(near > DEPTH / 2 ? 0.13 : 0.18)}" stroke-linejoin="round"`;
    const fill = own ? OURS : PAPER;
    const xy = (p: P3) => `${n(X(p[0]))} ${n(Y(p[2]))}`;
    const low = n(Y(up ? base : Math.min(base, lowest) - 1));
    // Walls show at the two ends of the building only: a line under every slope would read as glass.
    const all = seen.flatMap((f) => f.pts);
    const ends = [all.reduce((m, p) => (p[0] < m[0] ? p : m)), all.reduce((m, p) => (p[0] > m[0] ? p : m))];
    return { near, svg: seen.map((f) => {
      // Walls under the slope, then the slope: the outline of both together, then the slope's own edges.
      const under = f.pts.map((p, i) => { const e = f.pts[(i + 1) % f.pts.length]; return `M${xy(p)}L${xy(e)}V${low}H${n(X(p[0]))}Z`; }).join('');
      return `${walls ? `<path d="${under}" fill="${fill}"/>` : ''}<path d="M${f.pts.map(xy).join('L')}Z" fill="${fill}" ${pencil}/>`;
    }).join('') + (walls ? `<path d="M${xy(ends[0])}V${low}M${xy(ends[1])}V${low}" ${pencil}/>` : '') };
  };
  const standing = [...o.solids, ...mine].filter((b) => b.top > b.base).flatMap((b) => {
    if (b.roof) return elevation(b.roof.faces.map((f) => f.ring), b.base, mine.has(b), aloft(b)) ?? [];
    // A free shape has all its walls: nothing to add under a face.
    if (b.free) return elevation(b.slope!.sides.map((f) => f[0]), b.base, true, true, false) ?? [];
    // Only the part standing behind the cut.
    const q = b.rings[0].map(local);
    const pts = q.flatMap((p, i): Pt[] => {
      const e = q[(i + 1) % q.length];
      const mid: Pt[] = p[1] > 0 !== e[1] > 0 ? [[p[0] + (p[1] / (p[1] - e[1])) * (e[0] - p[0]), 0]] : [];
      return p[1] > 0 ? [p, ...mid] : mid;
    });
    if (pts.length < 2) return [];
    const near = Math.min(...pts.map((p) => p[1]));
    const [t0, t1] = [Math.max(range[0], Math.min(...pts.map((p) => p[0]))), Math.min(range[1], Math.max(...pts.map((p) => p[0])))];
    return near < DEPTH && t1 - t0 > 0.05 ? [{ near, svg: `<path d="${rect(t0, t1, aloft(b) ? b.base : lowest - 1, b.top)}" fill="${mine.has(b) ? OURS : PAPER}" stroke="${mine.has(b) ? ACCENT : near > DEPTH / 2 ? EDGE : MUTED}" stroke-width="${pen(near > DEPTH / 2 ? 0.13 : 0.18)}"/>` }] : [];
  });
  const beside0 = treesBeyond(o.trees, cut, range);
  const covered = hides(o, cut, [...neighbours, ...own]);
  const codes = codesOf(o.trees);
  const behind = o.solids.filter((s) => s.top > s.base).map((s) => { const ring = s.rings[0].map(local); return { ring, near: Math.max(0, Math.min(...ring.map((p) => p[1]))) }; });
  const grown = beside0.map(({ t, a, b }) => {
    const z = o.ground ? groundAt(soilOf(o)!, t.at) : floor;
    const side = silhouette(t);
    const c = t.planted ? ACCENT : colourOf(t);
    const ink = c === '#ffffff' ? MUTED : c;
    const P = ([x, y]: Pt) => `${n(X(a + x))} ${n(Y(z + y))}`;
    const path = (l: Pt[]) => `M${l.map(P).join('L')}`;
    const pencil = pen((t.crown?.basis === 'given' ? 0.25 : 0.18) * (t.record?.remarkable ? 1.6 : 1));
    const r = t.crown?.radius ?? 0;
    // Only a class is known: up to its lower limit in full, its upper limit in broken line.
    const klass = side.high > side.low ? `<path d="M${n(X(a) - r * mm)} ${n(Y(z + side.high))}H${n(X(a) + r * mm)}" stroke="${ink}" stroke-width="${pencil}" stroke-dasharray="${n(1.2 * k)} ${n(0.8 * k)}"/>` : '';
    // Drawn over the wings that stand behind it, even when another part of the same building is nearer.
    const near = Math.min(b, ...behind.filter((w) => w.near < b && wallAt(w.ring, a) > b && wallAt(w.ring, a) < Infinity).map((w) => w.near - 0.01));
    return { near, svg: `<g${o.pick && keyOf(t) !== o.pick ? ' opacity="0.25"' : ''}><path d="${side.lines.map(path).join('')}" fill="none" stroke="${ink}" stroke-width="${pen(0.3)}"/>${side.crown.length ? `<path d="${path(side.crown)}Z" fill="${t.crown?.basis === 'given' ? ink : PAPER}" fill-opacity="${t.crown?.basis === 'given' ? 0.2 : 0.55}" stroke="${ink}" stroke-width="${pencil}" stroke-linejoin="round"/>` : ''}${klass}</g>` };
  });
  // Code and height above the crown, the nearest trees first, where nothing is written yet.
  const written: [number, number, number, number][] = [];
  const labels = () => codes.size || beside0.some((x) => x.t.known) ? [...beside0].sort((p, q) => p.b - q.b).map(({ t, a, b }) => {
    if ((o.pick && keyOf(t) !== o.pick) || covered(t, a, b, 0)) return '';
    const h = !t.known ? 'h ?' : t.planted ? `${fr(t.height, 1)} m${t.planted.supposed.height ? ' supposés' : ''}` : t.record?.height && t.height !== t.lidar ? heightText(t.record.height.value) : `${fr(t.height, 0)} m`;
    const code = t.planted ? 'planté' : codes.get(keyOf(t));
    const s = code ? `${code} ${h}` : h;
    const [x, y, half] = [X(a), Y((o.ground ? groundAt(soilOf(o)!, t.at) : floor) + silhouette(t).high) - 0.8 * k, s.length * 0.5 * k];
    if (x - half < X(range[0]) || x + half > X(range[1]) || y < area.y + 3 * k || written.some((w) => w[0] < x + half && w[2] > x - half && w[1] < y && w[3] > y - 2 * k)) return '';
    written.push([x - half, y - 2 * k, x + half, y]);
    return halo(x, y, 1.75 * k, s, 'text-anchor="middle"');
  }).join('') : '';
  // Far to near, trees and buildings together; crowns stop where the section does.
  // The name is its own: the live strip and a sheet can be on one page.
  const ends0 = `bouts-${Math.round(area.w)}-${Math.round(mm * 1000)}-${Math.round(X(range[0]))}`;
  const beyond = `<clipPath id="${ends0}"><rect x="${n(X(range[0]))}" y="${n(area.y)}" width="${n(X(range[1]) - X(range[0]))}" height="${n(area.h)}"/></clipPath><g clip-path="url(#${ends0})">${
    [...standing, ...grown].sort((a, b) => b.near - a.near).map((x) => x.svg).join('')}</g>`;
  const surface = earth.map(([t, z]) => `${n(X(t))} ${n(Y(z))}`).join('L');
  const soil = `<path d="M${n(X(range[0]))} ${n(deep)}L${surface}L${n(X(range[1]))} ${n(deep)}Z" fill="#cfc9bb"/><path d="M${n(X(range[0]))} ${n(deep)}H${n(X(range[1]))}" stroke="${MUTED}" stroke-width="${pen(0.18)}" stroke-dasharray="${n(4 * k)} ${n(k)} ${n(0.5 * k)} ${n(k)}"/><path d="M${surface}" fill="none" stroke="${INK}" stroke-width="${pen(0.7)}" stroke-linejoin="round"/>`;
  // Dug and brought between the two grounds, the natural one (TN) dashed over everything, the finished one (TF) in full.
  const moved = !natural ? '' : (() => {
    const id = `${ends0}-t`;
    const part = (way: 1 | -1) => natural.slice(1).flatMap(([t, z], i) => {
      const [a, b] = [(earth[i][1] - natural[i][1]) * way, (earth[i + 1][1] - z) * way];
      return a + b > 0.04 ? [`M${n(X(natural[i][0]))} ${n(Y(natural[i][1]))}L${n(X(t))} ${n(Y(z))}L${n(X(t))} ${n(Y(earth[i + 1][1]))}L${n(X(natural[i][0]))} ${n(Y(earth[i][1]))}Z`] : [];
    }).join('');
    const hatch = (name: string, ink: string, lean: number) => `<pattern id="${id}${name}" width="${n(1.6 * k)}" height="${n(1.6 * k)}" patternUnits="userSpaceOnUse" patternTransform="rotate(${lean})"><rect width="${n(1.6 * k)}" height="${n(1.6 * k)}" fill="${ink}" fill-opacity="0.22"/><path d="M0 0V${n(1.6 * k)}" stroke="${ink}" stroke-width="${pen(0.35)}"/></pattern>`;
    return `<defs>${hatch('d', DUG, 45)}${hatch('r', BROUGHT, -45)}</defs><path d="${part(-1)}" fill="url(#${id}d)"/><path d="${part(1)}" fill="url(#${id}r)"/>`;
  })();
  const letters: { s: string; x: number; y: number; on: number }[] = [];
  const was = !natural ? '' : (() => {
    const line = `<path d="M${natural.map(([t, z]) => `${n(X(t))} ${n(Y(z))}`).join('L')}" fill="none" stroke="${INK}" stroke-width="${pen(0.35)}" stroke-dasharray="${n(2 * k)} ${n(1.2 * k)}"/>`;
    // Named where they are farthest apart, and away from the building when they can be.
    const gap = (i: number) => Math.abs(earth[i][1] - natural[i][1]) * (own.some((b) => natural[i][0] > b.from - 0.5 && natural[i][0] < b.to + 0.5) ? 0.01 : 1);
    const i = natural.reduce((best, _, j) => (gap(j) > gap(best) ? j : best), 0);
    if (Math.abs(earth[i][1] - natural[i][1]) < 0.15) return line;
    const up = natural[i][1] > earth[i][1];
    const x = X(natural[i][0]);
    const [upper, lower] = up ? [natural[i][1], earth[i][1]] : [earth[i][1], natural[i][1]];
    letters.push({ s: up ? 'TN' : 'TF', x, y: Y(upper) - k, on: Y(upper) }, { s: up ? 'TF' : 'TN', x, y: Y(lower) + 2.8 * k, on: Y(lower) });
    return line;
  })();
  const cuts = `<path d="${outlines(neighbours).map((b) => { const z = n(Y(Math.min(b.z0, zAt(b.from), zAt(b.to)) - 0.3)); return `M${n(X(b.from))} ${z}${b.top.map(([t, h]) => `L${n(X(t))} ${n(Y(h))}`).join('')}L${n(X(b.to))} ${z}Z`; }).join('')}" fill="#4a4740" stroke-linejoin="round" stroke="${INK}" stroke-width="${pen(0.5)}"/>`;
  const old = sliceSite(cut, range, o.gone ?? [], { ...o.project, blocks: [] }, o.ground).neighbours;
  const gone = old.length ? `<path d="${old.map((b) => rect(b.from, b.to, Math.min(b.z0, zAt(b.from), zAt(b.to)), b.z1)).join('')}" fill="${GONE_FILL}" fill-opacity="0.6" stroke="${GONE}" stroke-width="${pen(0.35)}" stroke-dasharray="${n(1.6 * k)} ${n(k)}"/>` : '';
  const ours = own.map((b) => `<path d="${[b.ring, ...(b.holes ?? [])].map((r) => `M${r.map(([t, z]) => `${n(X(t))} ${n(Y(z))}`).join('L')}Z`).join('')}" stroke-linejoin="round"${b.holes ? ' fill-rule="evenodd"' : ''} fill="${OURS}" stroke="${ACCENT}" stroke-width="${pen(0.5)}"/><path d="${b.floors.map(([t0, t1, z]) => `M${n(X(t0))} ${n(Y(z))}H${n(X(t1))}`).join('')}" stroke="${ACCENT}" stroke-width="${pen(0.25)}"/>`).join('');
  const model = drawn.length ? `<path d="${drawn.map(([p, q]) => `M${n(X(p[0]))} ${n(Y(p[1]))}L${n(X(q[0]))} ${n(Y(q[1]))}`).join('')}" fill="none" stroke="${ACCENT}" stroke-width="${pen(0.5)}" stroke-linecap="round"/>` : '';
  const limits = crossings(o.parcel, cut.a, u).flat().filter((t) => t > range[0] && t < range[1])
    .map((t) => `<path d="M${n(X(t))} ${n(Y(zAt(t)) + 5 * k)}V${n(Y(highest) - 4 * k)}" stroke="${ACCENT}" stroke-width="${pen(0.25)}" stroke-dasharray="${n(3 * k)} ${n(k)} ${n(0.6 * k)} ${n(k)}"/>`).join('');

  // Setbacks: the line in full when it was confirmed, dashed for the exercise; what is too near hatched, or its wall in red.
  const head = Math.max(area.y + (asked ? 8 : 5) * k, Y(highest) - (asked ? 4.6 : 6) * k);
  /** What the figures of the project keep off: words and, with the setbacks, their lines and red walls. */
  const taken: Rect[] = [textRect(X(range[0]) + 2 * k, head, 3.4 * k, 'A', 1), textRect(X(range[1]) - 2 * k, head, 3.4 * k, 'A’', -1)];
  const ruled: Seg[] = [];
  const drawnAt = (l: Pt[], P: (p: Pt) => [number, number], half: number) => l.slice(1).forEach((q, i) => ruled.push([...P(l[i]), ...P(q), half]));
  const recul = (() => {
    const { parcel, asks } = o.recul ?? { parcel: [], asks: [] };
    const blocks = o.project.blocks;
    if (!asked) return '';
    const base = floor + (blocks.length ? lowOf(blocks) : 0);
    // A sloped roof is not counted above its eaves, as in the 3D view.
    const solid = own.map((b): Pt[] => (b.line ? [[b.from, b.z0], [b.to, b.z0], [b.to, b.eaves], [b.from, b.eaves]] : b.ring));
    const top = highest - base + (4 * k) / (mm * ex);
    const id = `${ends0}-recul`;
    const xy = ([t, h]: Pt): [number, number] => [X(t), Y(h ? base + h : Math.min(base, zAt(t)))];
    const P = (p: Pt) => xy(p).map(n).join(' ');
    const all = reculCut(asks, parcel, blocks, solid.map((r) => r.map(([t, z]): Pt => [t, z - base])), cut, range, top);
    const used: [number, number, number, number][] = [];
    const body = all.map((r, i) => {
      const red = r.near.length ? `<clipPath id="${id}${i}"><path d="${r.near.map((q) => `M${q.map(P).join('L')}Z`).join('')}"/></clipPath><path clip-path="url(#${id}${i})" d="${solid.map((q) => `M${q.map(([t, z]) => `${n(X(t))} ${n(Y(z))}`).join('L')}Z`).join('')}" fill="url(#${id})"/>` : '';
      const walls = r.walls.length ? `<path d="${r.walls.map((w) => `M${w.map(([t, h]) => `${n(X(t))} ${n(Y(base + h))}`).join('L')}`).join('')}" fill="none" stroke="${NEAR}" stroke-width="${pen(1.1)}"/>` : '';
      const line = r.lines.length ? `<path d="${r.lines.map((l) => `M${l.map(P).join('L')}`).join('')}" fill="none" stroke="${ASKED}" stroke-width="${pen(0.4)}"${r.firm ? '' : ` stroke-dasharray="${n(1.6 * k)} ${n(k)}"`}/>` : '';
      r.walls.forEach((w) => drawnAt(w, ([t, h]) => [X(t), Y(base + h)], 0.55 * k));
      r.lines.forEach((l) => drawnAt(l, xy, 0.2 * k));
      const words = r.labels.map((l) => {
        const rule = r.firm ? `${fr(l.need)} m · ${l.who}` : `${l.who} : H/2, ${fr(l.need, 0)} m au moins`;
        const said = l.beyond ? 'Franchit la limite' : l.lack ? `Manque ${fr(l.lack)} m sur cette coupe` : l.unsaid ? 'Baies des murs à préciser' : '';
        const wide = Math.max(rule.length * 1.0, said.length * 1.15) * k;
        // Towards the limit it speaks of, inside the drawing, and above the letters A and A’.
        const x0 = Math.max(area.x + k, Math.min(area.x + area.w - wide - k, l.way < 0 ? X(l.t) - wide : X(l.t)));
        let y = Math.max(area.y + 2 * k, head - 5.8 * k);
        while (used.some((q) => x0 < q[2] && x0 + wide > q[0] && y - 2 * k < q[3] && y + 3 * k > q[1]) && y - 5.6 * k > area.y + 2 * k) y -= 5.6 * k;
        used.push([x0, y - 2 * k, x0 + wide, y + 3 * k]);
        taken.push([x0, y - 2 * k, x0 + wide, y + 3 * k]);
        const [x, anchor] = l.way < 0 ? [x0 + wide, 'end'] : [x0, 'start'];
        return halo(x, y, 1.9 * k, rule, `text-anchor="${anchor}"`) + (said ? halo(x, y + 2.5 * k, 2.1 * k, said, `text-anchor="${anchor}" font-weight="600" fill="${l.lack || l.beyond ? NEAR : INK}"`) : '');
      }).join('');
      return { under: red + walls + line, words };
    });
    return `<defs><pattern id="${id}" width="${n(1.4 * k)}" height="${n(1.4 * k)}" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="${n(1.4 * k)}" height="${n(1.4 * k)}" fill="${NEAR}" fill-opacity="0.18"/><path d="M0 0V${n(1.4 * k)}" stroke="${NEAR}" stroke-width="${pen(0.5)}"/></pattern></defs><g id="${id}-g">${body.map((b) => b.under).join('')}${body.map((b) => b.words).join('')}</g>`;
  })();

  // Altitudes of the ground, where they fit: both ends, the lowest and the highest point.
  const marks: { t: number; z: number }[] = [];
  const sorted = [...earth].sort((a, b) => a[1] - b[1]);
  for (const [t, z] of [earth[0], earth[earth.length - 1], sorted[0], sorted[sorted.length - 1]]) {
    if (marks.every((m) => Math.abs(m.t - t) * mm > 17 * k)) marks.push({ t, z });
  }
  const levels = marks.map(({ t, z }) => {
    const side = X(t) < area.x + 12 * k ? 'start' : X(t) > area.x + area.w - 12 * k ? 'end' : 'middle';
    taken.push(textRect(X(t), Y(z) + 5 * k, 2.1 * k, fr(z, 1), side === 'start' ? 1 : side === 'end' ? -1 : 0));
    return `<path d="M${n(X(t))} ${n(Y(z) + 0.6 * k)}l${n(-k)} ${n(1.7 * k)}h${n(2 * k)}Z" fill="${INK}"/>` + text(X(t), Y(z) + 5 * k, 2.1 * k, fr(z, 1), `text-anchor="${side}"`);
  }).join('');
  const roofed = outlines(neighbours).filter((b) => (b.to - b.from) * mm > 12 * k);
  taken.push(...roofed.map((b) => textRect(X((b.from + b.to) / 2), Y(b.z1) - 1.1 * k, 2 * k, fr(b.z1, 1), 0)));
  const roofs = roofed.map((b) => halo(X((b.from + b.to) / 2), Y(b.z1) - 1.1 * k, 2 * k, fr(b.z1, 1), 'text-anchor="middle"')).join('');
  const high = own.length ? Math.max(...own.map((b) => b.z1)) : 0;
  const mid = own.length ? (Math.min(...own.map((b) => b.from)) + Math.max(...own.map((b) => b.to))) / 2 : 0;
  // With several platforms the altitude stands over the highest volume.
  const crown = several ? own.find((b) => b.z1 === high) : undefined;
  const peakAt = crown ? (crown.from + crown.to) / 2 : mid;
  // Beside the building when there is room; else on it: the next wall is often one metre away.
  const [left, right] = [Math.min(...own.map((b) => b.from)), Math.max(...own.map((b) => b.to))];
  const need = (12 * k) / mm;
  const free = (from: number, to: number) => from > range[0] && to < range[1] && neighbours.every((b) => b.to < from || b.from > to || b.z1 < foot + 1);
  const beside = free(right, right + need) ? 1 : free(left - need, left) ? -1 : 0;
  const dx = X(beside > 0 ? right : left) + beside * 3 * k;
  const dim = `${fr(high - foot)} m`;
  const tick = (y: number) => `M${n(dx - k)} ${n(y)}h${n(2 * k)}M${n(dx - 0.7 * k)} ${n(y + 0.7 * k)}l${n(1.4 * k)} ${n(-1.4 * k)}`;
  // The height of the project is written first: the names of the trees keep off it.
  const keep = (x: number, y: number, size: number, s: string, side: -1 | 0 | 1) => {
    const wide = s.length * 0.6 * size;
    const x0 = x - (side < 0 ? wide : side ? 0 : wide / 2);
    written.push([x0 - 0.4 * k, y - size, x0 + wide + 0.4 * k, y + 0.3 * k]);
  };
  // On a short cut the figures of the project meet: each goes to the nearest free place (figure-places.ts).
  const within: Rect = [X(range[0]), area.y, X(range[1]), Y(lowest) + k];
  const solidly: Rect[] = [...outlines(neighbours).map((b): Rect => [X(b.from), Y(b.z1), X(b.to), deep]),
    ...earth.slice(1).map(([t, z], i): Rect => [X(earth[i][0]), Math.min(Y(earth[i][1]), Y(z)), X(t), Math.max(Y(earth[i][1]), Y(z))])];
  const figure = (f: Figure, more = '') => {
    const at = placeFigure(f, k, within, taken, ruled, solidly);
    taken.push(textRect(at.x, at.y, f.size, f.s, f.side));
    keep(at.x, at.y, f.size, f.s, f.side);
    const l = at.leader;
    if (l) ruled.push(l);
    return (l ? `<path d="M${n(l[0])} ${n(l[1])}L${n(l[2])} ${n(l[3])}" stroke="${INK}" stroke-width="${pen(0.13)}"/>` : '')
      + halo(at.x, at.y, f.size, f.s, `text-anchor="${f.side < 0 ? 'end' : f.side ? 'start' : 'middle'}"${more}`);
  };
  const middle = (Y(foot) + Y(high)) / 2;
  const size = !own.length ? '' : (beside ? `<path d="M${n(dx)} ${n(Y(foot))}V${n(Y(high))}${tick(Y(foot))}${tick(Y(high))}" stroke="${INK}" stroke-width="${pen(0.18)}"/>` : '')
    + figure({ x: beside ? dx + beside * 1.4 * k : X(mid), y: middle + 0.8 * k, size: 2.3 * k, s: dim, side: beside, anchor: [beside ? dx : X(mid), middle] }, ' font-weight="600"')
    + figure({ x: X(peakAt), y: Y(high) - 1.2 * k, size: 2 * k, s: `${fr(high)} NGF`, side: 0, anchor: [X(peakAt), Y(high)] });
  // One mark for each platform cut, on its floor line.
  const steps = [...new Map(own.filter((b) => several && b.foot).map((b) => [b.z0.toFixed(2), b])).values()].map((b) => {
    const x = X((b.from + b.to) / 2);
    return figure({ x, y: Y(b.z0) - 0.8 * k, size: 1.9 * k, s: `${fr(b.z0)} (${signedLevel(b.z0 - floor)})`, side: 0, anchor: [x, Y(b.z0)] });
  }).join('');
  const names = letters.map((l) => figure({ x: l.x, y: l.y, size: 2.3 * k, s: l.s, side: 0, anchor: [l.x, l.on] }, ' font-weight="600"')).join('');
  /*
   * Streets: named under the ground, with a distance and what it is measured between. It is not « the width of the street »:
   * a garden may lie before the house opposite. None when another street, named or not, lies between the two.
   * Never from the project: moving it does not change the street. Its own distance is « Retrait ».
   */
  const land = crossings(o.parcel, cut.a, u);
  const walls = neighbours.filter((w) => !land.some(([a, b]) => (w.from + w.to) / 2 > a && (w.from + w.to) / 2 < b));
  /** What stops the street on one side of t. No answer: the project stands there and the limit was not met. */
  const bound = (t: number, way: 1 | -1): { at: number; limit: boolean } | null => {
    const near = (l: number[]) => l.filter((x) => (x - t) * way >= 0).reduce((m, x) => ((x - m) * way < 0 ? x : m), Infinity * way);
    const [front, limit] = [near(walls.map((w) => (way > 0 ? w.from : w.to))), near(land.map(([a, b]) => (way > 0 ? a : b)))];
    const at = way > 0 ? Math.min(front, limit) : Math.max(front, limit);
    if (!Number.isFinite(limit) && own.some((w) => ((way > 0 ? w.from : w.to) - t) * way >= 0 && ((way > 0 ? w.from : w.to) - at) * way < 0)) return null;
    return Number.isFinite(at) ? { at, limit: at === limit } : null;
  };
  const setBacks = new Set<number>();
  /** Is the limit met there at a slant? */
  const limitSkew = (t: number) => o.parcel.some((r) => r.some((p, i) => {
    const [a, b] = [local(p), local(r[(i + 1) % r.length])];
    return a[1] > 0 !== b[1] > 0 && Math.abs(a[0] + (a[1] / (a[1] - b[1])) * (b[0] - a[0]) - t) < 0.01 && oblique([b[0] - a[0], b[1] - a[1]]);
  }));
  const seenNames = new Set<string>();
  let streets = '';
  let after = -Infinity;
  /** Along the cut a distance is right only when the cut is square to what it crosses, to 5° or so. */
  const oblique = ([x, y]: Pt) => Math.abs(x) > 0.087 * Math.hypot(x, y);
  const ALONG = 'le long de la coupe';
  const met = (o.decor?.streets ?? []).flatMap((r) => r.line.slice(1).flatMap((q, i) => {
    const [p1, p2] = [local(r.line[i]), local(q)];
    if (p1[1] > 0 === p2[1] > 0) return [];
    const t = p1[0] + (p1[1] / (p1[1] - p2[1])) * (p2[0] - p1[0]);
    return t > range[0] && t < range[1] && walls.every((w) => t < w.from || t > w.to) ? [{ t, name: r.name, skew: oblique([p2[0] - p1[0], p2[1] - p1[1]]) }] : [];
  })).sort((a, b) => a.t - b.t);
  for (const { t, name, skew } of met) {
    if (!name) continue;
    const inside = land.some(([a, b]) => t > a && t < b);
    const [l, r] = inside ? [null, null] : [bound(t, -1), bound(t, 1)];
    const [from, to] = [l?.at ?? t, r?.at ?? t];
    const open = !!l && !!r && !met.some((m) => m.name !== name && m.t > from && m.t < to);
    const between = open ? `entre ${l!.limit && r!.limit ? 'limites' : l!.limit || r!.limit ? 'façade et limite' : 'façades'}${skew ? `, ${ALONG}` : ''}` : '';
    const [x, wide] = [X(open ? (from + to) / 2 : t), Math.max(name.length * 1.15, between.length * 0.88) * k + 2 * k];
    if (seenNames.has(name) || x - wide / 2 < after || x - wide / 2 < X(range[0]) || x + wide / 2 > X(range[1])) continue;
    seenNames.add(name);
    after = x + wide / 2;
    const y = deep - 6 * k;
    streets += text(x, deep - 1.6 * k, 2.1 * k, name, 'text-anchor="middle"');
    if (open) {
      const end = (at: number) => `M${n(X(at))} ${n(y - k)}v${n(2 * k)}M${n(X(at) - 0.7 * k)} ${n(y + 0.7 * k)}l${n(1.4 * k)} ${n(-1.4 * k)}`;
      streets += `<path d="M${n(X(from))} ${n(y)}H${n(X(to))}${end(from)}${end(to)}" stroke="${INK}" stroke-width="${pen(0.18)}"/>` + text(x, y - 0.9 * k, 2 * k, `${fr(to - from, 1)} m`, 'text-anchor="middle"')
        + text(x, deep - 3.9 * k, 1.6 * k, between, `text-anchor="middle" fill="${MUTED}"`);
    }
    // The project's own distance to the limit, on that side.
    for (const [b, way] of [[l, -1], [r, 1]] as const) {
      const piece = b?.limit && land.find(([p, q]) => (way > 0 ? p : q) === b.at);
      const ours1 = piece ? own.filter((w) => w.to > piece[0] && w.from < piece[1]) : [];
      if (!b || !ours1.length || setBacks.has(b.at)) continue;
      const front = way > 0 ? Math.min(...ours1.map((w) => w.from)) : Math.max(...ours1.map((w) => w.to));
      const back = (front - b.at) * way;
      if (Math.abs(back) < 0.05) continue;
      // Written on the land's side of the limit, clear of the street's width; a second one goes above the first.
      const y1 = y - setBacks.size * 3.4 * k;
      setBacks.add(b.at);
      const end = (at: number) => `M${n(X(at))} ${n(y1 - k)}v${n(2 * k)}M${n(X(at) - 0.7 * k)} ${n(y1 + 0.7 * k)}l${n(1.4 * k)} ${n(-1.4 * k)}`;
      streets += `<path d="M${n(X(b.at))} ${n(y1)}H${n(X(front))}${end(b.at)}${end(front)}" stroke="${ACCENT}" stroke-width="${pen(0.18)}"/>`
        + text(X(b.at) + way * k, y1 - 0.9 * k, 2 * k, `${back > 0 ? 'Retrait' : 'Débord'} ${fr(Math.abs(back), 1)} m${limitSkew(b.at) ? ` ${ALONG}` : ''}`, `text-anchor="${way > 0 ? 'start' : 'end'}"`);
    }
  }
  // Altitudes at the side.
  const every = [1, 2, 5, 10, 20, 50].find((v) => v * mm * ex >= 6 * k) ?? 100;
  const rule = Math.max(area.x + 13 * k, X(range[0]) - 3 * k);
  let scale = `M${n(rule)} ${n(Y(lowest))}V${n(Y(highest))}`;
  let figures = '';
  for (let z = Math.ceil(lowest / every) * every; z <= highest; z += every) {
    scale += `M${n(rule)} ${n(Y(z))}h${n(-1.2 * k)}`;
    figures += text(rule - 1.8 * k, Y(z) + 0.7 * k, 1.9 * k, fr(z, 0), 'text-anchor="end"');
  }
  const side = X(range[0]) - area.x > 14 * k ? `<path d="${scale}" stroke="${INK}" stroke-width="${pen(0.18)}" fill="none"/>${figures}${text(rule - 1.8 * k, Y(highest) - 3 * k, 1.9 * k, 'm NGF', 'text-anchor="end"')}` : '';
  const ends = halo(X(range[0]) + 2 * k, head, 3.4 * k, 'A', 'font-weight="600"') + halo(X(range[1]) - 2 * k, head, 3.4 * k, 'A’', 'text-anchor="end" font-weight="600"');
  return beyond + soil + moved + gone + cuts + ours + model + was + names + limits + recul + levels + labels() + roofs + size + steps + streets + side + ends;
}

/** Trees a section shows: up to 25 m behind the line, and those before it whose crown it cuts. `a`: along it, `b`: behind it, m. */
function treesBeyond(trees: Tree[], cut: Cut, range: [number, number]): { t: Tree; a: number; b: number }[] {
  const { u, look } = axes(cut);
  return trees.flatMap((t) => {
    const [x, y] = [t.at[0] - cut.a[0], t.at[1] - cut.a[1]];
    const [a, b] = [x * u[0] + y * u[1], x * look[0] + y * look[1]];
    return b >= -(t.crown?.radius ?? 0) && b <= 25 && a >= range[0] && a <= range[1] ? [{ t, a, b }] : [];
  });
}

/** Is a tree, `half` metres each side of its trunk, behind what is cut or behind a building standing before it? */
function hides(o: Pick<DrawingInput, 'solids' | 'ground' | 'finished' | 'project'>, cut: Cut, sliced: { from: number; to: number; z1: number }[]): (t: Tree, a: number, b: number, half: number) => boolean {
  const { u, look } = axes(cut);
  const fronts = o.solids.filter((s) => s.top > s.base).map((s) => ({
    z1: s.top,
    ring: s.rings[0].map((p): Pt => { const [x, y] = [p[0] - cut.a[0], p[1] - cut.a[1]]; return [x * u[0] + y * u[1], x * look[0] + y * look[1]]; }),
  })).filter((f) => f.ring.some((p) => p[1] > 0));
  return (t, a, b, half) => {
    const top = (o.ground ? groundAt(soilOf(o)!, t.at) : o.project.baseZ) + silhouette(t).high;
    return sliced.some((f) => f.from <= a - half && f.to >= a + half && f.z1 >= top)
      || fronts.some((f) => f.z1 >= top && [a - half, a, a + half].every((x) => wallAt(f.ring, x) < b));
  };
}

/** How far behind the line the first wall of a building stands at `a`, m; Infinity when none does. An L or a court is not its box. */
export function wallAt(ring: Pt[], a: number): number {
  let first = Infinity;
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % ring.length];
    if (p[0] <= a === q[0] <= a) return;
    const b = p[1] + ((a - p[0]) / (q[0] - p[0])) * (q[1] - p[1]);
    if (b > 0 && b < first) first = b;
  });
  return first;
}

/** The cut on a plan: chain line, heavy ends, arrows the way one looks. Ends off the sheet are brought to its edge. */
function cutSign(cut: Cut, put: (p: Pt) => Pt, map: { x: number; y: number; w: number; h: number }, k: number): string {
  const { u, look, length, at } = axes(cut);
  const gap = 7 * k;
  const fits = (t: number) => { const [x, y] = put(at(t)); return x > map.x + gap && x < map.x + map.w - gap && y > map.y + gap && y < map.y + map.h - gap; };
  const ts = Array.from({ length: 401 }, (_, i) => (length * i) / 400).filter(fits);
  if (ts.length < 2) return '';
  const ends = [put(at(ts[0])), put(at(ts[ts.length - 1]))];
  const way: Pt = [u[0], -u[1]];
  const see: Pt = [look[0], -look[1]];
  const sign = (p: Pt, inward: number, name: string) => {
    const q: Pt = [p[0] + see[0] * 5 * k, p[1] + see[1] * 5 * k];
    const wing = (s: number) => `${n(p[0] + see[0] * 2.4 * k + way[0] * s * 1.5 * k)} ${n(p[1] + see[1] * 2.4 * k + way[1] * s * 1.5 * k)}`;
    return `<path d="M${n(p[0])} ${n(p[1])}l${n(way[0] * inward * 10 * k)} ${n(way[1] * inward * 10 * k)}" stroke="${INK}" stroke-width="${n(0.7 * k)}"/><path d="M${n(q[0])} ${n(q[1])}L${wing(1)}L${wing(-1)}Z" fill="${INK}"/>`
      + halo(p[0] - way[0] * inward * 3 * k, p[1] - way[1] * inward * 3 * k + 1.2 * k, 3.5 * k, name, 'text-anchor="middle" font-weight="600"');
  };
  return `<g id="trait-de-coupe"><path d="M${ends.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}" fill="none" stroke="${INK}" stroke-width="${n(0.35 * k)}" stroke-dasharray="${n(6 * k)} ${n(1.2 * k)} ${n(0.8 * k)} ${n(1.2 * k)}"/>${sign(ends[0], 1, 'A')}${sign(ends[1], -1, 'A’')}</g>`;
}

/** Where the cut passes, in the empty sky of the section: fronts, parcel, line. */
function locator(o: DrawingInput, cut: Cut, map: { x: number; y: number; w: number; h: number }, k: number): string {
  const { at, length } = axes(cut);
  const [w, h] = [52 * k, 40 * k];
  const area = { x: map.x + map.w - w - 5 * k, y: map.y + 5 * k, w, h };
  const mm = Math.min(0.5 * k, (w - 16 * k) / length);
  const [cx, cy] = at(length / 2);
  const put = ([x, y]: Pt): Pt => [area.x + w / 2 + (x - cx) * mm, area.y + h / 2 - (y - cy) * mm];
  const path = (rs: Pt[][]) => rings(rs.map((r) => r.map(put)));
  const near = o.solids.filter((s) => s.box[0] < cx + w / mm && s.box[2] > cx - w / mm && s.box[1] < cy + h / mm && s.box[3] > cy - h / mm);
  return `<clipPath id="situation"><rect x="${n(area.x)}" y="${n(area.y)}" width="${n(w)}" height="${n(h)}"/></clipPath><g clip-path="url(#situation)"><rect x="${n(area.x)}" y="${n(area.y)}" width="${n(w)}" height="${n(h)}" fill="${PAPER}"/><path d="${near.map((s) => path(s.rings)).join('')}" fill="#d5d1c6" fill-rule="evenodd"/><path d="${path(projectSolids(o.project).flatMap((s) => s.rings))}" fill="${ACCENT}"/><path d="${path(o.parcel)}" fill="none" stroke="${ACCENT}" stroke-width="${n(0.25 * k)}"/>${cutSign(cut, put, area, k * 0.7)}</g><rect x="${n(area.x)}" y="${n(area.y)}" width="${n(w)}" height="${n(h)}" fill="none" stroke="${MUTED}" stroke-width="${n(0.18 * k)}"/>${text(area.x, area.y + h + 3.6 * k, NOTE * k, 'Situation de la coupe,', `fill="${MUTED}"`)}${text(area.x, area.y + h + 7.1 * k, NOTE * k, 'nord en haut, sans échelle', `fill="${MUTED}"`)}`;
}

const WINDS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
/** Compass name of a direction (x east, y north). */
export const windOf = ([x, y]: Pt): string => WINDS[Math.round((((Math.atan2(x, y) * 180) / Math.PI + 360) % 360) / 45) % 8];

const vowel = (w: string) => /^[eo]/.test(w);
const atThe = (w: string) => (vowel(w) ? `à l’${w}` : `au ${w}`);
const towards = (w: string) => (vowel(w) ? `vers l’${w}` : `vers le ${w}`);

export function siteSection(o: DrawingInput, cut: Cut, ex: number): string {
  return page(o, 'Coupe sur le site', (map) => sectionAround(o, cut, ex, map), false);
}

function sectionAround(o: DrawingInput, cut: Cut, ex: number, map: Area): Around {
  const { k } = layout(o.format);
  const mm = 1000 / o.scale;
  const { u, look, length } = axes(cut);
  const spare = length * mm > map.w ? ['La ligne de coupe est plus longue que la feuille : ses bouts sont coupés.'] : [];
  const { neighbours, own, earth } = sliceSite(cut, onBoard(cut) ?? [0, 0], o.solids, o.project, o.ground, o.finished);
  const rise = Math.max(...(o.models ?? []).map((m) => m.top()), ...neighbours.map((b) => b.z1), ...own.map((b) => b.z1), ...earth.map((p) => p[1])) - Math.min(...earth.map((p) => p[1]));
  const sky = map.h - rise * mm * ex;
  const covered = hides(o, cut, [...neighbours, ...own]);
  const woods = onBoard(cut) ? treesBeyond(o.trees, cut, onBoard(cut)!).filter(({ t, a, b }) => !covered(t, a, b, t.crown?.radius ?? 0) && a >= 0 && a <= length && Math.abs(a - length / 2) * mm < map.w / 2).map((x) => x.t) : [];
  const planted = woods.filter((t) => t.planted);
  const body = sectionBody(o, cut, map, mm, k, ex) + (onBoard(cut) && sky > 100 * k ? locator(o, cut, map, k) : '');
  const rows: [string, string][] = [
    ...(o.project.blocks.length ? [[box(OURS, ACCENT, 0.5), own.length ? 'Projet coupé, planchers' : 'Projet, au-delà de la coupe'] as [string, string]] : []),
    ...(o.models?.length ? [[`<path d="M0 1.9h7" stroke="${ACCENT}" stroke-width="0.5"/>`, 'Modèle importé, coupé'] as [string, string]] : []),
    ...(planted.length ? [[PLANT_SIGN, `Arbre planté par vous (${planted.length})`] as [string, string]] : []),
    [box('#4a4740', INK), 'Voisins coupés (intérieur inconnu)'],
    [box(PAPER, MUTED), `Voisins au-delà, jusqu’à ${DEPTH} m`],
    [`<path d="M0 1.9h7" stroke="${ACCENT}" stroke-width="0.25" stroke-dasharray="3 1 0.6 1"/>`, 'Limite de parcelle'],
    ...(o.finished ? [[box('#cfc9bb', INK, 0.7), 'Terrain fini (TF)'], [`<path d="M0 1.9h7" stroke="${INK}" stroke-width="0.35" stroke-dasharray="2 1.2"/>`, 'Terrain naturel (TN)'], [box(DUG), 'Déblai (−)'], [box(BROUGHT), 'Remblai (+)']] as [string, string][] : [[box('#cfc9bb'), 'Terrain naturel'] as [string, string]]),
    ...(o.gone?.length ? [[`<rect width="7" height="3.8" fill="${GONE_FILL}" stroke="${GONE}" stroke-width="0.35" stroke-dasharray="1.6 1"/>`, 'Existant, supprimé dans ce dessin'] as [string, string]] : []),
  ];
  const drawn = (o.recul?.asks ?? []).filter((a) => a.need);
  const [firm, blank] = [drawn.some((a) => a.who !== TEST), [...new Set((o.recul?.asks ?? []).filter((a) => !a.need).map((a) => a.who.toLowerCase()))]];
  if (drawn.length) rows.push([`<path d="M0 1.9h7" stroke="${ASKED}" stroke-width="0.4"${firm ? '' : ' stroke-dasharray="1.6 1"'}/>`, firm ? 'Recul retenu (PLU)' : 'Recul d’essai, inventé'],
    drawn.some((a) => a.on) ? [`<path d="M0 1.9h7" stroke="${NEAR}" stroke-width="1.1"/>`, 'Mur visé, trop proche'] : [`<rect width="7" height="3.8" fill="${NEAR}" fill-opacity="0.18"/><path d="M0.5 3.8L4.3 0M3.2 3.8L7 0" stroke="${NEAR}" stroke-width="0.5"/>`, 'Partie trop proche']);
  const quotes = [...new Set(drawn.flatMap((a) => a.title ?? []))];
  const notes = [
    ...(drawn.length ? [firm ? 'Recul : distance mesurée d’équerre à la limite. Sur une coupe en biais, le trait paraît donc plus loin. Aide à la décision, pas un avis juridique ; cadastre précis à 1 à 3 m près.' : 'RECUL D’ESSAI : règle inventée, ce n’est pas le PLU de la parcelle.'] : []),
    ...quotes.map((q) => `Règle retenue : ${q.replace(/\s+/g, ' ')}`),
    ...(blank.length ? [`Recul non déterminé, non dessiné : ${blank.join(', ')}.`] : []),
    ...(ex > 1 ? [`HAUTEURS MULTIPLIÉES PAR ${ex} : l’échelle verticale est 1:${o.scale / ex}. Les pentes paraissent plus fortes qu’elles ne sont.`] : []),
    `A ${atThe(windOf([-u[0], -u[1]]))}, A’ ${atThe(windOf(u))}, regard ${towards(windOf(look))}. Altitudes en mètres NGF. ±0,00 du projet = ${fr(o.project.baseZ)} NGF.${platformsIn(o.project).length ? ' Hauteur cotée depuis la plateforme la plus basse des volumes coupés (à défaut, du projet).' : ''}`,
    ...(o.decor?.streets.length ? ['Sous une rue : la distance le long du trait entre ce qui la borde (façade ou limite de la parcelle), jardins et cours compris. Ce n’est pas la largeur légale de la rue.'] : []),
    ...(o.finished ? [`Terrain fini : hypothèse d’étude, talus et murs non calculés. Sur toute la parcelle : déblai ${cubic(o.finished.dug)}, remblai ${cubic(o.finished.brought)}, en place, sans foisonnement.`] : []),
    ...spare,
    ...(rise * mm * ex + 24 * k > map.h ? ['LE DESSIN DÉPASSE LA FEUILLE EN HAUTEUR : choisissez une échelle plus petite ou des hauteurs moins multipliées.'] : []),
    `${o.solids.some((s) => s.roof) ? 'Toits voisins : pans calculés d’après le relevé IGN LiDAR HD, sans cheminées ni lucarnes ; plats et à la hauteur IGN là où la forme n’a pas pu être lue.' : 'Hauteurs voisines : IGN, à la gouttière, approximatives ; toits dessinés plats.'} ${o.ground ? `Terrain : IGN ${o.ground.source}, un point tous les ${fr((2 * o.ground.half) / (o.ground.n - 1), 1)} m${spacingOf(o.ground) < 2 ? ` (${fr(spacingOf(o.ground), 2)} m sur la parcelle)` : ''}, reconstitué sous les bâtiments.` : 'Terrain non récupéré : dessiné plat.'} Sous-sols non connus.`,
    ...(woods.length ? ['Arbres : jusqu’à 25 m derrière la coupe, et devant quand elle traverse leur couronne ; forme selon le genre, schématique. « h ? » : hauteur inconnue ; trait haut interrompu : limite d’une classe de hauteur.'] : []),
    ...(planted.length ? [plantText(planted)] : []),
    NOT_CHECKED,
  ];
  return { body, rows, notes, woods: existing(woods) };
}
