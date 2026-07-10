/**
 * Dossier export — Save-as-PDF (browser print of the styled HTML) and a raw
 * Markdown download. Local, single-user: nothing leaves the machine.
 */

import type { ParcelDossier } from '../plu/fetch';
import type { SiteData } from '../site/site';
import { buildDossier, toMarkdown, toPrintHtml } from './dossier';

function safeName(parcelId: string): string {
  return `dossier-${parcelId.replace(/\s+/g, '-')}`;
}

/** Open the print-ready dossier in a new window and trigger the print dialog. */
export function printDossier(dossier: ParcelDossier, site: SiteData | null): void {
  const model = buildDossier(dossier, site);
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

/** Download the dossier as a Markdown file. */
export function downloadDossierMarkdown(dossier: ParcelDossier, site: SiteData | null): void {
  const model = buildDossier(dossier, site);
  const md = toMarkdown(model);
  const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `${safeName(dossier.parcel.id)}.md`;
  a.click();
  URL.revokeObjectURL(url);
}
