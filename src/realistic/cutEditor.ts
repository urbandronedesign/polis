/**
 * Reshaping the cut in the Google view: one handle per point and per side, over the image.
 * The handles are real buttons, so the keyboard and a screen reader reach them too.
 * Points lie on the ground given by the host (IGN heights), never on Google's geometry.
 */

import { el } from '../ui/dom';
import { createPress, slop, usesFingers } from '../ui/touch';
import type { Pt } from '../volume/frame';
import { addPoint, fault, lineCrosses, middle, movePoint, moveSide, removePoint, withRing, type Outline } from './cut';

export interface CutHost {
  canvas: HTMLCanvasElement;
  /** Ground point under a pixel of the page. */
  ground(x: number, y: number): Pt | null;
  /** Pixel of the page showing a ground point; null behind the camera. */
  screen(p: Pt): [number, number] | null;
  outlines(): Outline[];
  /** A change in progress. */
  live(next: Outline[]): void;
  /** Makes one step of it. */
  commit(): void;
  /** Farthest a point may go, in metres from the parcel's centre. */
  reach: number;
  topView(): void;
  reset(): void;
  finish(): void;
}

type Handle = { o: number; i: number; side: boolean };
const SVG = 'http://www.w3.org/2000/svg';
const HINT = 'Point : glisser, ou flèches du clavier. Milieu d’un côté (+) : glisser pour déplacer le côté, cliquer pour y ajouter un point. Suppr : enlever le point.';
const DRAW = 'Cliquez les points un par un, au sol. Cliquez le premier point, ou Entrée, pour fermer. Retour arrière : enlever le dernier. Échap : abandonner.';
const DRAW_TOUCH = 'Touchez les points un par un, au sol. Touchez le premier point pour fermer. Le même bouton abandonne.';
const drawing = () => (usesFingers() ? DRAW_TOUCH : DRAW);

export type CutEditor = ReturnType<typeof createCutEditor>;

