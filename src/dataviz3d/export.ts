/** The key put under an exported picture: outside Polis the strip is gone. */

import { CARD } from '../volume/maquette';
import type { Pt } from '../volume/frame';
import { sourceLine, wrapped, type Legend } from './legend';
import type { Shown } from './names';
import { inkOn } from '../context/themes/transports/draw';

export interface Names { x: number; y: number; w: number; h: number; title: string; site: boolean; lines: { name: string; color: string | null }[]; value: string }
export interface Extra {
  legend: Legend | null;
  /** Names in sight, in pixels of a view `width` wide. */
  names: Names[];
  /** Texts of the plan in sight, same pixels. */
  tags: Shown[];
  /** North and scale lying on the ground; null when the view looks at the horizon. */
  ground: GroundMarks | null;
  width: number;
  lines: { name: string; color: string }[];
  /** How to read the ribbons. */
  words: string;
}

export interface GroundMarks { metres: number; /** Its ends, in pixels of the view. */ bar: [Pt, Pt]; ticks: [Pt, Pt][]; /** Foot, tip and the two barbs. */ north: [Pt, Pt, Pt, Pt] }
/** A round length for about `px` pixels. */
export const roundLength = (metresPerPixel: number, px: number): number => [500, 200, 100, 50, 20, 10, 5, 2, 1].find((m) => m <= metresPerPixel * px) ?? 1;
/**
 * In a perspective a scale is true at one place only: so both lie on the ground, at the foot of the picture, where they are
 * seen under the same angle as the streets beside them.
 */
export function groundMarks(v: { flatAt(x: number, y: number): Pt | null; project(p: Pt, up: number): Pt | null; level(): number }, w: number, h: number): GroundMarks | null {
  const [a, b] = [v.flatAt(w * 0.045, h * 0.9), v.flatAt(w * 0.245, h * 0.9)];
  const n = v.flatAt(w * 0.95, h * 0.88);
  if (!a || !b || !n) return null;
  const wide = Math.hypot(b[0] - a[0], b[1] - a[1]);
  const metres = roundLength(wide / (w * 0.2), w * 0.2);
  const u: Pt = [(b[0] - a[0]) / wide, (b[1] - a[1]) / wide];
  const at = (along: number, side: number): Pt => [a[0] + u[0] * along - u[1] * side, a[1] + u[1] * along + u[0] * side];
  const put = (p: Pt) => v.project(p, v.level());
  const tick = metres / 14;
  const s = wide / 5;
  const all = [at(0, 0), at(metres, 0), ...[0, metres / 2, metres].flatMap((m) => [at(m, -tick), at(m, tick)]),
    [n[0], n[1] - s / 2] as Pt, [n[0], n[1] + s / 2] as Pt, [n[0] - s / 5, n[1] + s / 6] as Pt, [n[0] + s / 5, n[1] + s / 6] as Pt].map(put);
  if (all.some((p) => !p)) return null;
  const q = all as Pt[];
  return { metres, bar: [q[0], q[1]], ticks: [[q[2], q[3]], [q[4], q[5]], [q[6], q[7]]], north: [q[8], q[9], q[10], q[11]] };
}

const picture = (svg: string): Promise<HTMLImageElement> => new Promise((done, fail) => {
  const i = new Image();
  i.onload = () => done(i);
  i.onerror = () => fail(new Error('symbole non dessiné'));
  i.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
});

