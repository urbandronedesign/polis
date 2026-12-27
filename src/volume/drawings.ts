/**
 * Architect's drawings of the site: the plan masse (roofs, shadows, trees, streets) and a section through the parcel.
 * Pure. Bodies are written in metres, y upwards, and scaled by whoever shows them: the plan on screen, or a sheet.
 */

import { ACCENT, HAIRLINE, INK, MUTED, PAPER } from '../context/classes';
import { layout, scaleBar, type Format, type Poly } from '../context/geo';
import { streetNames, text, wrap } from '../context/sheet';
import type { Pt } from './frame';
import { contours, contourStep } from '../dxf/geometry';
import { CARD, type Decor, type Tree } from './maquette';
import type { Project } from './model';
import { castOnGround, onGround, onRoof, projectSolids, runOf, type Solid } from './shade';
import { inside } from './shape';
import { axes, crossings, onBoard, sliceSite, type Cut } from './section';
import { groundAt, HALF, type Ground } from './site3d';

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
/** Shadows by convention: from the north-west, at 45°. */
export const CONVENTION: [number, number, number] = [-0.5, 0.5, Math.SQRT1_2];

const crownOf = (t: Tree): number => Math.min(4.5, Math.max(1, t.height * 0.28));
const disc = ([x, y]: Pt, r: number): string => `M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0Z`;

const known = new WeakMap<Ground, ReturnType<typeof linesOf>>();
/** Kept with the terrain: they take a tenth of a second and never change. */
export function reliefLines(ground: Ground): ReturnType<typeof linesOf> {
  const found = known.get(ground) ?? linesOf(ground);
  known.set(ground, found);
  return found;
}
/** Contour lines for drawings: every half metre where the land is nearly flat. `main`: the heavier ones. */
function linesOf(ground: Ground): { step: number; lines: { z: number; pts: Pt[]; main: boolean }[] } {
  const range = ground.z.reduce((m, v) => Math.max(m, v), -Infinity) - ground.z.reduce((m, v) => Math.min(m, v), Infinity);
  const step = range <= 8 ? 0.5 : contourStep(ground);
  const every = step < 1 ? 2 : 5;
  return { step, lines: contours(ground, step).map(({ z, pts, closed }) => ({ z, pts: closed ? [...pts, pts[0]] : pts, main: Math.round(z / step) % every === 0 })) };
}

function relief(ground: Ground | null, pen: Pen): string {
  if (!ground) return '';
  const { lines } = reliefLines(ground);
  const draw = (main: boolean) => lines.filter((l) => l.main === main)
    .map((l) => `M${l.pts.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}`).join('');
  return `<g fill="none" stroke="#a5875a" stroke-linejoin="round"><path d="${draw(false)}" stroke-width="${pen(0.13)}"/><path d="${draw(true)}" stroke-width="${pen(0.25)}"/></g>`;
}

/** What does not move while the project is drawn. `live`: shadows left as many shapes, quick to work out and the same to the eye. */
export function siteLayers(solids: Solid[], decor: Decor | null, trees: Tree[], ground: Ground | null, sun: [number, number, number], pen: Pen, live = false) {
  const run = runOf(sun);
  const known = solids.filter((s) => s.top > s.base);
  const widths = new Map<number, string>();
  for (const s of decor?.streets ?? []) if (s.width) widths.set(s.width, `${widths.get(s.width) ?? ''}M${s.line.map((p) => `${n(p[0])} ${n(p[1])}`).join('L')}`);
  return {
    base: `<path d="${ring([[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]])}" fill="${CARD.base}"/>`
      + `<path d="${polys((decor?.greens ?? []).flatMap((g) => g.polys))}" fill="${CARD.green}" fill-rule="evenodd"/>`
      + `<path d="${polys(decor?.water ?? [])}" fill="${CARD.water}" fill-rule="evenodd"/>`
      + `<g fill="none" stroke-linecap="round" stroke-linejoin="round" class="art-streets">${[...widths].map(([w, d]) => `<path d="${d}" stroke="${EDGE}" stroke-width="${n(w + 0.2)}"/>`).join('')}${[...widths].map(([w, d]) => `<path d="${d}" stroke="${ROAD}" stroke-width="${w}"/>`).join('')}</g>${relief(ground, pen)}`,
    ground: run ? `${live ? known.map((s) => `<path d="${rings(castOnGround(s, run, ground))}" ${SHADE}/>`).join('') : `<path d="${rings(onGround(known, run, ground))}" ${SHADE}/>`}<path d="${trees.map((t) => {
      const h = t.height * 0.64;
      return disc([t.at[0] + run[0] * h, t.at[1] + run[1] * h], crownOf(t));
    }).join('')}" ${SHADE}/>` : '',
    roofs: `<path d="${solids.map((s) => rings(s.rings)).join('')}" fill="${ROOF}" fill-rule="evenodd" stroke="${INK}" stroke-width="${pen(0.18)}" stroke-linejoin="round"/>`,
    roofShade: run ? `<path d="${known.map((s) => rings(onRoof(s, known, run))).join('')}" ${SHADE}/>` : '',
    trees: `<g fill="${CARD.tree}" fill-opacity="0.75" stroke="#7d8a66" stroke-width="${pen(0.1)}">${trees.map((t) => `<path d="${disc(t.at, crownOf(t))}"/>`).join('')}</g>`
      + `<path d="${trees.map((t) => disc(t.at, 0.25)).join('')}" fill="#6b7557"/>`,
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
}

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
  ground: Ground | null;
  sun: [number, number, number];
  /** "27/12/2026 à 12:00, heure légale". Null: shadows by convention, not the sun's. */
  hour: string | null;
  /** Address, for the title block. */
  place?: string;
  models?: DrawnModel[];
  /** Existing buildings taken away in this drawing. */
  gone?: Solid[];
  /** Where the section is cut. */
  cut?: Cut | null;
}

