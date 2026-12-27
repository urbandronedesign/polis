/**
 * Looks through a .blend before Blender opens it, and refuses it when it leans on other files: linked libraries, which
 * would be missing anyway, and network paths (\\server\share).
 *
 * This gives a clear message early. It is not what keeps Blender off the network: a path can also be put together inside
 * the file, by geometry nodes, where no search finds it. That is the work of sandbox.ts.
 */

import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import { Writable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createZstdDecompress } from 'node:zlib';

export type Finding = 'not-blend' | 'too-big' | 'library' | 'network';

/** A 100 MB file may unfold to this much. */
const MAX_UNFOLDED = 1024 ** 3;
/** Two backslashes, or a mix, then a readable name to the end of a text. Eight letters at least: pixels and coordinates give shorter ones by chance.
 *  Not after a letter or a colon: C:\\Users\\x is how a script inside the file writes a path of this computer. */
const NETWORK = /(?<![\w:.)\x80-\xff-])(?:\\[\\/]|\/\\)[\x20-\x7e\x80-\xff]{8,1000}\x00/;
const NETWORK_WIDEST = 1010;

export async function scanBlend(file: string, signal?: AbortSignal): Promise<Finding | null> {
  const head = Buffer.alloc(4);
  const f = await open(file);
  try {
    await f.read(head, 0, 4, 0);
  } finally {
    await f.close();
  }
  const unfold = head.readUInt32BE(0) === 0x28b52ffd ? createZstdDecompress() : head.readUInt16BE(0) === 0x1f8b ? createGunzip() : null;

  let found: Finding | null = null;
  let total = 0;
  let tail = '';
  // Blocks: a header, then its bytes. `skip`: bytes left of the current one.
  let rest: Buffer = Buffer.alloc(0);
  let skip = 0;
  let header = 0;
  let ended = false;
  let wide = false;

  function blocks(chunk: Buffer): void {
    if (ended) return;
    if (!rest.length && skip >= chunk.length) { skip -= chunk.length; return; }
    let b = rest.length ? Buffer.concat([rest, chunk]) : chunk;
    rest = Buffer.alloc(0);
    if (!header) {
      if (b.length < 17) { rest = b; return; }
      const text = b.toString('latin1', 0, 17);
      // Up to Blender 4: BLENDER-v405. Since 5: BLENDER17-01v0502.
      const old = /^BLENDER([_-])v\d{3}/.exec(text);
      if (old) { header = old[1] === '-' ? 24 : 20; b = b.subarray(12); }
      else if (/^BLENDER17-01v\d{4}/.test(text)) { header = 32; wide = true; b = b.subarray(17); }
      else { found = 'not-blend'; return; }
    }
    for (;;) {
      if (skip >= b.length) { skip -= b.length; return; }
      b = b.subarray(skip);
      skip = 0;
      if (b.length < header) { rest = Buffer.from(b); return; }
      const code = b.toString('latin1', 0, 4);
      if (code === 'ENDB') { ended = true; return; }
      const size = wide ? Number(b.readBigInt64LE(16)) : b.readInt32LE(4);
      if (!(size >= 0 && size <= MAX_UNFOLDED)) { found = 'not-blend'; return; }
      if (code === 'LI\0\0') { found = 'library'; return; }
      skip = header + size;
    }
  }

  const sink = new Writable({
    write(chunk: Buffer, _enc, done) {
      total += chunk.length;
      if (total > MAX_UNFOLDED) found = 'too-big';
      if (!found) blocks(chunk);
      if (!found) {
        const text = tail + chunk.toString('latin1');
        if (NETWORK.test(text)) found = 'network';
        tail = text.slice(-NETWORK_WIDEST);
      }
      done(found ? new Error('found') : null);
    },
  });
  try {
    if (unfold) await pipeline(createReadStream(file), unfold, sink, { signal });
    else await pipeline(createReadStream(file), sink, { signal });
  } catch (e) {
    if (found) return found;
    if (signal?.aborted) throw e;
    return 'not-blend'; // cannot be unfolded: Blender is not asked to try
  }
  return ended ? null : 'not-blend';
}
