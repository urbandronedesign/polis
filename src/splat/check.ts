/**
 * Checks a scan before anything is decoded. The file may come from anyone: counts and sizes are compared with the
 * file's real size before memory is asked for, and a SOG (a zip) is packed again with only the files it needs.
 */

import { ScanError, type CheckedScan } from './engine';

/**
 * Splats accepted with 0, 1, 2 or 3 bands of harmonics (colours that change with the angle of view). With 3 bands,
 * 6 millions took more than 4.5 GB and never opened on a 16 GB laptop; 4 millions with 2 bands did not fit either.
 */
export const MAX_SPLATS = [6_000_000, 5_000_000, 3_000_000, 3_000_000];
export const MAX_FILE = 750_000_000;
/** Unpacked pixels of all the images of a SOG: 6 M splats need about 45 million. */
const MAX_PIXELS = 60_000_000;
/** Weight of a WebP: noise takes 4 bytes a pixel. Real scans: 0.5 to 3.3 bytes a splat for one image, 15 for all of them. */
const weight = (pixels: number) => pixels * 5 + 100_000;
const MAX_CENTROIDS = 960 * 1024;
/** Logarithm of the largest size that still makes sense for a splat, 100 m; and the share of splats that may be beyond reason. */
const BIG = 100;
const MAX_BAD = 0.05;
const MAX_HEADER = 65_536;
const MAX_META = 4_000_000;
/** The library reads positions on 16 bits: 3 cm steps from 32 m of the file's origin, 6 cm from 64 m. */
export const FAR = 48;

const n = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });
const bytes = async (b: Blob, from: number, to: number) => new Uint8Array(await b.slice(from, to).arrayBuffer());

export function tooMany(count: number, bands = 0): void {
  if (!Number.isSafeInteger(count) || count < 1) throw new ScanError('Fichier abîmé : le nombre de splats annoncé est impossible.');
  const max = MAX_SPLATS[bands];
  if (count > max) throw new ScanError(`Ce scan compte ${n(count / 1e6)} millions de splats${bands ? ` avec ${bands} bande${bands > 1 ? 's' : ''} d’harmoniques (SH)` : ''} ; Polis en accepte ${n(max / 1e6)}${bands ? ` ainsi, ${n(MAX_SPLATS[0] / 1e6)} sans harmoniques` : ''}. Réduisez-le dans SuperSplat ou avec splat-transform, enregistrez-le en .sog avec 0 ou 1 bande, puis réessayez.`);
}

export async function checkScan(files: File[]): Promise<CheckedScan> {
  const name = (f: File) => f.name.toLowerCase();
  if (!files.length) throw new ScanError('Aucun fichier.');
  if (files.reduce((s, f) => s + f.size, 0) > MAX_FILE) throw new ScanError(`Fichier trop lourd (${n(MAX_FILE / 1e6)} Mo au plus). Enregistrez-le en .sog avec 0 ou 1 bande d’harmoniques (SH) : il sera bien plus léger.`);
  const meta = files.find((f) => name(f) === 'meta.json');
  if (files.some((f) => name(f) === 'lod-meta.json')) throw new ScanError('Ce scan est un « Streamed SOG » en plusieurs niveaux, que Polis ne lit pas. Exportez un seul fichier .sog : Polis prépare lui-même les niveaux de détail.');
  if (meta) return checkLoose(meta, files);
  if (files.length > 1) throw new ScanError('Un seul scan à la fois : un fichier .ply ou .sog, ou bien meta.json avec toutes ses images .webp.');
  const file = files[0];
  if (file.size < 16) throw new ScanError('Fichier vide ou abîmé.');
  const head = await bytes(file, 0, 4);
  if (head[0] === 0x70 && head[1] === 0x6c && head[2] === 0x79) return checkPly(file);
  if (head[0] === 0x50 && head[1] === 0x4b && head[2] === 3 && head[3] === 4) return checkZip(file);
  if (name(file).endsWith('.webp')) throw new ScanError('Choisissez aussi meta.json et toutes les images .webp du même dossier.');
  throw new ScanError('Ce fichier n’est ni un PLY ni un SOG. Ouvrez-le dans SuperSplat et enregistrez-le en .ply ou en .sog.');
}

