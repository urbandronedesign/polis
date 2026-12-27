import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { checkScan, MAX_SPLATS, webpSize, zip, zipEntries, crc32 } from './check';
import { sha256 } from './sha256';

const PROPS = ['x', 'y', 'z', 'f_dc_0', 'f_dc_1', 'f_dc_2', 'opacity', 'scale_0', 'scale_1', 'scale_2', 'rot_0', 'rot_1', 'rot_2', 'rot_3'];
function ply({ count = 5, said = count, props = PROPS, format = 'binary_little_endian', extra = '', eol = '\n', x = 1 }: { count?: number; said?: number; props?: string[]; format?: string; extra?: string; eol?: string; x?: number } = {}): File {
  const head = ['ply', `format ${format} 1.0`, `element vertex ${said}`, ...props.map((p) => `property float ${p}`), ...(extra ? [extra] : []), 'end_header', ''].join(eol);
  return new File([head, new Float32Array(count * props.length).map((_, i) => (i % props.length < 3 ? x : 1))], 'scan.ply');
}
function webp(w: number, h: number): Uint8Array {
  const b = new Uint8Array(40);
  b.set(new TextEncoder().encode('RIFF'), 0);
  b.set(new TextEncoder().encode('WEBPVP8L'), 8);
  const [a, c] = [w - 1, h - 1];
  b.set([0x2f, a & 255, (a >> 8) | ((c & 3) << 6), (c >> 2) & 255, c >> 10], 20);
  return b;
}
const BOOK = Array.from({ length: 256 }, (_, i) => i / 100);
const META = {
  version: 3, count: 100, means: { mins: [-1, -1, -1], maxs: [1, 1, 1], files: ['means_l.webp', 'means_u.webp'] },
  scales: { codebook: BOOK, files: ['scales.webp'] }, quats: { files: ['quats.webp'] }, sh0: { codebook: BOOK, files: ['sh0.webp'] },
};
const names = ['means_l.webp', 'means_u.webp', 'scales.webp', 'quats.webp', 'sh0.webp'];
const pictures = (w = 12, h = 12) => names.map((n) => [n, webp(w, h)] as [string, Uint8Array]);
const text = (v: unknown) => new TextEncoder().encode(typeof v === 'string' ? v : JSON.stringify(v));
const sog = (meta: unknown = META, files = pictures(), folder = '') => new File([zip(new Map([['meta.json', text(meta)] as [string, Uint8Array], ...files].map(([n, data]) => [folder + n, { data, crc: crc32(data) }])))], 'scan.sog');
const refused = (f: File | File[], why: RegExp) => expect(checkScan([f].flat())).rejects.toThrow(why);

describe('PLY', () => {
  it('accepts a splat file and reads its count', async () => {
    expect(await checkScan([ply()])).toMatchObject({ kind: 'ply', count: 5, wide: false });
    expect((await checkScan([ply({ x: 80 })])).wide).toBe(true);
  });
  it('accepts a compressed one', async () => {
    const head = ['ply', 'format binary_little_endian 1.0', 'element chunk 2', ...['min_x', 'min_y', 'min_z', 'max_x', 'max_y', 'max_z'].map((p) => `property float ${p}`),
      'element vertex 300', ...['position', 'rotation', 'scale', 'color'].map((p) => `property uint packed_${p}`), 'end_header', ''].join('\n');
    const file = (short: number) => new File([head, new Float32Array(12), new Uint32Array(1200 - short)], 'a.compressed.ply');
    expect(await checkScan([file(0)])).toMatchObject({ kind: 'ply', count: 300 });
    await refused(file(1), /incomplet/);
  });
  it('says what else it is', async () => {
    await refused(ply({ props: ['x', 'y', 'z', 'red'] }), /nuage de points/);
    await refused(ply({ props: ['x', 'y', 'z'], extra: 'element face 3\nproperty list uchar int vertex_indices' }), /maillage/);
    await refused(ply({ format: 'ascii' }), /binaire/);
    await refused(ply({ eol: '\r\n' }), /Windows/);
    await refused(new File(['hello, this is not a scan at all'], 'a.ply'), /ni un PLY/);
  });
  it('compares the count with the real size before asking for memory', async () => {
    await refused(ply({ said: 6 }), /incomplet/);
    await refused(ply({ said: MAX_SPLATS[0] + 1 }), /millions/);
    const rest = (k: number) => [...PROPS, ...Array.from({ length: k }, (_, i) => `f_rest_${i}`)];
    await refused(ply({ said: 3_000_001, props: rest(45) }), /3 bandes.*accepte 3 ainsi, 6 sans/);
    await refused(ply({ said: 3_000_001, props: rest(24) }), /2 bandes/);
    await refused(ply({ said: 5_000_001, props: rest(9) }), /1 bande d/);
    await refused(ply({ said: 3_000_001 }), /incomplet/);
    await refused(ply({ said: 0 }), /impossible/);
    await refused(ply({ said: 999999999999 }), /millions/);
    await refused(ply({ x: NaN }), /nombres/);
  });
  it('wants the end of the header alone on its line, as the library takes the first it sees', async () => {
    const file = (hidden: string) => new File([`ply\nformat binary_little_endian 1.0\n${hidden}\nelement vertex 5\n${PROPS.map((p) => `property float ${p}\n`).join('')}end_header\n`, new Float32Array(5 * PROPS.length).fill(1)], 'a.ply');
    expect(await checkScan([file('comment plain')])).toMatchObject({ count: 5 });
    await refused(file('comment end_header'), /en-tête/);
    await refused(file('comment end_header and more'), /en-tête/);
  });
  it('refuses splats that cannot exist when they are more than a few', async () => {
    const file = (rows: number, spoil: (row: Float32Array, i: number) => void) => {
      const all = Array.from({ length: rows }, (_, i) => { const r = new Float32Array([i % 20, 1, 1, 0, 0, 0, 2, -3, -3, -3, 1, 0, 0, 0]); spoil(r, i); return r; });
      return new File([['ply', 'format binary_little_endian 1.0', `element vertex ${rows}`, ...PROPS.map((p) => `property float ${p}`), 'end_header', ''].join('\n'), ...all], 'a.ply');
    };
    const every = (k: number, at: number, v: number) => file(1000, (r, i) => { if (i % k === 0) r[at] = v; });
    for (const [at, v] of [[0, NaN], [6, NaN], [7, NaN], [8, Infinity], [9, 80], [11, NaN]]) {
      await refused(every(10, at, v), /10 % des splats|11 % des splats/);
      expect((await checkScan([every(40, at, v)])).count).toBe(1000);
    }
    await refused(file(100, (r) => { r[10] = 0; }), /100 %/); // a rotation of nothing
    expect((await checkScan([file(100, (r) => { r[6] = Infinity; r[7] = -Infinity; })])).count).toBe(100); // opaque, flat
    expect((await checkScan([file(100, (r) => { r[0] *= 10_000; r[7] = r[8] = Math.log(300); })])).count).toBe(100); // in millimetres
  });
});

