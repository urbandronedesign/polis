/** Opens a model file, whatever its format. Each reader is loaded only when a file needs it. */

import { LAYERS } from '../dxf/site';
import { BadModel, DAMAGED, MAX_FILE, TOO_BIG, type Raw } from './raw';

export const EXTENSIONS = ['.3dm', '.glb', '.gltf', '.obj', '.blend'] as const;
/** What is kept in the browser: a .blend is kept as the .glb Blender made of it. */
export type Kind = '3dm' | 'gltf' | 'obj';

const RHINO_SECONDS = 90;

export interface Opened { raw: Raw; kind: Kind; bytes: Uint8Array }

export async function openFile(name: string, bytes: Uint8Array, say: (what: string) => void = () => {}, signal?: AbortSignal): Promise<Opened> {
  const ext = /\.[^.]+$/.exec(name.toLowerCase())?.[0] ?? '';
  if (!bytes.length) throw new BadModel('Ce fichier est vide.');
  if (bytes.length > MAX_FILE) throw new BadModel(TOO_BIG);
  if (ext === '.blend') {
    say('Conversion par Blender… (10 s à 2 min)');
    const { glb, missing } = await convertBlend(bytes, signal);
    const raw = await read('gltf', glb);
    if (missing) raw.notes.push(`${missing} image${missing > 1 ? 's' : ''} ou fichier${missing > 1 ? 's' : ''} lié${missing > 1 ? 's' : ''} hors du .blend : absent${missing > 1 ? 's' : ''}. Dans Blender : Fichier › Données externes › Empaqueter les ressources.`);
    return { raw, kind: 'gltf', bytes: glb };
  }
  const kind = ({ '.3dm': '3dm', '.glb': 'gltf', '.gltf': 'gltf', '.obj': 'obj' } as Record<string, Kind>)[ext];
  if (!kind) throw new BadModel(`Format non reconnu. Formats acceptés : ${EXTENSIONS.join(', ')}.`);
  say('Lecture du modèle…');
  return { raw: await read(kind, bytes, signal), kind, bytes };
}

export async function read(kind: Kind, bytes: Uint8Array, signal?: AbortSignal): Promise<Raw> {
  if (kind === '3dm') {
    if (new TextDecoder('latin1').decode(bytes.subarray(0, 23)) !== '3D Geometry File Format') throw new BadModel(DAMAGED);
    return readRhino(bytes, signal);
  }
  if (kind === 'gltf') return (await import('./gltf')).readGltf(bytes);
  return (await import('./obj')).readObj(new TextDecoder().decode(bytes));
}

function readRhino(bytes: Uint8Array, signal?: AbortSignal): Promise<Raw> {
  return new Promise<Raw>((resolve, reject) => {
    const worker = new Worker(new URL('./rhino.worker.ts', import.meta.url), { type: 'module' });
    const end = (f: () => void) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', stop);
      worker.terminate();
      f();
    };
    const stop = () => end(() => reject(new BadModel('Import annulé.')));
    const timer = setTimeout(() => end(() => reject(new BadModel('Lecture arrêtée : ce fichier Rhino est trop lourd. Enregistrez le bâtiment seul.'))), RHINO_SECONDS * 1000);
    signal?.addEventListener('abort', stop, { once: true });
    worker.onmessage = (e: MessageEvent<{ raw: Raw } | { error: string }>) => {
      const m = e.data;
      end(() => ('raw' in m ? resolve(m.raw) : reject(new BadModel(m.error))));
    };
    worker.onerror = () => end(() => reject(new BadModel('Le lecteur de fichiers Rhino n’a pas pu démarrer. Rechargez Polis.')));
    // A copy: the file itself is still to be saved.
    const copy = bytes.slice();
    worker.postMessage({ bytes: copy, skip: Object.values(LAYERS).map((l) => l.name) }, [copy.buffer]);
  });
}

async function convertBlend(bytes: Uint8Array, signal?: AbortSignal): Promise<{ glb: Uint8Array; missing: number }> {
  let res: Response;
  try {
    res = await fetch('/api/blender', { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: bytes as BodyInit, signal });
  } catch {
    throw new BadModel(signal?.aborted ? 'Import annulé.' : 'Le serveur local de Polis ne répond pas : la conversion par Blender est impossible.');
  }
  if (!res.ok) throw new BadModel((await res.text()).slice(0, 400) || 'La conversion par Blender a échoué.');
  return { glb: new Uint8Array(await res.arrayBuffer()), missing: Number(res.headers.get('X-Polis-Missing')) || 0 };
}
