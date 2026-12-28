/** Crops drawn and reshaped on the plan, in a layer of their own laid over it. */

import { el } from '../ui/dom';
import type { Pt } from '../volume/frame';
import { MAX_POINTS, wrong, type Crop } from './crops';

const NS = 'http://www.w3.org/2000/svg';

export interface PlanView {
  /** The plan's box on the page. */
  host: HTMLElement;
  /** Ground point under a pixel of the page. */
  at(clientX: number, clientY: number): Pt;
}
export interface PlanCropHooks {
  crops(): Crop[];
  picked(): number | null;
  pick(id: number | null): void;
  drawn(ring: Pt[]): void;
  live(id: number, ring: Pt[]): void;
  done(): void;
  /** A crop starts or stops being drawn. */
  drawing(on: boolean): void;
  /** The drawing tool was put down. */
  stopped(): void;
}

const dot = (a: Pt, b: Pt) => a[0] * b[0] + a[1] * b[1];
const less = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
/** Four square corners: pulling one keeps the rectangle. */
export function isBox(r: Pt[]): boolean {
  if (r.length !== 4) return false;
  return r.every((p, i) => {
    const [u, v] = [less(r[(i + 1) % 4], p), less(r[(i + 3) % 4], p)];
    return Math.abs(dot(u, v)) < 0.01 * Math.hypot(...u) * Math.hypot(...v);
  });
}
/** Rectangle from two opposite corners, its sides along `dir`. */
export function boxFrom(a: Pt, b: Pt, dir: Pt): Pt[] {
  const d = less(b, a);
  const u = dot(d, dir);
  const far: Pt = [a[0] + dir[0] * u, a[1] + dir[1] * u];
  const other: Pt = [b[0] - dir[0] * u, b[1] - dir[1] * u];
  return [a, far, b, other];
}
export function moveCorner(r: Pt[], i: number, to: Pt): Pt[] {
  if (!isBox(r)) return r.map((p, k) => (k === i ? to : p));
  const a = r[(i + 2) % 4];
  const side = less(r[(i + 1) % 4], a);
  const len = Math.hypot(...side);
  const box = boxFrom(a, to, [side[0] / len, side[1] / len]);
  // Same order as before: opposite corner, next, pulled corner, previous.
  return r.map((_, k) => [box[2], box[3], box[0], box[1]][(k - i + 4) % 4]);
}