export function createCutEditor(h: CutHost) {
  const svg = document.createElementNS(SVG, 'svg');
  svg.setAttribute('aria-hidden', 'true');
  const handles = el('div', { role: 'group', 'aria-label': 'Points de la découpe' });
  const over = el('div', { class: 'rv-cut' }, handles);
  over.prepend(svg);
  const hint = el('p', { class: 'vw-hint', role: 'status' });
  const say = (text: string, bad = false) => {
    hint.textContent = text;
    hint.classList.toggle('bad', bad);
  };
  const button = (label: string, title: string, onclick: () => void) => el('button', { class: 'vw-tool', type: 'button', title, onclick }, label);

  let list: Handle[] = [];
  let buttons: HTMLButtonElement[] = [];
  let last: Handle | null = null;
  /** Shown while a drag makes an impossible outline: the cut itself keeps the last good one. */
  let wrong: Outline[] | null = null;
  let draft: { pts: Pt[]; pointer: Pt | null; all: boolean } | null = null;
  let drag: { move(e: PointerEvent): void; moved: boolean } | null = null;
  let holder = -1;
  let swallowClick = false;
  let settle: ReturnType<typeof setTimeout> | undefined;

  const shown = () => wrong ?? h.outlines();

  // --- drawing over the image --------------------------------------------------
  function path(points: ([number, number] | null)[], closed: boolean, cls: string): void {
    const box = over.getBoundingClientRect();
    let d = '';
    const n = points.length;
    for (let i = 0; i < (closed ? n : n - 1); i++) {
      const [a, b] = [points[i], points[(i + 1) % n]];
      if (a && b) d += `M${a[0] - box.left} ${a[1] - box.top}L${b[0] - box.left} ${b[1] - box.top}`;
    }
    for (const c of ['halo', cls]) {
      const p = document.createElementNS(SVG, 'path');
      p.setAttribute('d', d);
      p.setAttribute('class', c);
      svg.append(p);
    }
  }

  /** Follows the camera: runs after each image. */
  function place(): void {
    svg.replaceChildren();
    const box = over.getBoundingClientRect();
    const now = shown();
    now.forEach((o) => path(o.ring.map(h.screen), true, wrong ? 'bad' : draft?.all ? 'old' : o.keep ? 'keep' : 'line'));
    if (draft) {
      const line = [...draft.pts, ...(draft.pointer ? [draft.pointer] : [])];
      path(line.map(h.screen), false, lineCrosses(line) ? 'bad' : 'line');
      draft.pts.forEach((p, i) => {
        const at = h.screen(p);
        if (!at) return;
        const c = document.createElementNS(SVG, 'circle');
        for (const [k, v] of Object.entries({ cx: at[0] - box.left, cy: at[1] - box.top, r: i ? 5 : 9 })) c.setAttribute(k, String(v));
        svg.append(c);
      });
    }
    list.forEach((k, n) => {
      const r = now[k.o]?.ring;
      const b = buttons[n];
      // An image can be drawn between a change and `refresh`: this point may be gone.
      const at = r?.[k.i] && h.screen(k.side ? middle(r, k.i) : r[k.i]);
      let small = false;
      if (at && k.side) {
        const [p, q] = [h.screen(r[k.i]), h.screen(r[(k.i + 1) % r.length])];
        small = !p || !q || Math.hypot(p[0] - q[0], p[1] - q[1]) < 64; // it would cover the points
      }
      b.hidden = !at || (small && b !== document.activeElement);
      if (at) b.style.transform = `translate(${at[0] - box.left}px, ${at[1] - box.top}px)`;
    });
  }

  /** One button per point and side, kept from one drawing to the next so that the focus stays. */
  function refresh(): void {
    const all = draft ? [] : shown();
    list = all.flatMap(({ ring }, o) => ring.flatMap((_, i): Handle[] => [{ o, i, side: false }, { o, i, side: true }]));
    while (buttons.length > list.length) buttons.pop()!.remove();
    while (buttons.length < list.length) {
      const b = el('button', { type: 'button' });
      buttons.push(b);
      handles.append(b);
    }
    list.forEach((k, n) => {
      const zone = all.length > 1 ? `Zone ${k.o + 1}${all[k.o].keep ? ', partie gardée' : ''}. ` : '';
      const label = zone + (k.side ? `Côté ${k.i + 1} : déplacer, ou ajouter un point` : `Point ${k.i + 1} sur ${all[k.o].ring.length}`);
      if (buttons[n].getAttribute('aria-label') !== label) buttons[n].setAttribute('aria-label', label);
      buttons[n].className = `${k.side ? 'side' : 'pt'}${last && !last.side && last.o === k.o && last.i === k.i && !k.side ? ' on' : ''}`;
    });
    if (last && !all[last.o]?.ring[last.i]) last = null;
    dropPoint.disabled = draft ? !draft.pts.length : !last || last.side;
    dropZone.disabled = !all.length || !!draft;
    redraw.setAttribute('aria-pressed', String(!!draft?.all));
    redraw.classList.toggle('on', !!draft?.all);
    more.setAttribute('aria-pressed', String(!!draft && !draft.all));
    more.classList.toggle('on', !!draft && !draft.all);
    place();
  }
  const pick = (k: Handle | null) => { last = k; refresh(); };
  function focus(k: Handle): void {
    pick(k);
    buttons[list.findIndex((x) => x.o === k.o && x.i === k.i && x.side === k.side)]?.focus({ preventScroll: true });
  }

  // --- changes -------------------------------------------------------------------
  const inReach = (r: Pt[]) => r.every((p) => Math.hypot(...p) <= h.reach);
  const problem = (r: Pt[]) => fault(r) ?? (inReach(r) ? null : `Trop loin : ${Math.round(h.reach)} m au plus du centre de la parcelle.`);
  /** One whole change; false when refused. */
  function change(o: number, r: Pt[], wait = false): boolean {
    const why = problem(r);
    if (why) {
      say(`Refusé. ${why}`, true);
      return false;
    }
    h.live(withRing(h.outlines(), o, r));
    clearTimeout(settle);
    if (wait) settle = setTimeout(h.commit, 700); // a held arrow key is one step
    else h.commit();
    say(HINT);
    return true;
  }
  const split = (o: number, i: number) => {
    h.commit();
    if (change(o, addPoint(h.outlines()[o].ring, i))) focus({ o, i: i + 1, side: false });
  };
  function erase(): void {
    if (!last || last.side) return;
    const { o, i } = last;
    const r = h.outlines()[o].ring;
    if (r.length <= 3) return say('Une zone garde au moins trois points. Pour l’enlever : « Supprimer la zone ».', true);
    h.commit();
    if (change(o, removePoint(r, i))) focus({ o, i: Math.max(0, i - 1), side: false });
  }
  function eraseZone(): void {
    const all = h.outlines();
    if (!all.length) return;
    if (!last && all.length > 1) return say('Choisissez d’abord un point de la zone à supprimer.', true);
    h.commit();
    h.live(all.filter((_, i) => i !== (last?.o ?? 0)));
    h.commit();
    last = null;
    refresh();
    say(all.length > 1 ? 'Zone supprimée.' : 'Plus aucune zone : la ville de Google est entière. « Redessiner » pour en tracer une.');
  }

  // --- pointer on a handle ---------------------------------------------------------
  const handleOf = (t: EventTarget | null) => list[buttons.indexOf((t as HTMLElement | null)?.closest?.('button') as HTMLButtonElement)];
  handles.addEventListener('pointerdown', (e) => {
    const k = handleOf(e.target);
    // One finger at a time: a second one never takes the place of the first.
    if (!k || e.button !== 0 || drag) return;
    holder = e.pointerId;
    h.commit();
    clearTimeout(settle);
    const b = e.target as HTMLElement;
    b.setPointerCapture(e.pointerId);
    b.focus({ preventScroll: true });
    const { ring } = h.outlines()[k.o];
    const start = h.ground(e.clientX, e.clientY);
    const [x0, y0] = [e.clientX, e.clientY];
    swallowClick = false;
    pick(k);
    if (!start) return;
    let refused = '';
    drag = {
      moved: false,
      move(m) {
        if (!this.moved && Math.hypot(m.clientX - x0, m.clientY - y0) < slop(m)) return;
        this.moved = true;
        const p = h.ground(m.clientX, m.clientY);
        if (!p) return;
        const d: Pt = [p[0] - start[0], p[1] - start[1]];
        const next = k.side ? moveSide(ring, k.i, d) : movePoint(ring, k.i, [ring[k.i][0] + d[0], ring[k.i][1] + d[1]]);
        const why = problem(next) ?? '';
        wrong = why ? withRing(h.outlines(), k.o, next) : null;
        if (why !== refused) say(why ? `${why} La découpe garde sa dernière forme possible.` : HINT, !!why);
        refused = why;
        if (why) place();
        else h.live(withRing(h.outlines(), k.o, next));
      },
    };
  });
  handles.addEventListener('pointermove', (e) => { if (e.pointerId === holder) drag?.move(e); });
  const drop = (e: PointerEvent) => {
    if (!drag || e.pointerId !== holder) return;
    swallowClick = drag.moved;
    drag = null;
    if (wrong) say(`Refusé. ${hint.textContent}`, true);
    wrong = null;
    h.commit();
    refresh();
  };
  handles.addEventListener('pointerup', drop);
  handles.addEventListener('pointercancel', drop);
  handles.addEventListener('click', (e) => {
    const k = handleOf(e.target);
    if (swallowClick) return void (swallowClick = false);
    if (k?.side) split(k.o, k.i);
  });
  handles.addEventListener('focusin', (e) => {
    const k = handleOf(e.target);
    if (k && !drag && (k.o !== last?.o || k.i !== last.i || k.side !== last.side)) pick(k);
  });
  // The wheel zooms, handle or not.
  handles.addEventListener('wheel', (e) => {
    e.preventDefault();
    h.canvas.dispatchEvent(new WheelEvent('wheel', e));
  }, { passive: false });

  // --- drawing point by point --------------------------------------------------------
  const press = createPress();
  function draw(all: boolean): void {
    h.commit();
    draft = draft?.all === all ? null : { pts: [], pointer: null, all };
    last = null;
    h.canvas.style.cursor = draft ? 'crosshair' : '';
    refresh();
    say(draft ? drawing() : HINT);
  }
  function stopDrawing(text = HINT): void {
    draft = null;
    h.canvas.style.cursor = '';
    refresh();
    say(text);
  }
  /** The last point placed is taken back. */
  function unplace(): void {
    draft?.pts.pop();
    refresh();
    say(drawing());
  }
  function close(): boolean {
    if (!draft) return false;
    const why = problem(draft.pts);
    if (why) {
      say(`Impossible de fermer. ${why}`, true);
      return true;
    }
    const ring = draft.pts;
    h.live([...(draft.all ? [] : h.outlines()), { ring, keep: false }]);
    h.commit();
    stopDrawing();
    focus({ o: h.outlines().length - 1, i: 0, side: false });
    return true;
  }
  function click(x: number, y: number): void {
    if (!draft) return;
    const { pts } = draft;
    const first = pts.length > 2 && h.screen(pts[0]);
    if (first && Math.hypot(first[0] - x, first[1] - y) < (usesFingers() ? 26 : 14)) return void close();
    const p = h.ground(x, y);
    if (!p || !inReach([p])) return say(`Trop loin : ${Math.round(h.reach)} m au plus du centre de la parcelle.`, true);
    const prev = pts[pts.length - 1];
    if (prev && Math.hypot(prev[0] - p[0], prev[1] - p[1]) < 0.2) return; // a double click
    if (lineCrosses([...pts, p])) return say('Refusé. Ce côté en croise un autre : cliquez ailleurs.', true);
    pts.push(p);
    say(drawing());
    refresh();
  }
  const onDown = (e: PointerEvent) => press.down(e);
  const onUp = (e: PointerEvent) => {
    // Turning the view while drawing is no click.
    if (press.up(e) && draft) click(e.clientX, e.clientY);
  };
  const onMove = (e: PointerEvent) => {
    if (!draft || e.buttons) return;
    draft.pointer = h.ground(e.clientX, e.clientY);
    place();
  };
  h.canvas.addEventListener('pointerdown', onDown);
  h.canvas.addEventListener('pointerup', onUp);
  h.canvas.addEventListener('pointermove', onMove);

  // --- buttons and keys -----------------------------------------------------------------
  const redraw = button('Redessiner', 'Tracer un nouveau contour à la place de celui-ci', () => draw(true));
  const more = button('Ajouter une zone', 'Tracer une zone de plus', () => draw(false));
  const dropPoint = button('Supprimer le point', 'Suppr', () => { if (draft) unplace(); else erase(); });
  const dropZone = button('Supprimer la zone', 'Enlever la zone du point choisi', eraseZone);
  const bar = el('div', { class: 'vw-tools rv-tools', role: 'toolbar', 'aria-label': 'Découpe' },
    el('div', {}, redraw, more, dropPoint, dropZone,
      button('Réinitialiser', 'Revenir à la découpe proposée au départ', () => { last = null; h.reset(); if (draft) stopDrawing(); }),
      button('Vue de dessus', 'Regarder la parcelle à la verticale', h.topView),
      button('Terminer', 'Échap', h.finish)), hint);

  /** True when the key was one of ours. */
  function key(e: KeyboardEvent): boolean {
    if (e.ctrlKey || e.metaKey || e.altKey) return false;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, select')) return false;
    if (e.key === 'Escape') {
      if (draft) stopDrawing();
      else h.finish();
      return true;
    }
    if (draft) {
      if (e.key === 'Enter' && !t.closest('button')) return close();
      if (e.key !== 'Backspace') return false;
      unplace();
      return true;
    }
    const k = handleOf(t);
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (k && !k.side) last = k;
      erase();
      return true;
    }
    if (!k) return false;
    if (e.key === '+' || e.key === 'Insert') {
      split(k.o, k.i);
      return true;
    }
    const way = ({ ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] } as Record<string, Pt>)[e.key];
    if (!way) return false;
    // As seen on screen, whichever way the camera looks.
    const { ring } = h.outlines()[k.o];
    const at = h.screen(k.side ? middle(ring, k.i) : ring[k.i]);
    const [a, b] = at ? [h.ground(...at), h.ground(at[0] + way[0] * 20, at[1] + way[1] * 20)] : [null, null];
    if (!a || !b) return true;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const step = e.shiftKey ? 1 : 0.25;
    const d: Pt = [((b[0] - a[0]) / len) * step, ((b[1] - a[1]) / len) * step];
    change(k.o, k.side ? moveSide(ring, k.i, d) : movePoint(ring, k.i, [ring[k.i][0] + d[0], ring[k.i][1] + d[1]]), true);
    return true;
  }

  say(HINT);
  return {
    over, bar, key, refresh, place,
    dispose() {
      clearTimeout(settle);
      h.commit();
      h.canvas.removeEventListener('pointerdown', onDown);
      h.canvas.removeEventListener('pointerup', onUp);
      h.canvas.removeEventListener('pointermove', onMove);
      h.canvas.style.cursor = '';
      over.remove();
      bar.remove();
    },
  };
}
