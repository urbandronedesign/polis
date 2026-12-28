/**
 * The section line held directly in the 3D view: slide it, turn it, pull one of its ends. Real buttons over the
 * canvas: mouse, finger and arrow keys. The plan holds the same line (plan2d.ts); this file keeps none of its own.
 */

import * as THREE from 'three';
import { el } from '../ui/dom';
import type { Pt } from './frame';
import type { Stage3D } from './scene3d';
import { allowedCut, axes, bearing, nearBearing, pullEnd, setCutBy, slideCut, type Cut } from './section';

const NS = 'http://www.w3.org/2000/svg';
const RAD = Math.PI / 180;
/** Pixels between the middle of the line and the handles that stand off it. */
const ARM = 96;
/** Pixels kept free at the bottom: the line of help stands there. */
const LOW = 104;

const ICONS = {
  slide: 'M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4',
  turn: 'M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5',
};

export interface CutHooks {
  /** Null: no section open, or nothing to hold now. */
  line(): Cut | null;
  rings: Pt[][];
  /** Altitude of the ground the handles lie on. */
  floor(): number;
  /** While held; `done` once let go. */
  live(next: Cut): void;
  done(): void;
}

const metres = (v: number) => `${v.toLocaleString('fr-FR', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} m`;
export const sayBearing = (c: Cut) => `${Math.round(bearing(c)) % 360}°`;

