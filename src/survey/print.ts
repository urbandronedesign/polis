/** Prints sheets drawn in millimetres, one page each, at 100 %. */

import { el } from '../ui/dom';
import { esc } from '../context/sheet';

/** The document sent to the printer. Every page has the same size. */
export function pagesHtml(svgs: string[], name: string, w: number, h: number): string {
  return `<!doctype html><html lang="fr"><meta charset="utf-8"><title>${esc(name)}</title><style>@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0;background:#fff}svg{display:block;width:${w}mm;height:${h}mm;break-inside:avoid;print-color-adjust:exact;-webkit-print-color-adjust:exact}svg+svg{break-before:page}</style>${svgs.join('')}</html>`;
}
export function printPages(svgs: string[], name: string, w: number, h: number, host: HTMLElement): void {
  const f = el('iframe', { 'aria-hidden': 'true', tabindex: -1, style: 'position:fixed;width:0;height:0;border:0;visibility:hidden' });
  f.srcdoc = pagesHtml(svgs, name, w, h);
  f.addEventListener('load', () => {
    f.contentWindow!.addEventListener('afterprint', () => setTimeout(() => f.remove(), 0));
    f.contentWindow!.print();
  });
  host.append(f);
}
