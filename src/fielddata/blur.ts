/** Hides faces and number plates with a brush. The pixels are replaced by the mean of wide squares: nothing can bring them back. */

import { el } from '../ui/dom';
import { isTouch } from '../ui/touch';
import type { Small } from './open';

/** Flattens a disc of the picture into squares at least `min` pixels wide, so that a plate keeps one or two values at most. Pure. */
export function flatten(px: Uint8ClampedArray, w: number, h: number, cx: number, cy: number, r: number, min = 26): void {
  const s = Math.max(min, Math.round(r * 0.75));
  // One grid for the whole picture: two strokes over one face never add detail to each other.
  for (let gy = Math.floor((cy - r) / s); gy * s < cy + r; gy++) for (let gx = Math.floor((cx - r) / s); gx * s < cx + r; gx++) {
    const [x0, y0, x1, y1] = [Math.max(0, gx * s), Math.max(0, gy * s), Math.min(w, (gx + 1) * s), Math.min(h, (gy + 1) * s)];
    if (x1 <= x0 || y1 <= y0) continue;
    const [nx, ny] = [Math.min(Math.max(cx, x0), x1), Math.min(Math.max(cy, y0), y1)];
    if (Math.hypot(nx - cx, ny - cy) > r) continue;
    const sum = [0, 0, 0];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 4; for (let c = 0; c < 3; c++) sum[c] += px[o + c]; }
    const n = (x1 - x0) * (y1 - y0);
    // Rounded: the exact mean of a known font could still be compared.
    const v = sum.map((t) => Math.round(t / n / 16) * 16);
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const o = (y * w + x) * 4; for (let c = 0; c < 3; c++) px[o + c] = v[c]; }
  }
}

export function openBlur(picture: Uint8Array, done: (s: Small | null) => void): void {
  const canvas = el('canvas', { class: 'fd-blur-pic', 'aria-label': 'Photo : passez sur les visages et les plaques' });
  const x = canvas.getContext('2d', { willReadFrequently: true })!;
  const size = el('input', { type: 'range', min: '20', max: '160', value: '60', 'aria-label': 'Taille de la brosse' });
  const steps: ImageData[] = [];
  const undo = el('button', { type: 'button', class: 'btn', disabled: true, onclick: () => { const s = steps.pop(); if (s) x.putImageData(s, 0, 0); undo.disabled = keep.disabled = !steps.length; } }, 'Annuler le dernier passage');
  const keep = el('button', { type: 'button', class: 'btn primary', disabled: true, onclick: () => {
    keep.disabled = true;
    canvas.toBlob((b) => { void b?.arrayBuffer().then((a) => { end(); done({ bytes: new Uint8Array(a), w: canvas.width, h: canvas.height }); }); }, 'image/jpeg', 0.82);
  } }, 'Garder la photo floutée');
  const box = el('dialog', { class: 'fd-dialog fd-blur', 'aria-label': 'Flouter' },
    el('h2', {}, 'Flouter visages et plaques'),
    el('p', { class: 'muted' }, 'Passez le doigt ou la souris dessus. La photo d’origine gardée par Polis est remplacée : on ne pourra pas revenir en arrière après avoir gardé.'),
    canvas, el('div', { class: 'fd-row' }, el('label', { class: 'fd-grow' }, 'Taille de la brosse', size), undo),
    el('div', { class: 'actions' }, keep, el('button', { type: 'button', class: 'btn', onclick: () => { end(); done(null); } }, 'Fermer sans changer')));
  const end = () => { box.close(); box.remove(); };
  box.addEventListener('cancel', (e) => { e.preventDefault(); end(); done(null); });
  document.body.append(box);
  box.showModal();
  void createImageBitmap(new Blob([picture as BlobPart])).then((b) => { canvas.width = b.width; canvas.height = b.height; x.drawImage(b, 0, 0); b.close(); });

  let hand: number | null = null;
  let last: [number, number] | null = null;
  const at = (e: PointerEvent): [number, number] => { const r = canvas.getBoundingClientRect(); return [((e.clientX - r.left) * canvas.width) / r.width, ((e.clientY - r.top) * canvas.height) / r.height]; };
  function paint([cx, cy]: [number, number]): void {
    const r = (Number(size.value) / 2) * (canvas.width / canvas.getBoundingClientRect().width);
    const s = Math.max(26, Math.round(r * 0.75));
    // Only the part touched is read back, on the grid of the whole picture.
    const [x0, y0] = [Math.max(0, Math.floor((cx - r) / s) * s), Math.max(0, Math.floor((cy - r) / s) * s)];
    const [x1, y1] = [Math.min(canvas.width, (Math.floor((cx + r) / s) + 1) * s), Math.min(canvas.height, (Math.floor((cy + r) / s) + 1) * s)];
    if (x1 <= x0 || y1 <= y0) return;
    const part = x.getImageData(x0, y0, x1 - x0, y1 - y0);
    flatten(part.data, part.width, part.height, cx - x0, cy - y0, r);
    x.putImageData(part, x0, y0);
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (hand !== null || (e.button !== 0 && !isTouch(e))) return;
    hand = e.pointerId;
    canvas.setPointerCapture(hand);
    steps.push(x.getImageData(0, 0, canvas.width, canvas.height));
    if (steps.length > 6) steps.shift();
    undo.disabled = keep.disabled = false;
    last = at(e);
    paint(last);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== hand || !last) return;
    const p = at(e);
    const n = Math.ceil(Math.hypot(p[0] - last[0], p[1] - last[1]) / 12);
    for (let i = 1; i <= n; i++) paint([last[0] + ((p[0] - last[0]) * i) / n, last[1] + ((p[1] - last[1]) * i) / n]);
    last = p;
  });
  for (const k of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) canvas.addEventListener(k, (e) => { if (e.pointerId === hand) { hand = null; last = null; } });
}
