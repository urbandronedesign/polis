/**
 * Minimal, pure ZIP directory parsing (no I/O, no decompression) — enough to
 * locate one file inside a large archive read over HTTP Range. Used to pull the
 * règlement PDF out of a ~2 GB GPU PLU archive without downloading the whole ZIP.
 *
 * Handles the standard (non-ZIP64) End-Of-Central-Directory + central directory,
 * which covers PLU packs (< 4 GB, < 65535 entries). Unit-tested (zip.test.ts).
 */

const EOCD_SIG = 0x06054b50; // PK\x05\x06
const CDH_SIG = 0x02014b50; // PK\x01\x02

function u16(b: Uint8Array, o: number): number {
  return b[o] | (b[o + 1] << 8);
}
function u32(b: Uint8Array, o: number): number {
  // >>> 0 keeps it unsigned (offsets can exceed 2^31).
  return (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;
}

export interface Eocd {
  cdOffset: number;
  cdSize: number;
  totalEntries: number;
  /** True when the standard fields are maxed out → the archive needs ZIP64. */
  needsZip64: boolean;
}

/** Parse the EOCD from a buffer that contains the tail of the archive. */
export function parseEocd(tail: Uint8Array): Eocd | null {
  // Scan backwards for the EOCD signature (there may be a trailing comment).
  for (let i = tail.length - 22; i >= 0; i--) {
    if (u32(tail, i) === EOCD_SIG) {
      const totalEntries = u16(tail, i + 10);
      const cdSize = u32(tail, i + 12);
      const cdOffset = u32(tail, i + 16);
      const needsZip64 =
        cdOffset === 0xffffffff || cdSize === 0xffffffff || totalEntries === 0xffff;
      return { cdOffset, cdSize, totalEntries, needsZip64 };
    }
  }
  return null;
}

export interface CdEntry {
  name: string;
  /** Compression method: 0 = stored, 8 = deflate. */
  method: number;
  /** CRC-32 of the uncompressed data, as the archive says it. */
  crc: number;
  compSize: number;
  uncompSize: number;
  localHeaderOffset: number;
}

/** Parse central-directory records from a buffer holding the whole CD. */
export function parseCentralDirectory(cd: Uint8Array): CdEntry[] {
  const out: CdEntry[] = [];
  let p = 0;
  const dec = new TextDecoder('utf-8');
  while (p + 46 <= cd.length && u32(cd, p) === CDH_SIG) {
    const method = u16(cd, p + 10);
    const crc = u32(cd, p + 16);
    const compSize = u32(cd, p + 20);
    const uncompSize = u32(cd, p + 24);
    const nlen = u16(cd, p + 28);
    const elen = u16(cd, p + 30);
    const clen = u16(cd, p + 32);
    const localHeaderOffset = u32(cd, p + 42);
    const name = dec.decode(cd.subarray(p + 46, p + 46 + nlen));
    out.push({ name, method, crc, compSize, uncompSize, localHeaderOffset });
    p += 46 + nlen + elen + clen;
  }
  return out;
}

/**
 * Choose the main written règlement PDF among the archive entries. PLU packs
 * follow the CNIG layout (`Pieces_ecrites/…/{siren}_reglement_{date}.pdf`); we
 * take a `.pdf` whose name mentions "règlement" but not the graphic plans,
 * prescriptions, annexes, etc., preferring the largest (the main document).
 * When the GPU names the zone's file (`nomfic`), that exact entry wins.
 */
export function pickReglementEntry(entries: CdEntry[], nomfic?: string): CdEntry | null {
  const wanted = nomfic?.toLowerCase();
  const named = wanted && entries.find((e) => e.name.toLowerCase().split('/').pop() === wanted);
  if (named) return named;
  const candidates = entries.filter((e) => {
    const n = e.name.toLowerCase();
    return (
      n.endsWith('.pdf') &&
      /r[eè]glement/.test(n) &&
      !/prescription|graphique|annexe|zonage|plan[_-]|padd|rapport|sommaire/.test(n)
    );
  });
  candidates.sort((a, b) => b.uncompSize - a.uncompSize);
  return candidates[0] ?? null;
}

/**
 * Absolute offset where an entry's file data begins, given the first bytes of
 * its local file header (needs ≥ 30 bytes). Local name/extra lengths can differ
 * from the central-directory ones, so we read them from the local header.
 */
export function localDataOffset(localHeader: Uint8Array, localHeaderOffset: number): number {
  const nlen = u16(localHeader, 26);
  const elen = u16(localHeader, 28);
  return localHeaderOffset + 30 + nlen + elen;
}
