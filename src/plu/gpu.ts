/**
 * Fetch the règlement straight from the GPU by `gpu_doc_id` — the systematic,
 * always-current source (no per-commune URL hunting). The dev middleware
 * `/api/gpu-reglement` gets the PDF server-side: the zone's own file when we know
 * it, else out of the PLU archive. Here we just run pdf.js on the returned PDF.
 */

import { pdfToText } from './documents';
import { PAGE_BREAK, trimPages } from './pdfText';
import type { ReglementFile } from './fetch';

/**
 * Some communes upload a one-page "see our website" note as the règlement (Grand
 * Annecy: 458 characters). No written règlement is anywhere near this short.
 */
const MIN_REGLEMENT_CHARS = 3000;

export interface GpuReglement {
  text: string | null;
  filename?: string;
  note?: string;
  /** Pages of a PDF that holds no text at all (scanned). */
  scanned?: number;
}

const gpuFailure = (detail: string) => (/maintenance|HTTP 503/.test(detail)
  ? 'Le Géoportail de l’urbanisme est en maintenance ou ne répond pas. Réessayez dans quelques minutes.'
  : `Règlement non récupéré depuis le Géoportail de l’urbanisme. Réessayez plus tard. (${detail})`);

export async function reglementFromGpu(gpuDocId: string, file?: ReglementFile): Promise<GpuReglement> {
  try {
    const query = new URLSearchParams({ gpuDocId, ...file });
    const res = await fetch(`/api/gpu-reglement?${query}`);
    if (!res.ok) {
      return { text: null, note: gpuFailure((await res.text()).slice(0, 200)) };
    }
    const filename = decodeURIComponent(res.headers.get('X-Reglement-Filename') ?? '');
    const text = trimPages(await pdfToText(await res.arrayBuffer()));
    if (!text.trim()) return { text: null, filename, scanned: text.split(PAGE_BREAK).length, note: 'Ce PDF ne contient pas de texte : c’est un plan, ou un document scanné. Ouvrez-le pour le lire : Polis ne peut rien y contrôler.' };
    if (text.trim().length < MIN_REGLEMENT_CHARS) {
      return {
        text: null,
        filename,
        note: `Le fichier déposé au GPU n’est pas le règlement, mais une note de renvoi : « ${text.replace(/\s+/g, ' ').slice(0, 300)} »`,
      };
    }
    return { text, filename };
  } catch (e) {
    return { text: null, note: `Récupération GPU impossible : ${(e as Error).message}` };
  }
}
