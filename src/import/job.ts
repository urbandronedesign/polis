/** What the two workers do alike: read, leave out what is far away, gather by colour, send back without copying. */

import { bake, type Baked } from './bake';
import { BadModel, DAMAGED, type Raw, type UpAxis } from './raw';
import { dropStray } from './stray';

export interface Ask {
  kind: 'gltf' | 'obj' | '3dm';
  bytes: Uint8Array;
  /** Layers left out, for .3dm. */
  skip: string[];
  /** The parcel in Lambert-93. */
  site: [number, number];
}
export interface Read { baked: Baked; unit: number | null; up: UpAxis; notes: string[]; plain: boolean }
export type Answer = { read: Read } | { error: string };

export function finish(raw: Raw, site?: [number, number]): Read {
  const kept = dropStray(raw, site);
  return { baked: bake(kept), unit: kept.unit, up: kept.up, notes: kept.notes, plain: kept.parts.every((p) => p.colour === 0xffffff && !p.map) };
}

export function serve(read: (ask: Ask) => Promise<Raw>): void {
  const scope = self as unknown as { onmessage: ((e: MessageEvent<Ask>) => void) | null; postMessage(m: Answer, transfer?: Transferable[]): void };
  scope.onmessage = async ({ data }) => {
    try {
      const done = finish(await read(data), data.site);
      const moved = new Set<Transferable>(done.baked.batches.flatMap((b) => [b.position.buffer as ArrayBuffer, b.normal.buffer as ArrayBuffer, b.index.buffer as ArrayBuffer, ...(b.uv ? [b.uv.buffer as ArrayBuffer] : []), ...(b.map ? [b.map.bitmap] : [])]));
      scope.postMessage({ read: done }, [...moved]);
    } catch (e) {
      scope.postMessage({ error: e instanceof BadModel ? e.message : e instanceof RangeError ? 'Modèle trop lourd pour la mémoire de cet ordinateur. Importez le bâtiment seul.' : DAMAGED });
    }
  };
}
