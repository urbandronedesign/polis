/** Sends a sheet drawn in millimetres to the printer, or to a file. */

import { el } from '../ui/dom';
import { FORMATS, type Format } from './geo';
import { esc } from './sheet';

export function saveSvg(svg: string, name: string): void {
  const url = URL.createObjectURL(new Blob([`<?xml version="1.0" encoding="UTF-8"?>\n${svg}`], { type: 'image/svg+xml' }));
  el('a', { href: url, download: `${name}.svg` }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function printSvg(svg: string, name: string, format: Format, host: HTMLElement): void {
  const { w, h } = FORMATS[format];
  const f = el('iframe', { class: 'cm-print', 'aria-hidden': 'true', tabindex: -1 });
  f.srcdoc = `<!doctype html><title>${esc(name)}</title><style>@page{size:${w}mm ${h}mm;margin:0}html,body{margin:0}svg{display:block}</style>${svg}`;
  f.addEventListener('load', () => {
    f.contentWindow!.addEventListener('afterprint', () => setTimeout(() => f.remove(), 0));
    f.contentWindow!.print();
  });
  host.append(f);
}
