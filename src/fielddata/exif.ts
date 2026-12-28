/**
 * Where and when a picture was taken, from the file itself: JPEG, HEIC, PNG and WebP, in Exif or XMP. Written by hand
 * because the browser drops all this when it opens a picture, and because it cannot open a HEIC at all. Every offset is
 * checked: a damaged file gives nothing, never an error and never an endless loop. Pure.
 */

import { goodPlace, type LonLat } from './geo';
import { goodTime, wall } from './time';

export interface Shot {
  at: LonLat | null;
  /** Said by the device, in metres. Null: it does not say. */
  error: number | null;
  /** Compass, degrees from true north (or magnetic: 1 degree apart in France). */
  dir: number | null;
  /** Clock of the device. */
  time: string | null;
  /** Its lead over world time in minutes, when written. */
  lead: number | null;
  /** World time of the GPS fix, ms. */
  fix: number | null;
  /** Horizontal opening of the view, in degrees, when the lens is known. */
  open: number | null;
  /** The file has a block for the shot (camera, date…): without it, something removed it. */
  has: boolean;
  /** The device wrote that it had no fix. */
  void: boolean;
}
const nothing = (): Shot => ({ at: null, error: null, dir: null, time: null, lead: null, fix: null, open: null, has: false, void: false });

const latin = (b: Uint8Array, from: number, to: number): string => { let s = ''; for (let i = Math.max(0, from); i < Math.min(to, b.length); i++) s += String.fromCharCode(b[i]); return s; };
const view = (b: Uint8Array) => new DataView(b.buffer, b.byteOffset, b.byteLength);

const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];
type Tags = Map<number, number[] | string>;

/** One directory of the Exif block. Anything that points outside is left out. */
function directory(v: DataView, b: Uint8Array, at: number, little: boolean): Tags {
  const out: Tags = new Map();
  if (at < 8 || at + 2 > b.length) return out;
  const n = Math.min(v.getUint16(at, little), 400);
  for (let i = 0; i < n; i++) {
    const e = at + 2 + i * 12;
    if (e + 12 > b.length) break;
    const [tag, type, count] = [v.getUint16(e, little), v.getUint16(e + 2, little), v.getUint32(e + 4, little)];
    const size = (SIZE[type] ?? 0) * count;
    if (!size || count > 4000) continue;
    const from = size <= 4 ? e + 8 : v.getUint32(e + 8, little);
    if (from + size > b.length) continue;
    if (type === 2) { out.set(tag, latin(b, from, from + count).replace(/\0[\s\S]*$/, '').trim()); continue; }
    if (type === 7 || type === 1 || type === 6) { out.set(tag, [...b.subarray(from, from + Math.min(count, 64))]); continue; }
    out.set(tag, Array.from({ length: Math.min(count, 64) }, (_, k) => {
      const p = from + k * SIZE[type];
      if (type === 3) return v.getUint16(p, little);
      if (type === 8) return v.getInt16(p, little);
      if (type === 4) return v.getUint32(p, little);
      if (type === 9) return v.getInt32(p, little);
      if (type === 11) return v.getFloat32(p, little);
      if (type === 12) return v.getFloat64(p, little);
      const d = type === 5 ? v.getUint32(p + 4, little) : v.getInt32(p + 4, little);
      return (type === 5 ? v.getUint32(p, little) : v.getInt32(p, little)) / d;
    }));
  }
  return out;
}

const numbers = (t: Tags, tag: number): number[] | null => { const v = t.get(tag); return Array.isArray(v) && v.length ? v : null; };
const one = (t: Tags, tag: number): number | null => { const v = numbers(t, tag)?.[0]; return v !== undefined && Number.isFinite(v) ? v : null; };
const words = (t: Tags, tag: number): string => { const v = t.get(tag); return typeof v === 'string' ? v : v ? String.fromCharCode(...v).replace(/\0[\s\S]*$/, '') : ''; };
const clockOf = (s: string): string | null => { const t = s.trim().replace(/^(\d{4})[:\-/.](\d\d)[:\-/.](\d\d)[ T](\d\d):(\d\d):(\d\d).*$/, '$1-$2-$3T$4:$5:$6'); return goodTime(t) ? t : null; };
const leadOf = (s: string): number | null => { const m = /^\s*([+-])(\d\d):?(\d\d)/.exec(s); return m ? (m[1] === '-' ? -1 : 1) * (+m[2] * 60 + +m[3]) : /^\s*Z/.test(s) ? 0 : null; };