// --- PLY --------------------------------------------------------------------

const SIZES: Record<string, number> = { char: 1, uchar: 1, int8: 1, uint8: 1, short: 2, ushort: 2, int16: 2, uint16: 2, int: 4, uint: 4, int32: 4, uint32: 4, float: 4, float32: 4, double: 8, float64: 8 };
interface Element { name: string; count: number; size: number; props: Map<string, { type: string; at: number }>; list: boolean }

export function readHeader(text: string): { elements: Element[]; format: string } {
  const elements: Element[] = [];
  let format = '';
  for (const line of text.split('\n').slice(1)) {
    const w = line.trim().split(/\s+/);
    const last = elements[elements.length - 1];
    if (w[0] === 'format') format = w[1] ?? '';
    else if (w[0] === 'element') {
      if (!/^\d{1,12}$/.test(w[2] ?? '') || elements.length > 20) throw new ScanError('Fichier PLY abîmé : en-tête illisible.');
      elements.push({ name: w[1], count: Number(w[2]), size: 0, props: new Map(), list: false });
    } else if (w[0] === 'property') {
      if (!last) throw new ScanError('Fichier PLY abîmé : en-tête illisible.');
      if (w[1] === 'list') { last.list = true; continue; }
      const size = SIZES[w[1]];
      if (!size || !w[2] || last.props.has(w[2]) || last.props.size > 300) throw new ScanError('Fichier PLY abîmé : en-tête illisible.');
      last.props.set(w[2], { type: w[1], at: last.size });
      last.size += size;
    }
  }
  return { elements, format };
}

