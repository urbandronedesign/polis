/** Small pieces shared by the panels of the façades, the roofs and the views. */

import './analysis.css';
import { createPress, isTouch } from '../../ui/touch';
import { el } from '../../ui/dom';
import type { Options, Trees } from './site';

export const fr = (v: number, d = 0): string => (Number.isNaN(v) ? '—' : v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).replace('-', '−'));

export function chips<T extends string>(title: string, all: readonly (readonly [T, string])[], now: T | null, pick: (v: T) => void): HTMLElement {
  return el('div', { class: 'an-chips', role: 'group', 'aria-label': title }, el('span', {}, title),
    ...all.map(([v, label]) => el('button', { type: 'button', class: `chip${v === now ? ' on' : ''}`, 'aria-pressed': String(v === now), onclick: () => pick(v) }, label)));
}
/** Redraws a box without losing the keyboard's place. */
export function redraw(box: HTMLElement, ...children: (Node | string | null | false)[]): void {
  const was = box.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  const [at, id] = [was?.textContent, was?.id];
  box.replaceChildren(...children.filter((c): c is Node | string => !!c));
  if (was) (id ? box.querySelector<HTMLElement>(`#${CSS.escape(id)}`) : [...box.querySelectorAll<HTMLElement>('button, summary')].find((b) => b.textContent === at))?.focus();
}

/** Words beside the pointer, over the view. */
export function createTip(host: HTMLElement) {
  const tip = el('div', { class: 'vw-tip an-tip mono', hidden: true });
  host.append(tip);
  return {
    say(text: string | null, x = 0, y = 0): void {
      tip.hidden = !text;
      if (!text) return;
      tip.textContent = text;
      const b = host.getBoundingClientRect();
      tip.style.transform = `translate(${Math.max(4, Math.min(x - b.left + 14, host.clientWidth - tip.offsetWidth - 6))}px, ${Math.max(4, y - b.top - 40)}px)`;
    },
    remove: () => tip.remove(),
  };
}

/** Hovering with a mouse, and a click or a tap in place, on the 3D view. A drag turns the view: it reads nothing. */
export function watchView(o: Options, on: { active(): boolean; over(x: number, y: number): void; out(): void; tap(x: number, y: number, finger: boolean): void }): () => void {
  const { canvas } = o.stage;
  const press = createPress();
  let frame = 0;
  const move = (e: PointerEvent) => {
    cancelAnimationFrame(frame);
    if (!on.active() || isTouch(e)) return;
    if (e.buttons || o.busy()) return on.out();
    frame = requestAnimationFrame(() => { if (on.active()) on.over(e.clientX, e.clientY); });
  };
  const leave = (e: PointerEvent) => { if (!isTouch(e)) { cancelAnimationFrame(frame); on.out(); } };
  const down = (e: PointerEvent) => { press.down(e, on.active() && !o.busy()); if (isTouch(e)) on.out(); };
  const up = (e: PointerEvent) => { if (press.up(e) && on.active() && !o.busy()) on.tap(e.clientX, e.clientY, isTouch(e)); };
  canvas.addEventListener('pointermove', move, { passive: true });
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('pointerdown', down, true);
  window.addEventListener('pointerup', up, true);
  return () => {
    cancelAnimationFrame(frame);
    canvas.removeEventListener('pointermove', move);
    canvas.removeEventListener('pointerleave', leave);
    canvas.removeEventListener('pointerdown', down, true);
    window.removeEventListener('pointerup', up, true);
  };
}

/** Trees with a source missing are fetched again at most this often (ms). */
const AGAIN = 60_000;
/**
 * The trees; the calculation starts without them and is done again when they come. Asked for again at each `ask`: their
 * heights are measured later than their places, and a tree of unknown size casts no shade. `came` is told of a change only.
 */
