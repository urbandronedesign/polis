/** SHA-256 piece by piece: a scan can be larger than what the browser hashes at once, and crypto.subtle is missing on the lab's plain http address. */

const K = new Uint32Array(64);
const START = new Uint32Array(8);
{
  let n = 0;
  for (let c = 2; n < 64; c++) {
    let prime = true;
    for (let d = 2; d * d <= c; d++) if (c % d === 0) { prime = false; break; }
    if (!prime) continue;
    const part = (v: number) => ((v - Math.floor(v)) * 4294967296) >>> 0;
    if (n < 8) START[n] = part(Math.sqrt(c));
    K[n++] = part(Math.cbrt(c));
  }
}

export function sha256() {
  const h = START.slice();
  const w = new Int32Array(64);
  const rest = new Uint8Array(64);
  let held = 0;
  let total = 0;
  function block(b: Uint8Array, o: number): void {
    for (let i = 0; i < 16; i++, o += 4) w[i] = (b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3];
    for (let i = 16; i < 64; i++) {
      const [x, y] = [w[i - 15], w[i - 2]];
      w[i] = (w[i - 16] + w[i - 7] + (((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3)) + (((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10))) | 0;
    }
    let [a, b1, c, d, e, f, g, q] = h;
    for (let i = 0; i < 64; i++) {
      const s = (q + (((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7))) + ((e & f) ^ (~e & g)) + K[i] + w[i]) | 0;
      const t = ((((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10))) + ((a & b1) ^ (a & c) ^ (b1 & c))) | 0;
      q = g; g = f; f = e; e = (d + s) | 0; d = c; c = b1; b1 = a; a = (s + t) | 0;
    }
    h[0] += a; h[1] += b1; h[2] += c; h[3] += d; h[4] += e; h[5] += f; h[6] += g; h[7] += q;
  }
  const add = (b: Uint8Array): void => {
    total += b.length;
    let o = 0;
    if (held) {
      o = Math.min(64 - held, b.length);
      rest.set(b.subarray(0, o), held);
      held += o;
      if (held < 64) return;
      block(rest, 0);
      held = 0;
    }
    for (; o + 64 <= b.length; o += 64) block(b, o);
    rest.set(b.subarray(o));
    held = b.length - o;
  };
  return {
    add,
    end(): string {
      const bits = total * 8;
      const tail = new Uint8Array(((held + 8) >> 6 << 6) + 64 - held);
      tail[0] = 0x80;
      const v = new DataView(tail.buffer);
      v.setUint32(tail.length - 8, Math.floor(bits / 4294967296));
      v.setUint32(tail.length - 4, bits >>> 0);
      add(tail);
      return [...h].map((x) => x.toString(16).padStart(8, '0')).join('');
    },
  };
}