const END = 'end_header';
const SPLAT = ['f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
const PACKED = ['packed_position', 'packed_rotation', 'packed_scale', 'packed_color'];
const BOUNDS = ['min_x', 'min_y', 'min_z', 'max_x', 'max_y', 'max_z'];

async function checkPly(file: Blob): Promise<CheckedScan> {
  const head = new TextDecoder('latin1').decode(await bytes(file, 0, MAX_HEADER));
  const end = head.indexOf(END);
  // The first one counts for the library, wherever it is: hidden in a comment, it would announce other numbers than those checked here.
  if (end < 0 || head[end - 1] !== '\n' || head[end + END.length] !== '\n') throw new ScanError(/\nend_header\r/.test(head) ? 'En-tête PLY avec des fins de ligne Windows, que la bibliothèque ne lit pas. Ouvrez le fichier dans SuperSplat et enregistrez-le de nouveau.' : 'Fichier PLY abîmé : son en-tête ne se termine pas.');
  const { elements, format } = readHeader(head.slice(0, end));
  const vertex = elements.find((e) => e.name === 'vertex');
  const has = (e: Element | undefined, names: string[]) => !!e && names.every((p) => e.props.has(p));
  const chunk = elements.find((e) => e.name === 'chunk');
  const packed = has(vertex, PACKED) && has(chunk, BOUNDS);
  if (!packed && !(has(vertex, ['x', 'y', 'z']) && has(vertex, SPLAT))) {
    if (elements.some((e) => e.name === 'face' && e.count > 0)) throw new ScanError('Ce PLY est un maillage (des triangles), pas un scan en Gaussian splatting. Pour un maillage, passez par « Importer un modèle » (.glb ou .obj).');
    if (has(vertex, ['x', 'y', 'z'])) throw new ScanError('Ce PLY est un nuage de points : il n’a ni taille, ni rotation, ni opacité de splats. Choisissez le fichier produit à la fin de l’entraînement (souvent point_cloud.ply dans « iteration_30000 »).');
    throw new ScanError('Ce PLY n’est pas un scan en Gaussian splatting.');
  }
  if (format !== 'binary_little_endian') throw new ScanError('Ce PLY n’est pas en binaire « little endian ». Ouvrez-le dans SuperSplat et enregistrez-le de nouveau.');
  const rest = Math.max(...elements.map((e) => [...e.props.keys()].filter((p) => p.startsWith('f_rest_')).length));
  tooMany(vertex!.count, rest > 24 ? 3 : rest > 9 ? 2 : rest ? 1 : 0);
  if (elements.some((e) => e.list && e.count > 0)) throw new ScanError('Ce PLY contient des listes que Polis ne lit pas. Ouvrez-le dans SuperSplat et enregistrez-le de nouveau.');
  // The library takes these as 32-bit reals or integers.
  if ([...(packed ? PACKED.map((p) => [vertex!, p, /^u?int(32)?$/] as const) : ['x', 'y', 'z', ...SPLAT].map((p) => [vertex!, p, /^(float|double)/] as const))].some(([e, p, t]) => !t.test(e.props.get(p)!.type))) throw new ScanError('Fichier PLY abîmé : type de donnée inattendu.');
  if (packed && chunk!.count !== Math.ceil(vertex!.count / 256)) throw new ScanError('Fichier PLY compressé abîmé : blocs manquants.');
  const start = end + END.length + 1;
  const need = start + elements.reduce((s, e) => s + e.count * e.size, 0);
  if (need > file.size) throw new ScanError(`Fichier PLY incomplet : il manque ${n((need - file.size) / 1e6)} Mo. Copiez-le ou exportez-le de nouveau.`);

  // A few records all along the file: numbers, how far from the origin, and sizes and rotations that can exist.
  let from = start;
  for (const e of elements) { if (e === (packed ? chunk : vertex)) break; from += e.count * e.size; }
  const e = packed ? chunk! : vertex!;
  const names = packed ? BOUNDS : ['x', 'y', 'z'];
  // A packed file gives the range of each group of 256: its smallest size tells enough.
  const sizes = (packed ? ['min_scale_x', 'min_scale_y', 'min_scale_z'] : ['scale_0', 'scale_1', 'scale_2']).filter((p) => /^(float|double)/.test(e.props.get(p)?.type ?? ''));
  const far: number[] = [];
  const largest: number[] = [];
  let seen = 0;
  let bad = 0;
  const parts = Math.min(24, e.count);
  for (let i = 0; i < parts; i++) {
    const at = Math.floor((i * e.count) / parts);
    const some = Math.min(64, e.count - at);
    const v = new DataView((await bytes(file, from + at * e.size, from + (at + some) * e.size)).buffer);
    for (let k = 0; k < some; k++) {
      const read = (list: string[]) => list.map((name) => {
        const { type, at: o } = e.props.get(name)!;
        return type.startsWith('d') || type === 'float64' ? v.getFloat64(k * e.size + o, true) : v.getFloat32(k * e.size + o, true);
      });
      seen++;
      const p = read(names);
      const s = read(sizes);
      const turn = packed ? [1] : read(['rot_0', 'rot_1', 'rot_2', 'rot_3']);
      const here = p.every(Number.isFinite);
      if (here) far.push(Math.max(...p.map(Math.abs)));
      // Infinite opacity is an opaque splat, and a size of -infinity a flat one: real files hold both.
      if (!here || s.some((x) => Number.isNaN(x)) || !turn.every(Number.isFinite) || !turn.some((x) => x) || (!packed && Number.isNaN(read(['opacity'])[0]))) bad++;
      else largest.push(Math.max(...s));
    }
  }
  if (!far.length) throw new ScanError('Fichier PLY abîmé : ses positions ne sont pas des nombres.');
  far.sort((a, b) => a - b);
  const reach = far[Math.floor(far.length * 0.95)];
  // A file in centimetres or millimetres has large numbers everywhere: there, larger than the scan itself.
  const most = Math.log(Math.max(BIG, Math.min(reach, 1e6)));
  bad += largest.filter((s) => s > most).length;
  if (bad > seen * MAX_BAD) throw new ScanError(`Fichier PLY abîmé : ${n(Math.ceil((bad / seen) * 100))} % des splats ont une position, une taille ou une rotation impossible. Exportez-le de nouveau.`);
  return { kind: 'ply', count: vertex!.count, data: file, wide: reach > FAR };
}

// --- SOG --------------------------------------------------------------------

interface Entry { name: string; method: number; packed: number; size: number; crc: number; at: number }
/** Named files only; what else the archive holds is never opened. */
type Get = (name: string, max: number) => Promise<{ data: Uint8Array; crc: number }>;

export async function zipEntries(file: Blob): Promise<Entry[]> {
  const bad = new ScanError('Fichier SOG abîmé : archive illisible.');
  const tail = Math.max(0, file.size - 65_557);
  const t = await bytes(file, tail, file.size);
  let e = t.length - 22;
  while (e >= 0 && !(t[e] === 0x50 && t[e + 1] === 0x4b && t[e + 2] === 5 && t[e + 3] === 6)) e--;
  if (e < 0) throw bad;
  const v = new DataView(t.buffer, t.byteOffset);
  const [count, size, start] = [v.getUint16(e + 10, true), v.getUint32(e + 12, true), v.getUint32(e + 16, true)];
  if (start + size > file.size || size > 1_000_000 || count > 200) throw bad;
  const d = await bytes(file, start, start + size);
  const w = new DataView(d.buffer, d.byteOffset);
  const out: Entry[] = [];
  for (let p = 0, i = 0; i < count; i++) {
    if (p + 46 > d.length || w.getUint32(p, true) !== 0x02014b50) throw bad;
    const [len, extra, comment] = [w.getUint16(p + 28, true), w.getUint16(p + 30, true), w.getUint16(p + 32, true)];
    if (p + 46 + len > d.length) throw bad;
    if (w.getUint16(p + 8, true) & 1) throw new ScanError('Ce SOG est protégé par un mot de passe : Polis ne le lit pas.');
    out.push({
      name: new TextDecoder().decode(d.subarray(p + 46, p + 46 + len)), method: w.getUint16(p + 10, true), crc: w.getUint32(p + 16, true),
      packed: w.getUint32(p + 20, true), size: w.getUint32(p + 24, true), at: w.getUint32(p + 42, true),
    });
    p += 46 + len + extra + comment;
  }
  return out;
}

async function checkZip(file: Blob): Promise<CheckedScan> {
  const list = await zipEntries(file);
  const meta = list.find((e) => /(^|\/)meta\.json$/.test(e.name));
  if (!meta) throw new ScanError(list.some((e) => /lod-meta\.json$/.test(e.name)) ? 'Ce scan est un « Streamed SOG », que Polis ne lit pas. Exportez un seul fichier .sog.' : 'Cette archive n’est pas un SOG : il y manque meta.json.');
  const folder = meta.name.slice(0, -'meta.json'.length);
  const get: Get = async (name, max) => {
    const e = list.find((x) => x.name === folder + name);
    if (!e) throw new ScanError(`Fichier SOG incomplet : ${name} manque.`);
    if (e.size > max || e.packed > file.size || e.size < 1) throw new ScanError(`Fichier SOG abîmé : taille impossible pour ${name}.`);
    const h = new DataView((await bytes(file, e.at, e.at + 30)).buffer);
    if (h.byteLength < 30 || h.getUint32(0, true) !== 0x04034b50) throw new ScanError('Fichier SOG abîmé : archive illisible.');
    const from = e.at + 30 + h.getUint16(26, true) + h.getUint16(28, true);
    if (from + e.packed > file.size) throw new ScanError('Fichier SOG incomplet. Copiez-le ou exportez-le de nouveau.');
    const body = file.slice(from, from + e.packed);
    if (e.method === 0 && e.packed === e.size) return { data: new Uint8Array(await body.arrayBuffer()), crc: e.crc };
    if (e.method === 8) return { data: await inflate(body, e.size), crc: e.crc };
    throw new ScanError('Fichier SOG abîmé : compression inconnue.');
  };
  return sog(get);
}

/** Stops as soon as more comes out than was announced. */
async function inflate(body: Blob, size: number): Promise<Uint8Array> {
  const out = new Uint8Array(size);
  const reader = body.stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader();
  let at = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (at + value.length > size) throw new Error('longer than announced');
      out.set(value, at);
      at += value.length;
    }
  } catch {
    void reader.cancel().catch(() => {});
    at = -1;
  }
  if (at !== size) throw new ScanError('Fichier SOG abîmé : taille différente de celle annoncée.');
  return out;
}

