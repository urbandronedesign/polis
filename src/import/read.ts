/** Opens a model file, whatever its format. Each reader is loaded only when a file needs it. */

import { LAYERS } from '../dxf/site';
import type { Answer, Ask, Read } from './job';
import { BadModel, DAMAGED, MAX_FILE, TOO_BIG } from './raw';

export const EXTENSIONS = ['.3dm', '.glb', '.gltf', '.obj', '.blend'] as const;
/** What is kept in the browser: a .blend is kept as the .glb Blender made of it. */
export type Kind = '3dm' | 'gltf' | 'obj';

const SECONDS = 90;

export interface Opened { read: Read; kind: Kind; bytes: Uint8Array }
const s = (n: number) => (n > 1 ? 's' : '');

export async function openFile(name: string, bytes: Uint8Array, site: [number, number], say: (what: string) => void = () => {}, signal?: AbortSignal): Promise<Opened> {
  const ext = /\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? '';
  if (!bytes.length) throw new BadModel('Ce fichier est vide.');
  if (bytes.length > MAX_FILE) throw new BadModel(TOO_BIG);
  if (ext === '.blend') {
    say('Conversion par Blender… (10 s à quelques minutes)');
    const { glb, missing, copies } = await convertBlend(bytes, signal);
    say('Lecture du modèle…');
    const got = await read('gltf', glb, site, signal);
    if (missing) got.notes.push(`${missing} image${s(missing)} hors du .blend : absente${s(missing)}. Dans Blender : Fichier › Données externes › Empaqueter les ressources.`);
    if (copies) got.notes.push(`${copies} copie${s(copies)} faite${s(copies)} par des nœuds de géométrie : absente${s(copies)}, cette version de Blender ne les exporte pas. Ajoutez le nœud « Realize Instances » (rendre les instances réelles).`);
    return { read: got, kind: 'gltf', bytes: glb };
  }
  const kind = ({ '.3dm': '3dm', '.glb': 'gltf', '.gltf': 'gltf', '.obj': 'obj' } as Record<string, Kind>)[ext];
  if (!kind) throw new BadModel(`Format non reconnu. Formats acceptés : ${EXTENSIONS.join(', ')}.`);
  say('Lecture du modèle…');
  return { read: await read(kind, bytes, site, signal), kind, bytes };
}

/** `site`: the parcel in Lambert-93. */
export function read(kind: Kind, bytes: Uint8Array, site: [number, number], signal?: AbortSignal): Promise<Read> {
  return new Promise<Read>((resolve, reject) => {
    if (kind === '3dm' && new TextDecoder('latin1').decode(bytes.subarray(0, 23)) !== '3D Geometry File Format') throw new BadModel(DAMAGED);
    const worker = kind === '3dm' ? new Worker(new URL('./rhino.worker.ts', import.meta.url), { type: 'module' }) : new Worker(new URL('./mesh.worker.ts', import.meta.url), { type: 'module' });
    const end = (f: () => void) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      worker.terminate();
      f();
    };
    const stop = () => end(() => reject(new BadModel('Import annulé.')));
    const timer = setTimeout(() => end(() => reject(new BadModel(`Lecture arrêtée après ${SECONDS} s : ce fichier est trop lourd. Enregistrez le bâtiment seul.`))), SECONDS * 1000);
    signal?.addEventListener('abort', stop, { once: true });
    if (signal?.aborted) return stop();
    worker.onmessage = (e: MessageEvent<Answer>) => {
      const m = e.data;
      end(() => ('read' in m ? resolve(m.read) : reject(new BadModel(m.error))));
    };
    worker.onerror = () => end(() => reject(new BadModel('Le lecteur de modèles s’est arrêté : fichier trop lourd, ou Polis à recharger.')));
    // A copy: the file itself is still to be saved.
    const copy = bytes.slice();
    worker.postMessage({ kind, bytes: copy, site, skip: Object.values(LAYERS).map((l) => l.name) } satisfies Ask, [copy.buffer]);
  });
}

async function convertBlend(bytes: Uint8Array, signal?: AbortSignal): Promise<{ glb: Uint8Array; missing: number; copies: number }> {
  let res: Response;
  try {
    res = await fetch('/api/blender', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes as BodyInit, signal });
  } catch {
    throw new BadModel(signal?.aborted ? 'Import annulé.' : 'Le serveur local de Polis ne répond pas : la conversion par Blender est impossible.');
  }
  if (!res.ok) throw new BadModel((await res.text()).slice(0, 400) || 'La conversion par Blender a échoué.');
  const count = (h: string) => Number(res.headers.get(h)) || 0;
  return { glb: new Uint8Array(await res.arrayBuffer()), missing: count('X-Polis-Missing'), copies: count('X-Polis-Copies') };
}
