/** Draws, for the Word file, what the printed pages keep as lines: maps, charts, the parcel. Runs in the page. */

import { docx, type Drawn, type Images } from './docx';
import { greyed, type DocBlock, type DocModel } from './model';
import { fitScaleOf, type Outline } from './outline';
import type { Settings } from './saved';
import { cssOf } from './styles';

const loadImg = async (src: string) => { const i = new Image(); i.src = src; await i.decode(); return i; };
async function png(src: string, w: number, h: number, dpi: number, grey = false, type: 'png' | 'jpeg' = 'png'): Promise<Drawn> {
  const img = await loadImg(src);
  const c = document.createElement('canvas');
  c.width = Math.round((w / 25.4) * dpi);
  c.height = Math.round((h / 25.4) * dpi);
  const g = c.getContext('2d')!;
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  if (grey) g.filter = 'grayscale(1)';
  g.drawImage(img, 0, 0, c.width, c.height);
  const blob = await new Promise<Blob>((ok, no) => c.toBlob((b) => (b ? ok(b) : no(new Error('dessin impossible'))), `image/${type}`, 0.9));
  c.width = 0; // gives the memory back now
  return { bytes: new Uint8Array(await blob.arrayBuffer()), type, w, h };
}
const data64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result as string); r.onerror = () => no(r.error); r.readAsDataURL(b); });
async function svgPng(svg: string, w: number, h: number, dpi: number): Promise<Drawn> {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  try { return await png(url, w, h, dpi); } finally { URL.revokeObjectURL(url); }
}

/** A chart with its title, legend and sentence, in the document's own type. */
async function figures(blocks: Extract<DocBlock, { kind: 'figure' }>[], s: Settings, images: Images): Promise<void> {
  if (!blocks.length) return;
  let css = cssOf(s);
  for (const url of new Set([...css.matchAll(/url\("([^"]+)"\)/g)].map((m) => m[1]))) if (!url.startsWith('data:')) css = css.replaceAll(url, await data64(await (await fetch(url)).blob()));
  const frame = document.createElement('iframe');
  frame.style.cssText = 'position:fixed;left:-9999px;width:400px;height:400px;border:0';
  frame.setAttribute('sandbox', 'allow-same-origin');
  (document.querySelector('dialog[open]') ?? document.body).append(frame);
  const W = 302; // 80 mm
  try {
    const doc = frame.contentDocument!;
    doc.head.append(Object.assign(doc.createElement('style'), { textContent: css }));
    for (const b of blocks) {
      const box = doc.createElement('div');
      box.className = 'figs';
      box.style.cssText = `display:block;margin:0;width:${W}px;font-family:var(--font);color:#1c1b16`;
      box.innerHTML = s.grey ? greyed(b.html) : b.html;
      doc.body.replaceChildren(box);
      await doc.fonts.ready;
      const H = Math.ceil(box.getBoundingClientRect().height) + 4;
      const inside = new XMLSerializer().serializeToString(box);
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><style>${css.replace(/&/g, '&amp;').replace(/</g, '&lt;')}</style><foreignObject width="${W}" height="${H}">${inside}</foreignObject></svg>`;
      images.set(b, await png(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, (W * 25.4) / 96, (H * 25.4) / 96, 260));
    }
  } finally { frame.remove(); }
}

export async function wordFile(m: DocModel, s: Settings, o: { picture(sha: string): Promise<Blob | null>; outline: Outline | null; signal: AbortSignal; wait?(what: string): void }): Promise<Blob> {
  const images: Images = new Map();
  if (m.cover?.logo) {
    const i = await loadImg(m.cover.logo);
    const k = Math.min(55 / i.width, 24 / i.height);
    images.set('logo', await png(m.cover.logo, i.width * k, i.height * k, 300, s.grey));
  }
  const fit = m.cover && o.outline && fitScaleOf(o.outline, 110, 62);
  if (fit) images.set('outline', { ...(await svgPng(fit.svg.replace('stroke="#000"', `stroke="${s.grey ? '#444444' : s.accent}"`), fit.w, fit.h, 300)), scale: fit.scale });
  const all = m.parts.flatMap((p) => p.blocks);
  o.wait?.('graphiques');
  await figures(all.filter((b) => b.kind === 'figure'), s, images);
  for (const b of all) {
    o.signal.throwIfAborted();
    if (b.kind === 'sheet') {
      o.wait?.(b.title);
      images.set(b, await svgPng(s.grey ? greyed(b.svg) : b.svg, b.w, b.h, 200));
    } else if (b.kind === 'picture') {
      const blob = await o.picture(b.sha256);
      if (!blob) continue;
      const url = URL.createObjectURL(blob);
      try {
        const i = await loadImg(url);
        const k = Math.min(170 / i.width, 115 / i.height);
        images.set(b, await png(url, i.width * k, i.height * k, 220, s.grey, blob.type === 'image/png' ? 'png' : 'jpeg'));
      } finally { URL.revokeObjectURL(url); }
    }
  }
  return new Blob([docx(m, s, images)], { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
