/** A recorded voice: what kind of file, when and where it was made when it says so. Nothing is transcribed. Pure. */

import { Refused } from '../chat/files/kinds';
import { goodPlace, round7, type LonLat } from './geo';
import { goodTime, toWall, wall } from './time';

export const VOICE_MAX = 60_000_000;
const EXT = /\.(mp3|m4a|wav|ogg|oga|opus|webm|aac)$/i;
export const looksVoice = (name: string, type: string): boolean => EXT.test(name) || type.startsWith('audio/');

const latin = (b: Uint8Array, from: number, to: number) => { let s = ''; for (let i = from; i < Math.min(to, b.length); i++) s += String.fromCharCode(b[i]); return s; };
/** From the content, not from the name. */
export function voiceType(b: Uint8Array): string | null {
  if (latin(b, 0, 3) === 'ID3' || (b[0] === 0xff && (b[1] & 0xe0) === 0xe0 && (b[1] & 6) !== 0)) return 'audio/mpeg';
  if (b[0] === 0xff && (b[1] & 0xf6) === 0xf0) return 'audio/aac';
  if (latin(b, 0, 4) === 'RIFF' && latin(b, 8, 12) === 'WAVE') return 'audio/wav';
  if (latin(b, 0, 4) === 'OggS') return 'audio/ogg';
  if (latin(b, 4, 8) === 'ftyp') return 'audio/mp4';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'audio/webm';
  return null;
}
const GEO = /([+-]\d{1,2}\.\d{3,8})([+-]\d{1,3}\.\d{3,8})(?:[+-]\d+(?:\.\d+)?)?\//;

/** Phones write the hour (world time) and sometimes the place in M4A. The place is then blanked in the copy that is kept. */
export function readVoice(b: Uint8Array): { type: string; at: LonLat | null; time: string | null; world: number | null; clean: Uint8Array } {
  if (b.length > VOICE_MAX) throw new Refused(`Enregistrement trop gros : ${Math.round(b.length / 1e6)} Mo, pour ${VOICE_MAX / 1e6} Mo au plus. Exportez-le en M4A ou en MP3.`);
  const type = voiceType(b);
  if (!type) throw new Refused('Ce fichier n’est pas un enregistrement sonore lisible (MP3, M4A, WAV, OGG, WebM).');
  const out = { type, at: null as LonLat | null, time: null as string | null, world: null as number | null, clean: b };
  if (type !== 'audio/mp4') return out;
  const clean = b.slice();
  // The description stands at the start or at the end of the file, never in the middle of the sound.
  const ranges = b.length > 4_000_000 ? [[0, 2_000_000], [b.length - 2_000_000, b.length]] : [[0, b.length]];
  for (const [from, to] of ranges) {
    const s = latin(b, from, to);
    for (let i = s.indexOf('mvhd'); i >= 0 && out.world === null; i = s.indexOf('mvhd', i + 4)) {
      const v = new DataView(b.buffer, b.byteOffset + from + i + 4);
      if (v.byteLength < 24) break;
      const secs = v.getUint8(0) === 1 ? v.getUint32(4) * 2 ** 32 + v.getUint32(8) : v.getUint32(4);
      const ms = (secs - 2_082_844_800) * 1000;
      if (secs > 2_082_844_800 && ms < 4e12 && goodTime(wall(ms))) { out.world = ms; out.time = toWall(ms); }
    }
    for (const m of s.matchAll(new RegExp(GEO, 'g'))) {
      const at: LonLat = [Number(m[2]), Number(m[1])];
      if (goodPlace(at) && !out.at) out.at = round7(at);
      for (let i = 0; i < m[0].length; i++) if (/\d/.test(m[0][i])) clean[from + m.index + i] = 0x30;
      out.clean = clean;
    }
  }
  return out;
}
