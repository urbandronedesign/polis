import { Refused } from '../chat/files/kinds';
import { liftFile, openFile, type Opened } from './open';

export type Answer = { ok: Opened } | { no: string };
self.onmessage = async ({ data }: MessageEvent<{ name: string; bytes: ArrayBuffer }>) => {
  let out: Answer;
  try { const b = new Uint8Array(data.bytes); out = { ok: data.name === '+traits' ? await liftFile(b) : await openFile(data.name, b) }; } catch (e) {
    out = { no: e instanceof Refused ? e.message : 'Fichier abîmé ou trop lourd pour cet ordinateur : il n’a pas pu être lu.' };
  }
  const o = 'ok' in out ? out.ok : null;
  const own = o?.is === 'picture' ? [o.small, o.sheet?.ink, o.sheet?.page].flatMap((s) => (s ? [s.bytes.buffer as ArrayBuffer] : [])) : [];
  postMessage(out, { transfer: own });
};
