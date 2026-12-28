/** Files made by the tests: no real photo, no real person. */

export const bytes = (...parts: (string | number[] | Uint8Array)[]): Uint8Array => {
  const all = parts.map((p) => (typeof p === 'string' ? Uint8Array.from(p, (c) => c.charCodeAt(0)) : Uint8Array.from(p)));
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let at = 0;
  for (const p of all) { out.set(p, at); at += p.length; }
  return out;
};
export const u16 = (v: number, little = false): number[] => (little ? [v & 255, v >> 8] : [v >> 8, v & 255]);
export const u32 = (v: number, little = false): number[] => { const b = [v >>> 24, (v >>> 16) & 255, (v >>> 8) & 255, v & 255]; return little ? b.reverse() : b; };

type Tag = [tag: number, type: number, value: string | number[] | [number, number][]];
/** An Exif block with a main, a camera and a GPS directory. */
export function exif({ little = true, main = [], own = [], gps = [] }: { little?: boolean; main?: Tag[]; own?: Tag[]; gps?: Tag[] }): Uint8Array {
  const size = (t: Tag[]) => 2 + t.length * 12 + 4;
  const at0 = 8;
  const tags0: Tag[] = [...main, ...(own.length ? [[0x8769, 4, [0]] as Tag] : []), ...(gps.length ? [[0x8825, 4, [0]] as Tag] : [])];
  const at1 = at0 + size(tags0);
  const at2 = at1 + (own.length ? size(own) : 0);
  let free = at2 + (gps.length ? size(gps) : 0);
  const extra: number[] = [];
  const dir = (t: Tag[]): number[] => [...u16(t.length, little), ...t.flatMap(([tag, type, value]) => {
    let data: number[];
    let count: number;
    if (typeof value === 'string') { data = [...value, '\0'].map((c) => c.charCodeAt(0)); count = data.length; }
    else if (type === 5) { data = (value as [number, number][]).flatMap(([a, b]) => [...u32(a, little), ...u32(b, little)]); count = value.length; }
    else { const v = (value as number[]).map((x) => (tag === 0x8769 ? at1 : tag === 0x8825 ? at2 : x)); data = v.flatMap((x) => (type === 3 ? u16(x, little) : type === 4 ? u32(x, little) : [x])); count = v.length; }
    const head = [...u16(tag, little), ...u16(type, little), ...u32(count, little)];
    if (data.length <= 4) return [...head, ...data, ...new Array<number>(4 - data.length).fill(0)];
    const here = free;
    if (data.length % 2) data.push(0);
    free += data.length;
    extra.push(...data);
    return [...head, ...u32(here, little)];
  }), 0, 0, 0, 0];
  const d = [...dir(tags0), ...(own.length ? dir(own) : []), ...(gps.length ? dir(gps) : [])];
  return bytes(little ? 'II' : 'MM', u16(42, little), u32(8, little), d, extra);
}
const dms = (v: number): [number, number][] => { const a = Math.abs(v); const d = Math.floor(a); const m = Math.floor((a - d) * 60); return [[d, 1], [m, 1], [Math.round(((a - d) * 60 - m) * 60 * 1000), 1000]]; };
export function shotExif({ at, dir, time = '2026:03:14 10:42:05', lead, error, fix, little = true }: { at?: [number, number]; dir?: number; time?: string | null; lead?: string; error?: number; fix?: [string, number, number, number]; little?: boolean }): Uint8Array {
  return exif({
    little, main: [[0x010f, 2, 'Essai']],
    own: [...(time ? [[0x9003, 2, time] as Tag] : []), ...(lead ? [[0x9011, 2, lead] as Tag] : []), [0xa405, 3, [26]]],
    gps: at ? [[1, 2, at[1] < 0 ? 'S' : 'N'], [2, 5, dms(at[1])], [3, 2, at[0] < 0 ? 'W' : 'E'], [4, 5, dms(at[0])], ...(fix ? [[7, 5, [[fix[1], 1], [fix[2], 1], [fix[3], 1]]] as Tag, [29, 2, fix[0]] as Tag] : []), ...(dir !== undefined ? [[17, 5, [[Math.round(dir * 100), 100]]] as Tag] : []), ...(error ? [[31, 5, [[Math.round(error * 10), 10]]] as Tag] : [])] : [],
  });
}
export const jpeg = (...blocks: Uint8Array[]): Uint8Array => bytes([0xff, 0xd8], ...blocks.map((b) => bytes([0xff, 0xe1], u16(b.length + 2), b)), [0xff, 0xda, 0, 2, 0xff, 0xd9]);
export const exifBlock = (e: Uint8Array): Uint8Array => bytes('Exif\0\0', e);
export const xmpBlock = (x: string): Uint8Array => bytes('http://ns.adobe.com/xap/1.0/\0', x);
export const png = (e: Uint8Array): Uint8Array => bytes([0x89], 'PNG\r\n', [0x1a, 0x0a], u32(e.length), 'eXIf', e, [0, 0, 0, 0], u32(0), 'IEND', [0, 0, 0, 0]);
export const webp = (e: Uint8Array): Uint8Array => bytes('RIFF', u32(12 + e.length, true), 'WEBP', 'EXIF', u32(e.length, true), e);

const box = (type: string, ...inside: (string | number[] | Uint8Array)[]): Uint8Array => { const b = bytes(...inside); return bytes(u32(b.length + 8), type, b); };
/** `inIdat`: the block lies inside `meta`; `exifHead`: « Exif\0\0 » counted in the skip, as iPhones do. */
export function heic(e: Uint8Array, { inIdat = false, exifHead = true, version = 1 }: { inIdat?: boolean; exifHead?: boolean; version?: 0 | 1 } = {}): Uint8Array {
  const item = exifHead ? bytes(u32(6), 'Exif\0\0', e) : bytes(u32(0), e);
  const ftyp = box('ftyp', 'heic', u32(0), 'mif1heic');
  const build = (from: number) => box('meta', [0, 0, 0, 0], box('hdlr', new Array<number>(24).fill(0)),
    box('iinf', [0, 0, 0, 0], u16(2), box('infe', [2, 0, 0, 0], u16(1), u16(0), 'hvc1', [0]), box('infe', [2, 0, 0, 0], u16(2), u16(0), 'Exif', [0])),
    box('iprp', box('ipco', box('ispe', [0, 0, 0, 0], u32(4032), u32(3024)))),
    box('iloc', [version, 0, 0, 0], [0x44, 0], u16(1), u16(2), ...(version ? [u16(inIdat ? 1 : 0)] : []), u16(0), u16(1), u32(from), u32(item.length)),
    ...(inIdat ? [box('idat', item)] : []));
  const size = build(0).length;
  return bytes(ftyp, build(inIdat ? 0 : ftyp.length + size + 8), box('mdat', inIdat ? [0] : item));
}

/** A walk east then north, a point every ten seconds. */
export function walkGpx(from: [number, number], start: string, n = 120): string {
  const t0 = Date.parse(start);
  const pts = Array.from({ length: n }, (_, i) => { const [x, y] = [Math.min(i, n / 2) * 12, Math.max(0, i - n / 2) * 12]; return `<trkpt lat="${from[1] + y / 111200}" lon="${from[0] + x / (111320 * Math.cos((from[1] * Math.PI) / 180))}"><ele>40</ele><time>${new Date(t0 + i * 10_000).toISOString()}</time></trkpt>`; });
  return `<?xml version="1.0"?><gpx xmlns="http://www.topografix.com/GPX/1/1"><trk><name>Marche &amp; essai</name><trkseg>${pts.join('\n')}</trkseg></trk></gpx>`;
}