async function checkLoose(meta: File, files: File[]): Promise<CheckedScan> {
  return sog(async (name, max) => {
    const f = name === 'meta.json' ? meta : files.find((x) => x.name === name);
    if (!f) throw new ScanError(`Il manque ${name} : choisissez ensemble meta.json et toutes ses images .webp.`);
    if (f.size > max || !f.size) throw new ScanError(`Fichier SOG abîmé : taille impossible pour ${name}.`);
    const data = new Uint8Array(await f.arrayBuffer());
    return { data, crc: crc32(data) };
  });
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

async function sog(get: Get): Promise<CheckedScan> {
  const raw = await get('meta.json', MAX_META);
  let meta: unknown;
  try { meta = JSON.parse(new TextDecoder().decode(raw.data)); } catch { throw new ScanError('Fichier SOG abîmé : meta.json illisible.'); }
  if (!isObj(meta)) throw new ScanError('Fichier SOG abîmé : meta.json illisible.');
  const version = meta.version ?? 1;
  if (version !== 1 && version !== 2 && version !== 3) throw new ScanError('Ce SOG vient d’une version plus récente que celles que Polis connaît (1 à 3).');
  const means = meta.means;
  const count = Number(version === 1 ? (isObj(means) && Array.isArray(means.shape) ? means.shape[0] : NaN) : meta.count);
  tooMany(count);
  const bad = new ScanError('Fichier SOG abîmé : valeurs impossibles.');
  /** `far`: larger than anything a real scan holds. */
  const numbers = (v: unknown, length: number | null, far: number) => {
    if (!Array.isArray(v) || (length !== null && v.length !== length) || !v.length || v.length > 256 || !v.every((x) => typeof x === 'number' && Math.abs(x) <= far)) throw bad;
  };
  // Scales are logarithms; colours are the first terms of a series.
  for (const [part, far] of [['scales', 40], ['sh0', 1000], ['shN', 1000]] as const) {
    const p = meta[part];
    if (!isObj(p)) continue; // said below, by name
    if (version === 1) for (const k of ['mins', 'maxs']) numbers(typeof p[k] === 'number' ? [p[k]] : p[k], null, far);
    else numbers(p.codebook, 256, far);
  }
  let pixelsLeft = MAX_PIXELS;
  let bytesLeft = weight(count * 4) + weight(MAX_CENTROIDS);
  let bands = 0;

  const files = new Map<string, { data: Uint8Array; crc: number }>([['meta.json', raw]]);
  for (const [part, many] of [['means', 2], ['scales', 1], ['quats', 1], ['sh0', 1], ['shN', 2]] as const) {
    const p = meta[part];
    if (part === 'shN' && p === undefined) continue;
    const names = isObj(p) && Array.isArray(p.files) ? p.files : [];
    if (names.length !== many) throw new ScanError(`Fichier SOG abîmé : ${part} manque.`);
    for (const [i, name] of names.entries()) {
      // A plain name: no folder, no "..", no address.
      if (typeof name !== 'string' || !/^[\w-][\w.-]{0,80}\.webp$/i.test(name)) throw new ScanError('Fichier SOG refusé : nom d’image inattendu.');
      if (files.has(name)) throw new ScanError('Fichier SOG abîmé : la même image sert deux fois.');
      const perSplat = part !== 'shN' || i === 1;
      // Before anything is unpacked: a real image cannot weigh more, whatever it announces.
      const got = await get(name, Math.min(weight(perSplat ? count : MAX_CENTROIDS), bytesLeft));
      bytesLeft -= got.data.length;
      const size = webpSize(got.data);
      if (!size) throw new ScanError(`Fichier SOG abîmé : ${name} n’est pas une image WebP.`);
      const pixels = size[0] * size[1];
      if (perSplat && pixels < count) throw new ScanError(`Fichier SOG abîmé : ${name} est trop petite pour ${n(count)} splats.`);
      // Colours that change with the angle: at most 65,536 sets, 64 to a row, of 3, 8 or 15 pixels.
      if (!perSplat) {
        bands = { 192: 1, 512: 2, 960: 3 }[size[0]] ?? 0;
        if (!bands) throw bad;
      }
      if (pixels > (perSplat ? count * 1.25 + 70_000 : MAX_CENTROIDS) || (pixelsLeft -= pixels) < 0) throw new ScanError(`Fichier SOG refusé : ${name} se déploierait en ${n((pixels * 4) / 1e6)} Mo.`);
      files.set(name, got);
    }
  }
  tooMany(count, bands);
  const [lo, hi] = isObj(means) && Array.isArray(means.mins) && Array.isArray(means.maxs) ? [means.mins, means.maxs] : [[], []];
  const ends = [...lo, ...hi].map(Number);
  // Logarithms: 14 is already 1,200 km.
  if (ends.length !== 6 || !ends.every((v) => Math.abs(v) <= 14)) throw new ScanError('Fichier SOG abîmé : étendue impossible.');
  // Written as logarithms. These are the extremes, stray splats included, so the limit is looser than for a PLY.
  const reach = Math.max(...ends.map((v) => Math.expm1(Math.abs(v))));
  return { kind: 'sog', count, data: zip(files), wide: reach > FAR * 4 };
}

/** Width and height written at the start of a WebP. */
export function webpSize(b: Uint8Array): [number, number] | null {
  const at = (i: number, s: string) => [...s].every((c, k) => b[i + k] === c.charCodeAt(0));
  if (b.length < 30 || !at(0, 'RIFF') || !at(8, 'WEBP')) return null;
  if (at(12, 'VP8L') && b[20] === 0x2f) return [1 + (b[21] | ((b[22] & 0x3f) << 8)), 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 15) << 10))];
  if (at(12, 'VP8X')) return [1 + (b[24] | (b[25] << 8) | (b[26] << 16)), 1 + (b[27] | (b[28] << 8) | (b[29] << 16))];
  if (at(12, 'VP8 ')) return [(b[26] | (b[27] << 8)) & 0x3fff, (b[28] | (b[29] << 8)) & 0x3fff];
  return null;
}