describe('SOG', () => {
  it('accepts it, in a folder or not, and keeps only its own files', async () => {
    const got = await checkScan([sog(META, [...pictures(), ['../../evil.exe', text('x')]], 'scan/')]);
    expect(got).toMatchObject({ kind: 'sog', count: 100 });
    expect((await zipEntries(got.data)).map((e) => e.name)).toEqual(['meta.json', ...names]);
  });
  it('accepts separate files', async () => {
    const all = [new File([JSON.stringify(META)], 'meta.json'), ...pictures().map(([n, b]) => new File([b as Uint8Array<ArrayBuffer>], n))];
    expect((await checkScan(all)).count).toBe(100);
    await refused(all.slice(0, -1), /manque sh0/);
  });
  it('refuses paths, bombs and lies', async () => {
    await refused(sog({ ...META, quats: { files: ['../quats.webp'] } }), /nom d’image/);
    await refused(sog({ ...META, quats: { files: ['sh0.webp'] } }), /deux fois/);
    await refused(sog(META, pictures(16000, 16000)), /se déploierait/);
    await refused(sog(META, pictures(4, 4)), /trop petite/);
    // A small count cannot come with heavy images, whatever the archive or the picture say.
    const padded = pictures().map(([k, d]) => { const b = new Uint8Array(110_000); b.set(d); return [k, b] as [string, Uint8Array]; });
    await refused(sog(META, padded), /taille impossible/);
    await refused([new File([JSON.stringify(META)], 'meta.json'), ...padded.map(([k, b]) => new File([b as Uint8Array<ArrayBuffer>], k))], /taille impossible/);
    await refused(sog({ ...META, count: 1e9 }), /millions/);
    await refused(sog({ ...META, version: 4 }), /plus récente/);
    await refused(sog('{oops'), /illisible/);
    await refused(sog({ ...META, scales: { ...META.scales, codebook: BOOK.slice(1) } }), /impossibles/);
    await refused(sog({ ...META, sh0: { ...META.sh0, codebook: BOOK.map((v, i) => (i ? v : 1e300)) } }), /impossibles/);
    await refused(sog({ ...META, means: { ...META.means, maxs: [1, 700, 1] } }), /étendue/);
  });
  it('counts the bands of harmonics, and refuses a table larger than any real one', async () => {
    const more = (w: number, h: number) => sog({ ...META, shN: { codebook: BOOK, files: ['c.webp', 'l.webp'] } }, [...pictures(), ['c.webp', webp(w, h)], ['l.webp', webp(12, 12)]]);
    expect((await checkScan([more(960, 1024)])).count).toBe(100);
    await refused(more(960, 4000), /se déploierait/);
    await refused(more(1000, 16), /impossibles/);
    const many = { ...META, count: 3_500_000, shN: { codebook: BOOK, files: ['c.webp', 'l.webp'] } };
    await refused(sog(many, [...pictures(1900, 1900), ['c.webp', webp(960, 1024)], ['l.webp', webp(1900, 1900)]]), /3 bandes/);
  });
  it('refuses what is not a SOG at all', async () => {
    await refused(new File([new Uint8Array(await sog().arrayBuffer()).slice(0, 300)], 'a.sog'), /illisible/);
  });
  it('stops a file that inflates past its announced size', async () => {
    const big = new Blob([new Uint8Array(5_000_000)]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    const body = new Uint8Array(await new Response(big).arrayBuffer());
    // Stored by our own writer, then marked as deflated with a false size.
    const b = new Uint8Array(await zip(new Map([['meta.json', { data: body, crc: 0 }]])).arrayBuffer());
    const v = new DataView(b.buffer);
    const dir = v.getUint32(b.length - 6, true);
    v.setUint16(dir + 10, 8, true);
    v.setUint32(dir + 24, 1000, true);
    await refused(new File([b], 'a.sog'), /différente/);
  });
  it('reads WebP sizes', () => {
    expect(webpSize(webp(1395, 4001))).toEqual([1395, 4001]);
    expect(webpSize(new Uint8Array(40))).toBeNull();
  });
});

it('hashes like everybody else, by pieces of any size', () => {
  for (const n of [0, 3, 55, 56, 63, 64, 65, 1000, 100_003]) {
    const b = Uint8Array.from({ length: n }, (_, i) => (i * 31) & 255);
    const h = sha256();
    for (let i = 0; i < n; i += 777) h.add(b.subarray(i, i + 777));
    expect(h.end()).toBe(createHash('sha256').update(b).digest('hex'));
  }
});
