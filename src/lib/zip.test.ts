import { describe, it, expect } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { parseEocd, parseCentralDirectory, pickReglementEntry, localDataOffset } from './zip';

// --- build a minimal, valid ZIP in-memory to parse ---
interface F { name: string; data: Buffer; deflate: boolean }

function makeZip(files: F[]): { zip: Buffer; localOffsets: number[] } {
  const locals: Buffer[] = [];
  const centrals: Buffer[] = [];
  const localOffsets: number[] = [];
  let offset = 0;

  for (const f of files) {
    const method = f.deflate ? 8 : 0;
    const body = f.deflate ? deflateRawSync(f.data) : f.data;
    const nameBuf = Buffer.from(f.name, 'utf-8');

    const lfh = Buffer.alloc(30);
    lfh.writeUInt32LE(0x04034b50, 0);
    lfh.writeUInt16LE(20, 4);
    lfh.writeUInt16LE(method, 8);
    lfh.writeUInt32LE(0, 14); // crc (ignored by parser)
    lfh.writeUInt32LE(body.length, 18);
    lfh.writeUInt32LE(f.data.length, 22);
    lfh.writeUInt16LE(nameBuf.length, 26);
    lfh.writeUInt16LE(0, 28);
    localOffsets.push(offset);
    const local = Buffer.concat([lfh, nameBuf, body]);
    locals.push(local);

    const cdh = Buffer.alloc(46);
    cdh.writeUInt32LE(0x02014b50, 0);
    cdh.writeUInt16LE(20, 6);
    cdh.writeUInt16LE(method, 10);
    cdh.writeUInt32LE(body.length, 20);
    cdh.writeUInt32LE(f.data.length, 24);
    cdh.writeUInt16LE(nameBuf.length, 28);
    cdh.writeUInt32LE(offset, 42);
    centrals.push(Buffer.concat([cdh, nameBuf]));

    offset += local.length;
  }

  const cd = Buffer.concat(centrals);
  const cdOffset = offset;
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(cd.length, 12);
  eocd.writeUInt32LE(cdOffset, 16);

  return { zip: Buffer.concat([...locals, cd, eocd]), localOffsets };
}

const FILES: F[] = [
  { name: 'pack/Pieces_ecrites/2_Rapport/rapport.pdf', data: Buffer.from('R'.repeat(100)), deflate: true },
  { name: 'pack/Pieces_ecrites/3_Reglement/244400404_reglement_20260518.pdf', data: Buffer.from('LE REGLEMENT'.repeat(500)), deflate: true },
  { name: 'pack/Pieces_ecrites/3_Reglement/244400404_prescription_20260518.pdf', data: Buffer.from('P'.repeat(200)), deflate: true },
  { name: 'pack/Pieces_ecrites/4_Annexes/annexe_reglement.pdf', data: Buffer.from('A'.repeat(50)), deflate: false },
];

describe('zip parsing', () => {
  const { zip, localOffsets } = makeZip(FILES);

  it('parses the EOCD (central-directory offset + size)', () => {
    const eocd = parseEocd(zip);
    expect(eocd).not.toBeNull();
    expect(eocd!.totalEntries).toBe(4);
    expect(eocd!.needsZip64).toBe(false);
  });

  it('parses all central-directory entries', () => {
    const eocd = parseEocd(zip)!;
    const cd = zip.subarray(eocd.cdOffset, eocd.cdOffset + eocd.cdSize);
    const entries = parseCentralDirectory(cd);
    expect(entries).toHaveLength(4);
    expect(entries.map((e) => e.name)).toContain('pack/Pieces_ecrites/3_Reglement/244400404_reglement_20260518.pdf');
    // local header offsets match what we wrote
    entries.forEach((e, i) => expect(e.localHeaderOffset).toBe(localOffsets[i]));
  });

  it('picks the main règlement (not prescription, rapport or annexe)', () => {
    const eocd = parseEocd(zip)!;
    const entries = parseCentralDirectory(zip.subarray(eocd.cdOffset, eocd.cdOffset + eocd.cdSize));
    const reg = pickReglementEntry(entries);
    expect(reg?.name).toContain('3_Reglement/244400404_reglement_20260518.pdf');
    expect(reg?.name).not.toContain('prescription');
  });

  it('computes the data offset from a local header', () => {
    const eocd = parseEocd(zip)!;
    const entries = parseCentralDirectory(zip.subarray(eocd.cdOffset, eocd.cdOffset + eocd.cdSize));
    const reg = pickReglementEntry(entries)!;
    const lh = zip.subarray(reg.localHeaderOffset, reg.localHeaderOffset + 40);
    const dataStart = localDataOffset(lh, reg.localHeaderOffset);
    // the compressed bytes at dataStart, inflated, are our original content
    const { inflateRawSync } = require('node:zlib');
    const comp = zip.subarray(dataStart, dataStart + reg.compSize);
    expect(inflateRawSync(comp).toString()).toBe('LE REGLEMENT'.repeat(500));
  });

  it('returns null when no règlement PDF is present', () => {
    const { zip: z2 } = makeZip([{ name: 'pack/plan_zonage.pdf', data: Buffer.from('x'), deflate: false }]);
    const eocd = parseEocd(z2)!;
    const entries = parseCentralDirectory(z2.subarray(eocd.cdOffset, eocd.cdOffset + eocd.cdSize));
    expect(pickReglementEntry(entries)).toBeNull();
  });
});

describe('pickReglementEntry with the name given by the GPU', () => {
  const entry = (name: string, uncompSize: number) => ({ name, uncompSize, method: 8, crc: 0, compSize: 1, localHeaderOffset: 0 });
  const entries = [entry('p/3_Reglement/1_reglement_UA.pdf', 10), entry('p/3_Reglement/1_reglement_N.pdf', 99)];
  it('takes that file, else the largest', () => {
    expect(pickReglementEntry(entries, '1_reglement_UA.pdf')?.uncompSize).toBe(10);
    expect(pickReglementEntry(entries, 'other.pdf')?.uncompSize).toBe(99);
  });
});
