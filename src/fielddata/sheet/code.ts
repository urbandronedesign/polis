/**
 * What the code of a printed sheet says: the parcel, the place, the scale, the sheet number. Reed-Solomon repairs what a
 * finger, a fold or a shadow hides; a check number then refuses anything still wrong: no place is ever guessed. Pure.
 */

export type SheetFormat = 'A4P' | 'A4L' | 'A3P' | 'A3L';
export const FORMATS: SheetFormat[] = ['A4P', 'A4L', 'A3P', 'A3L'];
/** Page in millimetres. */
export const PAGE: Record<SheetFormat, [number, number]> = { A4P: [210, 297], A4L: [297, 210], A3P: [297, 420], A3L: [420, 297] };

export interface SheetSpec {
  format: SheetFormat;
  /** Letters and figures, 14 at most: a cadastral number. */
  parcelId: string;
  /** 1 to 255. */
  sheet: number;
  /** Theme of the sheet, 0 to 15; 15 or absent: none. */
  topic?: number;
  /** 500 for 1:500. */
  scale: number;
  /** Longitude and latitude of the centre of the PAGE. */
  centre: [number, number];
  /** Map window, in millimetres from the top left corner of the page. Kept to 2 mm. */
  map: { x: number; y: number; w: number; h: number };
}

const DATA = 28;
const REPAIR = 16;
export const BYTES = DATA + REPAIR;

// --- GF(256), polynomial 0x11d ---
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = EXP[i + 255] = x; LOG[x] = i; x = x & 128 ? (x << 1) ^ 0x11d : x << 1; }
const mul = (a: number, b: number) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);
const div = (a: number, b: number) => (a ? EXP[LOG[a] + 255 - LOG[b]] : 0);
/** Highest power first. */
const at = (p: ArrayLike<number>, x: number) => { let y = 0; for (let i = 0; i < p.length; i++) y = mul(y, x) ^ p[i]; return y; };

const GEN = (() => {
  let g = [1];
  for (let i = 0; i < REPAIR; i++) { const n = [...g, 0]; g.forEach((c, k) => { n[k + 1] ^= mul(c, EXP[i]); }); g = n; }
  return g;
})();

export function protect(data: Uint8Array): Uint8Array {
  const out = new Uint8Array(data.length + REPAIR);
  out.set(data);
  for (let i = 0; i < data.length; i++) { const f = out[i]; if (f) GEN.forEach((g, k) => { out[i + k] ^= mul(g, f); }); }
  out.set(data);
  return out;
}

/** Repairs up to 8 wrong bytes. Null when there are more. */
export function repair(got: Uint8Array): Uint8Array | null {
  const n = got.length;
  const syn = Array.from({ length: REPAIR }, (_, i) => at(got, EXP[i]));
  if (syn.every((s) => !s)) return got.slice(0, n - REPAIR);
  // Berlekamp-Massey; lowest power first.
  let [loc, old, len, m, b] = [[1], [1], 0, 1, 1];
  for (let i = 0; i < REPAIR; i++) {
    let d = syn[i];
    for (let k = 1; k <= len; k++) d ^= mul(loc[k] ?? 0, syn[i - k]);
    if (!d) { m++; continue; }
    const next = [...loc];
    old.forEach((c, k) => { next[k + m] = (next[k + m] ?? 0) ^ mul(div(d, b), c); });
    for (let k = 0; k < next.length; k++) next[k] ??= 0;
    if (2 * len <= i) { [old, len, b, m] = [loc, i + 1 - len, d, 1]; } else m++;
    loc = next;
  }
  if (len > REPAIR / 2) return null;
  const high = [...loc].reverse();
  const wrong: number[] = [];
  for (let i = 0; i < n; i++) if (!at(high, EXP[(255 - i) % 255])) wrong.push(i);
  if (wrong.length !== len) return null;
  // Forney.
  const ev = Array.from({ length: REPAIR }, (_, i) => { let v = 0; for (let k = 0; k <= i; k++) v ^= mul(syn[k], loc[i - k] ?? 0); return v; });
  const out = got.slice();
  for (const i of wrong) {
    const inv = EXP[(255 - i) % 255];
    const slope = loc.reduce((s, c, k) => (k % 2 ? s ^ mul(c, k === 1 ? 1 : EXP[(LOG[inv] * (k - 1)) % 255]) : s), 0);
    if (!slope) return null;
    out[n - 1 - i] ^= mul(EXP[i], div(at([...ev].reverse(), inv), slope));
  }
  return Array.from({ length: REPAIR }, (_, i) => at(out, EXP[i])).every((s) => !s) ? out.slice(0, n - REPAIR) : null;
}

