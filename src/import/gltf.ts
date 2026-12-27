/** glTF 2.0 (.glb, .gltf in one file). Metres and Y up, always: the format says so. */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BadModel, counter, DAMAGED, MAX_OBJECTS, MAX_TRIANGLES, TOO_MANY, type Part, type Picture, type Raw } from './raw';

type Ref = { index?: number };
interface Doc {
  asset?: { version?: string };
  scenes?: { nodes?: number[] }[];
  nodes?: { children?: number[]; mesh?: number; skin?: number; camera?: number; extensions?: Record<string, { attributes?: Record<string, number> }> }[];
  meshes?: { primitives?: { attributes?: Record<string, number>; indices?: number; targets?: unknown; material?: number }[]; weights?: unknown }[];
  materials?: { pbrMetallicRoughness?: { baseColorTexture?: Ref; metallicRoughnessTexture?: Ref }; [k: string]: unknown }[];
  textures?: { source?: number; extensions?: Record<string, { source?: number }> }[];
  accessors?: { count?: number; type?: string; bufferView?: number; sparse?: { indices?: { bufferView?: number }; values?: { bufferView?: number } } }[];
  bufferViews?: { buffer?: number; byteOffset?: number; byteLength?: number }[];
  buffers?: { uri?: string; byteLength?: number }[];
  images?: { uri?: string; bufferView?: number }[];
  animations?: unknown;
  skins?: unknown;
  cameras?: unknown;
  extensionsRequired?: string[];
}
const list = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
const SIZES: Record<string, number> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT2: 4, MAT3: 9, MAT4: 16 };

/** For the whole file: a few bytes can ask for any amount, one piece at a time. */
const MAX_NUMBERS = 60_000_000;
/** Pieces of the description itself: an empty object weighs three bytes in the file and a hundred times that once read. */
const MAX_PIECES = 10_000_000;
const MAX_ACCESSORS = 4 * MAX_OBJECTS;
const MAX_MATERIALS = 10_000;
/** Objects inside objects: beyond, walking down them would overflow. */
const MAX_DEPTH = 500;
const HEAVY_MODEL = 'Modèle trop lourd. Importez le bâtiment seul, sans mobilier ni végétation.';
const MAX_VIEWS = 300 * 1024 * 1024;
/** Sixteen images of 2048 × 2048. Beyond, the model is shown without images rather than refused. */
export const MAX_PIXELS = 16 * 2048 * 2048;
const MAX_SIDE = 8192;

function docOf(bytes: Uint8Array): { doc: Doc; bin: Uint8Array | null } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let json = bytes;
  let bin: Uint8Array | null = null;
  if (bytes.length > 20 && v.getUint32(0, true) === 0x46546c67) {
    const size = v.getUint32(12, true);
    if (v.getUint32(4, true) !== 2 || v.getUint32(8, true) > bytes.length || v.getUint32(16, true) !== 0x4e4f534a || 20 + size > bytes.length) throw new BadModel(DAMAGED);
    json = bytes.subarray(20, 20 + size);
    const next = 20 + size;
    bin = next + 8 <= bytes.length ? bytes.subarray(next + 8, next + 8 + v.getUint32(next, true)) : new Uint8Array(0);
  }
  let pieces = 0;
  for (const c of json) if (c === 0x2c || c === 0x7b || c === 0x5b) pieces++; // , { [
  if (pieces > MAX_PIECES) throw new BadModel(TOO_MANY);
  try {
    const doc = JSON.parse(new TextDecoder().decode(json)) as Doc;
    if (typeof doc === 'object' && doc && doc.asset?.version?.startsWith('2')) return { doc, bin };
  } catch { /* below */ }
  throw new BadModel(DAMAGED);
}