const fr = (v: number, d = 2): string => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const halo = (x: number, y: number, size: number, s: string, more = ''): string =>
  text(x, y, size, s, `${more} fill="${PAPER}" stroke="${PAPER}" stroke-width="${n(size * 0.32)}" stroke-linejoin="round"`) + text(x, y, size, s, more);

/** The sheet around a drawing: frame, title, key, notes, scale, north. */
function page(o: DrawingInput, title: string, body: string, rows: [string, string][], notes: string[], north: boolean): string {
  const { w, h, k, map, col } = layout(o.format);
  const out: string[] = [];
  let y = col.y;
  const para = (s: string, size: number, more = '', x = col.x, width = col.w) => {
    for (const l of wrap(s, size, width)) { y += size * 1.32; out.push(text(x, y, size, l, more)); }
  };
  para(title, 6 * k, 'font-weight="600"');
  y += k;
  para(`Parcelle ${o.label}`, 2.9 * k, `fill="${MUTED}"`);
  y += 6 * k;
  for (const [swatch, label] of rows) {
    const top = y;
    out.push(`<g transform="translate(${n(col.x)} ${n(top)}) scale(${k})">${swatch}</g>`);
    y -= 0.35 * k;
    para(label, 2.45 * k, '', col.x + 9 * k, col.w - 9 * k);
    y = Math.max(y + 1.2 * k, top + 5 * k);
  }
  y += 2 * k;
  for (const s of notes) { para(s, 2.2 * k, `fill="${MUTED}"`); y += 0.9 * k; }
  const src = wrap('Sources : IGN BD TOPO, IGN LiDAR HD et cadastre (Licence Ouverte 2.0) ; © contributeurs OpenStreetMap (ODbL). Dessin : Polis.', 2.1 * k, col.w);
  const top = col.y + col.h - src.length * 2.1 * 1.32 * k;
  src.forEach((l, i) => out.push(text(col.x, top + (i + 0.95) * 2.1 * 1.32 * k, 2.1 * k, l, `fill="${MUTED}"`)));
  const bar = scaleBar(o.scale, 44 * k);
  const by = top - 13 * k;
  const q = bar.mm / 4;
  // Title block: what is known is written, the rest is left for the student's pen.
  const today = new Date().toLocaleDateString('fr-FR');
  const fields: [string, string][] = [['Adresse', o.place ?? ''], ['Nom', ''], ['Cours', ''], ['Date', today], ['Planche', '']];
  const line = 5.4 * k;
  const start = by - 17 * k - fields.length * line;
  if (y < start) {
    fields.forEach(([name, value], i) => {
      const fy = start + (i + 1) * line;
      const room = Math.floor((col.w - 15 * k) / (2.3 * k * 0.54));
      out.push(text(col.x, fy - 1.2 * k, 2.1 * k, name, `fill="${MUTED}"`), text(col.x + 14 * k, fy - 1.2 * k, 2.3 * k, value.length > room ? `${value.slice(0, room - 1)}…` : value),
        `<path d="M${n(col.x)} ${n(fy)}h${n(col.w)}" stroke="${HAIRLINE}" stroke-width="${n(0.18 * k)}"/>`);
    });
  }
  out.push(`<g id="echelle"><rect x="${n(col.x)}" y="${n(by)}" width="${n(bar.mm)}" height="${n(1.4 * k)}" fill="${PAPER}" stroke="${INK}" stroke-width="0.2"/>${[0, 2].map((i) => `<rect x="${n(col.x + i * q)}" y="${n(by)}" width="${n(q)}" height="${n(1.4 * k)}" fill="${INK}"/>`).join('')}${
    text(col.x, by - 1.2 * k, 2.45 * k, '0')}${text(col.x + bar.mm, by - 1.2 * k, 2.45 * k, `${bar.metres} m`, 'text-anchor="middle"')}</g>`,
  text(col.x, by + 5.2 * k, 2.45 * k, `Échelle 1:${o.scale} · 1 cm = ${fr(o.scale / 100, 0)} m`, 'font-weight="600"'),
  text(col.x, by + 8.7 * k, 2.1 * k, `Juste si la feuille ${o.format} est imprimée à 100 %.`, `fill="${MUTED}"`));
  if (north) {
    const nx = col.x + col.w - 4 * k;
    out.push(`<g id="nord"><path d="M${n(nx)} ${n(by - 7.5 * k)}l${n(2.4 * k)} ${n(8.5 * k)}l${n(-2.4 * k)} ${n(-1.8 * k)}l${n(-2.4 * k)} ${n(1.8 * k)}Z" fill="${INK}"/>${text(nx, by - 8.6 * k, 3 * k, 'N', 'text-anchor="middle" font-weight="600"')}</g>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" font-family="'Segoe UI', Inter, Arial, sans-serif" role="img" aria-label="${title}, échelle 1:${o.scale}">`
    + `<defs><clipPath id="fenetre"><rect x="${map.x}" y="${map.y}" width="${n(map.w)}" height="${n(map.h)}"/></clipPath></defs><rect width="${w}" height="${h}" fill="${PAPER}"/>`
    + `<g id="dessin" clip-path="url(#fenetre)">${body}</g><rect x="${map.x}" y="${map.y}" width="${n(map.w)}" height="${n(map.h)}" fill="none" stroke="${INK}" stroke-width="${n(0.2 * k)}"/><g id="textes">${out.join('')}</g></svg>`;
}

const box = (fill: string, stroke = 'none', wide = 0.2): string => `<rect width="7" height="3.8" fill="${fill}" stroke="${stroke}" stroke-width="${wide}"/>`;
const NOT_CHECKED = 'Volume dessiné, non vérifié au PLU. Cadastre indicatif : ce n’est pas un bornage.';

const centreOf = (o: DrawingInput): Pt => {
  const all = o.parcel.flat();
  const mid = (i: 0 | 1) => (Math.min(...all.map((p) => p[i])) + Math.max(...all.map((p) => p[i]))) / 2;
  return [mid(0), mid(1)];
};

export function planMasse(o: DrawingInput): string {
  const { k, map } = layout(o.format);
  const mm = 1000 / o.scale;
  const [cx, cy] = centreOf(o);
  const put = ([x, y]: Pt): Pt => [map.x + map.w / 2 + (x - cx) * mm, map.y + map.h / 2 - (y - cy) * mm];
  const pen: Pen = (v) => n((v * k) / mm);
  const reach = { x0: cx - map.w / 2 / mm - 80, x1: cx + map.w / 2 / mm + 80, y0: cy - map.h / 2 / mm - 80, y1: cy + map.h / 2 / mm + 80 };
  // Far buildings only make the file heavy.
  const solids = o.solids.filter((s) => s.box[2] > reach.x0 && s.box[0] < reach.x1 && s.box[3] > reach.y0 && s.box[1] < reach.y1);
  const trees = o.trees.filter((t) => t.at[0] > reach.x0 && t.at[0] < reach.x1 && t.at[1] > reach.y0 && t.at[1] < reach.y1);
  const s = siteLayers(solids, o.decor, trees, o.ground, o.sun, pen);
  const p = projectLayers(o.project, solids, o.ground, o.sun, pen);
  const models = o.models ?? [];
  const m = modelLayers(models, solids, o.ground, o.sun, pen);
  const [ox, oy] = put([0, 0]);
  const parcel = rings(o.parcel);
  const own = projectSolids(o.project);
  const top = own[own.length - 1];
  const level = top ? (() => {
    const r = top.rings[0];
    const at = put([r.reduce((a, q) => a + q[0], 0) / r.length, r.reduce((a, q) => a + q[1], 0) / r.length]);
    return halo(at[0], at[1], 2.4 * k, `+${fr(top.top - o.project.baseZ)}`, 'text-anchor="middle" font-weight="600"') + halo(at[0], at[1] + 3 * k, 2 * k, `${fr(top.top)} NGF`, 'text-anchor="middle"');
  })() : '';
  const names = streetNames({ format: o.format, scale: o.scale }, (o.decor?.streets ?? []).flatMap((r) => (r.name ? [{ name: r.name, line: r.line }] : [])), put,
    { x0: cx - map.w / 2 / mm, x1: cx + map.w / 2 / mm, y0: cy - map.h / 2 / mm, y1: cy + map.h / 2 / mm });
  const { step, lines } = o.ground ? reliefLines(o.ground) : { step: 0, lines: [] };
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
      + halo(at[0] + 1.3 * k, at[1] - 0.8 * k, 1.9 * k, fr(groundAt(o.ground!, p), 1))];
  }).join('');
  const gone = o.gone ?? [];
  const cutMark = o.cut ? cutSign(o.cut, put, map, k) : '';
  const body = `<g transform="matrix(${n(mm)} 0 0 ${n(-mm)} ${n(ox)} ${n(oy)})">${s.base}${shadeGroup(s.ground + p.ground + m.ground)}${s.roofs}${shadeGroup(s.roofShade + p.roofShade + m.roofShade)}`
    + (gone.length ? `<path d="${gone.map((g) => rings(g.rings)).join('')}" fill="${GONE_FILL}" fill-opacity="0.6" fill-rule="evenodd" stroke="${GONE}" stroke-width="${pen(0.35)}" stroke-dasharray="${pen(1.6)} ${pen(1)}"/>` : '')
    + `<path d="${parcel}" fill="none" stroke="${ACCENT}" stroke-width="${pen(0.35)}" stroke-dasharray="${pen(3)} ${pen(1)} ${pen(0.6)} ${pen(1)}"/>${m.body}${p.body}${s.trees}</g>${names}${heights}${spots}${level}${cutMark}`;
  const flat = o.solids.filter((x) => x.top <= x.base).length;
  return page(o, 'Plan masse', body, [
    ...(own.length ? [[box(OURS, ACCENT, 0.5), 'Projet'] as [string, string]] : []),
    ...(models.length ? [[box(OURS, ACCENT, 0.5), 'Modèle importé (contour)'] as [string, string]] : []),
    [box(ROOF, INK), 'Bâtiments voisins'],
    [`<path d="M0 1.9h7" stroke="${ACCENT}" stroke-width="0.35" stroke-dasharray="3 1 0.6 1"/>`, 'Limite de parcelle'],
    ...(gone.length ? [[`<rect width="7" height="3.8" fill="${GONE_FILL}" stroke="${GONE}" stroke-width="0.35" stroke-dasharray="1.6 1"/>`, 'Existant, supprimé dans ce dessin'] as [string, string]] : []),
    ...(runOf(o.sun) ? [[box('#c6c4be'), 'Ombre portée'] as [string, string]] : []),
    ...(o.cut ? [[`<path d="M0 1.9h7" stroke="${INK}" stroke-width="0.35" stroke-dasharray="3 1 0.6 1"/>`, 'Trait de coupe A–A’'] as [string, string]] : []),
    [box(ROAD, EDGE), 'Chaussée (largeur indicative)'],
    ...(o.ground ? [['<path d="M0 1.9h7" stroke="#a5875a" stroke-width="0.25"/>', `Courbe de niveau, tous les ${step.toLocaleString('fr-FR')} m`] as [string, string]] : []),
    ...(o.decor?.greens.length ? [[box(CARD.green), 'Parc, jardin, pelouse'] as [string, string]] : []),
    ...(trees.length ? [[`<circle cx="3.5" cy="1.9" r="1.9" fill="${CARD.tree}" stroke="#7d8a66" stroke-width="0.15"/>`, 'Arbre (couronne schématique)'] as [string, string]] : []),
  ], [
    o.hour === null ? 'Ombres conventionnelles : 45°, du nord-ouest. Une convention de dessin, pas le soleil.' : runOf(o.sun) ? `Ombres du ${o.hour}, ciel dégagé, entre toits plats : combles, cheminées et relief lointain non comptés ; pente du sol approchée.` : `Sans ombres : le ${o.hour}, le soleil est couché ou trop bas.`,
    `Hauteurs voisines : IGN, à la gouttière, approximatives. Points cotés : terrain IGN, au décimètre${flat ? ` ; ${flat} bâtiment${flat > 1 ? 's' : ''} sans hauteur connue, sans ombre` : ''}.`,
    ...(models.length ? ['Modèle importé : l’ombre qu’il reçoit n’est pas dessinée.'] : []),
    ...(o.decor?.missing.length ? [`Non récupéré : ${o.decor.missing.join(', ')}.`] : !o.decor ? ['Rues, parcs et arbres : non récupérés.'] : []),
    NOT_CHECKED,
  ], true);
}

