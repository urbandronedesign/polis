/** Draws one context map as a self-contained SVG sheet whose units are real millimetres. Pure. */

import type { Pt } from '../volume/frame';
import {
  ACCENT, ageClass, AGES, DENSITIES, densityClass, doubtfulHeight, HAIRLINE, heightClass, HEIGHTS, INK, MUTED, PALE, PAPER,
  SOLID, solidClass, useClass, USES, widthClass, WIDTHS, yearOf, type Klass,
} from './classes';
import { CATALOG } from '../map-layers/catalog';
import type { ThemeMap, ThemeTools } from './theme';
import type { ContextData, MapBuilding } from './data';
import {
  areaIn, cellSize, clipRing, densityGrid, groundBox, hatch, joinLines, layout, lengthIn, scaleBar, SCALES, straightest, toSheet, type Box, type Format, type Poly, type Scale,
} from './geo';

export const MAPS = {
  plein: { title: 'Pleins et vides', legend: 'Nombre de bâtiments', needs: 'buildings' },
  usage: { title: 'Usages du bâti', legend: 'Nombre de bâtiments', needs: 'buildings' },
  hauteur: { title: 'Hauteurs du bâti', legend: 'Du sol à la gouttière · bâtiments', needs: 'buildings' },
  densite: { title: 'Densité bâtie', legend: 'Part du sol couverte', needs: 'buildings' },
  age: { title: 'Époques du bâti', legend: 'Construction · bâtiments', needs: 'buildings' },
  rues: { title: 'Rues et largeurs', legend: 'Largeur de chaussée · longueur', needs: 'streets' },
} as const;
export type MapKind = keyof typeof MAPS;
/** Entry of the catalogue behind a sheet. */
export const CARD: Record<MapKind, string> = { plein: 'bati-pleins', usage: 'bati-usages', hauteur: 'bati-hauteurs', densite: 'bati-densite', age: 'bati-epoques', rues: 'bati-rues' };
export const minScaleOf = (m: MapKind | ThemeMap): number => CATALOG[typeof m === 'string' ? CARD[m] : m.id === 'arbres-paris' ? 'arbres' : m.id]?.minScale ?? 0;
/** Scales a map may be printed at. Groundwater and clay are drawn for 1:25 000: no sheet goes that far, so the smallest one, which says so. */
export const scalesFor = (m: MapKind | ThemeMap): Scale[] => { const all = SCALES.filter((s) => s >= minScaleOf(m)); return all.length ? all : [SCALES[SCALES.length - 1]]; };

export interface Sheet {
  kind: MapKind | 'theme';
  /** The themed map drawn when `kind` is 'theme', with what it loaded and when. */
  theme?: { map: ThemeMap; data: unknown; at: Date };
  format: Format;
  scale: Scale;
  data: ContextData;
  /** Parcel outline in local metres; empty when only a point is known. */
  parcel: Poly[];
  label: string;
  /** What the student writes on the sheet. The name of the map always stays. */
  title?: string;
  by?: string;
  /** Marks each building with its index in `data`, for the on-screen reading. */
  indexed?: boolean;
}

export const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const n = (v: number): string => String(+v.toFixed(2));
const fr = (v: number, digits = 0): string => v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const WATER: Pick<Klass, 'hatch'> = { hatch: { color: ACCENT, kind: 'horizontal' } };
const FONT = "'Segoe UI', Inter, Arial, sans-serif";

/** Average glyph width, a little generous so that a wider fallback font still fits. */
const textWidth = (s: string, size: number): number => s.length * size * 0.54;

/** French signs, units and page numbers stay with their word. */
export const glue = (s: string): string => s.replace(/ ([:;?!»%])/g, '\u00a0$1').replace(/« /g, '«\u00a0').replace(/\b(p|art)\. (?=\S)/g, '$1.\u00a0').replace(/(\d) (m|m²|km|cm)(?![\p{L}\d])/gu, '$1\u00a0$2');
export function wrap(str: string, size: number, width: number): string[] {
  const lines: string[] = [];
  for (const word of str.split(' ')) {
    const last = lines[lines.length - 1];
    if (last !== undefined && textWidth(`${last} ${word}`, size) <= width) lines[lines.length - 1] = `${last} ${word}`;
    else lines.push(word);
  }
  return lines;
}