export function createPlanCrops({ host, at }: PlanView, dir: Pt, hooks: PlanCropHooks) {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('class', 'sc-plan');
  svg.setAttribute('aria-hidden', 'true');
  const grips = el('div', { class: 'sc-grips' });
  const hint = el('span', { role: 'status' });
  const finish = el('button', { class: 'btn', type: 'button', onclick: () => end() }, 'Terminer');
  // Fingers have no Backspace, no Suppr and no sure double click: two buttons, shown only after a touch.
  const undo = el('button', { class: 'btn', type: 'button', hidden: true, onclick: () => { points.pop(); pointer = null; draw(); } }, 'Enlever le dernier point');
  const bar = el('div', { class: 'sc-bar', hidden: true }, hint, finish, undo, el('button', { class: 'btn', type: 'button', onclick: () => tool(null) }, 'Abandonner'));
  const cornerName = el('span', { role: 'status' });
  const cornerBar = el('div', { class: 'sc-bar', hidden: true }, cornerName, el('button', { class: 'btn', type: 'button', onclick: () => { if (corner) erase(corner.i); } }, 'Enlever ce point'));
  host.append(svg, grips, bar, cornerBar);
  let shown = false;
  let drawing: 'box' | 'poly' | null = null;
  let points: Pt[] = [];
  let pointer: Pt | null = null;
  /** The finger or mouse now drawing: a palm or a second finger adds nothing. */
  let hand: number | null = null;
  /** The corner touched last, on this crop. */
  let corner: { crop: number; i: number } | null = null;
  let touched = false;

  /** The plan only tells the ground under a pixel; two readings give the way back. */
  function view(): (p: Pt) => Pt {
    const b = host.getBoundingClientRect();
    const [p, q] = [at(b.left, b.top), at(b.left + 1000, b.top + 1000)];
    return ([x, y]) => [((x - p[0]) / (q[0] - p[0])) * 1000, ((y - p[1]) / (q[1] - p[1])) * 1000];
  }
  const path = (ring: Pt[], to: (p: Pt) => Pt, cls: string, close = true) => {
    const n = document.createElementNS(NS, 'path');
    n.setAttribute('class', cls);
    n.setAttribute('d', ring.length ? `M${ring.map((p) => to(p).map((v) => v.toFixed(1)).join(' ')).join('L')}${close ? 'Z' : ''}` : '');
    return n;
  };

  function draw(): void {
    svg.replaceChildren();
    const picked = hooks.crops().find((c) => c.id === hooks.picked());
    if (!shown || drawing || !picked || corner?.crop !== picked.id || corner.i >= picked.ring.length) corner = null;
    cornerBar.hidden = !corner || picked!.ring.length < 4;
    if (corner) cornerName.textContent = `Point ${corner.i + 1}`;
    undo.hidden = !touched || drawing !== 'poly' || !points.length;
    if (!shown && !drawing) return grips.replaceChildren();
    const to = view();
    for (const c of hooks.crops()) {
      const state = `${c.mode}${c.on ? '' : ' off'}${c === picked ? ' on' : ''}`;
      svg.append(path(c.ring, to, 'sc-halo'), path(c.ring, to, `sc-crop ${state}`));
    }
    if (drawing) {
      const ring = drawing === 'box' && points.length && pointer ? boxFrom(points[0], pointer, dir) : pointer ? [...points, pointer] : points;
      svg.append(path(ring, to, 'sc-halo', drawing === 'box'), path(ring, to, 'sc-crop on', drawing === 'box'));
      for (const p of points) {
        const c = document.createElementNS(NS, 'circle');
        const [x, y] = to(p);
        for (const [k, v] of Object.entries({ cx: x, cy: y, r: 6, class: 'sc-point' })) c.setAttribute(k, String(v));
        svg.append(c);
      }
      return grips.replaceChildren();
    }
    drawGrips(picked, to);
  }

  /** The same buttons are kept while they are used: focus and a held finger stay on them. */
  function drawGrips(c: Crop | undefined, to: (p: Pt) => Pt): void {
    const n = c?.ring.length ?? 0;
    const sides = c && n < MAX_POINTS ? c.ring.map((p, i) => ({ i, p, q: c.ring[(i + 1) % n] })).filter(({ p, q }) => Math.hypot(...less(to(p), to(q))) >= 96) : [];
    const want = c ? [...c.ring.map((p, i) => ({ key: `p${i}`, p, i })), ...sides.map(({ i, p, q }) => ({ key: `s${i}`, p: [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2] as Pt, i })), { key: 'm', p: middle(c.ring), i: -1 }] : [];
    const old = new Map([...grips.children].map((b) => [(b as HTMLElement).dataset.key!, b as HTMLButtonElement]));
    for (const { key, p, i } of want) {
      const b = old.get(key) ?? grip(key, i);
      old.delete(key);
      const [x, y] = to(p);
      b.classList.toggle('chosen', key === `p${corner?.i}`);
      b.style.transform = `translate(${x - 22}px, ${y - 22}px)`;
    }
    for (const b of old.values()) if (!b.hasAttribute('data-held')) b.remove();
  }
  const middle = (r: Pt[]): Pt => [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
  const now = () => hooks.crops().find((c) => c.id === hooks.picked());

  function erase(i: number): void {
    const c = now();
    if (!c || c.ring.length < 4) return;
    const ring = c.ring.filter((_, k) => k !== i);
    if (wrong(ring)) { cornerName.textContent = 'Ce point ne peut pas être enlevé.'; return; }
    corner = null;
    hooks.live(c.id, ring);
    hooks.done();
    draw();
  }

  function grip(key: string, i: number): HTMLButtonElement {
    const kind = key[0];
    const label = kind === 'p' ? `Point ${i + 1} de la découpe. Flèches pour déplacer, Suppr pour enlever` : kind === 's' ? `Ajouter un point sur le côté ${i + 1}` : 'Déplacer la découpe entière';
    const b = el('button', { class: `sc-grip ${kind}`, type: 'button', 'aria-label': label, title: label, 'data-key': key });
    let from: { ring: Pt[]; p: Pt; index: number } | null = null;
    let held = 0;
    const start = (p: Pt) => {
      const c = now();
      if (!c) return null;
      if (kind !== 's') return { ring: c.ring, p, index: i };
      const q = c.ring[(i + 1) % c.ring.length];
      const ring = [...c.ring.slice(0, i + 1), [(c.ring[i][0] + q[0]) / 2, (c.ring[i][1] + q[1]) / 2] as Pt, ...c.ring.slice(i + 1)];
      return { ring, p, index: i + 1 };
    };
    const change = (s: NonNullable<typeof from>, dx: number, dy: number) => {
      const c = now();
      if (!c) return;
      const ring = kind === 'm' ? s.ring.map(([x, y]): Pt => [x + dx, y + dy]) : moveCorner(s.ring, s.index, [s.ring[s.index][0] + dx, s.ring[s.index][1] + dy]);
      if (!wrong(ring)) hooks.live(c.id, ring);
    };
    b.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      e.preventDefault();
      e.stopPropagation();
      if (from) return; // a second finger on the same handle
      held = e.pointerId;
      const c = now();
      corner = kind === 'p' && c && e.pointerType !== 'mouse' ? { crop: c.id, i } : null;
      b.focus({ preventScroll: true });
      b.setPointerCapture(e.pointerId);
      b.dataset.held = '';
      from = start(at(e.clientX, e.clientY));
    });
    b.addEventListener('pointermove', (e) => {
      if (!from || e.pointerId !== held) return;
      const p = at(e.clientX, e.clientY);
      change(from, p[0] - from.p[0], p[1] - from.p[1]);
    });
    const release = (e: PointerEvent) => {
      if (!from || e.pointerId !== held) return;
      from = null;
      delete b.dataset.held;
      hooks.done();
      draw();
    };
    b.addEventListener('pointerup', release);
    b.addEventListener('lostpointercapture', release);
    if (kind === 'p') b.addEventListener('dblclick', () => erase(i));
    b.addEventListener('keydown', (e) => {
      const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, Pt>)[e.key];
      if (e.key === 'Delete' || e.key === 'Backspace') { if (kind === 'p') erase(i); }
      else if (kind === 's' && (e.key === 'Enter' || e.key === ' ')) { const s = start([0, 0]); if (s) { change(s, 0, 0); hooks.done(); } }
      else if (d && kind !== 's') { const s = start([0, 0]); const k = e.shiftKey ? 1 : 0.1; if (s) change(s, d[0] * k, d[1] * k); }
      else return;
      e.preventDefault();
      e.stopPropagation();
    });
    b.addEventListener('keyup', (e) => { if (e.key.startsWith('Arrow') && kind !== 's') hooks.done(); });
    grips.append(b);
    return b;
  }

  // --- drawing ------------------------------------------------------------------
  function tool(next: typeof drawing): void {
    const was = drawing;
    drawing = next;
    points = [];
    pointer = null;
    hand = null;
    touched = false;
    bar.hidden = !next;
    finish.hidden = next !== 'poly';
    svg.classList.toggle('draw', !!next);
    hint.textContent = next === 'box' ? 'Rectangle : tirez d’un coin à l’autre.' : 'Polygone : touchez chaque coin, puis « Terminer ».';
    hooks.drawing(!!next);
    if (was && !next) hooks.stopped();
    draw();
  }
  function end(): void {
    const why = wrong(points);
    if (why) { hint.textContent = why; return; }
    const ring = points;
    tool(null);
    hooks.drawn(ring);
  }
  svg.addEventListener('pointerdown', (e) => {
    if (!drawing || e.button) return;
    e.preventDefault();
    e.stopPropagation();
    if (hand !== null) return;
    touched = e.pointerType !== 'mouse';
    const p = at(e.clientX, e.clientY);
    if (drawing === 'box') {
      points = [p];
    } else {
      const to = view();
      if (points.length > 2 && Math.hypot(...less(to(points[0]), to(p))) < 16) return end();
      if (points.length < MAX_POINTS) points.push(p);
    }
    hand = e.pointerId;
    svg.setPointerCapture(e.pointerId);
    pointer = p;
    draw();
  });
  svg.addEventListener('lostpointercapture', (e) => {
    if (e.pointerId !== hand) return;
    hand = null;
    // Windows took the touch away: the rectangle is not finished.
    if (drawing === 'box') { points = []; pointer = null; draw(); }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!drawing || !points.length || (hand !== null && e.pointerId !== hand)) return;
    pointer = at(e.clientX, e.clientY);
    draw();
  });
  svg.addEventListener('pointerup', (e) => {
    if (drawing !== 'box' || !points.length || e.pointerId !== hand) return;
    const ring = boxFrom(points[0], at(e.clientX, e.clientY), dir);
    if (wrong(ring)) { points = []; draw(); return; }
    tool(null);
    hooks.drawn(ring);
  });
  // The plan below keeps its zoom while a crop is drawn.
  svg.addEventListener('wheel', (e) => {
    e.preventDefault();
    host.querySelector('.vplan')?.dispatchEvent(new WheelEvent('wheel', e));
  }, { passive: false });
  const key = (e: KeyboardEvent) => {
    if (!drawing) return;
    if (e.key === 'Escape') tool(null);
    else if (e.key === 'Enter' && drawing === 'poly') end();
    else if (e.key === 'Backspace' && drawing === 'poly') { points.pop(); draw(); } else return;
    e.preventDefault();
    e.stopPropagation();
  };
  window.addEventListener('keydown', key, true);

  // The plan redraws itself when it is moved or zoomed; this layer follows.
  let frame = 0;
  const later = () => { frame ||= requestAnimationFrame(() => { frame = 0; draw(); }); };
  const watch = new MutationObserver(later);
  const plan = host.querySelector('.vplan');
  if (plan) watch.observe(plan, { childList: true, subtree: true });
  const resize = new ResizeObserver(later);
  resize.observe(host);

  return {
    tool,
    get drawing() { return drawing; },
    show(on: boolean) { shown = on; draw(); },
    draw,
    dispose() {
      watch.disconnect();
      resize.disconnect();
      window.removeEventListener('keydown', key, true);
      cancelAnimationFrame(frame);
      svg.remove();
      grips.remove();
      bar.remove();
    },
  };
}