/** How far behind the cut buildings are still drawn. */
const DEPTH = 80;


/** Factors of the vertical scale: a flat town shows nothing at 1. */
export const RELIEFS = [1, 2, 5] as const;

/**
 * The section itself, in the units of `area`. `mm`: units per metre; `k`: size of pens and texts; `ex`: vertical factor.
 * Also says where a point of the drawing lies, for reading altitudes under the pointer.
 */
export function sectionBody(o: Omit<DrawingInput, 'format' | 'scale'>, cut: Cut, area: { x: number; y: number; w: number; h: number }, mm: number, k: number, ex: number): string {
  const pen: Pen = (v) => n(v * k);
  const { u, look, length } = axes(cut);
  const board = onBoard(cut);
  const range: [number, number] = [Math.max(0, board?.[0] ?? 0), Math.min(length, board?.[1] ?? length)];
  if (!board || range[1] - range[0] < 1) return text(area.x + area.w / 2, area.y + area.h / 2, 3 * k, 'La ligne de coupe est hors du terrain chargé.', 'text-anchor="middle"');
  const { earth, neighbours, own } = sliceSite(cut, range, o.solids, o.project, o.ground);
  const floor = o.project.baseZ;
  const lowest = Math.min(floor, ...earth.map((p) => p[1]));
  const drawn = (o.models ?? []).flatMap((m) => m.slice(cut.a, u)).filter(([p, q]) => Math.min(p[0], q[0]) >= range[0] && Math.max(p[0], q[0]) <= range[1]);
  const peak = drawn.reduce((z, [p, q]) => Math.max(z, p[1], q[1]), -Infinity);
  const highest = Math.max(floor, peak, ...earth.map((p) => p[1]), ...neighbours.map((b) => b.z1), ...own.map((b) => b.z1));
  // The drawing sits in the middle, on five metres of earth, or what the names of the streets need.
  const tall = (highest - lowest) * mm * ex;
  const soilH = Math.min(area.h * 0.3, Math.max(5 * mm * ex, 15 * k));
  const ground0 = Math.min(area.y + area.h - soilH, area.y + (area.h + tall - soilH + 9 * k) / 2);
  const X = (t: number) => area.x + area.w / 2 + (t - length / 2) * mm;
  const Y = (z: number) => ground0 - (z - lowest) * mm * ex;
  const deep = ground0 + soilH;
  const rect = (a: number, b: number, z0: number, z1: number) => `M${n(X(a))} ${n(Y(z0))}H${n(X(b))}V${n(Y(z1))}H${n(X(a))}Z`;
  const zAt = (t: number) => earth[Math.max(0, Math.min(earth.length - 1, Math.round(((t - range[0]) / (range[1] - range[0])) * (earth.length - 1))))][1];
  const local = (p: Pt): Pt => [(p[0] - cut.a[0]) * u[0] + (p[1] - cut.a[1]) * u[1], (p[0] - cut.a[0]) * look[0] + (p[1] - cut.a[1]) * look[1]];

  const mine = new Set([...projectSolids(o.project), ...(o.models ?? []).flatMap((m) => m.solids())]);
  const standing = [...o.solids, ...mine].filter((b) => b.top > b.base).flatMap((b) => {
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
    return near < DEPTH && t1 - t0 > 0.05 ? [{ near, svg: `<path d="${rect(t0, t1, mine.has(b) && b.base > floor + 0.5 ? b.base : lowest - 1, b.top)}" fill="${mine.has(b) ? OURS : PAPER}" stroke="${mine.has(b) ? ACCENT : near > DEPTH / 2 ? EDGE : MUTED}" stroke-width="${pen(near > DEPTH / 2 ? 0.13 : 0.18)}"/>` }] : [];
  });
  const grown = o.trees.flatMap((t) => {
    const [a, b] = local(t.at);
    if (b < 0 || b > 25 || a < range[0] || a > range[1]) return [];
    const [z, r] = [o.ground ? groundAt(o.ground, t.at) : floor, crownOf(t)];
    return [{ near: b, svg: `<path d="M${n(X(a))} ${n(Y(z))}V${n(Y(z + t.height * 0.4))}" stroke="#7d8a66" stroke-width="${pen(0.25)}"/><ellipse cx="${n(X(a))}" cy="${n(Y(z + t.height * 0.64))}" rx="${n(r * mm)}" ry="${n(t.height * 0.36 * mm * ex)}" fill="${CARD.tree}" fill-opacity="0.6" stroke="#7d8a66" stroke-width="${pen(0.1)}"/>` }];
  });
  // Far to near, trees and buildings together; crowns stop where the section does.
  // The name is its own: the live strip and a sheet can be on one page.
  const ends0 = `bouts-${Math.round(area.w)}-${Math.round(mm * 1000)}-${Math.round(X(range[0]))}`;
  const beyond = `<clipPath id="${ends0}"><rect x="${n(X(range[0]))}" y="${n(area.y)}" width="${n(X(range[1]) - X(range[0]))}" height="${n(area.h)}"/></clipPath><g clip-path="url(#${ends0})">${
    [...standing, ...grown].sort((a, b) => b.near - a.near).map((x) => x.svg).join('')}</g>`;
  const surface = earth.map(([t, z]) => `${n(X(t))} ${n(Y(z))}`).join('L');
  const soil = `<path d="M${n(X(range[0]))} ${n(deep)}L${surface}L${n(X(range[1]))} ${n(deep)}Z" fill="#cfc9bb"/><path d="M${n(X(range[0]))} ${n(deep)}H${n(X(range[1]))}" stroke="${MUTED}" stroke-width="${pen(0.18)}" stroke-dasharray="${n(4 * k)} ${n(k)} ${n(0.5 * k)} ${n(k)}"/><path d="M${surface}" fill="none" stroke="${INK}" stroke-width="${pen(0.7)}" stroke-linejoin="round"/>`;
  const cuts = `<path d="${neighbours.map((b) => rect(b.from, b.to, Math.min(b.z0, zAt(b.from), zAt(b.to)) - 0.3, b.z1)).join('')}" fill="#4a4740" stroke="${INK}" stroke-width="${pen(0.5)}"/>`;
  const old = sliceSite(cut, range, o.gone ?? [], { ...o.project, blocks: [] }, o.ground).neighbours;
  const gone = old.length ? `<path d="${old.map((b) => rect(b.from, b.to, Math.min(b.z0, zAt(b.from), zAt(b.to)), b.z1)).join('')}" fill="${GONE_FILL}" fill-opacity="0.6" stroke="${GONE}" stroke-width="${pen(0.35)}" stroke-dasharray="${n(1.6 * k)} ${n(k)}"/>` : '';
  const ours = own.map((b) => `<path d="${rect(b.from, b.to, b.z0, b.z1)}" fill="${OURS}" stroke="${ACCENT}" stroke-width="${pen(0.5)}"/><path d="${Array.from({ length: b.levels + 1 }, (_, i) => `M${n(X(b.from))} ${n(Y(b.z0 + ((b.z1 - b.z0) * i) / b.levels))}H${n(X(b.to))}`).join('')}" stroke="${ACCENT}" stroke-width="${pen(0.25)}"/>`).join('');
  const model = drawn.length ? `<path d="${drawn.map(([p, q]) => `M${n(X(p[0]))} ${n(Y(p[1]))}L${n(X(q[0]))} ${n(Y(q[1]))}`).join('')}" fill="none" stroke="${ACCENT}" stroke-width="${pen(0.5)}" stroke-linecap="round"/>` : '';
  const limits = crossings(o.parcel, cut.a, u).flat().filter((t) => t > range[0] && t < range[1])
    .map((t) => `<path d="M${n(X(t))} ${n(Y(zAt(t)) + 5 * k)}V${n(Y(highest) - 4 * k)}" stroke="${ACCENT}" stroke-width="${pen(0.25)}" stroke-dasharray="${n(3 * k)} ${n(k)} ${n(0.6 * k)} ${n(k)}"/>`).join('');

  // Altitudes of the ground, where they fit: both ends, the lowest and the highest point.
  const marks: { t: number; z: number }[] = [];
  const sorted = [...earth].sort((a, b) => a[1] - b[1]);
  for (const [t, z] of [earth[0], earth[earth.length - 1], sorted[0], sorted[sorted.length - 1]]) {
    if (marks.every((m) => Math.abs(m.t - t) * mm > 17 * k)) marks.push({ t, z });
  }
  const levels = marks.map(({ t, z }) => {
    const side = X(t) < area.x + 12 * k ? 'start' : X(t) > area.x + area.w - 12 * k ? 'end' : 'middle';
    return `<path d="M${n(X(t))} ${n(Y(z) + 0.6 * k)}l${n(-k)} ${n(1.7 * k)}h${n(2 * k)}Z" fill="${INK}"/>` + text(X(t), Y(z) + 5 * k, 2.1 * k, fr(z, 1), `text-anchor="${side}"`);
  }).join('');
  const roofs = neighbours.filter((b) => (b.to - b.from) * mm > 12 * k).map((b) => halo(X((b.from + b.to) / 2), Y(b.z1) - 1.1 * k, 2 * k, fr(b.z1, 1), 'text-anchor="middle"')).join('');
  const high = own.length ? Math.max(...own.map((b) => b.z1)) : 0;
  const mid = own.length ? (Math.min(...own.map((b) => b.from)) + Math.max(...own.map((b) => b.to))) / 2 : 0;
  // Beside the building when there is room; else on it: the next wall is often one metre away.
  const [left, right] = [Math.min(...own.map((b) => b.from)), Math.max(...own.map((b) => b.to))];
  const need = (12 * k) / mm;
  const free = (from: number, to: number) => from > range[0] && to < range[1] && neighbours.every((b) => b.to < from || b.from > to || b.z1 < floor + 1);
  const beside = free(right, right + need) ? 1 : free(left - need, left) ? -1 : 0;
  const dx = X(beside > 0 ? right : left) + beside * 3 * k;
  const dim = `${fr(high - floor)} m`;
  const tick = (y: number) => `M${n(dx - k)} ${n(y)}h${n(2 * k)}M${n(dx - 0.7 * k)} ${n(y + 0.7 * k)}l${n(1.4 * k)} ${n(-1.4 * k)}`;
  const size = own.length ? (beside
    ? `<path d="M${n(dx)} ${n(Y(floor))}V${n(Y(high))}${tick(Y(floor))}${tick(Y(high))}" stroke="${INK}" stroke-width="${pen(0.18)}"/>` + halo(dx + beside * 1.4 * k, (Y(floor) + Y(high)) / 2 + 0.8 * k, 2.3 * k, dim, `text-anchor="${beside > 0 ? 'start' : 'end'}" font-weight="600"`)
    : halo(X(mid), (Y(floor) + Y(high)) / 2 + 0.8 * k, 2.3 * k, dim, 'text-anchor="middle" font-weight="600"')) + halo(X(mid), Y(high) - 1.2 * k, 2 * k, `${fr(high)} NGF`, 'text-anchor="middle"') : '';
  // Streets: named under the ground, with the width between the two fronts the cut meets.
  const walls = [...neighbours, ...own];
  const seenNames = new Set<string>();
  let streets = '';
  let after = -Infinity;
  const met = (o.decor?.streets ?? []).flatMap((r) => (r.name ? r.line.slice(1).flatMap((q, i) => {
    const [p1, p2] = [local(r.line[i]), local(q)];
    if (p1[1] > 0 === p2[1] > 0) return [];
    const t = p1[0] + (p1[1] / (p1[1] - p2[1])) * (p2[0] - p1[0]);
    return t > range[0] && t < range[1] && walls.every((w) => t < w.from || t > w.to) ? [{ t, name: r.name! }] : [];
  }) : [])).sort((a, b) => a.t - b.t);
  for (const { t, name } of met) {
    const from = Math.max(-Infinity, ...walls.filter((w) => w.to <= t).map((w) => w.to));
    const to = Math.min(Infinity, ...walls.filter((w) => w.from >= t).map((w) => w.from));
    const open = Number.isFinite(from) && Number.isFinite(to);
    const [x, wide] = [X(open ? (from + to) / 2 : t), name.length * 1.15 * k + 2 * k];
    if (seenNames.has(name) || x - wide / 2 < after || x - wide / 2 < X(range[0]) || x + wide / 2 > X(range[1])) continue;
    seenNames.add(name);
    after = x + wide / 2;
    const y = deep - 6 * k;
    streets += text(x, deep - 1.6 * k, 2.1 * k, name, 'text-anchor="middle"');
    if (open) {
      const end = (at: number) => `M${n(X(at))} ${n(y - k)}v${n(2 * k)}M${n(X(at) - 0.7 * k)} ${n(y + 0.7 * k)}l${n(1.4 * k)} ${n(-1.4 * k)}`;
      streets += `<path d="M${n(X(from))} ${n(y)}H${n(X(to))}${end(from)}${end(to)}" stroke="${INK}" stroke-width="${pen(0.18)}"/>` + text(x, y - 0.9 * k, 2 * k, `${fr(to - from, 1)} m`, 'text-anchor="middle"');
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
  const head = Math.max(area.y + 5 * k, Y(highest) - 6 * k);
  const ends = halo(X(range[0]) + 2 * k, head, 3.4 * k, 'A', 'font-weight="600"') + halo(X(range[1]) - 2 * k, head, 3.4 * k, 'A’', 'text-anchor="end" font-weight="600"');
  return beyond + soil + gone + cuts + ours + model + limits + levels + roofs + size + streets + side + ends;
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
  return `<clipPath id="situation"><rect x="${n(area.x)}" y="${n(area.y)}" width="${n(w)}" height="${n(h)}"/></clipPath><g clip-path="url(#situation)"><rect x="${n(area.x)}" y="${n(area.y)}" width="${n(w)}" height="${n(h)}" fill="${PAPER}"/><path d="${near.map((s) => path(s.rings)).join('')}" fill="#d5d1c6" fill-rule="evenodd"/><path d="${path(projectSolids(o.project).flatMap((s) => s.rings))}" fill="${ACCENT}"/><path d="${path(o.parcel)}" fill="none" stroke="${ACCENT}" stroke-width="${n(0.25 * k)}"/>${cutSign(cut, put, area, k * 0.7)}</g><rect x="${n(area.x)}" y="${n(area.y)}" width="${n(w)}" height="${n(h)}" fill="none" stroke="${MUTED}" stroke-width="${n(0.18 * k)}"/>${text(area.x, area.y + h + 3.2 * k, 2.1 * k, 'Situation de la coupe, nord en haut, sans échelle', `fill="${MUTED}"`)}`;
}

const WINDS = ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'];
/** Compass name of a direction (x east, y north). */
export const windOf = ([x, y]: Pt): string => WINDS[Math.round((((Math.atan2(x, y) * 180) / Math.PI + 360) % 360) / 45) % 8];

const vowel = (w: string) => /^[eo]/.test(w);
const atThe = (w: string) => (vowel(w) ? `à l’${w}` : `au ${w}`);
const towards = (w: string) => (vowel(w) ? `vers l’${w}` : `vers le ${w}`);

export function siteSection(o: DrawingInput, cut: Cut, ex: number): string {
  const { k, map } = layout(o.format);
  const mm = 1000 / o.scale;
  const { u, look, length } = axes(cut);
  const spare = length * mm > map.w ? ['La ligne de coupe est plus longue que la feuille : ses bouts sont coupés.'] : [];
  const { neighbours, own, earth } = sliceSite(cut, onBoard(cut) ?? [0, 0], o.solids, o.project, o.ground);
  const rise = Math.max(...(o.models ?? []).map((m) => m.top()), ...neighbours.map((b) => b.z1), ...own.map((b) => b.z1), ...earth.map((p) => p[1])) - Math.min(...earth.map((p) => p[1]));
  const sky = map.h - rise * mm * ex;
  return page(o, 'Coupe sur le site', sectionBody(o, cut, map, mm, k, ex) + (onBoard(cut) && sky > 130 * k ? locator(o, cut, map, k) : ''), [
    ...(o.project.blocks.length ? [[box(OURS, ACCENT, 0.5), own.length ? 'Projet coupé, planchers' : 'Projet, au-delà de la coupe'] as [string, string]] : []),
    ...(o.models?.length ? [[`<path d="M0 1.9h7" stroke="${ACCENT}" stroke-width="0.5"/>`, 'Modèle importé, coupé'] as [string, string]] : []),
    [box('#4a4740', INK), 'Voisins coupés (intérieur inconnu)'],
    [box(PAPER, MUTED), `Voisins au-delà, jusqu’à ${DEPTH} m`],
    [`<path d="M0 1.9h7" stroke="${ACCENT}" stroke-width="0.25" stroke-dasharray="3 1 0.6 1"/>`, 'Limite de parcelle'],
    [box('#cfc9bb'), 'Terrain naturel'],
    ...(o.gone?.length ? [[`<rect width="7" height="3.8" fill="${GONE_FILL}" stroke="${GONE}" stroke-width="0.35" stroke-dasharray="1.6 1"/>`, 'Existant, supprimé dans ce dessin'] as [string, string]] : []),
  ], [
    ...(ex > 1 ? [`HAUTEURS MULTIPLIÉES PAR ${ex} : l’échelle verticale est 1:${o.scale / ex}. Les pentes paraissent plus fortes qu’elles ne sont.`] : []),
    `A ${atThe(windOf([-u[0], -u[1]]))}, A’ ${atThe(windOf(u))}, regard ${towards(windOf(look))}. Altitudes en mètres NGF. ±0,00 du projet = ${fr(o.project.baseZ)} NGF.`,
    ...(o.decor?.streets.length ? ['Largeur de rue : entre les façades coupées, le long du trait ; plus grande que la rue si le trait est de biais.'] : []),
    ...spare,
    ...(rise * mm * ex + 24 * k > map.h ? ['LE DESSIN DÉPASSE LA FEUILLE EN HAUTEUR : choisissez une échelle plus petite ou des hauteurs moins multipliées.'] : []),
    `Hauteurs voisines : IGN, à la gouttière, approximatives ; toits dessinés plats. ${o.ground ? `Terrain : IGN ${o.ground.source}, un point tous les ${fr((2 * o.ground.half) / (o.ground.n - 1), 1)} m, reconstitué sous les bâtiments.` : 'Terrain non récupéré : dessiné plat.'} Sous-sols non connus.`,
    NOT_CHECKED,
  ], false);
}
