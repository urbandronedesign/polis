/**
 * The marks of the printed sheet: four squares in the corners, which give its shape in a photo, the same strip of code at
 * the top and at the bottom, and a rail of dashes on each side, which holds the far end when a corner is cut off. Everything is measured from the squares: printing "fitted to the page" does no harm. Pure.
 */

import { BYTES, encode, PAGE, type SheetFormat, type SheetSpec } from './code';

export type { SheetFormat, SheetSpec } from './code';
export { PAGE } from './code';

export interface Rect { x: number; y: number; w: number; h: number }
const EDGE = 8;
export const MARK = 12;
const QUIET = 4;
/** Inside of each mark, 4 × 4, 1 = black: top left, top right, bottom right, bottom left. At least 7 squares differ between any two, in any turn. */
export const SIGNS = [0x5866, 0x7938, 0xecf2, 0xcd0c].map((v) => Array.from({ length: 16 }, (_, i) => (v >> (15 - i)) & 1));

/** The code strip: 44 columns of one byte each. */
export const STRIP = { cols: BYTES, rows: 8, cell: 1.5 };

export function markRects(f: SheetFormat): Rect[] {
  const [w, h] = PAGE[f];
  const [r, b] = [w - EDGE - MARK, h - EDGE - MARK];
  return [[EDGE, EDGE], [r, EDGE], [r, b], [EDGE, b]].map(([x, y]) => ({ x, y, w: MARK, h: MARK }));
}
export function stripRects(f: SheetFormat): Rect[] {
  const [w, h] = PAGE[f];
  const size = { w: STRIP.cols * STRIP.cell, h: STRIP.rows * STRIP.cell };
  return [EDGE, h - EDGE - size.h].map((y) => ({ x: (w - size.w) / 2, y, ...size }));
}
/** Dashes down both sides, between the corner marks: one every 8 mm. */
export const DASH = { w: 3, h: 4, every: 8, x: 6 };
export function railRects(f: SheetFormat): Rect[] {
  const [w, h] = PAGE[f];
  const from = EDGE + MARK + QUIET + 2;
  const n = Math.floor((h - 2 * from + DASH.every - DASH.h) / DASH.every);
  const y0 = (h - (n * DASH.every - (DASH.every - DASH.h))) / 2;
  return [DASH.x, w - DASH.x - DASH.w].flatMap((x) => Array.from({ length: n }, (_, i) => ({ x, y: y0 + i * DASH.every, w: DASH.w, h: DASH.h })));
}

/** To be left white and empty by the rest of the sheet. */
export const RESERVED = (f: SheetFormat): Rect[] =>
  [...[...markRects(f), ...stripRects(f)].map((r) => ({ x: r.x - QUIET, y: r.y - QUIET, w: r.w + 2 * QUIET, h: r.h + 2 * QUIET })),
    ...[0, PAGE[f][0] - 12].map((x) => ({ x, y: EDGE + MARK, w: 12, h: PAGE[f][1] - 2 * (EDGE + MARK) }))];

/** Bytes are spread by a fixed pattern of light and dark, so that a run of zeros is not a white hole. */
export const mask = (c: number, r: number): number => (c * 3 + r * 5 + ((c * r) >> 1)) & 1;

const n = (v: number) => String(+v.toFixed(3));
/** An SVG group, in millimetres of the page. Put it last. */
export function sheetMarks(spec: SheetSpec): string {
  const bytes = encode(spec);
  const cell = MARK / 6;
  let black = '';
  const box = (x: number, y: number, w: number, h: number) => { black += `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`; };
  markRects(spec.format).forEach((m, i) => {
    box(m.x, m.y, MARK, cell); box(m.x, m.y + MARK - cell, MARK, cell);
    box(m.x, m.y + cell, cell, MARK - 2 * cell); box(m.x + MARK - cell, m.y + cell, cell, MARK - 2 * cell);
    SIGNS[i].forEach((on, k) => { if (on) box(m.x + cell * (1 + (k % 4)), m.y + cell * (1 + (k >> 2)), cell, cell); });
  });
  for (const d of railRects(spec.format)) box(d.x, d.y, d.w, d.h);
  for (const s of stripRects(spec.format)) {
    bytes.forEach((v, c) => { for (let r = 0; r < 8; r++) if (((v >> (7 - r)) & 1) ^ mask(c, r)) box(s.x + c * STRIP.cell, s.y + r * STRIP.cell, STRIP.cell, STRIP.cell); });
  }
  const white = RESERVED(spec.format).map((r) => `<rect x="${n(r.x)}" y="${n(r.y)}" width="${n(r.w)}" height="${n(r.h)}"/>`).join('');
  // Crisp edges: a hairline between two neighbouring squares would be read as grey.
  return `<g id="polis-marks"><g fill="#fff">${white}</g><path d="${black}" fill="#000" shape-rendering="crispEdges"/></g>`;
}
