/** Reads a .3dm away from the page: it stays usable, and the memory is given back when this stops. */

import rhino3dm from 'rhino3dm';
import wasm from 'rhino3dm/rhino3dm.wasm?url';
import { BadModel, DAMAGED } from './raw';
import { read3dm } from './rhino';

const scope = self as unknown as { onmessage: ((e: MessageEvent<{ bytes: Uint8Array; skip: string[] }>) => void) | null; postMessage(m: unknown, transfer?: Transferable[]): void };

scope.onmessage = async ({ data: { bytes, skip } }) => {
  let rhino;
  try {
    rhino = await rhino3dm({ locateFile: () => wasm });
  } catch {
    return scope.postMessage({ error: 'Le lecteur de fichiers Rhino n’a pas pu démarrer. Rechargez Polis.' });
  }
  try {
    const raw = read3dm(rhino, bytes, skip);
    const buffers = new Set(raw.parts.flatMap((p) => [p.position, p.index, p.normal].flatMap((a) => (a ? [a.buffer as ArrayBuffer] : []))));
    scope.postMessage({ raw }, [...buffers]);
  } catch (e) {
    scope.postMessage({ error: e instanceof BadModel ? e.message : DAMAGED });
  }
};
