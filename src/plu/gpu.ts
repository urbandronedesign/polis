/**
 * Fetch the règlement straight from the GPU by `gpu_doc_id` — the systematic,
 * always-current source (no per-commune URL hunting). The dev middleware
 * `/api/gpu-reglement` range-extracts the PDF from the PLU archive server-side;
 * here we just run pdf.js on the returned PDF.
 */

import { pdfToText } from './documents';

export interface GpuReglement {
  text: string | null;
  filename?: string;
  note?: string;
}

export async function reglementFromGpu(gpuDocId: string): Promise<GpuReglement> {
  try {
    const res = await fetch(`/api/gpu-reglement?gpuDocId=${encodeURIComponent(gpuDocId)}`);
    if (!res.ok) {
      return { text: null, note: `GPU indisponible : ${(await res.text()).slice(0, 160)}` };
    }
    const filename = decodeURIComponent(res.headers.get('X-Reglement-Filename') ?? '');
    const text = (await pdfToText(await res.arrayBuffer())).trim();
    return text
      ? { text, filename }
      : { text: null, filename, note: 'PDF sans texte sélectionnable (scanné ?).' };
  } catch (e) {
    return { text: null, note: `Récupération GPU impossible : ${(e as Error).message}` };
  }
}
