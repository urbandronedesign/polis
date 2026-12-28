/**
 * Dossier export — Save-as-PDF (browser print of the styled HTML) and a raw
 * Markdown download. Local, single-user: nothing leaves the machine.
 */

import type { ParcelDossier } from '../plu/fetch';
import type { SiteData } from '../site/site';
import type { BriefReview } from '../agent/review';
import { buildDossier, toMarkdown, toPrintHtml } from './dossier';

function safeName(parcelId: string): string {
  return `dossier-${parcelId.replace(/\s+/g, '-')}`;
}

/** Open the print-ready dossier in a new window and trigger the print dialog. */
export function printDossier(dossier: ParcelDossier, site: SiteData | null, review: BriefReview | null = null): void {
  const model = buildDossier(dossier, site, new Date(), review);
  const html = toPrintHtml(model);
  const w = window.open('', '_blank');
  if (!w) {
    alert('Fenêtre bloquée — autorisez les pop-ups pour imprimer/exporter en PDF.');
    return;
  }
  w.document.open();
  w.document.write(html);
  w.document.close();
  // Give the new document a tick to lay out before printing.
  w.onload = () => {
    w.focus();
    w.print();
  };
}

/** Hands a file to the browser, to be saved where the person wants. */
export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  // A big file is still being read after the click.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Download the dossier as a Markdown file. */
export function downloadDossierMarkdown(dossier: ParcelDossier, site: SiteData | null, review: BriefReview | null = null): void {
  const md = toMarkdown(buildDossier(dossier, site, new Date(), review));
  downloadBlob(new Blob([md], { type: 'text/markdown;charset=utf-8' }), `${safeName(dossier.parcel.id)}.md`);
}

/** Download an object as a pretty-printed JSON file. */
export function downloadJson(obj: unknown, filename: string): void {
  downloadBlob(new Blob([JSON.stringify(obj, null, 2)], { type: 'application/json;charset=utf-8' }), filename);
}