/** How many of everything: refused before anything is built. */
function amounts(doc: Doc): void {
  const primitives = list(doc.meshes).reduce((s, m) => s + list(m.primitives).length, 0);
  const copies = list(doc.nodes).reduce((s, n) => s + Math.max(0, ...Object.values(n.extensions?.EXT_mesh_gpu_instancing?.attributes ?? {}).map((a) => Number(doc.accessors?.[a]?.count) || 0)), 0);
  const most: [number, number][] = [
    [list(doc.nodes).length, MAX_OBJECTS], [list(doc.scenes).length, 100], [list(doc.scenes).reduce((s, v) => s + list(v.nodes).length, 0), MAX_OBJECTS],
    [list(doc.meshes).length, MAX_OBJECTS], [primitives, MAX_OBJECTS], [copies, MAX_OBJECTS], [list(doc.accessors).length, MAX_ACCESSORS], [list(doc.bufferViews).length, MAX_ACCESSORS],
    [list(doc.materials).length, MAX_MATERIALS], [list(doc.textures).length, MAX_MATERIALS], [list(doc.images).length, MAX_MATERIALS],
  ];
  if (most.some(([n, max]) => n > max)) throw new BadModel(TOO_MANY);
  // Declared, piece by piece: several pieces can point at the same corners, and each is copied.
  let corners = 0;
  for (const m of list(doc.meshes)) for (const p of list(m.primitives)) for (const a of [p.attributes?.POSITION, p.indices]) corners += Math.max(0, Number(doc.accessors?.[a ?? -1]?.count) || 0);
  if (corners > 6 * MAX_TRIANGLES) throw new BadModel(HEAVY_MODEL);
}

/** Keeps shapes, colours and colour images. The rest is not shown here, and is where a file can hide loops and weight. */
function strip(doc: Doc, images: boolean): void {
  delete doc.animations;
  delete doc.skins;
  delete doc.cameras;
  for (const n of list(doc.nodes)) {
    delete n.skin;
    delete n.camera;
    const copies = n.extensions?.EXT_mesh_gpu_instancing;
    if (copies) n.extensions = { EXT_mesh_gpu_instancing: copies };
    else delete n.extensions;
  }
  for (const m of list(doc.meshes)) {
    delete m.weights;
    for (const p of list(m.primitives)) {
      delete p.targets;
      const { POSITION, NORMAL, TEXCOORD_0 } = p.attributes ?? {};
      p.attributes = { ...(POSITION !== undefined && { POSITION }), ...(NORMAL !== undefined && { NORMAL }), ...(TEXCOORD_0 !== undefined && { TEXCOORD_0 }) };
    }
  }
  for (const m of list(doc.materials)) {
    for (const k of ['normalTexture', 'occlusionTexture', 'emissiveTexture', 'extensions']) delete m[k];
    const pbr = m.pbrMetallicRoughness;
    delete pbr?.metallicRoughnessTexture;
    if (!images) delete pbr?.baseColorTexture;
  }
}

/** Width × height from the first bytes of a PNG, JPEG or WebP; null for anything else. */
export function imageSize(b: Uint8Array): [number, number] | null {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  const word = (i: number) => String.fromCharCode(...b.subarray(i, i + 4));
  if (b.length > 24 && v.getUint32(0) === 0x89504e47) return [v.getUint32(16), v.getUint32(20)];
  if (b.length > 30 && word(0) === 'RIFF' && word(8) === 'WEBP') {
    const three = (i: number) => (v.getUint16(i, true) | (b[i + 2] << 16)) + 1;
    if (word(12) === 'VP8X') return [three(24), three(27)];
    if (word(12) === 'VP8 ') return [v.getUint16(26, true) & 0x3fff, v.getUint16(28, true) & 0x3fff];
    if (word(12) === 'VP8L') {
      const n = v.getUint32(21, true);
      return [(n & 0x3fff) + 1, ((n >>> 14) & 0x3fff) + 1];
    }
  }
  if (b.length > 4 && v.getUint16(0) === 0xffd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return null;
      const kind = b[i + 1];
      if (kind === 0xff) { i++; continue; }
      if (kind >= 0xc0 && kind <= 0xcf && kind !== 0xc4 && kind !== 0xc8 && kind !== 0xcc) return [v.getUint16(i + 7), v.getUint16(i + 5)];
      i += 2 + (kind === 0x01 || (kind >= 0xd0 && kind <= 0xd8) ? 0 : v.getUint16(i + 2));
    }
  }
  return null;
}

