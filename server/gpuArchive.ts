/**
 * Server-side (dev middleware) règlement retrieval, from two official places:
 *
 * 1. the zone's own file on data.geopf.fr, when the caller knows its partition
 *    and name (both come with the zone from API Carto);
 * 2. else the document's PLU archive, by `gpu_doc_id`, using HTTP Range so we
 *    transfer ~24 MB (the one piece) instead of the ~2 GB whole-métropole ZIP.
 *    This one needs the GPU site, which has maintenance outages (HTTP 503).
 *
 * Runs in the Vite dev process (Node): no browser CORS, and zlib is available
 * for inflate. The browser just receives a plain PDF.
 *
 * Archive flow:  gpu_doc_id → GPU download 302 → archive URL → range-read EOCD + central
 *        directory → pick the règlement entry → range-read + inflate its bytes.
 */

import { inflateRawSync } from 'node:zlib';
import {
  parseEocd,
  parseCentralDirectory,
  pickReglementEntry,
  localDataOffset,
} from '../src/lib/zip';

const UA = 'Mozilla/5.0';
const FILES_ORIGIN = 'https://data.geopf.fr';
const TIMEOUT_MS = 60_000;
/** data.geopf.fr sends 24 MB in about 1.5 s, but now and then slows to a trickle for good, and cannot resume a file. */
const NEXT_TRY_MS = 5_000;
const TRIES = 6;
const LONGEST_MS = 180_000;
const GPU_DOWNLOAD = (id: string) =>
  `https://www.geoportail-urbanisme.gouv.fr/api/document/${encodeURIComponent(id)}/download`;

export class BadRequest extends Error {}

/** Which règlement to fetch. */
export interface ReglementRequest {
  gpuDocId: string;
  partition?: string;
  /** File name, already stripped of its "#zone" fragment. */
  nomfic?: string;
}

/**
 * Validate the endpoint's query. The values end up in a URL path, so anything
 * that is not a plain identifier or PDF name is refused.
 */
export function parseReglementRequest(query: URLSearchParams): ReglementRequest {
  const gpuDocId = query.get('gpuDocId') ?? '';
  if (!/^[0-9a-f]{32}$/i.test(gpuDocId)) throw new BadRequest('missing or invalid ?gpuDocId');
  const partition = query.get('partition') || undefined;
  if (partition && !/^\w+$/.test(partition)) throw new BadRequest('invalid ?partition');
  const nomfic = (query.get('nomfic') ?? '').split('#')[0] || undefined;
  if (nomfic && !/^[^/\\\p{Cc}]+\.pdf$/iu.test(nomfic)) throw new BadRequest('invalid ?nomfic');
  return { gpuDocId, partition, nomfic };
}

/** PDF readers accept a little junk before the header; an HTML error page has none. */
function assertPdf(data: Buffer): Buffer {
  if (!data.subarray(0, 1024).includes('%PDF-')) throw new Error('the file is not a PDF');
  return data;
}

/**
 * A whole file. While it has not come, another download starts every `nextMs` beside the one that is ahead; the first to
 * end is the answer. The one ahead is never stopped, so a slow connection gets there too.
 */
