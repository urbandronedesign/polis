/** glTF 2.0 (.glb, .gltf in one file). Metres and Y up, always: the format says so. */

import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { BadModel, counter, DAMAGED, type Part, type Raw } from './raw';

interface Doc {
  asset?: { version?: string };
  scenes?: { nodes?: number[] }[];
  nodes?: { children?: number[] }[];
  accessors?: { count?: number }[];
  buffers?: { uri?: string; byteLength?: number }[];
  images?: { uri?: string }[];
  extensionsRequired?: string[];
}
const list = <T>(v: T[] | undefined): T[] => (Array.isArray(v) ? v : []);
const MAX_COUNT = 20_000_000;

function docOf(bytes: Uint8Array): { doc: Doc; binary: boolean } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let json = bytes;
  const binary = bytes.length > 20 && v.getUint32(0, true) === 0x46546c67;
  if (binary) {
    const size = v.getUint32(12, true);
    if (v.getUint32(4, true) !== 2 || v.getUint32(8, true) > bytes.length || v.getUint32(16, true) !== 0x4e4f534a || 20 + size > bytes.length) throw new BadModel(DAMAGED);
    json = bytes.subarray(20, 20 + size);
  }
  try {
    const doc = JSON.parse(new TextDecoder().decode(json)) as Doc;
    if (typeof doc === 'object' && doc && doc.asset?.version?.startsWith('2')) return { doc, binary };
  } catch { /* below */ }
  throw new BadModel(DAMAGED);
}

/** The loader trusts the file: what could make it run for ever, fill the memory or go online is refused first. */
function check(doc: Doc, binary: boolean): string[] {
  const packed = list(doc.extensionsRequired).filter((e) => /draco|meshopt|basisu/i.test(e));
  if (packed.length) throw new BadModel('Ce glTF est compressé (Draco, Meshopt ou KTX2). Exportez-le de nouveau sans compression.');
  list(doc.buffers).forEach((b, i) => {
    if (b.uri === undefined ? !(binary && i === 0) : !/^data:/i.test(b.uri)) throw new BadModel('Ce .gltf a besoin d’autres fichiers (.bin). Exportez en « glTF binaire (.glb) », qui tient en un seul fichier.');
  });
  if (list(doc.accessors).some((a) => !(Number(a.count) >= 0 && Number(a.count) <= MAX_COUNT))) throw new BadModel(DAMAGED);
  // Each node has one parent at most: no loop, and no object repeated without end.
  const nodes = list(doc.nodes);
  const seen = new Set<number>();
  for (const c of nodes.flatMap((n) => list(n.children))) {
    if (seen.has(c) || !nodes[c]) throw new BadModel(DAMAGED);
    seen.add(c);
  }
  if (list(doc.scenes).some((s) => list(s.nodes).some((n) => seen.has(n) || !nodes[n]))) throw new BadModel(DAMAGED);
  return list(doc.images).some((i) => i.uri !== undefined && !/^data:/i.test(i.uri)) ? ['Des images sont rangées hors du fichier : ces textures manquent.'] : [];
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
  const { doc, binary } = docOf(bytes);
  const notes = check(doc, binary);
  const manager = new THREE.LoadingManager();
  // Nothing may be fetched from elsewhere: a file must not tell its author who opened it.
  manager.setURLModifier((url) => (/^(?:data|blob):/i.test(url) ? url : 'data:,'));
  let scene: THREE.Object3D;
  try {
    const copy = bytes.slice().buffer;
    scene = (await new GLTFLoader(manager).parseAsync(copy, '')).scene;
  } catch {
    throw new BadModel(DAMAGED);
  }
  scene.updateMatrixWorld(true);
  const parts: Part[] = [];
  const count = counter();
  const known = new Map<THREE.BufferGeometry, Pick<Part, 'position' | 'index' | 'normal' | 'uv'>>();
  scene.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const g = o.geometry as THREE.BufferGeometry;
    const p = g.attributes.position;
    if (!p) return;
    const copies = o instanceof THREE.InstancedMesh ? o.count : 1;
    count(((g.index?.count ?? p.count) / 3) * copies);
    let data = known.get(g);
    if (!data) {
      data = {
        position: numbers(p, 3), index: g.index ? Uint32Array.from(g.index.array) : null,
        normal: g.attributes.normal ? numbers(g.attributes.normal, 3) : null, uv: g.attributes.uv ? numbers(g.attributes.uv, 2) : null,
      };
      known.set(g, data);
    }
    const m = o.material as THREE.MeshStandardMaterial;
    const map = m.map?.image ? m.map : null;
    for (let i = 0; i < copies; i++) {
      const at = o.matrixWorld.clone();
      if (o instanceof THREE.InstancedMesh) {
        const one = new THREE.Matrix4();
        o.getMatrixAt(i, one);
        at.multiply(one);
      }
      parts.push({ ...data, matrix: at.elements.slice(), colour: m.color?.getHex() ?? 0xffffff, opacity: m.transparent ? m.opacity : 1, map });
    }
  });
  scene.traverse((o) => {
    if (o instanceof THREE.Mesh) {
      o.geometry.dispose();
      (o.material as THREE.Material).dispose();
    }
  });
  if (!parts.length) throw new BadModel('Aucun volume visible dans ce fichier.');
  return { parts, unit: 1, up: 'y', notes };
}