function decode(uri: string): Uint8Array {
  const cut = uri.indexOf(',');
  try {
    return /;base64$/i.test(uri.slice(0, cut)) ? Uint8Array.from(atob(uri.slice(cut + 1)), (c) => c.charCodeAt(0)) : new TextEncoder().encode(decodeURIComponent(uri.slice(cut + 1)));
  } catch {
    throw new BadModel(DAMAGED);
  }
}

/** The loader trusts the file: what could make it run for ever, fill the memory or go online is refused first. */
function check(doc: Doc, bin: Uint8Array | null): { images: boolean; notes: string[] } {
  if (list(doc.extensionsRequired).some((e) => /draco|meshopt|basisu/i.test(e))) throw new BadModel('Ce glTF est compressé (Draco, Meshopt ou KTX2). Exportez-le de nouveau sans compression.');
  list(doc.buffers).forEach((b, i) => {
    if (b.uri === undefined ? !(bin && i === 0) : !/^data:/i.test(b.uri)) throw new BadModel('Ce .gltf a besoin d’autres fichiers (.bin). Exportez en « glTF binaire (.glb) », qui tient en un seul fichier.');
  });
  // Each node has one parent at most: no loop, and no object repeated without end.
  const nodes = list(doc.nodes);
  const seen = new Set<number>();
  for (const c of nodes.flatMap((n) => list(n.children))) {
    if (seen.has(c) || !nodes[c]) throw new BadModel(DAMAGED);
    seen.add(c);
  }
  if (list(doc.scenes).some((s) => list(s.nodes).some((n) => seen.has(n) || !nodes[n]))) throw new BadModel(DAMAGED);
  let level = list(doc.scenes).flatMap((s) => list(s.nodes));
  for (let depth = 0; level.length; depth++) {
    if (depth > MAX_DEPTH) throw new BadModel(`Modèle illisible : plus de ${MAX_DEPTH} objets rangés les uns dans les autres.`);
    level = level.flatMap((n) => list(nodes[n].children));
  }

  // Totals, over what will really be read.
  const used = new Set<number>();
  for (const p of list(doc.meshes).flatMap((m) => list(m.primitives))) for (const a of [...Object.values(p.attributes ?? {}), p.indices]) if (a !== undefined) used.add(a);
  for (const n of nodes) for (const a of Object.values(n.extensions?.EXT_mesh_gpu_instancing?.attributes ?? {})) used.add(a);
  const views = new Set<number>();
  let numbers = 0;
  for (const i of used) {
    const a = doc.accessors?.[i];
    const count = Number(a?.count);
    // Without a view, it would be zeros: the file need not hold what it asks for.
    if (!a || !(count >= 0) || a.bufferView === undefined) throw new BadModel(DAMAGED);
    numbers += count * (SIZES[a.type ?? ''] ?? 16);
    for (const b of [a.bufferView, a.sparse?.indices?.bufferView, a.sparse?.values?.bufferView]) if (b !== undefined) views.add(b);
  }
  if (numbers > MAX_NUMBERS) throw new BadModel(HEAVY_MODEL);

  // Colour images: how large once decoded, whatever they weigh in the file.
  const shown = new Set<number>();
  for (const m of list(doc.materials)) {
    const t = doc.textures?.[m.pbrMetallicRoughness?.baseColorTexture?.index ?? -1];
    for (const s of [t?.source, ...Object.values(t?.extensions ?? {}).map((e) => e?.source)]) if (s !== undefined) shown.add(s);
  }
  let outside = false;
  let unknown = false;
  let pixels = 0;
  for (const i of shown) {
    const image = doc.images?.[i];
    let data: Uint8Array | null = null;
    if (image?.uri !== undefined) {
      if (/^data:/i.test(image.uri)) data = decode(image.uri);
      else outside = true;
    } else {
      const w = doc.bufferViews?.[image?.bufferView ?? -1];
      if (!w) throw new BadModel(DAMAGED);
      views.add(image!.bufferView!);
      const u = doc.buffers?.[w.buffer ?? 0]?.uri;
      const from = u === undefined ? bin! : decode(u);
      data = from.subarray(w.byteOffset ?? 0, (w.byteOffset ?? 0) + (w.byteLength ?? 0));
    }
    if (!data) continue;
    const size = imageSize(data);
    if (!size) unknown = true;
    else pixels += Math.max(...size) > MAX_SIDE ? Infinity : size[0] * size[1];
  }
  let bytes = 0;
  for (const i of views) {
    const n = Number(doc.bufferViews?.[i]?.byteLength);
    if (!(n >= 0)) throw new BadModel(DAMAGED);
    bytes += n;
  }
  if (bytes > MAX_VIEWS) throw new BadModel(DAMAGED);
  const heavy = pixels > MAX_PIXELS;
  return {
    images: !outside && !unknown && !heavy,
    notes: heavy ? ['Images trop grandes (plus de 67 millions de pixels au total) : modèle affiché sans elles. Réduisez-les à 2048 pixels pour les voir.']
      : outside ? ['Des images sont rangées hors du fichier : modèle affiché sans images.']
        : unknown ? ['Des images sont dans un format non reconnu : modèle affiché sans images.'] : [],
  };
}

