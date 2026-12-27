/**
 * The words of a règlement PDF (pdf.js). Scanned PDFs yield no text: OCR is out of scope.
 */

import * as pdfjs from 'pdfjs-dist';
import { joinPages, pageItemsToText, type PdfTextItem } from './pdfText';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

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