/** Degrees, minutes, seconds; some devices leave the last ones empty (0/0). */
function angle(v: number[] | null, letter: string, minus: string, most: number): number | null {
  if (!v || !Number.isFinite(v[0])) return null;
  const [d, m, s] = [v[0], v[1] ?? 0, v[2] ?? 0].map((x) => (Number.isFinite(x) ? x : 0));
  const a = Math.abs(d) + m / 60 + s / 3600;
  if (m >= 60.001 || s >= 60.001 || a > most) return null;
  return letter.toUpperCase().startsWith(minus) || d < 0 ? -a : a;
}
/** (0, 0) lies in the Atlantic: it is what a device writes when it knows nothing. */
const real = (lon: number | null, lat: number | null): LonLat | null => (lon !== null && lat !== null && goodPlace([lon, lat]) && Math.abs(lon) + Math.abs(lat) > 0.001 ? [lon, lat] : null);

/** An Exif block, from its « II » or « MM ». */
export function readExif(b: Uint8Array): Shot {
  const out = nothing();
  if (b.length < 14) return out;
  const v = view(b);
  const little = b[0] === 0x49 && b[1] === 0x49;
  if ((!little && !(b[0] === 0x4d && b[1] === 0x4d)) || v.getUint16(2, little) !== 42) return out;
  const main = directory(v, b, v.getUint32(4, little), little);
  const own = directory(v, b, one(main, 0x8769) ?? 0, little);
  const gps = directory(v, b, one(main, 0x8825) ?? 0, little);
  // A width or a turn written by any program is not the block of a camera.
  out.has = own.has(0x9003) || own.has(0x829a) || own.has(0x920a) || main.has(0x010f) || main.has(0x0110) || gps.size > 1;
  out.time = clockOf(words(own, 0x9003)) ?? clockOf(words(own, 0x9004)) ?? clockOf(words(main, 0x0132));
  out.lead = leadOf(words(own, 0x9011)) ?? leadOf(words(own, 0x9012)) ?? leadOf(words(own, 0x9010));
  out.void = /^V/.test(words(gps, 9));
  out.at = real(angle(numbers(gps, 4), words(gps, 3), 'W', 180), angle(numbers(gps, 2), words(gps, 1), 'S', 90));
  const error = one(gps, 31);
  if (error !== null && error > 0 && error < 1e5) out.error = error;
  const dir = one(gps, 17);
  if (dir !== null && dir >= 0 && dir <= 360) out.dir = dir % 360;
  const h = numbers(gps, 7);
  const day = /^(\d{4})[:\-/](\d\d)[:\-/](\d\d)/.exec(words(gps, 29));
  if (h && h.length === 3 && h.every(Number.isFinite) && day) { const t = Date.UTC(+day[1], +day[2] - 1, +day[3], 0, 0, h[0] * 3600 + h[1] * 60 + h[2]); if (goodTime(wall(t))) out.fix = t; }
  const mm = one(own, 0xa405);
  if (mm && mm > 6 && mm < 900) out.open = (2 * Math.atan(18 / mm) * 180) / Math.PI;
  return out;
}

/** XMP: the same facts as text, as an attribute or as an element. Read as text, never given to an XML parser. */
export function readXmp(x: string): Shot {
  const out = nothing();
  const text = x.slice(0, 400_000);
  const get = (name: string) => new RegExp(`${name}\\s*=\\s*["']([^"'<]{1,60})["']`).exec(text)?.[1] ?? new RegExp(`<${name}>\\s*([^<]{1,60})<`).exec(text)?.[1] ?? '';
  const deg = (s: string, minus: string, most: number): number | null => {
    const m = /^\s*(-?\d+(?:\.\d+)?)(?:,(\d+(?:\.\d+)?))?(?:,(\d+(?:\.\d+)?))?\s*([NSEW]?)\s*$/i.exec(s);
    return m ? angle([+m[1], +(m[2] ?? 0), +(m[3] ?? 0)], m[4], minus, most) : null;
  };
  const ratio = (s: string): number | null => { const m = /^\s*(\d+(?:\.\d+)?)(?:\/(\d+))?\s*$/.exec(s); const v = m ? +m[1] / +(m[2] ?? 1) : NaN; return Number.isFinite(v) ? v : null; };
  out.at = real(deg(get('exif:GPSLongitude'), 'W', 180), deg(get('exif:GPSLatitude'), 'S', 90));
  const dir = ratio(get('exif:GPSImgDirection'));
  if (dir !== null && dir <= 360) out.dir = dir % 360;
  const error = ratio(get('exif:GPSHPositioningError'));
  if (error) out.error = error;
  const date = get('exif:DateTimeOriginal') || get('photoshop:DateCreated') || get('xmp:CreateDate');
  out.time = clockOf(date);
  out.lead = leadOf(date.slice(19).replace(/^\.\d+/, ''));
  out.has = !!out.at || !!out.time;
  return out;
}

