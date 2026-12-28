/** Writes a small ZIP, files stored as they are: enough for a Word file, whose pictures are already compressed. */

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n;
});
export function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

export function zip(files: { name: string; data: Uint8Array | string }[]): Uint8Array<ArrayBuffer> {
  const enc = new TextEncoder();
  const all = files.map((f) => ({ name: enc.encode(f.name), data: typeof f.data === 'string' ? enc.encode(f.data) : f.data }));
  const size = all.reduce((s, f) => s + 76 + 2 * f.name.length + f.data.length, 22);
  const out = new Uint8Array(size);
  const v = new DataView(out.buffer);
  let at = 0;
  const list: { name: Uint8Array; crc: number; size: number; from: number }[] = [];
  const common = (p: number, e: (typeof list)[number]) => {
    v.setUint16(p, 20, true);
    v.setUint16(p + 2, 0x800, true); // names in UTF-8
    v.setUint16(p + 8, 0x21, true); // 1 January 1980: the same document gives the same bytes
    v.setUint32(p + 10, e.crc, true);
    v.setUint32(p + 14, e.size, true);
    v.setUint32(p + 18, e.size, true);
    v.setUint16(p + 22, e.name.length, true);
  };
  for (const f of all) {
    const e = { name: f.name, crc: crc32(f.data), size: f.data.length, from: at };
    list.push(e);
    v.setUint32(at, 0x04034b50, true);
    common(at + 4, e);
    out.set(f.name, at + 30);
    out.set(f.data, at + 30 + f.name.length);
    at += 30 + f.name.length + f.data.length;
  }
  const dir = at;
  for (const e of list) {
    v.setUint32(at, 0x02014b50, true);
    v.setUint16(at + 4, 20, true);
    common(at + 6, e);
    v.setUint32(at + 42, e.from, true);
    out.set(e.name, at + 46);
    at += 46 + e.name.length;
  }
  v.setUint32(at, 0x06054b50, true);
  v.setUint16(at + 8, list.length, true);
  v.setUint16(at + 10, list.length, true);
  v.setUint32(at + 12, at - dir, true);
  v.setUint32(at + 16, dir, true);
  return out;
}