export function download(url: string, nextMs = NEXT_TRY_MS): Promise<Buffer> {
  type Run = { stop: AbortController; got: number };
  const read = async (run: Run): Promise<Buffer> => {
    const res = await fetch(url, { headers: { 'User-Agent': UA }, redirect: 'error', signal: run.stop.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const parts: Uint8Array[] = [];
    const reader = res.body?.getReader();
    for (let part = await reader?.read(); part && !part.done; part = await reader!.read()) { run.got += part.value.length; parts.push(part.value); }
    return Buffer.concat(parts);
  };
  return new Promise((resolve, reject) => {
    const runs = new Set<Run>();
    let [started, over] = [0, false];
    const end = (answer: () => void) => {
      if (over) return;
      over = true;
      clearInterval(again);
      clearTimeout(limit);
      for (const r of runs) r.stop.abort();
      answer();
    };
    const start = () => {
      if (over || started >= TRIES) return;
      started++;
      const ahead = [...runs].sort((a, b) => b.got - a.got)[0];
      for (const r of runs) if (r !== ahead) { runs.delete(r); r.stop.abort(); }
      const run: Run = { stop: new AbortController(), got: 0 };
      runs.add(run);
      read(run).then((file) => end(() => resolve(file)), (e: Error) => {
        if (!runs.delete(run)) return; // stopped here, for another
        if (/^HTTP /.test(e.message)) end(() => reject(e)); // a refusal is an answer
        else if (started < TRIES) start();
        else if (!runs.size) end(() => reject(e));
      });
    };
    const again = setInterval(start, nextMs);
    const limit = setTimeout(() => end(() => reject(new Error('the file did not come in time'))), LONGEST_MS);
    start();
  });
}

async function getFile(gpuDocId: string, partition: string, nomfic: string): Promise<ReglementPiece> {
  const path = [partition, gpuDocId, nomfic].map(encodeURIComponent).join('/');
  const url = `${FILES_ORIGIN}/annexes/gpu/documents/${path}`;
  return { pdf: assertPdf(await download(url)), filename: nomfic, sourceUrl: url };
}

async function rangeGet(url: string, start: number, end: number): Promise<Buffer> {
  const res = await fetch(url, {
    headers: { 'User-Agent': UA, Range: `bytes=${start}-${end}` },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  // A 200 would be the whole archive, read at the wrong offsets.
  if (res.status !== 206) {
    await res.body?.cancel();
    throw new Error(`range HTTP ${res.status}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function headSize(url: string): Promise<number> {
  const res = await fetch(url, {
    method: 'HEAD',
    headers: { 'User-Agent': UA },
    redirect: 'error',
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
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
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  await res.body?.cancel();
  const loc = res.headers.get('location');
  if (res.status >= 300 && res.status < 400 && loc) {
    const url = new URL(loc, GPU_DOWNLOAD(gpuDocId));
    if (url.origin !== FILES_ORIGIN) throw new Error(`unexpected archive host ${url.host}`);
    return url.href;
  }
  if (res.status === 503) throw new Error('GPU site under maintenance (HTTP 503)');
  throw new Error(`no archive redirect for document ${gpuDocId} (HTTP ${res.status})`);
}

export interface ReglementPiece {
  pdf: Buffer;
  filename: string;
  sourceUrl: string;
}

/** The règlement PDF of a GPU document: its direct file first, then the archive. */
export async function getReglementPdf(req: ReglementRequest): Promise<ReglementPiece> {
  const { gpuDocId, partition, nomfic } = req;
  if (!partition || !nomfic) return getFromArchive(gpuDocId, nomfic);
  try {
    return await getFile(gpuDocId, partition, nomfic);
  } catch (direct) {
    try {
      return await getFromArchive(gpuDocId, nomfic);
    } catch (archive) {
      throw new Error(
        `direct file: ${(direct as Error).message}; archive: ${(archive as Error).message}`,
      );
    }
  }
}

async function getFromArchive(gpuDocId: string, nomfic?: string): Promise<ReglementPiece> {
  const archiveUrl = await resolveArchiveUrl(gpuDocId);
  const size = await headSize(archiveUrl);

  const tailLen = Math.min(65536, size);
  const tail = await rangeGet(archiveUrl, size - tailLen, size - 1);
  const eocd = parseEocd(tail);
  if (!eocd) throw new Error('EOCD not found (unexpected archive format)');
  if (eocd.needsZip64) throw new Error('ZIP64 archive not supported yet');

  const cd = await rangeGet(archiveUrl, eocd.cdOffset, eocd.cdOffset + eocd.cdSize - 1);
  const entries = parseCentralDirectory(cd);
  const reg = pickReglementEntry(entries, nomfic);
  if (!reg) throw new Error('no règlement PDF found in the PLU archive');

  const lh = await rangeGet(archiveUrl, reg.localHeaderOffset, reg.localHeaderOffset + 64);
  const dataStart = localDataOffset(lh, reg.localHeaderOffset);
  const comp = await rangeGet(archiveUrl, dataStart, dataStart + reg.compSize - 1);
  const pdf = reg.method === 8 ? inflateRawSync(comp) : comp;

  return { pdf: assertPdf(pdf), filename: reg.name, sourceUrl: archiveUrl };
}