interface Blocks { exif: Uint8Array[]; xmp: string[] }
const utf8 = (b: Uint8Array) => new TextDecoder().decode(b);

function ofJpeg(b: Uint8Array): Blocks {
  const out: Blocks = { exif: [], xmp: [] };
  const v = view(b);
  for (let i = 2; i + 4 <= b.length && b[i] === 0xff;) {
    const m = b[i + 1];
    if (m === 0xff) { i++; continue; }
    if (m === 0xda || m === 0xd9) break;
    const size = v.getUint16(i + 2);
    if (size < 2) break;
    const data = b.subarray(i + 4, Math.min(b.length, i + 2 + size));
    if (m === 0xe1) {
      if (latin(data, 0, 6) === 'Exif\0\0') out.exif.push(data.subarray(6));
      else if (latin(data, 0, 28) === 'http://ns.adobe.com/xap/1.0/') out.xmp.push(utf8(data.subarray(29)));
    }
    i += 2 + size;
  }
  return out;
}
function ofPng(b: Uint8Array): Blocks {
  const out: Blocks = { exif: [], xmp: [] };
  const v = view(b);
  for (let i = 8; i + 12 <= b.length;) {
    const size = v.getUint32(i);
    const name = latin(b, i + 4, i + 8);
    const data = b.subarray(i + 8, Math.min(b.length, i + 8 + size));
    if (name === 'eXIf') out.exif.push(data);
    if (name === 'iTXt' && latin(data, 0, 18) === 'XML:com.adobe.xmp\0' && !data[18]) out.xmp.push(utf8(data.subarray(20)).replace(/^[^\0]*\0[^\0]*\0/, ''));
    if (name === 'IEND') break;
    i += 12 + size;
  }
  return out;
}
function ofWebp(b: Uint8Array): Blocks {
  const out: Blocks = { exif: [], xmp: [] };
  const v = view(b);
  for (let i = 12; i + 8 <= b.length;) {
    const size = v.getUint32(i + 4, true);
    const name = latin(b, i, i + 4);
    const data = b.subarray(i + 8, Math.min(b.length, i + 8 + size));
    if (name === 'EXIF') out.exif.push(latin(data, 0, 6) === 'Exif\0\0' ? data.subarray(6) : data);
    if (name === 'XMP ') out.xmp.push(utf8(data));
    i += 8 + size + (size & 1);
  }
  return out;
}