export const text = (x: number, y: number, size: number, s: string, more = ''): string =>
  `<text x="${n(x)}" y="${n(y)}" font-size="${n(size)}" ${/fill=/.test(more) ? '' : `fill="${INK}"`} ${more}>${esc(s)}</text>`;

/** Hatching as real strokes: SVG patterns turn into blurred pictures in a PDF. `areas` in sheet millimetres. */
function hatching(c: Pick<Klass, 'hatch'>, areas: Pt[][][], k: number, width = 0.4): string {
  if (!c.hatch) return '';
  const { color, kind } = c.hatch;
  const pitch = 1.3 * k;
  const turn = kind === 'horizontal' || kind === 'dots' ? 0 : -Math.PI / 4;
  let d = '';
  for (const rings of areas) {
    for (const [a, b] of [...hatch(rings, pitch, turn), ...(kind === 'cross' ? hatch(rings, pitch, -turn) : [])]) {
      if (kind !== 'dots') d += `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`;
      else for (let i = Math.ceil(a[0] / pitch); i * pitch <= b[0]; i++) d += `M${n(i * pitch)} ${n(a[1])}h0.001`;
    }
  }
  const pen = kind === 'dots' ? `stroke-width="${n(0.6 * k)}" stroke-linecap="round"` : `stroke-width="${n(width * k)}"`;
  return d && `<path d="${d}" stroke="${color}" ${pen} stroke-dasharray="none" fill="none" pointer-events="none"/>`;
}
const areaStyle = (c: Klass, k: number): string => (c.unknown
  ? `fill="${PALE}" stroke="${INK}" stroke-width="${n(0.2 * k)}" stroke-dasharray="${n(0.7 * k)} ${n(0.5 * k)}"`
  : `fill="${c.fill}" stroke="${PAPER}" stroke-width="0.1"`);

/** What the student must know to read the map honestly. */
function notesFor(s: Sheet, shown: MapBuilding[]): string[] {
  const notes: string[] = [];
  const { kind, data } = s;
  if (kind === 'plein') notes.push('Emprises au sol de la BD TOPO. Les bâtiments très récents peuvent manquer.');
  if (kind === 'usage') {
    notes.push('La BD TOPO donne deux usages au plus par bâtiment, sans dire lequel domine. « Indifférencié » y signifie que l’usage n’est pas connu.');
  }
  if (kind === 'hauteur') {
    const odd = shown.filter(doubtfulHeight).length;
    notes.push('Le toit au-dessus de la gouttière n’est pas compté.');
    if (odd) notes.push(`À vérifier sur place : pour ${fr(odd)} bâtiment${odd > 1 ? 's' : ''}, la hauteur s’accorde mal avec le nombre d’étages indiqué.`);
  }
  if (kind === 'densite') notes.push(`Carrés de ${cellSize(s.scale)} m, rues, cours et eau comprises. Ce n’est pas l’emprise au sol au sens du PLU, qui se calcule sur la parcelle.`);
  if (kind === 'age') {
    const round = shown.filter((b) => yearOf(b) === 1900).length;
    notes.push('Dates issues des fichiers fonciers.');
    if (round) notes.push(`${fr(round)} bâtiment${round > 1 ? 's portent' : ' porte'} l’année 1900, qui peut être une date arrondie.`);
  }
  if (kind === 'rues') {
    notes.push('Chaussée de trottoir à trottoir, dessinée à l’échelle. Valeur indicative, parfois déduite du nombre de voies : mesurez sur place. Tunnels non dessinés.');
    if (!data.buildings.ok) notes.push('Bâtiments : non récupérés.');
  } else if (data.buildings.ok && !shown.length) notes.push('La BD TOPO n’indique aucun bâtiment ici.');
  if (!data.water.ok) notes.push('Plans d’eau et rivières : non récupérés.');
  return notes;
}