const numbers = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, size: 2 | 3): Float32Array => {
  const out = new Float32Array(a.count * size);
  for (let i = 0; i < a.count; i++) {
    out[size * i] = a.getX(i);
    out[size * i + 1] = a.getY(i);
    if (size === 3) out[3 * i + 2] = a.getZ(i);
  }
  return out;
};

export async function readGltf(bytes: Uint8Array): Promise<Raw> {
  const { doc, bin } = docOf(bytes);
  amounts(doc);
  strip(doc, true);
  const { images, notes } = check(doc, bin);
  const manager = new THREE.LoadingManager();
  // Nothing may be fetched from elsewhere: a file must not tell its author who opened it.
  manager.setURLModifier((url) => (/^(?:data|blob):/i.test(url) ? url : 'data:,'));
  const loader = new GLTFLoader(manager);
  // The loader reads the file again: what was left out above is left out of its copy too.
  loader.register((parser) => {
    strip(parser.json as Doc, images);
    return { name: 'POLIS_strip' };
  });
  let scene: THREE.Object3D;
  try {
    const copy = bytes.slice().buffer;
    scene = (await loader.parseAsync(copy, '')).scene;
  } catch {
    throw new BadModel(DAMAGED);
  }
  scene.updateMatrixWorld(true);
  const parts: Part[] = [];
  const count = counter();
  const known = new Map<THREE.BufferGeometry, Pick<Part, 'position' | 'index' | 'normal' | 'uv'>>();
  const pictures = new Map<THREE.Texture, Picture | null>();
  const pictureOf = (t: THREE.Texture | null): Picture | null => {
    if (!t || t.channel) return null; // only the first set of image coordinates is read
    if (!pictures.has(t)) {
      const bitmap = t.image as ImageBitmap | undefined;
      pictures.set(t, bitmap?.width ? { id: t.uuid, bitmap, wrap: [t.wrapS, t.wrapT], offset: [t.offset.x, t.offset.y], repeat: [t.repeat.x, t.repeat.y], rotation: t.rotation } : null);
    }
    return pictures.get(t)!;
  };
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const p = g.attributes.position;
    if (!p) return;
    const copies = o instanceof THREE.InstancedMesh ? o.count : 1;
    count(Math.max(1, (g.index?.count ?? p.count) / 3) * copies);
    let data = known.get(g);
    if (!data) {
      data = {
        position: numbers(p, 3), index: g.index ? Uint32Array.from(g.index.array) : null,
        normal: g.attributes.normal ? numbers(g.attributes.normal, 3) : null, uv: g.attributes.uv ? numbers(g.attributes.uv, 2) : null,
      };
      known.set(g, data);
    }
    const m = o.material as THREE.MeshStandardMaterial;
    for (let i = 0; i < copies; i++) {
      const at = o.matrixWorld.clone();
      if (o instanceof THREE.InstancedMesh) {
        const one = new THREE.Matrix4();
        o.getMatrixAt(i, one);
        at.multiply(one);
      }
      parts.push({ ...data, matrix: at.elements.slice(), colour: m.color?.getHex() ?? 0xffffff, opacity: m.transparent ? m.opacity : 1, map: data.uv ? pictureOf(m.map) : null });
    }
  });
  if (!parts.length) throw new BadModel('Aucun volume visible dans ce fichier.');
  return { parts, unit: 1, up: 'y', notes };
}