export function createTrees(o: Options, came: () => void) {
  let got: Trees | null = null;
  let state: 'none' | 'loading' | 'ready' | 'failed' | 'absent' = o.trees ? 'none' : 'absent';
  let version = 0;
  let [busy, telling] = [false, false];
  let since = 0;
  /** What `came` starts must not ask in its turn: a failure would go round without end. */
  const tell = () => { telling = true; try { came(); } finally { telling = false; } };
  return {
    get got() { return got; },
    /** Another number when the trees are others. */
    get version() { return version; },
    ask(): void {
      if (state === 'absent' || busy || telling || (got?.missing.length && performance.now() - since < AGAIN)) return;
      busy = true;
      if (!got) state = 'loading';
      o.trees!().then((t) => {
        busy = false;
        since = performance.now();
        if (got?.trees === t.trees) return;
        got = t;
        version++;
        state = 'ready';
        tell();
      }, () => {
        busy = false;
        if (got) return;
        state = 'failed';
        tell();
      });
    },
    words(): string {
      if (state === 'loading') return 'Arbres : chargement, pas encore comptés.';
      if (state === 'failed') return 'Arbres non récupérés : ils ne sont pas comptés.';
      if (state === 'ready') return `${got!.trees.filter((t) => t.crown && t.known).length} arbres comptés, en houppiers simplifiés${got!.missing.length ? ` (non récupéré : ${got!.missing.join(', ')})` : ''}.`;
      return 'Arbres non comptés.';
    },
    get counted() { return state === 'ready'; },
  };
}

/** The legend of the strip, written under a picture of the view: colours without their key say nothing. */
export async function keyed(strip: HTMLElement, blob: Blob | null): Promise<Blob | null> {
  const swatches = [...strip.querySelectorAll<HTMLElement>('.an-swatch')];
  if (!blob || strip.hidden || !swatches.length) return blob;
  const img = await createImageBitmap(blob);
  const cv = document.createElement('canvas');
  const ctx = cv.getContext('2d')!;
  const [wide, tall] = [img.width, img.height];
  const u = wide / 100;
  const font = `${1.15 * u}px "Segoe UI", system-ui, sans-serif`;
  ctx.font = font;
  const flow = (text: string): string[] => text.split(/\s+/).reduce<string[]>((lines, word) => {
    const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && ctx.measureText(longer).width <= wide - 3 * u) lines[lines.length - 1] = longer; else lines.push(word);
    return lines;
  }, []);
  const words = (e: Element | null) => [...(e?.children.length ? e.children : e ? [e] : [])].map((x) => x.textContent!.trim()).filter(Boolean).join('. ').replace(/\.\. /g, '. ');
  const head = flow(words(strip.querySelector('.an-title')));
  const foot = flow(strip.querySelector('.an-foot')?.textContent?.trim() ?? '');
  let [x, row] = [1.5 * u, 0];
  const rows = swatches.map((s) => {
    const label = [...s.parentElement!.childNodes].map((n) => n.textContent!.trim()).filter(Boolean).join(' ');
    const w = 4.4 * u + ctx.measureText(label).width;
    if (x + w > wide && x > 1.5 * u) { x = 1.5 * u; row++; }
    const at = { label, x, row, colour: getComputedStyle(s).backgroundColor, bare: getComputedStyle(s).backgroundImage !== 'none' };
    x += w;
    return at;
  });
  const [y1, y2] = [tall + 1 * u + 1.8 * u * head.length, tall + (1.6 + 1.8 * head.length + 2 * (row + 1)) * u];
  [cv.width, cv.height] = [wide, Math.ceil(y2 + (0.6 + 1.8 * foot.length) * u)];
  ctx.fillStyle = '#fcfbf8';
  ctx.fillRect(0, 0, cv.width, cv.height);
  ctx.drawImage(img, 0, 0);
  img.close();
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#1c1b16';
  ctx.font = `600 ${font}`;
  head.forEach((t, i) => ctx.fillText(t, 1.5 * u, tall + (1.5 + 1.8 * i) * u));
  ctx.font = font;
  for (const r of rows) {
    const y = y1 + (0.9 + 2 * r.row) * u;
    ctx.fillStyle = r.bare ? '#ffffff' : r.colour;
    ctx.fillRect(r.x, y - 0.6 * u, 1.8 * u, 1.2 * u);
    ctx.strokeStyle = '#5f5a4c';
    ctx.lineWidth = Math.max(1, 0.08 * u);
    ctx.strokeRect(r.x, y - 0.6 * u, 1.8 * u, 1.2 * u);
    if (r.bare) { ctx.beginPath(); for (const d of [0, 0.6, 1.2]) { ctx.moveTo(r.x + d * u, y + 0.6 * u); ctx.lineTo(r.x + (d + 0.6) * u, y - 0.6 * u); } ctx.stroke(); }
    ctx.fillStyle = '#1c1b16';
    ctx.fillText(r.label, r.x + 2.3 * u, y);
  }
  foot.forEach((t, i) => ctx.fillText(t, 1.5 * u, y2 + (0.9 + 1.8 * i) * u));
  return new Promise((r) => cv.toBlob(r, 'image/png'));
}
