/**
 * Server-side (dev middleware) extractor: pull the règlement PDF out of a GPU
 * PLU archive by `gpu_doc_id`, using HTTP Range so we transfer ~24 MB (the one
 * piece) instead of the ~2 GB whole-métropole ZIP.
 *
 * Runs in the Vite dev process (Node): no browser CORS, and zlib is available
 * for inflate. The browser just receives a plain PDF.
 *
 * Flow:  gpu_doc_id → GPU download 302 → archive URL → range-read EOCD + central
 *        directory → pick the règlement entry → range-read + inflate its bytes.
 */

import { inflateRawSync } from 'node:zlib';
import {
  parseEocd,
  parseCentralDirectory,
  pickReglementEntry,
  localDataOffset,
} from '../src/lib/zip';

const UA = 'Mozilla/5.0 (Polis dossier tool)';
const GPU_DOWNLOAD = (id: string) =>
  `https://www.geoportail-urbanisme.gouv.fr/api/document/${encodeURIComponent(id)}/download`;

async function rangeGet(url: string, start: number, end: number): Promise<Buffer> {
  const res = await fetch(url, { headers: { 'User-Agent': UA, Range: `bytes=${start}-${end}` } });
  if (res.status !== 206 && res.status !== 200) throw new Error(`range HTTP ${res.status}`);
  return Buffer.from(await res.arrayBuffer());
}

async function headSize(url: string): Promise<number> {
  const res = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA } });
  const cl = res.headers.get('content-length');
  if (!cl) throw new Error('archive content-length unknown');
  return Number(cl);
}

/** Resolve the GPU document-download 302 to the archive URL on data.geopf.fr. */
export async function resolveArchiveUrl(gpuDocId: string): Promise<string> {
  const res = await fetch(GPU_DOWNLOAD(gpuDocId), {
    method: 'GET',
    redirect: 'manual',
    headers: { 'User-Agent': UA, Range: 'bytes=0-0' },
  });
  const loc = res.headers.get('location');
  if (res.status >= 300 && res.status < 400 && loc) return loc;
  throw new Error(`no archive redirect for document ${gpuDocId} (HTTP ${res.status})`);
}

export interface ReglementPiece {
  pdf: Buffer;
  filename: string;
  archiveUrl: string;
}

/** Extract the règlement PDF for a GPU document id. */
export async function getReglementPdf(gpuDocId: string): Promise<ReglementPiece> {
  const archiveUrl = await resolveArchiveUrl(gpuDocId);
  const size = await headSize(archiveUrl);

  const tailLen = Math.min(65536, size);
  const tail = await rangeGet(archiveUrl, size - tailLen, size - 1);
  const eocd = parseEocd(tail);
  if (!eocd) throw new Error('EOCD not found (unexpected archive format)');
  if (eocd.needsZip64) throw new Error('ZIP64 archive not supported yet');

  const cd = await rangeGet(archiveUrl, eocd.cdOffset, eocd.cdOffset + eocd.cdSize - 1);
  const entries = parseCentralDirectory(cd);
  const reg = pickReglementEntry(entries);
  if (!reg) throw new Error('no règlement PDF found in the PLU archive');

  const lh = await rangeGet(archiveUrl, reg.localHeaderOffset, reg.localHeaderOffset + 64);
  const dataStart = localDataOffset(lh, reg.localHeaderOffset);
  const comp = await rangeGet(archiveUrl, dataStart, dataStart + reg.compSize - 1);
  const pdf = reg.method === 8 ? inflateRawSync(comp) : comp;

  return { pdf, filename: reg.name, archiveUrl };
}