/** HEIC is a box in a box: `meta` lists what the file holds, `iloc` says where each thing lies. */
function ofHeic(b: Uint8Array): Blocks {
  const out: Blocks = { exif: [], xmp: [] };
  const v = view(b);
  const boxes = (from: number, to: number): { type: string; from: number; to: number }[] => {
    const list: { type: string; from: number; to: number }[] = [];
    for (let i = from; i + 8 <= to && list.length < 500;) {
      let size = v.getUint32(i);
      let head = 8;
      if (size === 1 && i + 16 <= to) { size = v.getUint32(i + 8) * 2 ** 32 + v.getUint32(i + 12); head = 16; }
      if (size === 0) size = to - i;
      if (size < head || i + size > to) break;
      list.push({ type: latin(b, i + 4, i + 8), from: i + head, to: i + size });
      i += size;
    }
    return list;
  };
  const meta = boxes(0, b.length).find((x) => x.type === 'meta');
  if (!meta) return out;
  const inside = boxes(meta.from + 4, meta.to);
  const iinf = inside.find((x) => x.type === 'iinf');
  const iloc = inside.find((x) => x.type === 'iloc');
  const idat = inside.find((x) => x.type === 'idat');
  if (!iinf || !iloc) return out;
  const kinds = new Map<number, string>();
  for (const e of boxes(iinf.from + (b[iinf.from] ? 8 : 6), iinf.to)) {
    if (e.type !== 'infe' || b[e.from] < 2) continue;
    const wide = b[e.from] === 3;
    const id = wide ? v.getUint32(e.from + 4) : v.getUint16(e.from + 4);
    const kind = latin(b, e.from + (wide ? 10 : 8), e.from + (wide ? 14 : 12));
    if (kind === 'Exif' || (kind === 'mime' && latin(b, e.from, e.to).includes('application/rdf+xml'))) kinds.set(id, kind);
  }
  const version = b[iloc.from];
  let p = iloc.from + 4;
  const [offsetSize, lengthSize] = [b[p] >> 4, b[p] & 15];
  const [baseSize, indexSize] = [b[p + 1] >> 4, version ? b[p + 1] & 15 : 0];
  p += 2;
  const read = (n: number): number => { let x = 0; for (let i = 0; i < n; i++) x = x * 256 + v.getUint8(p++); return x; };
  const count = read(version < 2 ? 2 : 4);
  for (let i = 0; i < count && p < iloc.to; i++) {
    const id = read(version < 2 ? 2 : 4);
    const method = version ? read(2) & 15 : 0;
    p += 2;
    const base = read(baseSize);
    const parts: Uint8Array[] = [];
    const extents = read(2);
    for (let k = 0; k < extents && p < iloc.to; k++) {
      p += indexSize;
      const from = base + read(offsetSize) + (method === 1 ? idat?.from ?? Infinity : 0);
      const size = read(lengthSize);
      if (kinds.has(id) && method < 2 && size < 5_000_000 && from + size <= b.length) parts.push(b.subarray(from, from + size));
    }
    if (!parts.length) continue;
    const data = new Uint8Array(parts.reduce((s, x) => s + x.length, 0));
    let at = 0;
    for (const x of parts) { data.set(x, at); at += x.length; }
    if (kinds.get(id) === 'mime') { out.xmp.push(utf8(data)); continue; }
    // Four bytes say how far the block starts; some phones count « Exif\0\0 » in it and some do not.
    const skip = data.length > 4 ? view(data).getUint32(0) : 0;
    let start = 4 + skip;
    if (latin(data, 4, 10) === 'Exif\0\0' && !/^(II|MM)/.test(latin(data, start, start + 2))) start = 10;
    if (start < data.length) out.exif.push(data.slice(start));
  }
  return out;
}

const READ: Record<string, (b: Uint8Array) => Blocks> = { 'image/jpeg': ofJpeg, 'image/png': ofPng, 'image/webp': ofWebp, 'image/heic': ofHeic };

/** Exif first; XMP fills what is missing. */
export function readShot(b: Uint8Array, media: string): Shot {
  let blocks: Blocks = { exif: [], xmp: [] };
  try { blocks = READ[media]?.(b) ?? blocks; } catch { /* cut short: what was read before is lost with it, nothing is invented */ }
  const all = [...blocks.exif.map((x) => { try { return readExif(x); } catch { return nothing(); } }), ...blocks.xmp.map(readXmp)];
  return all.reduce((a, s) => {
    // The error and the direction belong to one fix: not mixed with another's.
    const place = a.at ? a : { ...a, at: s.at, error: s.error };
    return { ...place, dir: a.dir ?? s.dir, time: a.time ?? s.time, lead: a.time ? a.lead : s.lead, fix: a.fix ?? s.fix, open: a.open ?? s.open, has: a.has || s.has, void: a.void || s.void };
  }, nothing());
}

/** Names given by phones hold the hour; those given by a messaging app hold the day it was sent, which is not the shot. */
export function timeInName(name: string): { time: string; world: boolean } | null {
  if (sentBy(name)) return null;
  const m = /(?:^|[^\d])(20\d\d)-?([01]\d)-?([0-3]\d)[_\-T ]([0-2]\d)[-.]?([0-5]\d)[-.]?([0-5]\d)(?!\d{4,}\d)/.exec(name);
  const time = m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}` : '';
  return goodTime(time) ? { time, world: /^PXL_/.test(name) } : null;
}
const APPS: [RegExp, string][] = [[/^(IMG|VID|PTT|AUD)-\d{8}-WA\d+/i, 'WhatsApp'], [/WhatsApp/i, 'WhatsApp'], [/^signal-/i, 'Signal'], [/^photo_\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d/i, 'Telegram'], [/^(received_|FB_IMG_)/i, 'Messenger']];
export const sentBy = (name: string): string | null => APPS.find(([re]) => re.test(name))?.[1] ?? null;