export async function withKey(blob: Blob, { legend: l, names, tags, ground, width, lines, words }: Extra): Promise<Blob | null> {
  const img = await createImageBitmap(blob);
  const cv = document.createElement('canvas');
  const c = cv.getContext('2d')!;
  /** A hundredth of the width: the same page whatever the size of the picture. */
  const u = img.width / 100;
  const font = (size: number, bold = false) => `${bold ? '600 ' : ''}${size * u}px "Segoe UI", system-ui, sans-serif`;
  const INK = '#1c1b16';
  const GREY = '#615c4d';
  const swatches = await Promise.all((l?.rows ?? []).map((r) => picture(r.swatch.replace(/width="28" height="16"/, 'width="112" height="64"'))));

  // Laid out first, to know how tall the key is; then drawn.
  const jobs: ((y0: number) => void)[] = [];
  let y = 1.6;
  const text = (s: string, size = 1.1, color = GREY, bold = false) => {
    c.font = font(size, bold);
    for (const row of wrapped(s, 97 * u, (t) => c.measureText(t).width)) {
      const at = y;
      jobs.push((y0) => { c.font = font(size, bold); c.fillStyle = color; c.fillText(row, 1.5 * u, y0 + at * u); });
      y += size * 1.5;
    }
  };
  /** Items one after the other, on as many rows as needed. */
  const flow = (items: { w: number; draw(x: number, y: number): void }[]) => {
    let x = 1.5 * u;
    for (const i of items) {
      if (x + i.w > img.width - u && x > 1.5 * u) { x = 1.5 * u; y += 2; }
      const [px, py] = [x, y];
      jobs.push((y0) => i.draw(px, y0 + py * u));
      x += i.w;
    }
    y += 2.1;
  };
  if (l) {
    text(l.title, 1.5, INK, true);
    text(l.sub, 1.1, INK);
    if (l.warn) text(l.warn, 1.1, INK);
    y += 0.3;
    c.font = font(1.1);
    flow(l.rows.map((r, i) => {
      const words2 = r.value ? `${r.label} : ${r.value}` : r.label;
      return { w: 3.4 * u + c.measureText(words2).width + 1.8 * u, draw: (x, at) => {
        c.drawImage(swatches[i], x, at - 0.75 * u, 2.6 * u, 1.5 * u);
        c.font = font(1.1);
        c.fillStyle = INK;
        c.fillText(words2, x + 3.2 * u, at);
      } };
    }));
    if (l.colour) text(l.colour);
    if (l.nothing) text(l.nothing, 1.1, INK, true);
    if (l.total) text(l.total, 1.1, INK, true);
    if (l.advice) text(l.advice, 1.1, INK, true);
    text(l.grain);
    for (const s of [l.counted, ...l.notes]) if (s) text(s);
    text(sourceLine(l));
  }
  if (lines.length || words) {
    y += 0.4;
    c.font = font(1.1);
    flow(lines.map((r) => ({ w: 3.4 * u + c.measureText(r.name).width + 1.4 * u, draw: (x, at) => {
      c.fillStyle = r.color;
      c.fillRect(x, at - 0.35 * u, 2.6 * u, 0.7 * u);
      c.strokeStyle = INK;
      c.lineWidth = u / 16;
      c.strokeRect(x, at - 0.35 * u, 2.6 * u, 0.7 * u);
      c.font = font(1.1);
      c.fillStyle = INK;
      c.fillText(r.name, x + 3.2 * u, at);
    } })));
    if (words) text(words);
  }
  if (ground) text('Échelle et nord posés au sol, au pied de l’image : dans une vue en perspective, l’échelle ne vaut qu’à cet endroit.');
  const written = await Promise.all(tags.map((t) => picture(t.svg)));
  if (!jobs.length && !names.length) { img.close(); return blob; }

  const tall = jobs.length ? Math.ceil((y + 0.4) * u) : 0;
  [cv.width, cv.height] = [img.width, img.height + tall];
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, cv.width, cv.height);
  c.drawImage(img, 0, 0);
  c.textBaseline = 'middle';
  jobs.forEach((f) => f(img.height));
  c.fillStyle = CARD.side;
  if (tall) c.fillRect(0, img.height, img.width, 1);

  const k = img.width / width;
  // A text under the scale would be half a text.
  const bar = ground && { x0: ground.bar[0][0] - 8, x1: ground.bar[1][0] + 8, y0: Math.min(ground.bar[0][1], ground.bar[1][1]) - 16, y1: Math.max(ground.bar[0][1], ground.bar[1][1]) + 28 };
  const free = (t: Shown) => !bar || t.x > bar.x1 || t.x + t.w < bar.x0 || t.y > bar.y1 || t.y + t.h < bar.y0;
  tags.forEach((t, i) => free(t) && c.drawImage(written[i], t.x * k, t.y * k, t.w * k, t.h * k));
  if (ground) onGround(c, ground, k, INK);
  for (const n of names) {
    c.fillStyle = '#ffffff';
    c.strokeStyle = n.site ? INK : '#c8c1ae';
    c.lineWidth = k;
    c.fillRect(n.x * k, n.y * k, n.w * k, n.h * k);
    c.strokeRect(n.x * k, n.y * k, n.w * k, n.h * k);
    c.font = `600 ${11.5 * k}px "Segoe UI", system-ui, sans-serif`;
    c.fillStyle = INK;
    // On one row, as in the view, or on two.
    const one = n.h < 30;
    const low = !one && (n.lines.length || n.value);
    c.fillText(n.title, (n.x + 5) * k, (n.y + (low ? n.h * 0.3 : n.h / 2)) * k, (n.w - 8) * k);
    let x = one ? (n.x + 11) * k + Math.min(c.measureText(n.title).width, (n.w - 8) * k) : (n.x + 5) * k;
    const at = (n.y + n.h * (one ? 0.5 : 0.72)) * k;
    c.font = `600 ${10 * k}px "Segoe UI", system-ui, sans-serif`;
    for (const b of n.lines) {
      const w = c.measureText(b.name).width + 6 * k;
      if (x + w > (n.x + n.w - 2) * k) break;
      c.fillStyle = b.color ?? '#ffffff';
      c.fillRect(x, at - 7 * k, w, 14 * k);
      c.fillStyle = b.color ? inkOn(b.color) : INK;
      c.fillText(b.name, x + 3 * k, at);
      x += w + 3 * k;
    }
    const room = (n.x + n.w - 4) * k - x;
    c.fillStyle = GREY;
    c.font = `${10 * k}px "Segoe UI", system-ui, sans-serif`;
    if (n.value && c.measureText(n.value).width <= room) c.fillText(n.value, x, at);
  }
  img.close();
  return new Promise((done) => { cv.toBlob(done, 'image/png'); });
}