/** Null when the data this map is about was not fetched: there is nothing honest to draw. */
export function renderSheet(s: Sheet): string | null {
  const { kind, format, scale, data } = s;
  const about = s.kind === 'theme' ? s.theme?.map : MAPS[s.kind];
  if (!about) return null;
  const main = s.kind === 'theme' ? null : data[MAPS[s.kind].needs];
  if (main && !main.ok) return null;
  const { w, h, k, map, col } = layout(format);
  const view = groundBox(format, scale);
  const put = toSheet(format, scale);
  const mm = 1000 / scale;
  const ringPath = (r: Pt[]) => `M${r.map((p) => put(p).map(n).join(' ')).join('L')}Z`;
  const polyPath = (ps: Poly[]) => ps.map((p) => [p.ring, ...p.holes].map(ringPath).join('')).join('');
  /** Only what the window shows, in sheet millimetres. */
  const cut = (ps: Poly[]): Pt[][][] => ps.map((p) => [p.ring, ...p.holes].map((r) => clipRing(r, view).map(put)));
  const swatchArea = (x: number, y: number, w: number, h: number): Pt[][][] => [[[[x, y], [x + w, y], [x + w, y + h], [x, y + h]]]];
  const body: string[] = [];

  const all = data.buildings.ok ? data.buildings.items : [];
  const areas = all.map((b) => b.polys.reduce((a, p) => a + areaIn(p, view), 0));
  const shown = all.filter((_, i) => areas[i] > 0);
  const wet = data.water.ok ? data.water.items.filter((p) => areaIn(p, view) > 0) : [];
  if (wet.length) {
    body.push(`<g id="eau">${hatching(WATER, cut(wet), k, 0.12)}<path d="${polyPath(wet)}" fill="none" stroke="${ACCENT}" stroke-width="${n(0.15 * k)}"/></g>`);
  }

  let rows: { c: Klass; value: string }[] = [];
  let total = '';

  const drawBuildings = (classes: Klass[], of: (b: MapBuilding) => string) => {
    for (const c of classes) {
      const own = all.flatMap((b, i) => (areas[i] > 0 && of(b) === c.id ? [[b, i] as const] : []));
      // Pleins et vides: same-colour hairline, so that joined buildings show no false gap.
      const style = kind === 'plein' ? `fill="${c.fill}" stroke="${c.fill}" stroke-width="0.04"` : areaStyle(c, k);
      if (own.length) {
        body.push(`<g id="${c.id}" ${style} fill-rule="evenodd">${own.map(([b, i]) => `<path d="${polyPath(b.polys)}"${s.indexed ? ` data-i="${i}"` : ''}/>`).join('')}${hatching(c, own.flatMap(([b]) => cut(b.polys)), k)}</g>`);
      }
      rows.push({ c, value: fr(own.length) });
    }
  };

  if (kind === 'plein') drawBuildings(SOLID, solidClass);
  if (kind === 'usage') drawBuildings(USES, useClass);
  if (kind === 'hauteur') drawBuildings(HEIGHTS, heightClass);
  if (kind === 'age') drawBuildings(AGES, ageClass);

  if (kind === 'densite') {
    const cells = densityGrid(all.flatMap((b) => b.polys), view, cellSize(scale));
    for (const c of DENSITIES) {
      const own = cells.filter((x) => densityClass(x.share) === c.id);
      // Squares go under the water, so that the river stays visible.
      if (own.length && c.id !== 'vide') body.unshift(`<g id="${c.id}" ${areaStyle(c, k)}>${own.map(({ box: b }) => `<path d="${ringPath([[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1]])}"/>`).join('')}</g>`);
      rows.push({ c, value: '' });
    }
    if (shown.length) body.push(`<g id="contours" fill="none" stroke="${INK}" stroke-width="${n(0.08 * k)}" stroke-opacity="0.7"><path d="${polyPath(shown.flatMap((b) => b.polys))}"/></g>`);
    const share = Math.min(1, areas.reduce((a, b) => a + b, 0) / ((view.x1 - view.x0) * (view.y1 - view.y0)));
    total = `Sur toute la carte : ${fr(share * 100)} % du sol couvert`;
  }

  if (kind === 'rues' && data.streets.ok) {
    if (shown.length) body.push(`<g id="batiments" fill="${PALE}" stroke="${HAIRLINE}" stroke-width="0.08"><path d="${polyPath(shown.flatMap((b) => b.polys))}" fill-rule="evenodd"/></g>`);
    const streets = data.streets.items.filter((r) => lengthIn(r.line, view) > 0);
    const linePath = (l: Pt[]) => `M${l.map((p) => put(p).map(n).join(' ')).join('L')}`;
    const drawn: string[] = [];
    let unknown = 0;
    for (const c of WIDTHS) {
      const own = streets.filter((r) => widthClass(r.width, r.nature) === c.id);
      if (own.length) {
        if (c.unknown) unknown++;
        const dash = c.unknown ? ` stroke-width="${n((c.id === 'chemin' ? 0.25 : 0.7) * k)}" stroke-dasharray="${n(1.4 * k)} ${n(0.8 * k)}"` : ' stroke-linecap="round"';
        drawn.push(`<g id="${c.id}" stroke="${c.fill}" fill="none" stroke-linejoin="round"${dash}>${own.map((r) => `<path d="${linePath(r.line)}"${c.unknown ? '' : ` stroke-width="${n(r.width! * mm)}"`}/>`).join('')}</g>`);
      }
      const long = own.reduce((a, r) => a + lengthIn(r.line, view), 0);
      rows.push({ c, value: long < 1000 ? `${fr(long)} m` : `${fr(long / 1000, 1)} km` });
    }
    // Unknown widths first, then narrow to wide: a side street must not cut across an avenue.
    body.push(...drawn.splice(drawn.length - unknown), ...drawn);
    body.push(streetNames(s, streets.flatMap((r) => (r.name ? [{ name: r.name, line: r.line }] : [])), put, view));
  }

  const drawing = s.theme && kind === 'theme' ? s.theme.map.draw(s.theme.data, themeTools(s)) : null;
  if (drawing) {
    if (shown.length) body.push(`<g id="batiments" fill="${PALE}" stroke="${HAIRLINE}" stroke-width="0.08"><path d="${polyPath(shown.flatMap((b) => b.polys))}" fill-rule="evenodd"/></g>`);
    body.push(`<g id="theme">${drawing.body}</g>`);
    total = drawing.total ?? '';
  }

  if (s.parcel.length) {
    const d = polyPath(s.parcel);
    // Among the lines of a PLU sheet, a heavier outline.
    const heavy = s.kind === 'theme' && s.theme?.map.advice ? 1.7 : 1;
    body.push(`<g id="parcelle" fill="none" stroke-linejoin="round"><path d="${d}" stroke="${PAPER}" stroke-width="${n((heavy > 1 ? 2.6 : 1.3) * k)}"/><path d="${d}" stroke="${ACCENT}" stroke-width="${n(0.6 * heavy * k)}"/></g>`);
  } else {
    const [x, y] = put([0, 0]);
    body.push(`<g id="lieu"><circle cx="${n(x)}" cy="${n(y)}" r="${n(1.6 * k)}" fill="${PAPER}" stroke="${ACCENT}" stroke-width="${n(0.6 * k)}"/></g>`);
  }

  const named = !!drawing && !!s.theme!.map.streetNames;
  if (named && data.streets.ok) body.push(streetNames(s, data.streets.items.filter((r) => lengthIn(r.line, view) > 0).flatMap((r) => (r.name ? [{ name: r.name, line: r.line }] : [])), put, view, NAME, drawing!.taken));
  if (drawing?.over) body.push(`<g id="dessus">${drawing.over}</g>`);

  const least = minScaleOf(s.theme && kind === 'theme' ? s.theme.map : (kind as MapKind));
  const enlarged = least > scale;
  const precision = enlarged ? `Donnée agrandie : elle se lit au 1:${fr(least)} (avis de cartographe).` : least > SCALES[0] ? `Donnée à lire au 1:${fr(least)} ou de plus loin (avis de cartographe).` : '';

  // Text column, from the top. Long legends are written smaller, down to 80 %, then lose their last notes, never a class.
  const column = (q: number, spared: number): { out: string[]; y: number } => {
  const k = layout(format).k * q;
  const out: string[] = [];
  let y = col.y;
  const para = (str: string, size: number, more = '', x = col.x, width = col.w) => {
    for (const l of wrap(glue(str), size, width)) { y += size * 1.32; out.push(text(x, y, size, l, more)); }
  };
  const small = 2.45 * k;
  if (s.title) { para(s.title, 6 * k, 'font-weight="600"'); y += 1 * k; }
  para(about.title, (s.title ? 4 : 6) * k, 'font-weight="600"');
  y += 1 * k;
  para(s.label, 2.9 * k, `fill="${MUTED}"`);
  if (s.by) para(s.by, 2.9 * k);
  if (enlarged) { y += 1 * k; para(precision, 2.6 * k, 'font-weight="600"'); }
  y += 5 * k;
  y -= small * 1.32;
  para(drawing?.legend ?? about.legend, small, `fill="${MUTED}"`);
  y += 2 * k;
  const sw = 7 * k;
  const row = (swatch: (top: number) => string, label: string, value: string) => {
    const top = y + 0.8 * k;
    out.push(swatch(top));
    y = top - 0.35 * k;
    para(label, small, '', col.x + sw + 2 * k, col.w - sw - (value ? 14 : 3) * k);
    if (value) out.push(text(col.x + col.w, top - 0.35 * k + small * 1.32, small, value, 'text-anchor="end"'));
    y = Math.max(y + 0.9 * k, top + 4.6 * k);
  };
  for (const { c, value } of rows) {
    row((top) => (kind === 'rues'
      ? `<path d="M${n(col.x)} ${n(top + 1.9 * k)}h${n(sw)}" stroke="${c.fill}" ${c.unknown ? `stroke-width="${n((c.id === 'chemin' ? 0.25 : 0.7) * k)}" stroke-dasharray="${n(1.4 * k)} ${n(0.8 * k)}"` : `stroke-width="${n(2.4 * k)}"`}/>`
      : `<rect x="${n(col.x)}" y="${n(top)}" width="${n(sw)}" height="${n(3.8 * k)}" ${c.id === 'vide' ? `fill="${PAPER}" stroke="${HAIRLINE}" stroke-width="${n(0.2 * k)}"` : areaStyle(c, k)}/>${hatching(c, swatchArea(col.x, top, sw, 3.8 * k), k)}`), c.label, value);
  }
  for (const { c, value, mark, swatch } of drawing?.rows ?? []) {
    row((top) => swatch?.(col.x, top, sw, 3.8 * k) ?? (mark === 'line' ? `<path d="M${n(col.x)} ${n(top + 1.9 * k)}h${n(sw)}" stroke="${c.fill}" stroke-width="${n(1.2 * k)}"${c.unknown ? ` stroke-dasharray="${n(1.4 * k)} ${n(0.8 * k)}"` : ''}/>`
      : mark === 'dot' ? `<circle cx="${n(col.x + sw / 2)}" cy="${n(top + 1.9 * k)}" r="${n(1.5 * k)}" ${areaStyle(c, k)}/>`
        : `<rect x="${n(col.x)}" y="${n(top)}" width="${n(sw)}" height="${n(3.8 * k)}" ${areaStyle(c, k)}/>${hatching(c, swatchArea(col.x, top, sw, 3.8 * k), k)}`), c.label, value);
  }
  if (wet.length) row((top) => `${hatching(WATER, swatchArea(col.x, top, sw, 3.8 * k), k, 0.12)}<rect x="${n(col.x)}" y="${n(top)}" width="${n(sw)}" height="${n(3.8 * k)}" fill="none" stroke="${ACCENT}" stroke-width="${n(0.15 * k)}"/>`, 'Eau', '');
  row((top) => (s.parcel.length
    ? `<rect x="${n(col.x + 0.3 * k)}" y="${n(top + 0.3 * k)}" width="${n(sw - 0.6 * k)}" height="${n(3.2 * k)}" fill="none" stroke="${ACCENT}" stroke-width="${n(0.6 * k)}"/>`
    : `<circle cx="${n(col.x + sw / 2)}" cy="${n(top + 1.9 * k)}" r="${n(1.6 * k)}" fill="none" stroke="${ACCENT}" stroke-width="${n(0.6 * k)}"/>`), s.parcel.length ? 'Parcelle étudiée' : 'Lieu étudié', '');
  if (total) { y += 1 * k; para(total, small, 'font-weight="600"'); }
  for (const f of drawing?.facts ?? []) { y += 0.7 * k; para(f, 2.3 * k); }
  y += 2 * k;
  const notes = drawing ? [...(data.buildings.ok ? [] : ['Fond des bâtiments : non récupéré.']), ...(named && !data.streets.ok ? ['Noms des rues : non récupérés.'] : []), ...drawing.notes] : notesFor(s, shown);
  for (const note of spared ? [...notes.slice(0, Math.max(0, notes.length - spared)), 'D’autres notes sont dans Polis.'] : notes) { para(note, 2.2 * k, `fill="${MUTED}"`); y += 0.9 * k; }
  return { out, y };
  };

  // And from the bottom: sources, then the warning, the scale and the north above them.
  const out: string[] = [];
  const small = 2.45 * k;
  const used = [main, data.buildings, data.water].flatMap((l) => (l?.ok ? [l.at.getTime()] : []));
  if (drawing) used.push(s.theme!.at.getTime());
  const day = new Date(Math.min(...used)).toLocaleDateString('fr-FR');
  const src = wrap(glue(drawing ? `Sources : ${drawing.source ?? s.theme!.map.source} Fond : IGN, BD TOPO${s.parcel.length ? ' et cadastre' : ''}, Licence Ouverte 2.0. Consultées le ${day}. Dessin : Polis.` : `Source : IGN, BD TOPO (Géoplateforme)${s.parcel.length ? ' et cadastre (API Carto)' : ''}, consultés le ${day}. Licence Ouverte 2.0 (Etalab). Dessin : Polis.`), 2.1 * k, col.w);
  const bottom = col.y + col.h;
  let srcTop = bottom - src.length * 2.1 * 1.32 * k;
  src.forEach((l, i) => out.push(text(col.x, srcTop + (i + 0.95) * 2.1 * 1.32 * k, 2.1 * k, l, `fill="${MUTED}"`)));
  for (const [str, size, more] of [[s.theme && kind === 'theme' ? s.theme.map.advice ?? '' : '', 2.3 * k, 'font-weight="600"'], [enlarged ? '' : precision, 2.1 * k, `fill="${MUTED}"`]] as const) {
    if (!str) continue;
    const lines = wrap(glue(str), size * (more.startsWith('font') ? 1.06 : 1), col.w);
    srcTop -= lines.length * size * 1.32 + 1.4 * k;
    lines.forEach((l, i) => out.push(text(col.x, srcTop + (i + 0.95) * size * 1.32, size, l, more)));
  }
  const bar = scaleBar(scale, 44 * k);
  const by = srcTop - 13 * k;
  const q = bar.mm / 4;
  out.push(`<g id="echelle"><rect x="${n(col.x)}" y="${n(by)}" width="${n(bar.mm)}" height="${n(1.4 * k)}" fill="${PAPER}" stroke="${INK}" stroke-width="0.2"/>${[0, 2].map((i) => `<rect x="${n(col.x + i * q)}" y="${n(by)}" width="${n(q)}" height="${n(1.4 * k)}" fill="${INK}"/>`).join('')}${
    text(col.x, by - 1.2 * k, small, '0')}${text(col.x + bar.mm / 2, by - 1.2 * k, small, fr(bar.metres / 2), 'text-anchor="middle"')}${text(col.x + bar.mm, by - 1.2 * k, small, `${fr(bar.metres)} m`, 'text-anchor="middle"')}</g>`);
  out.push(text(col.x, by + 5.2 * k, small, `Échelle 1:${scale} · 1 cm = ${fr(scale / 100)} m`, 'font-weight="600"'));
  out.push(text(col.x, by + 8.7 * k, 2.1 * k, `Juste si la feuille ${format} est imprimée à 100 %.`, `fill="${MUTED}"`));
  const nx = col.x + col.w - 4 * k;
  out.push(`<g id="nord"><path d="M${n(nx)} ${n(by - 7.5 * k)}l${n(2.4 * k)} ${n(8.5 * k)}l${n(-2.4 * k)} ${n(-1.8 * k)}l${n(-2.4 * k)} ${n(1.8 * k)}Z" fill="${INK}"/>${text(nx, by - 8.6 * k, 3 * k, 'N', 'text-anchor="middle" font-weight="600"')}</g>`);

  const room = by - 13 * k;
  let top = column(1, 0);
  for (let q = 0.95; top.y > room && q > 0.79; q -= 0.05) top = column(q, 0);
  for (let i = 1; top.y > room && i < 30; i++) top = column(0.8, i);
  out.unshift(...top.out);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}mm" height="${h}mm" viewBox="0 0 ${w} ${h}" font-family="${FONT}" role="img" aria-label="${esc(`${about.title}, ${s.label}, échelle 1:${scale}`)}">`
    + `<title>${esc(`${about.title} · ${s.label} · 1:${scale}`)}</title><defs><clipPath id="fenetre"><rect x="${map.x}" y="${map.y}" width="${n(map.w)}" height="${n(map.h)}"/></clipPath></defs><rect id="papier" width="${w}" height="${h}" fill="${PAPER}"/>`
    + `<g id="carte" clip-path="url(#fenetre)">${body.join('')}</g>`
    + `<rect id="cadre" x="${map.x}" y="${map.y}" width="${n(map.w)}" height="${n(map.h)}" fill="none" stroke="${INK}" stroke-width="${n(0.2 * k)}"/>`
    + `<g id="textes">${out.join('')}</g></svg>`;
}

