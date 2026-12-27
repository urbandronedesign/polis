/**
 * Règlement retrieval. PLU documents live on commune / GPU hosts that (a) don't
 * send CORS headers and (b) are usually PDFs. So we fetch through the dev
 * `/api/fetch` proxy (bypasses CORS) and extract text with pdf.js for PDFs, or
 * strip tags for HTML. Scanned/image PDFs yield no text (OCR is out of scope) —
 * the UI paste-text box remains the reliable fallback.
 */

import * as pdfjs from 'pdfjs-dist';
import { joinPages, pageItemsToText, type PdfTextItem } from './pdfText';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

export interface ReglementSource {
  text: string | null;
  url?: string;
  note?: string;
}

/** Extract text from a PDF ArrayBuffer (lines kept, pages separated by form feeds). */
export async function pdfToText(data: ArrayBuffer): Promise<string> {
  const doc = await pdfjs.getDocument({ data }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pages.push(pageItemsToText(content.items as PdfTextItem[]));
    page.cleanup();
  }
  void doc.cleanup();
  return joinPages(pages);
}

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ');
}

/**
 * Best-effort fetch of a règlement as plain text (PDF or HTML), via the dev proxy.
 * Returns text=null with a note when it can't be read (paste the article instead).
 */
export async function fetchReglementText(url: string | undefined): Promise<ReglementSource> {
  if (!url) return { text: null, note: 'Aucun lien de règlement fourni.' };
  const proxied = `/api/fetch?url=${encodeURIComponent(url)}`;
  try {
    const res = await fetch(proxied);
    if (!res.ok) {
      return { text: null, url, note: `Document inaccessible : ${(await res.text()).slice(0, 200) || `erreur ${res.status}`}.` };
    }
    const ctype = (res.headers.get('content-type') ?? '').toLowerCase();
    const isPdf = ctype.includes('pdf') || url.toLowerCase().split('?')[0].endsWith('.pdf');

    if (isPdf) {
      const text = (await pdfToText(await res.arrayBuffer())).trim();
      return text
        ? { text, url }
        : { text: null, url, note: 'PDF sans texte sélectionnable (scanné ?) — collez l’article.' };
    }

    const raw = await res.text();
    const text = (ctype.includes('html') ? stripHtml(raw) : raw).trim();
    return text ? { text, url } : { text: null, url, note: 'Document vide.' };
  } catch (e) {
    return { text: null, url, note: `Récupération impossible : ${(e as Error).message}` };
  }
}
