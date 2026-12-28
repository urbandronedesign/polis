/** The key of a flow, in words and colours, and how it is written under a saved picture. */

import { wrapped } from '../dataviz3d/legend';

export interface Key {
  title: string;
  /** What is shown just now. */
  sub: string;
  rows: { label: string; colour: string; /** Thickness in pixels, as drawn. */ width: number }[];
  /** The one sentence against a wrong reading. */
  warn: string;
  /** Producer, station, years, licence. Always in sight. */
  source: string;
  notes: string[];
}

/** Always on white, whatever the theme of the screen. */
export async function withKey(blob: Blob, k: Key): Promise<Blob | null> {
  const img = await createImageBitmap(blob);
  const cv = document.createElement('canvas');
  const c = cv.getContext('2d')!;
  const u = img.width / 100;
  const font = `${1.15 * u}px "Segoe UI", system-ui, sans-serif`;
  c.font = font;
  const room = img.width - 3 * u;
  const wide = (s: string) => c.measureText(s).width;
  const at: { x: number; row: number }[] = [];
  let [x, row] = [1.5 * u, 0];
  for (const r of k.rows) {
    const w = 5 * u + wide(r.label);
    if (x + w > img.width && x > 1.5 * u) { x = 1.5 * u; row++; }
    at.push({ x, row });
    x += w;
  }
  const lines = [k.warn, k.source, ...k.notes].flatMap((n) => wrapped(n, room, wide));
  const head = wrapped(k.sub, room, wide);
  const rows = k.rows.length ? row + 1 : 0;
  const tall = (2.6 + 1.8 * (head.length + lines.length) + 2 * rows + 1) * u;
  [cv.width, cv.height] = [img.width, Math.ceil(img.height + tall)];
  c.fillStyle = '#fff';
  c.fillRect(0, 0, cv.width, cv.height);
  c.drawImage(img, 0, 0);
  let y = img.height + 1.4 * u;
  img.close();
  c.textBaseline = 'middle';
  c.fillStyle = '#1c1b16';
  c.font = `600 ${font}`;
  c.fillText(k.title, 1.5 * u, y);
  c.font = font;
  for (const l of head) c.fillText(l, 1.5 * u, y += 1.8 * u);
  if (rows) {
    y += 2 * u;
    k.rows.forEach((r, i) => {
      const [cx, cy] = [at[i].x, y + 2 * u * at[i].row];
      const h = (r.width / 9) * u;
      c.fillStyle = r.colour;
      c.fillRect(cx, cy - h / 2, 2.4 * u, h);
      c.strokeStyle = '#1c1b16';
      c.strokeRect(cx, cy - h / 2, 2.4 * u, h);
      c.fillStyle = '#1c1b16';
      c.fillText(r.label, cx + 3 * u, cy);
    });
    y += 2 * u * row;
  }
  c.fillStyle = '#615c4d';
  for (const l of lines) c.fillText(l, 1.5 * u, y += 1.8 * u);
  return new Promise((done) => { cv.toBlob(done, 'image/png'); });
}