export function createCutHandles(stage: Stage3D, h: CutHooks) {
  const { camera, canvas, host } = stage;
  const lines = document.createElementNS(NS, 'svg');
  lines.setAttribute('class', 'sc-lines');
  lines.setAttribute('aria-hidden', 'true');
  const said = el('p', { class: 'vc-said', role: 'status', hidden: true });
  const root = el('div', { class: 'sc-handles vc-handles', role: 'group', 'aria-label': 'Poignées de la coupe' });
  root.append(lines, said);
  host.append(root);

  const world = ([x, y]: Pt) => new THREE.Vector3(x, h.floor() - stage.datum(), -y);
  function screen(p: Pt): Pt | null {
    const v = world(p).project(camera);
    return v.z > 1 ? null : [((v.x + 1) / 2) * canvas.clientWidth, ((1 - v.y) / 2) * canvas.clientHeight];
  }
  /** Where the pointer meets the ground. Null at the horizon: one pixel there is worth hundreds of metres. */
  function onFloor(e: PointerEvent): Pt | null {
    const b = canvas.getBoundingClientRect();
    const r = new THREE.Raycaster();
    r.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera);
    if (r.ray.direction.y > -0.03) return null;
    const hit = r.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), stage.datum() - h.floor()), new THREE.Vector3());
    return hit && [hit.x, -hit.z];
  }
  const middle = ({ a, b }: Cut): Pt => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  /** Metres that measure ARM pixels at the middle of the line. */
  const arm = (c: Cut) => (ARM * 2 * camera.position.distanceTo(world(middle(c))) * Math.tan((camera.fov * RAD) / 2)) / Math.max(1, canvas.clientHeight);

  /** Off the middle, where the handles of the volume are: towards A (-1) or A' (1). */
  const aside = (c: Cut, way: 1 | -1): Pt => axes(c).at(axes(c).length / 2 + way * Math.min(arm(c) * 1.9, axes(c).length * 0.3));

  type Move = (e: PointerEvent) => { cut: Cut; say: string } | null;
  let held: { from: Cut; back(): void } | null = null;
  let quiet = 0;
  function speak(text: string): void {
    said.textContent = text;
    said.hidden = !text;
  }
  function put(next: { cut: Cut; say: string } | null): void {
    if (!next) return;
    if (!allowedCut(next.cut)) return speak('La coupe doit rester sur le site.');
    speak(next.say);
    h.live(next.cut);
  }

  const all: { button: HTMLButtonElement; at(c: Cut): Pt }[] = [];
  function handle(label: string, content: Node, at: (c: Cut) => Pt, grab: (from: Cut, start: Pt) => Move, keys: (c: Cut, way: number, big: boolean) => { cut: Cut; say: string }): void {
    let move: Move | null = null;
    let last: PointerEvent | null = null;
    let frame = 0;
    const flush = () => { frame = 0; if (move && last) put(move(last)); last = null; };
    const end = () => {
      if (!move) return;
      cancelAnimationFrame(frame);
      flush();
      move = held = null;
      speak('');
      h.done();
    };
    const button = el('button', { class: 'sc-handle vc-handle', type: 'button', 'aria-label': label, title: label });
    button.append(content);
    button.addEventListener('pointerdown', (e) => {
      const line = h.line();
      if (e.button || move || held || !line) return;
      e.preventDefault();
      button.focus({ preventScroll: true });
      const start = onFloor(e);
      if (!start) return speak('Regardez la maquette d’un peu plus haut pour déplacer la coupe.');
      button.setPointerCapture(e.pointerId);
      move = grab(line, start);
      held = { from: line, back: () => { move = last = null; cancelAnimationFrame(frame); frame = 0; button.releasePointerCapture(e.pointerId); } };
    });
    button.addEventListener('pointermove', (e) => {
      if (!move || !button.hasPointerCapture(e.pointerId)) return;
      last = e;
      frame ||= requestAnimationFrame(flush);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) button.addEventListener(type, end);
    button.addEventListener('contextmenu', (e) => e.preventDefault());
    button.addEventListener('keydown', (e) => {
      const line = h.line();
      if (e.key === 'Escape' && held) {
        // As it was before it was taken.
        const { from, back } = held;
        e.stopPropagation();
        back();
        held = null;
        speak('');
        h.live(from);
        return h.done();
      }
      const way = { ArrowLeft: -1, ArrowDown: -1, ArrowRight: 1, ArrowUp: 1 }[e.key];
      if (!way || !line || held) return;
      e.preventDefault();
      e.stopPropagation(); // the workshop moves the volumes with these keys
      put(keys(line, way, e.shiftKey));
    });
    button.addEventListener('keyup', (e) => {
      if (!e.key.startsWith('Arrow')) return;
      h.done();
      clearTimeout(quiet);
      quiet = window.setTimeout(() => { if (!held) speak(''); }, 1500);
    });
    root.append(button);
    all.push({ button, at });
  }
  const icon = (d: string) => {
    const s = document.createElementNS(NS, 'svg');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    s.append(document.createElementNS(NS, 'path'));
    s.firstElementChild!.setAttribute('d', d);
    return s;
  };
  const tenth = (v: number) => Math.round(v * 10) / 10;
  const slid = (from: Cut, d: number) => ({ cut: slideCut(from, d), say: d ? `${d > 0 ? 'Avancée de' : 'Reculée de'} ${metres(Math.abs(d))}` : 'Place de départ' });
  const turned = (cut: Cut, how = '') => ({ cut, say: `Direction ${sayBearing(cut)}${how && `, ${how} à une limite`}` });
  const pulled = (cut: Cut, how = '') => ({ cut, say: `${metres(axes(cut).length)}, direction ${sayBearing(cut)}${how && `, ${how} à une limite`}` });

  // Before the cut face, where nothing stands: the handle never hides what is looked at.
  const slide = icon(ICONS.slide);
  handle('Avancer ou reculer la coupe. Flèches : 50 cm, avec Maj : 5 m. Échap pendant le geste : annuler', slide, (c) => {
    const { look } = axes(c);
    const [m, r] = [aside(c, -1), arm(c) * 0.75];
    return [m[0] - look[0] * r, m[1] - look[1] * r];
  }, (from, start) => {
    const { look } = axes(from);
    return (e) => {
      const p = onFloor(e);
      return p && slid(from, tenth((p[0] - start[0]) * look[0] + (p[1] - start[1]) * look[1]));
    };
  }, (c, way, big) => slid(c, way * (big ? 5 : 0.5)));
  handle('Tourner la coupe. Flèches : 1°, avec Maj : 15°. Alt : sans accrocher les limites', icon(ICONS.turn), (c) => aside(c, 1), (from, start) => {
    const m = middle(from);
    const way = (p: Pt) => Math.atan2(p[0] - m[0], p[1] - m[1]) / RAD;
    const [first, was] = [way(start), bearing(from)];
    return (e) => {
      const p = onFloor(e);
      if (!p) return null;
      const to = was + way(p) - first;
      const near = e.altKey ? null : nearBearing(to, h.rings);
      return turned(setCutBy(from, { to: near?.to ?? to }), near?.how);
    };
  }, (c, way, big) => turned(setCutBy(c, { to: bearing(c) + way * (big ? 15 : 1) })));
  for (const [end, name] of [['a', 'A'], ['b', 'A’']] as const) {
    handle(`Tirer l’extrémité ${name} : longueur et direction. Flèches : 1 m, avec Maj : 10 m. Alt : sans accrocher les limites`, el('span', { 'aria-hidden': 'true' }, name), (c) => c[end], (from, start) => (e) => {
      const p = onFloor(e);
      if (!p) return null;
      const r = pullEnd(from, end, [from[end][0] + p[0] - start[0], from[end][1] + p[1] - start[1]], h.rings, e.altKey);
      return pulled(r.cut, r.how);
    }, (c, way, big) => {
      const { u } = axes(c);
      const d = way * (big ? 10 : 1) * (end === 'a' ? -1 : 1);
      return pulled({ ...c, [end]: [c[end][0] + u[0] * d, c[end][1] + u[1] * d] });
    });
  }

  function draw(): void {
    const c = h.line();
    root.hidden = !c;
    if (!c) return;
    const [w, hh] = [canvas.clientWidth, canvas.clientHeight];
    const mid = screen(aside(c, -1));
    const pin = (s: Pt): Pt => [Math.max(24, Math.min(w - 24, s[0])), Math.max(24, Math.min(hh - LOW, s[1]))];
    const parts: string[] = [];
    // In short pieces: a line that runs behind the camera would else be drawn the wrong way.
    const { at, length } = axes(c);
    let pen = false;
    for (let i = 0; i <= 40; i++) {
      const s = screen(at((length * i) / 40));
      if (s) parts.push(`${pen ? 'L' : 'M'}${s[0].toFixed(1)} ${s[1].toFixed(1)}`);
      pen = !!s;
    }
    for (const { button, at: place } of all) {
      const s = screen(place(c));
      button.hidden = !s;
      if (!s) continue;
      const p = pin(s);
      button.style.transform = `translate(${p[0] - 22}px, ${p[1] - 22}px)`;
    }
    const foot = screen(all[0].at(c));
    if (mid && foot) {
      parts.push(`M${mid.map((v) => v.toFixed(1)).join(' ')}L${foot.map((v) => v.toFixed(1)).join(' ')}`);
      // The arrow points the way the line moves on screen.
      slide.style.transform = `rotate(${Math.atan2(mid[0] - foot[0], foot[1] - mid[1]) / RAD}deg)`;
    }
    lines.replaceChildren(...['sc-halo', 'vc-line'].map((k) => {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('class', k);
      path.setAttribute('d', parts.join(''));
      return path;
    }));
  }
  const stop = stage.onDraw(draw);
  draw();
  return {
    draw,
    dispose() { clearTimeout(quiet); stop(); root.remove(); },
  };
}