let table: Uint32Array | null = null;
export function crc32(b: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, i) => {
    let c = i;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = table[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** A plain zip without compression. */
export function zip(files: Map<string, { data: Uint8Array; crc: number }>): Blob {
  const parts: BlobPart[] = [];
  const dir: Uint8Array<ArrayBuffer>[] = [];
  let at = 0;
  for (const [name, { data, crc }] of files) {
    const id = new TextEncoder().encode(name);
    const local = new Uint8Array(30 + id.length);
    const l = new DataView(local.buffer);
    l.setUint32(0, 0x04034b50, true);
    l.setUint16(4, 20, true);
    const shared = (v: DataView, o: number) => {
      v.setUint32(o, crc, true);
      v.setUint32(o + 4, data.length, true);
      v.setUint32(o + 8, data.length, true);
      v.setUint16(o + 12, id.length, true);
    };
    shared(l, 14);
    local.set(id, 30);
    const entry = new Uint8Array(46 + id.length);
    const c = new DataView(entry.buffer);
    c.setUint32(0, 0x02014b50, true);
    c.setUint16(4, 20, true);
    c.setUint16(6, 20, true);
    shared(c, 16);
    c.setUint32(42, at, true);
    entry.set(id, 46);
    dir.push(entry);
    parts.push(local, data as Uint8Array<ArrayBuffer>);
    at += local.length + data.length;
  }
  const size = dir.reduce((s, d) => s + d.length, 0);
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, dir.length, true);
  v.setUint16(10, dir.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, at, true);
  return new Blob([...parts, ...dir, end]);
}