/** Dark over a white edge: they read on the white board as on a coloured roof. */
function onGround(c: CanvasRenderingContext2D, g: GroundMarks, k: number, ink: string): void {
  const go = (all: Pt[], close = false) => { c.beginPath(); all.forEach(([x, y], i) => c[i ? 'lineTo' : 'moveTo'](x * k, y * k)); if (close) c.closePath(); };
  const [foot, tip, left, right] = g.north;
  const head: Pt = [(left[0] + right[0]) / 2, (left[1] + right[1]) / 2];
  c.save();
  c.lineCap = c.lineJoin = 'round';
  for (const [color, more] of [['#ffffff', 4], [ink, 0]] as const) {
    c.strokeStyle = c.fillStyle = color;
    c.lineWidth = (2 + more) * k;
    for (const l of [g.bar, ...g.ticks, [foot, head] as Pt[]]) { go(l); c.stroke(); }
    go([left, tip, right], true);
    c.fill();
    if (more) c.stroke();
  }
  c.font = `600 ${13 * k}px "Segoe UI", system-ui, sans-serif`;
  c.lineWidth = 4 * k;
  c.strokeStyle = '#ffffff';
  c.fillStyle = ink;
  c.textAlign = 'center';
  const say = (s: string, [x, y]: Pt) => { c.strokeText(s, x * k, y * k); c.fillText(s, x * k, y * k); };
  say(`${g.metres} m`, [(g.bar[0][0] + g.bar[1][0]) / 2, (g.bar[0][1] + g.bar[1][1]) / 2 + 16]);
  const long = Math.hypot(tip[0] - foot[0], tip[1] - foot[1]) || 1;
  say('N', [tip[0] + ((tip[0] - foot[0]) / long) * 12, tip[1] + ((tip[1] - foot[1]) / long) * 12]);
  c.restore();
}
