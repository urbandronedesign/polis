/** Handles laid over the 3D view to place the scan and to set a crop's heights. Real buttons: finger, mouse and arrow keys. */

import * as THREE from 'three';
import { el } from '../ui/dom';
import type { Pt } from '../volume/frame';
import type { Stage3D } from '../volume/scene3d';
import type { Crop } from './crops';
import { SCALE, type Place } from './place';

export type Mode = 'move' | 'turn' | 'scale';
/** Distance (px) between the middle and the other handles. */
const ARM = 120;
const RAD = Math.PI / 180;
const NS = 'http://www.w3.org/2000/svg';

export interface HandleHooks {
  place(): Place;
  /** While a handle is held; `done` makes one step to undo. */
  live(next: Partial<Place>): void;
  height(which: 'low' | 'high', z: number): void;
  done(): void;
}

const ICONS = {
  move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
  up: 'M12 3v18M8 7l4-4 4 4M8 17l4 4 4-4',
  turn: 'M20 12a8 8 0 1 1-2.6-5.9M20 3v5h-5',
  scale: 'M14 4h6v6M20 4l-7 7M10 20H4v-6M4 20l7-7',
};
const icon = (d: string) => {
  const s = document.createElementNS(NS, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  s.append(Object.assign(document.createElementNS(NS, 'path')));
  s.firstElementChild!.setAttribute('d', d);
  return s;
};

export function createHandles(stage: Stage3D, hooks: HandleHooks) {
  const { camera, canvas, host } = stage;
  const lines = document.createElementNS(NS, 'svg');
  lines.setAttribute('class', 'sc-lines');
  lines.setAttribute('aria-hidden', 'true');
  const root = el('div', { class: 'sc-handles' });
  root.append(lines);
  host.append(root);
  let mode: Mode | null = null;
  let lean = false;
  let crop: { crop: Crop; low: number; high: number } | null = null;

  const world = ([x, y]: Pt, z: number) => new THREE.Vector3(x, z - stage.datum(), -y);
  /** Pixels in the view; null behind the camera. */
  function screen(p: THREE.Vector3): Pt | null {
    const v = p.clone().project(camera);
    return v.z > 1 ? null : [((v.x + 1) / 2) * canvas.clientWidth, ((1 - v.y) / 2) * canvas.clientHeight];
  }
  function ray(e: PointerEvent): THREE.Ray {
    const b = canvas.getBoundingClientRect();
    const r = new THREE.Raycaster();
    r.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera);
    return r.ray;
  }
  /** Where the pointer meets the horizontal plane at `z`. */
  function onFloor(e: PointerEvent, z: number): Pt | null {
    const hit = ray(e).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), stage.datum() - z), new THREE.Vector3());
    return hit && hit.distanceTo(camera.position) < 3000 ? [hit.x, -hit.z] : null;
  }
  /** Altitude of the point of the vertical line at `at` nearest to the pointer. */
  function onPole(e: PointerEvent, at: Pt): number {
    const low = world(at, stage.datum() - 1000);
    const near = new THREE.Vector3();
    ray(e).distanceSqToSegment(low, low.clone().setY(1000), undefined, near);
    return near.y + stage.datum();
  }
  /** Metres that measure ARM pixels at the scan's foot. */
  function arm(): number {
    const p = hooks.place();
    return (ARM * 2 * camera.position.distanceTo(world(p.at, p.z)) * Math.tan((camera.fov * RAD) / 2)) / Math.max(1, canvas.clientHeight);
  }

  interface Handle { button: HTMLButtonElement; at(): THREE.Vector3 | null; shown(): boolean }
  const all: Handle[] = [];
  function handle(label: string, path: string, shown: () => boolean, at: Handle['at'], grab: (e: PointerEvent) => ((e: PointerEvent) => void), keys: (dx: number, dy: number, big: boolean) => void): void {
    let move: ((e: PointerEvent) => void) | null = null;
    let last: PointerEvent | null = null;
    let frame = 0;
    const flush = () => { frame = 0; if (move && last) move(last); last = null; };
    const end = () => {
      if (!move) return;
      cancelAnimationFrame(frame);
      flush();
      move = null;
      hooks.done();
    };
    const button = el('button', { class: 'sc-handle', type: 'button', 'aria-label': label, title: label });
    button.append(icon(path));
    button.addEventListener('pointerdown', (e) => {
      if (e.button || move) return;
      e.preventDefault();
      button.focus({ preventScroll: true });
      button.setPointerCapture(e.pointerId);
      move = grab(e);
    });
    button.addEventListener('pointermove', (e) => {
      if (!move || !button.hasPointerCapture(e.pointerId)) return;
      last = e;
      frame ||= requestAnimationFrame(flush);
    });
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    button.addEventListener('lostpointercapture', end);
    button.addEventListener('keydown', (e) => {
      const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] } as Record<string, Pt>)[e.key];
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      keys(d[0], d[1], e.shiftKey);
    });
    button.addEventListener('keyup', (e) => { if (e.key.startsWith('Arrow')) hooks.done(); });
    root.append(button);
    all.push({ button, at, shown });
  }

  const is = (m: Mode) => () => mode === m;
  handle('Déplacer le scan. Flèches : 10 cm, avec Maj : 1 m', ICONS.move, is('move'), () => world(hooks.place().at, hooks.place().z), (e) => {
    const p = hooks.place();
    const from = onFloor(e, p.z);
    return (now) => {
      const to = onFloor(now, p.z);
      if (from && to) hooks.live({ at: [p.at[0] + to[0] - from[0], p.at[1] + to[1] - from[1]] });
    };
  }, (dx, dy, big) => {
    const { at } = hooks.place();
    const s = big ? 1 : 0.1;
    hooks.live({ at: [at[0] + dx * s, at[1] + dy * s] });
  });
  handle('Monter ou descendre le scan. Flèches : 5 cm, avec Maj : 50 cm', ICONS.up, is('move'), () => world(hooks.place().at, hooks.place().z + arm()), (e) => {
    const p = hooks.place();
    const from = onPole(e, p.at);
    return (now) => hooks.live({ z: p.z + onPole(now, p.at) - from });
  }, (_, dy, big) => hooks.live({ z: hooks.place().z + dy * (big ? 0.5 : 0.05) }));
  handle('Tourner le scan. Flèches : 0,5°, avec Maj : 5°', ICONS.turn, is('turn'), () => {
    const p = hooks.place();
    const r = arm();
    return world([p.at[0] + r * Math.cos(p.turn * RAD), p.at[1] + r * Math.sin(p.turn * RAD)], p.z);
  }, (e) => {
    const p = hooks.place();
    const angle = (x: PointerEvent) => { const q = onFloor(x, p.z); return q && Math.atan2(q[1] - p.at[1], q[0] - p.at[0]) / RAD; };
    const from = angle(e);
    return (now) => {
      const to = angle(now);
      if (from !== null && to !== null) hooks.live({ turn: wrap(p.turn + to - from) });
    };
  }, (dx, dy, big) => hooks.live({ turn: wrap(hooks.place().turn - (dx - dy) * (big ? 5 : 0.5)) }));
  for (const [axis, words, dir] of [['north', 'nord', [0, 1]], ['east', 'est', [1, 0]]] as const) {
    handle(`Incliner le scan vers le ${words}. Flèches : 0,1°, avec Maj : 1°`, ICONS.up, () => mode === 'turn' && lean, () => {
      const p = hooks.place();
      const r = arm() * 1.35;
      const a = p[axis] * RAD;
      return world([p.at[0] + dir[0] * r * Math.cos(a), p.at[1] + dir[1] * r * Math.cos(a)], p.z - r * Math.sin(a));
    }, (e) => {
      const p = hooks.place();
      const r = arm() * 1.35;
      const pole: Pt = [p.at[0] + dir[0] * r, p.at[1] + dir[1] * r];
      const from = onPole(e, pole);
      return (now) => hooks.live({ [axis]: Math.max(-90, Math.min(90, p[axis] - Math.atan((onPole(now, pole) - from) / r) / RAD)) });
    }, (_, dy, big) => hooks.live({ [axis]: Math.max(-90, Math.min(90, hooks.place()[axis] - dy * (big ? 1 : 0.1))) }));
  }
  let pull: Pt | null = null;
  handle('Agrandir ou réduire le scan. Flèches : 1 %, avec Maj : 10 %', ICONS.scale, is('scale'), () => null, (e) => {
    const p = hooks.place();
    const b = canvas.getBoundingClientRect();
    const mid = screen(world(p.at, p.z)) ?? [0, 0];
    const far = (x: PointerEvent) => Math.max(12, Math.hypot(x.clientX - b.left - mid[0], x.clientY - b.top - mid[1]));
    const from = far(e);
    return (now) => {
      pull = [now.clientX - b.left, now.clientY - b.top];
      hooks.live({ scale: Math.max(SCALE[0], Math.min(SCALE[1], (p.scale * far(now)) / from)) });
    };
  }, (dx, dy, big) => hooks.live({ scale: Math.max(SCALE[0], Math.min(SCALE[1], hooks.place().scale * (1 + (dx + dy) * (big ? 0.1 : 0.01)))) }));
  for (const which of ['low', 'high'] as const) {
    const middle = (): Pt => [0, 1].map((k) => crop!.crop.ring.reduce((s, p) => s + p[k], 0) / crop!.crop.ring.length) as Pt;
    handle(`${which === 'low' ? 'Bas' : 'Haut'} de la découpe. Flèches : 10 cm, avec Maj : 1 m`, ICONS.up, () => !!crop && !mode, () => world(middle(), crop![which]), (e) => {
      const [at, z] = [middle(), crop![which]];
      const from = onPole(e, at);
      return (now) => hooks.height(which, z + onPole(now, at) - from);
    }, (_, dy, big) => hooks.height(which, crop![which] + dy * (big ? 1 : 0.1)));
  }

  function draw(): void {
    const parts: string[] = [];
    const way = (points: (Pt | null)[], close = false) => {
      if (points.every((p) => p)) parts.push(`M${points.map((p) => p!.map((v) => v.toFixed(1)).join(' ')).join('L')}${close ? 'Z' : ''}`);
    };
    const [w, h] = [canvas.clientWidth, canvas.clientHeight];
    const p = mode ? hooks.place() : null;
    const mid = p && screen(world(p.at, p.z));
    for (const { button, at, shown } of all) {
      button.hidden = !shown();
      if (button.hidden) continue;
      const on = at();
      let s = on ? screen(on) : (pull ?? (mid && [mid[0] + ARM * 0.8, mid[1] - ARM * 0.6]));
      if (!s) { button.hidden = true; continue; }
      if (mid) way([mid, s]);
      // Always within reach, even when the scan is out of view.
      s = [Math.max(24, Math.min(w - 24, s[0])), Math.max(24, Math.min(h - 24, s[1]))];
      button.style.transform = `translate(${s[0] - 22}px, ${s[1] - 22}px)`;
    }
    if (p && mode === 'turn') {
      const r = arm();
      way(Array.from({ length: 48 }, (_, i) => screen(world([p.at[0] + r * Math.cos((i / 24) * Math.PI), p.at[1] + r * Math.sin((i / 24) * Math.PI)], p.z))), true);
    }
    if (crop && !mode) {
      const [lo, hi] = [crop.low, crop.high].map((z) => crop!.crop.ring.map((q) => screen(world(q, z))));
      way(lo, true);
      way(hi, true);
      lo.forEach((q, i) => way([q, hi[i]]));
    }
    lines.replaceChildren(...['sc-halo', 'sc-line'].map((c) => {
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('class', c);
      path.setAttribute('d', parts.join(''));
      return path;
    }));
  }
  const stop = stage.onDraw(draw);

  return {
    mode(next: Mode | null) { mode = next; pull = null; draw(); },
    lean(on: boolean) { lean = on; draw(); },
    /** Heights of the crop being set; those without limit stand at the scan's own ends. */
    crop(next: typeof crop) { crop = next; draw(); },
    letGo() { pull = null; },
    draw,
    dispose() { stop(); root.remove(); },
  };
}
const wrap = (a: number) => ((((a + 180) % 360) + 360) % 360) - 180;