function crc16(b: Uint8Array): number {
  let c = 0xffff;
  for (const v of b) { c ^= v << 8; for (let i = 0; i < 8; i++) c = c & 0x8000 ? ((c << 1) ^ 0x1021) & 0xffff : (c << 1) & 0xffff; }
  return c;
}

const LETTERS = ' 0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const VERSION = 1;

export function encode(s: SheetSpec): Uint8Array {
  const id = s.parcelId.toUpperCase().replace(/[^0-9A-Z]/g, '');
  if (!id || id.length > 14) throw new Error('Numéro de parcelle trop long pour le code de la feuille.');
  const { x, y, w, h } = s.map;
  const [pw, ph] = PAGE[s.format];
  if (!Number.isInteger(s.sheet) || s.sheet < 1 || s.sheet > 255 || !Number.isInteger(s.scale) || s.scale < 50 || s.scale > 65535 || x < 0 || y < 0 || x + w > pw || y + h > ph) throw new Error('Feuille hors des limites du code.');
  const b = new Uint8Array(DATA);
  const v = new DataView(b.buffer);
  b[0] = (VERSION << 4) | FORMATS.indexOf(s.format);
  b[1] = s.sheet;
  v.setUint16(2, s.scale);
  v.setInt32(4, Math.round(s.centre[0] * 1e7));
  v.setInt32(8, Math.round(s.centre[1] * 1e7));
  // 14 letters of 37 take 73 bits; the theme goes in the last four of the 80.
  let n = 0n;
  for (const c of id.padEnd(14)) n = n * 37n + BigInt(LETTERS.indexOf(c));
  n = n * 16n + BigInt(s.topic ?? 15);
  for (let i = 9; i >= 0; i--) { b[12 + i] = Number(n & 255n); n >>= 8n; }
  [x, y, w, h].forEach((m, i) => { b[22 + i] = Math.round(m / 2); });
  v.setUint16(26, crc16(b.subarray(0, 26)));
  return protect(b);
}

export function decode(bytes: Uint8Array): SheetSpec | null {
  const b = repair(bytes);
  if (!b) return null;
  const v = new DataView(b.buffer, b.byteOffset);
  if (v.getUint16(26) !== crc16(b.subarray(0, 26)) || b[0] >> 4 !== VERSION || (b[0] & 15) >= FORMATS.length) return null;
  let n = 0n;
  for (let i = 0; i < 10; i++) n = (n << 8n) | BigInt(b[12 + i]);
  const topic = Number(n & 15n);
  n >>= 4n;
  let id = '';
  for (let i = 0; i < 14; i++) { id = (LETTERS[Number(n % 37n)] ?? ' ') + id; n /= 37n; }
  const centre: [number, number] = [v.getInt32(4) / 1e7, v.getInt32(8) / 1e7];
  if (Math.abs(centre[0]) > 180 || Math.abs(centre[1]) > 90 || !b[1] || v.getUint16(2) < 50) return null;
  const [x, y, w, h] = [...b.subarray(22, 26)].map((m) => m * 2);
  return { format: FORMATS[b[0] & 15], parcelId: id.trim(), sheet: b[1], ...(topic < 15 && { topic }), scale: v.getUint16(2), centre, map: { x, y, w, h } };
}