/** Drawing helpers for a themed map, in the sheet's own millimetres. */
function themeTools(s: Sheet): ThemeTools {
  const { k } = layout(s.format);
  const view = groundBox(s.format, s.scale);
  const put = toSheet(s.format, s.scale);
  const line = (r: Pt[]) => `M${r.map((p) => put(p).map(n).join(' ')).join('L')}`;
  const path = (ps: Poly[]) => ps.map((p) => [p.ring, ...p.holes].map((r) => `${line(r)}Z`).join('')).join('');
  return {
    view, scale: s.scale, k, mm: 1000 / s.scale, put, line, path,
    areas: (c, ps) => (ps.length ? `<g id="${esc(c.id)}"><path d="${path(ps)}" fill-rule="evenodd" ${areaStyle(c, k)}/>${hatching(c, ps.map((p) => [p.ring, ...p.holes].map((r) => clipRing(r, view).map(put))), k)}</g>` : ''),
    // The halo is its own text: drawing programs ignore paint-order.
    label: ([x, y], size, str, more = '') => text(x, y, size, str, `${more} fill="${PAPER}" stroke="${PAPER}" stroke-width="${n(0.8 * k)}" stroke-linejoin="round"`) + text(x, y, size, str, more),
  };
}

/** Height of the names on a themed sheet, times `k`: 10 points at A3, 18 at A1. */
export const NAME = 3.18;
/** One name per street, on its longest straight stretch, skipped where it would not fit or would cover another. */
export function streetNames(s: { format: Format; scale: number }, streets: { name: string; line: Pt[] }[], put: (p: Pt) => Pt, view: Box, mmHigh = 2.2, avoid: Box[] = []): string {
  const { k } = layout(s.format);
  const mm = 1000 / s.scale;
  const size = mmHigh * k;
  const pad = 2 / mm;
  const inner = { x0: view.x0 + pad, y0: view.y0 + pad, x1: view.x1 - pad, y1: view.y1 - pad };
  const byName = new Map<string, Pt[][]>();
  for (const r of streets) byName.set(r.name, [...(byName.get(r.name) ?? []), r.line]);
  const spots = [...byName].flatMap(([name, lines]) => {
    // On a themed sheet other words are in the way: every straight stretch is a chance.
    const all = joinLines(lines).flatMap((l) => (avoid.length ? l.slice(1).flatMap((p, i) => straightest([l[i], p], inner) ?? []) : []).concat(straightest(l, inner) ?? []));
    const fit: { a: Pt; b: Pt; len: number }[] = [];
    for (let i = 0; i < all.length; i += 2) {
      const [a, b] = [put(all[i]), put(all[i + 1])];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len >= textWidth(name, size)) fit.push({ a, b, len });
    }
    // The streets of the parcel, in the middle of the sheet, are named first.
    const near = avoid.length && lines.some((l) => l.some((p, i) => { const [x, y] = l[i - 1] ?? p; return [0, 0.25, 0.5, 0.75, 1].some((t) => Math.hypot(x + (p[0] - x) * t, y + (p[1] - y) * t) < 30); }));
    return fit.length ? [{ name, near, fit: fit.sort((a, b) => b.len - a.len) }] : [];
  }).sort((a, b) => Number(b.near) - Number(a.near) || b.fit[0].len - a.fit[0].len);
  const taken: Pt[] = [];
  const out: string[] = [];
  for (const { name, fit } of spots) search: for (const { a, b, len } of avoid.length ? fit : fit.slice(0, 1)) {
    const [ux, uy] = a[0] <= b[0] ? [(b[0] - a[0]) / len, (b[1] - a[1]) / len] : [(a[0] - b[0]) / len, (a[1] - b[1]) / len];
    const half = textWidth(name, size) / 2;
    const room = len / 2 - half;
    // Middle first, then towards either end.
    for (const t of avoid.length ? [0, 0.25, -0.25, 0.5, -0.5, 0.75, -0.75, 1, -1] : [0, 0.5, -0.5, 1, -1]) {
      const [cx, cy] = [(a[0] + b[0]) / 2 + ux * room * t, (a[1] + b[1]) / 2 + uy * room * t];
      const dots: Pt[] = [];
      for (let d = -half; d <= half; d += size / 2) dots.push([cx + ux * d, cy + uy * d]);
      if (dots.some(([x, y]) => avoid.some((b) => x > b.x0 - size / 2 && x < b.x1 + size / 2 && y > b.y0 - size / 2 && y < b.y1 + size / 2))) continue;
      if (dots.some((p) => taken.some((o) => Math.hypot(p[0] - o[0], p[1] - o[1]) < size * 1.15))) continue;
      taken.push(...dots);
      const at = `transform="translate(${n(cx)} ${n(cy)}) rotate(${n((Math.atan2(uy, ux) * 180) / Math.PI)})" text-anchor="middle"`;
      // The halo is its own text: drawing programs ignore paint-order.
      out.push(text(0, size * 0.35, size, name, `${at} fill="${PAPER}" stroke="${PAPER}" stroke-width="${n((avoid.length ? 1.3 : 0.8) * k)}" stroke-linejoin="round"`), text(0, size * 0.35, size, name, at));
      break search;
    }
  }
  return `<g id="noms">${out.join('')}</g>`;
}
