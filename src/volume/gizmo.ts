/**
 * The gizmo over a 3D view: only the handles that make sense for what is picked, always the same size on screen.
 * It behaves like Rhino's Gumball (axis arrows, arc, scale squares, height dot, click to type, Alt to copy) but is
 * drawn here, with real buttons, so that a finger, a mouse and the arrow keys all work, in three.js and in Cesium alike.
 */

import * as THREE from 'three';
import { el } from '../ui/dom';
import { isTouch, leapt, path, slop, tableScreen, usesFingers } from '../ui/touch';
import { byId, ringsOf, topOf } from './blocks';
import { leftOf, reachAlong, withCarried } from './edits';
import type { Pt } from './frame';
import type { Gestures, Live } from './gesture';
import type { Pick } from './model';
import { ZERO, createOp, idsOf, isWhole, type Op, type OpContext, type OpKind, type Value } from './ops';
import { catchPoint, type Guide, type Refs } from './refs';
import { edge } from './shape';
import { longestDir } from './snap';
import type { Stage } from './tools3d';

const NS = 'http://www.w3.org/2000/svg';
export type Align = 'objet' | 'limite' | 'rue' | 'nord';
export const ALIGN: [Align, string][] = [['objet', 'Volume'], ['limite', 'Limite'], ['rue', 'Rue'], ['nord', 'Nord']];

interface Place { pick: Pick; origin: Pt; z: number; u: Pt; v: Pt }
type Id = OpKind | 'a' | 'b';
interface Handle { id: Id; label: string; look: 'arrow' | 'square' | 'disc' | 'ball' | 'arc' | 'dot'; colour: string; at: [number, number, number] | { p: Pt; z: number } }

/** Fixed, not tokens: the picture behind can be any colour. Each axis also has its own shape and words. */
const RED = '#c0392b';
const GREEN = '#2e7d4f';
const BLUE = '#2459a8';
const INK = '#1c1b16';
/** Where the stretching handles are, in arms from the pivot. */
const STRETCH = 1.42;

export interface GizmoHost {
  stage: Stage & Required<Has<Stage, 'over' | 'screen' | 'onDraw'>>;
  gestures: Gestures;
  /** Aims the tools' ray, and reads it. */
  aim(e: { clientX: number; clientY: number }): void;
  ray: THREE.Raycaster;
  along(o: THREE.Vector3, u: THREE.Vector3): number | null;
  onPlane(z: number): THREE.Vector3 | null;
  refs(without: Set<number>): Refs;
  street(): Promise<Pt | null>;
  /** May the handles be shown now? */
  open(): boolean;
  /** And taken? Not while the view is being moved. */
  free(): boolean;
  hint(text: string | null): void;
}
/** `Pick` is the model's here. */
type Has<T, K extends keyof T> = { [P in K]: T[P] };

export type Gizmo = ReturnType<typeof createGizmo>;

export function createGizmo(h: GizmoHost) {
  const { stage, gestures } = h;
  const { model, canvas } = stage;
  const svg = (tag: string, attrs: Record<string, string | number>) => {
    const n = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, String(v));
    return n;
  };
  const lines = svg('svg', { class: 'gz-lines', 'aria-hidden': 'true' });
  const tip = el('div', { class: 'gz-tip', role: 'status', hidden: true });
  const root = el('div', { class: 'gz', role: 'group', 'aria-label': 'Poignées du volume choisi' });
  root.append(lines, tip);
  stage.over.append(root);

  let align: Align = 'objet';
  let street: Pt | null = null;
  /** Moved by hand; null: the middle of what is picked. */
  let pivot: Pt | null = null;
  /** The next pull on the middle moves the pivot, not the volume. */
  let placing = false;
  let copying = false;
  /** Stretching keeps the proportions; Maj says the contrary for one gesture. */
  let even = false;
  let catching = true;
  let of = '';
  let project = model.project;
  /** When these handles came under the pointer: the end of a double click is not for them. */
  let since = 0;
  let sign: [number, number] = [1, 1];
  let hot: Id | null = null;
  const buttons = new Map<Id, HTMLButtonElement>();
  let press: { id: Id; pointer: number; touch: boolean; from: Pt; going: boolean; read(e: PointerEvent): Value | null; first: Value | null; op: Op; ctx: OpContext; place: Place } | null = null;
  let lastMove: PointerEvent | null = null;
  let frame = 0;
  let box: HTMLFormElement | null = null;
  let menu: HTMLElement | null = null;
  /** Guides and words of the other tools (measure, drawing). */
  let extra: { path: [Pt, number][][]; dots: [Pt, number][]; tags: { at: [Pt, number]; text: string }[] } | null = null;
  let guide: { g: Guide; z: number } | null = null;

  const v3 = (p: Pt, z: number) => new THREE.Vector3(p[0], stage.base() + z, -p[1]);
  const arm = () => (tableScreen() ? 160 : usesFingers() ? 140 : 96);
  const rect = () => canvas.getBoundingClientRect();
  /** In pixels of the view. */
  const on = (p: Pt, z: number): Pt | null => {
    const s = stage.screen(p, z);
    const b = rect();
    return s && [s[0] - b.left, s[1] - b.top];
  };

  function axis(b: Pt[]): Pt {
    const u = align === 'nord' ? [1, 0] as Pt : align === 'rue' && street ? street : align === 'limite' || align === 'rue' ? longestDir(stage.parcel) : longestDir(b);
    return u[0] < -1e-6 || (Math.abs(u[0]) < 1e-6 && u[1] < 0) ? [-u[0], -u[1]] : u;
  }

  /** Where the gizmo is and how it is turned; null when there is nothing to show it on. */
  function place(): Place | null {
    const pick = model.selected;
    const b = pick && byId(model.project.blocks, pick.block);
    if (!pick || !b || !h.open() || !stage.volumes().some((m) => m.userData.block === b.id)) return null;
    if (pick.wall !== undefined) {
      const e = edge(ringsOf(b)[pick.ring ?? 0], pick.wall);
      const z = pick.level === undefined ? (b.from + topOf(b)) / 2 : b.from + (pick.level + 0.5) * b.floorH;
      return { pick, origin: [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2], z, u: e.out, v: e.dir };
    }
    if (pick.corner !== undefined) {
      const r = ringsOf(b)[pick.ring ?? 0];
      const u = axis(b.outline);
      return { pick, origin: r[pick.corner], z: topOf(b), u, v: leftOf(u) };
    }
    const ids = idsOf(pick);
    const list = model.project.blocks.filter((x) => ids.includes(x.id));
    const u = axis(b.outline);
    const v = leftOf(u);
    const [[a0, a1], [b0, b1]] = [reachAlong(list, ids, u), reachAlong(list, ids, v)];
    const [s, t] = [(a0 + a1) / 2, (b0 + b1) / 2];
    // While it turns or stretches, the pivot stays put.
    const live = gestures.live();
    const fixed = live && ['turn', 'sx', 'sy'].includes(live.op.kind) ? live.ctx.origin : pivot;
    return { pick, origin: fixed ?? [s * u[0] + t * v[0], s * u[1] + t * v[1]], z: Math.max(...list.map(topOf)), u, v };
  }

  /** The two flat axes point towards whoever looks: their handles do not hide behind the upright ones. */
  function towards(p: Place): Place {
    if (p.pick.wall !== undefined) return p;
    if (!press) {
      const c = on(p.origin, p.z);
      const b = rect();
      if (c) h.aim({ clientX: c[0] + b.left, clientY: c[1] + b.top });
      const [dx, dy] = [h.ray.ray.origin.x - p.origin[0], -h.ray.ray.origin.z - p.origin[1]];
      const far = Math.hypot(dx, dy, h.ray.ray.origin.y - stage.base() - p.z) || 1;
      sign = [p.u, p.v].map((a, i) => { const k = (a[0] * dx + a[1] * dy) / far; return Math.abs(k) < 0.08 ? sign[i] : Math.sign(k); }) as [number, number];
    }
    return { ...p, u: [p.u[0] * sign[0], p.u[1] * sign[0]], v: [p.v[0] * sign[1], p.v[1] * sign[1]] };
  }

  /** In order of use: when two would overlap on screen, the second is left out. */
  function handles(p: Place, up = 1): Handle[] {
    const b = byId(model.project.blocks, p.pick.block)!;
    if (p.pick.wall !== undefined) {
      const e = edge(ringsOf(b)[p.pick.ring ?? 0], p.pick.wall);
      const top = p.pick.level === undefined ? topOf(b) : p.z;
      return [
        { id: 'push', label: 'Pousser ou tirer le mur', look: 'arrow', colour: RED, at: [1, 0, 0] },
        ...(p.pick.level === undefined ? [
          { id: 'bend', label: 'Tourner le mur autour de son milieu', look: 'arc', colour: BLUE, at: [0.62, 0.62, 0] } as Handle,
          { id: 'a', label: 'Premier angle du mur : le tirer, ou le choisir', look: 'dot', colour: INK, at: { p: e.a, z: top } } as Handle,
          { id: 'b', label: 'Second angle du mur : le tirer, ou le choisir', look: 'dot', colour: INK, at: { p: e.b, z: top } } as Handle] : []),
      ];
    }
    if (p.pick.corner !== undefined) return [
      { id: 'corner', label: 'Déplacer l’angle', look: 'disc', colour: INK, at: [0, 0, 0] },
      { id: 'ca', label: 'Glisser l’angle le long du mur suivant', look: 'arrow', colour: RED, at: { p: dirAt(p, b, 0), z: p.z } },
      { id: 'cb', label: 'Glisser l’angle le long du mur précédent', look: 'arrow', colour: GREEN, at: { p: dirAt(p, b, 1), z: p.z } },
    ];
    const one = idsOf(p.pick).length === 1;
    return [
      { id: 'free', label: placing ? 'Déplacer le pivot' : 'Déplacer dans le plan', look: 'disc', colour: INK, at: [0, 0, 0] },
      ...(placing ? [] : [
        ...(one ? [{ id: 'height', label: 'Hauteur : tirer pour ajouter des étages', look: 'ball', colour: BLUE, at: [0, 0, up < 0.6 ? 1.2 * up : 0.62 * up] } as Handle] : []),
        { id: 'x', label: 'Déplacer sur l’axe rouge', look: 'arrow', colour: RED, at: [0.86, 0, 0] } as Handle,
        { id: 'y', label: 'Déplacer sur l’axe vert', look: 'arrow', colour: GREEN, at: [0, 0.86, 0] } as Handle,
        { id: 'turn', label: 'Tourner', look: 'arc', colour: BLUE, at: [0.62, 0.62, 0] } as Handle,
        ...(one && up < 0.6 ? [] : [{ id: 'z', label: 'Monter ou descendre le volume', look: 'arrow', colour: BLUE, at: [0, 0, 1.2 * up] } as Handle]),
        { id: 'sx', label: 'Étirer sur l’axe rouge (Maj : en gardant les proportions)', look: 'square', colour: RED, at: [STRETCH, 0, 0] } as Handle,
        { id: 'sy', label: 'Étirer sur l’axe vert (Maj : en gardant les proportions)', look: 'square', colour: GREEN, at: [0, STRETCH, 0] } as Handle]),
    ];
  }
  function dirAt(p: Place, b: { outline: Pt[]; holes: Pt[][] }, which: 0 | 1): Pt {
    const r = [b.outline, ...b.holes][p.pick.ring ?? 0];
    const k = p.pick.corner!;
    const d = which ? edge(r, (k + r.length - 1) % r.length).dir.map((x) => -x) : edge(r, k).dir;
    const s = size(p);
    return [p.origin[0] + d[0] * s, p.origin[1] + d[1] * s];
  }
  /** How much of the upright arm is clear of the tool buttons, which lie over the view; it is shortened to stay below them. */
  function upright(p: Place, mid: Pt): number {
    const b = rect();
    const top = on(p.origin, p.z + 1.2 * size(p));
    below = 0;
    for (const n of stage.over.querySelectorAll('[role=toolbar] > *')) {
      const t = n.getBoundingClientRect();
      if (t.height && t.left - b.left < mid[0] + 20 && t.right - b.left > mid[0] - 20 && t.bottom - b.top < mid[1]) below = Math.max(below, t.bottom - b.top);
    }
    if (!top || top[1] >= mid[1]) return 1;
    return Math.max(0.35, Math.min(1, (mid[1] - below - 18) / (mid[1] - top[1])));
  }
  /** Metres that measure one arm at the gizmo. */
  const size = (p: Place) => arm() * stage.pixelSize(v3(p.origin, p.z));

  /** The handle being used, by hand or with the arrows: it stays where it can be, whatever else happens. */
  const used = () => press?.id ?? keyed?.id;

  // --- drawing ---------------------------------------------------------------
  /** Kept while a handle is held, so that it does not slip under the hand. */
  let pressUp = 1;
  /** Bottom of the tool buttons above the gizmo. */
  let below = 0;
  let shown: { p: Place; list: { h: Handle; s: Pt }[] } | null = null;
  function draw(): void {
    const parts: SVGElement[] = [];
    const stroke = (points: (Pt | null)[], colour: string, width = 2.5, dash = '') => {
      if (points.some((q) => !q)) return;
      const d = `M${points.map((q) => q!.map((x) => x.toFixed(1)).join(' ')).join('L')}`;
      parts.push(svg('path', { d, stroke: '#fff', 'stroke-width': width + 3, 'stroke-opacity': 0.85 }), svg('path', { d, stroke: colour, 'stroke-width': width, ...(dash ? { 'stroke-dasharray': dash } : {}) }));
    };
    const dot = (s: Pt, r: number, fill: string, edge = '#fff') => parts.push(svg('circle', { cx: s[0], cy: s[1], r, fill, stroke: edge, 'stroke-width': 2 }));
    if (guide) {
      const { g, z } = guide;
      if (g.a && g.b) stroke([on(g.a, z), on(g.b, z)], '#9c6e23', 2.5, '7 5');
      const at = g.at && on(g.at, z);
      if (at) dot(at, 6, '#9c6e23');
    }
    if (extra) {
      for (const l of extra.path) stroke(l.map(([p, z]) => on(p, z)), INK, 2);
      for (const [p, z] of extra.dots) { const s = on(p, z); if (s) dot(s, 5, INK); }
    }
    const raw = place();
    const [W, H] = [canvas.clientWidth, canvas.clientHeight];
    const mid = raw && on(raw.origin, raw.z);
    const near = mid && mid[0] > -40 && mid[1] > -40 && mid[0] < W + 40 && mid[1] < H + 40;
    shown = null;
    if (raw && near) {
      const key = JSON.stringify([idsOf(raw.pick), raw.pick.wall, raw.pick.corner, raw.pick.ring]);
      if (key !== of && !used()) { of = key; since = performance.now(); pivot = null; placing = false; shut(); return draw(); }
      const p = towards(raw);
      const s = size(p);
      const at = (a: Handle['at']): [Pt, number] => (Array.isArray(a) ? [[p.origin[0] + (a[0] * p.u[0] + a[1] * p.v[0]) * s, p.origin[1] + (a[0] * p.u[1] + a[1] * p.v[1]) * s], p.z + a[2] * s] : [a.p, a.z]);
      root.classList.toggle('table', tableScreen());
      const room = tableScreen() ? 56 : usesFingers() ? 46 : 26;
      const list: { h: Handle; s: Pt }[] = [];
      for (const x of handles(p, press ? pressUp : (pressUp = keyed ? pressUp : upright(p, mid)))) {
        const q = on(...at(x.at));
        if (!q) continue;
        if (x.id === used()) { list.push({ h: x, s: q }); continue; }
        if (q[0] < 0 || q[1] < 0 || q[0] > W || q[1] > H) continue;
        const [far, first] = [Math.hypot(q[0] - mid[0], q[1] - mid[1]), !list.length];
        // An axis seen end on cannot be followed by hand.
        if (Array.isArray(x.at) && !first && far < arm() * Math.hypot(...x.at) * 0.3) continue;
        if (list.some((o) => Math.hypot(o.s[0] - q[0], o.s[1] - q[1]) < room)) continue;
        if ((x.id === 'turn' || x.id === 'free' || x.id === 'bend' || x.id === 'corner') && flat(p) < 0.12) continue;
        list.push({ h: x, s: q });
      }
      shown = { p, list };
      const lit = used() ?? hot;
      for (const { h: x, s: q } of [...list].reverse()) {
        const c = lit === x.id ? '#e0a100' : x.colour;
        if (x.look === 'arc') {
          const arc = Array.from({ length: 13 }, (_, i) => { const t = ((9 + i * 6) * Math.PI) / 180; return on(...at([0.877 * Math.cos(t), 0.877 * Math.sin(t), 0])); });
          stroke(arc, c, 3);
          dot(q, 7, c);
        } else if (x.look === 'dot') dot(q, 6, '#fff', c);
        else if (x.look === 'disc') { dot(q, 9, '#fff', c); dot(q, 3, c, c); }
        else {
          stroke([mid, q], c, x.look === 'square' ? 1.5 : 3, x.look === 'square' ? '3 4' : '');
          const a = Math.atan2(q[1] - mid[1], q[0] - mid[0]);
          const tipAt = (r: number, t: number) => `${(q[0] + r * Math.cos(a + t)).toFixed(1)} ${(q[1] + r * Math.sin(a + t)).toFixed(1)}`;
          if (x.look === 'arrow') parts.push(svg('path', { d: `M${tipAt(13, 0)}L${tipAt(9, 2.3)}L${tipAt(9, -2.3)}Z`, fill: c, stroke: '#fff', 'stroke-width': 1.5 }));
          else if (x.look === 'square') parts.push(svg('rect', { x: q[0] - 6, y: q[1] - 6, width: 12, height: 12, fill: c, stroke: '#fff', 'stroke-width': 2 }));
          else {
            dot(q, 10, c);
            parts.push(svg('path', { d: `M${q[0] - 3.5} ${q[1] - 1.5}l3.5 -4l3.5 4M${q[0] - 3.5} ${q[1] + 1.5}l3.5 4l3.5 -4`, stroke: '#fff', 'stroke-width': 1.8 }));
          }
        }
      }
    } else if (!raw && of && !used()) { of = ''; pivot = null; placing = false; shut(); }
    for (const [id, b] of buttons) b.hidden = id !== used() && !shown?.list.some((x) => x.h.id === id);
    for (const { h: x, s } of shown?.list ?? []) {
      const b = buttons.get(x.id) ?? button(x.id);
      b.hidden = false;
      if (b.title !== x.label) { b.title = x.label; b.setAttribute('aria-label', `${x.label}. Flèches du clavier, ou Entrée pour taper une valeur.`); }
      b.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%, -50%)`;
    }
    ball.hidden = !shown || !!press;
    if (shown && mid) {
      const wide = arm();
      const spots: Pt[] = [[-0.75, 0.1], [-0.75, -0.5], [0.8, -0.55], [-0.6, 0.7], [0.75, 0.7], [-1.2, 0.2], [1.3, 0]];
      const taken = shown.list.map((x) => x.s);
      const free = spots.map(([x, y]): Pt => [mid[0] + x * wide, mid[1] + y * wide]).find((q) => q[0] > 24 && q[1] > below + 24 && q[0] < W - 24 && q[1] < H - 24 && !(usesFingers() && q[0] > W - 190 && q[1] > H - 84) && taken.every((t) => Math.hypot(t[0] - q[0], t[1] - q[1]) > (tableScreen() ? 56 : 46)));
      if (free) ball.style.transform = `translate(${free[0]}px, ${free[1]}px) translate(-50%, -50%)`;
      else ball.hidden = true;
    }
    lines.replaceChildren(...parts);
    while (tags.children.length > (extra?.tags.length ?? 0)) tags.lastChild!.remove();
    extra?.tags.forEach((t, i) => {
      const n = (tags.children[i] ?? tags.appendChild(el('span', { class: 'gz-tag mono' }))) as HTMLElement;
      const s = on(...t.at);
      n.hidden = !s;
      if (n.textContent !== t.text) n.textContent = t.text;
      if (s) n.style.transform = `translate(${s[0]}px, ${s[1]}px) translate(-50%, -140%)`;
    });
  }
  const tags = el('div', { class: 'gz-tags' });
  root.append(tags);
  /** How much the horizontal faces the view: 0 seen from the side. */
  function flat(p: Place): number {
    const o = h.ray.ray.origin;
    const d = new THREE.Vector3(o.x - p.origin[0], o.y - stage.base() - p.z, -o.z - p.origin[1]);
    return Math.abs(d.y) / (d.length() || 1);
  }

  // --- taking a handle -------------------------------------------------------
  const opOf = (id: Id): OpKind => (id === 'a' || id === 'b' ? 'corner' : id);
  /** The context of one gesture, frozen: everything is worked out again from it. */
  function context(id: Id, p: Place): OpContext {
    const b = byId(model.project.blocks, p.pick.block)!;
    let pick = p.pick;
    let { origin, u, v } = p;
    if (id === 'a' || id === 'b') {
      const r = ringsOf(b)[pick.ring ?? 0];
      const corner = (pick.wall! + (id === 'b' ? 1 : 0)) % r.length;
      pick = { block: pick.block, ring: pick.ring ?? 0, corner };
      origin = r[corner];
      u = axis(b.outline);
      v = leftOf(u);
    }
    // What it carries moves with it: neither catches the other.
    const moves = isWhole(pick) ? withCarried(model.project.blocks, idsOf(pick)) : new Set(idsOf(pick));
    return { blocks: model.project.blocks, pick, parcel: stage.parcel, land: stage.land, refs: h.refs(moves), refsCopy: () => h.refs(new Set()), origin, u, v,
      ...(id === 'sx' || id === 'sy' ? { grip: STRETCH * size(p) } : {}) };
  }
  function reader(id: Id, c: OpContext, p: Place): (e: PointerEvent) => Value | null {
    // Where the hand slides is kept as it was: read again from a level that follows the building, the drag would feed on itself.
    const base = stage.base();
    const line = (o: Pt, z: number, d: THREE.Vector3) => {
      const from = v3(o, z);
      return (e: PointerEvent): Value | null => {
        h.aim(e);
        const t = h.along(from, d);
        return t === null ? null : { v: t, w: 0 };
      };
    };
    const kind = opOf(id);
    const way = (d: Pt) => new THREE.Vector3(d[0], 0, -d[1]);
    if (kind === 'z' || kind === 'height') return line(c.origin, p.z, new THREE.Vector3(0, 1, 0));
    if (kind === 'x' || kind === 'sx' || kind === 'push') return line(c.origin, p.z, way(c.u));
    if (kind === 'y' || kind === 'sy') return line(c.origin, p.z, way(c.v));
    if (kind === 'ca' || kind === 'cb') {
      const at = dirAt(p, byId(c.blocks, c.pick.block)!, kind === 'ca' ? 0 : 1);
      const len = Math.hypot(at[0] - c.origin[0], at[1] - c.origin[1]);
      return line(c.origin, p.z, way([(at[0] - c.origin[0]) / len, (at[1] - c.origin[1]) / len]));
    }
    const z = id === 'a' || id === 'b' ? topOf(byId(c.blocks, c.pick.block)!) : p.z;
    const flatly = (e: PointerEvent): Pt | null => {
      h.aim(e);
      const q = h.onPlane(z + base - stage.base());
      return q && q.distanceTo(h.ray.ray.origin) < 900 ? [q.x - c.origin[0], -q.z - c.origin[1]] : null;
    };
    if (kind === 'turn' || kind === 'bend') return (e) => { const q = flatly(e); return q && { v: (Math.atan2(q[1], q[0]) * 180) / Math.PI, w: 0 }; };
    return (e) => { const q = flatly(e); return q && { v: q[0] * c.u[0] + q[1] * c.u[1], w: q[0] * c.v[0] + q[1] * c.v[1] }; };
  }

  function button(id: Id): HTMLButtonElement {
    const b = el('button', { class: 'gz-h', type: 'button', 'data-handle': id }) as HTMLButtonElement;
    buttons.set(id, b);
    root.insertBefore(b, ball);
    b.addEventListener('pointerenter', (e) => { if (!isTouch(e) && !press) { hot = id; h.hint(hintOf(id)); draw(); } });
    b.addEventListener('pointerleave', () => { if (hot === id && !press) { hot = null; h.hint(null); draw(); } });
    b.addEventListener('focus', () => { if (!press) { hot = id; draw(); } });
    b.addEventListener('blur', () => { if (keyed?.id === id) rest(); if (hot === id) { hot = null; draw(); } });
    b.addEventListener('contextmenu', (e) => e.preventDefault());
    b.addEventListener('pointerdown', (e) => {
      if (e.button || press || !shown || !h.free()) return;
      e.preventDefault();
      e.stopPropagation();
      rest();
      if (performance.now() - since < 350) return;
      if (idsOf(shown.p.pick).some((i) => model.isHeld(i))) return h.hint('Ce volume est déjà tenu.');
      shut();
      alt = e.altKey; // already down: a copy from the start
      const ctx = context(id, shown.p);
      const read = reader(id, ctx, shown.p);
      press = { id, pointer: e.pointerId, touch: isTouch(e), from: [e.clientX, e.clientY], going: false, read, first: read(e), op: createOp(opOf(id), ctx), ctx, place: shown.p };
      b.focus({ preventScroll: true });
      b.setPointerCapture(e.pointerId);
    });
    b.addEventListener('pointermove', (e) => {
      const p = press;
      if (!p || p.pointer !== e.pointerId) return;
      const seen: Pt = lastMove ? [lastMove.clientX, lastMove.clientY] : p.from;
      if (p.touch && leapt(seen, path(e))) return void end(); // two contacts taken for one another: what was done stays
      lastMove = e;
      if (!p.going) {
        if (Math.hypot(e.clientX - p.from[0], e.clientY - p.from[1]) < slop(e)) return;
        if (!(placing && p.id === 'free') && !gestures.start(p.op, p.ctx, p.touch)) { press = null; return h.hint('Ce volume est déjà tenu.'); }
        p.going = true;
        stage.holdCamera(true);
      }
      frame ||= requestAnimationFrame(follow);
    });
    b.addEventListener('pointerup', (e) => { if (press?.pointer === e.pointerId) release(true); });
    b.addEventListener('pointercancel', (e) => { if (press?.pointer === e.pointerId) release(false); });
    b.addEventListener('lostpointercapture', (e) => { if (press?.pointer === e.pointerId) release(false); });
    // The keyboard's click; that of a press is taken on `pointerup`.
    b.addEventListener('click', (e) => { if (!e.detail && !press) ask(id); });
    b.addEventListener('dblclick', () => { if (id === 'free' && performance.now() - since > 800) { placing = !placing; shut(); h.hint(placing ? 'Tirez le pivot vers un angle, un milieu ou une limite.' : null); draw(); } });
    b.addEventListener('keydown', (e) => {
      const way = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 } as Record<string, 1 | -1>)[e.key];
      if (!way || !shown || press) return;
      e.preventDefault();
      e.stopPropagation();
      nudge(id, way, e.shiftKey, e.key === 'ArrowUp' || e.key === 'ArrowDown');
    });
    return b;
  }

  /** What the arrow keys have added since the first one went down. */
  let keyed: { id: Id; sum: Value; op: Op } | null = null;
  function nudge(id: Id, way: 1 | -1, big: boolean, upright: boolean): void {
    if (!keyed) {
      const ctx = context(id, shown!.p);
      const op = createOp(opOf(id), ctx);
      if (!gestures.start(op, ctx, false)) return h.hint('Ce volume est déjà tenu.');
      keyed = { id, op, sum: { v: id === 'sx' || id === 'sy' ? 1 : 0, w: 0 } };
    }
    const { op, sum } = keyed;
    const step = op.nudge(way, big);
    const both = opOf(id) === 'free' || opOf(id) === 'corner';
    const next: Value = both ? (upright ? { v: sum.v, w: sum.w + step.v } : { v: sum.v + step.v, w: sum.w })
      : { ...sum, v: id === 'sx' || id === 'sy' ? sum.v + step.v - 1 : sum.v + step.v };
    if (gestures.set(next)) keyed.sum = next;
  }

  /** The arrows are let go, or the keyboard has gone elsewhere: one step to undo ends here. */
  function rest(): void {
    if (!keyed) return;
    const { id } = keyed;
    const mine = document.activeElement === buttons.get(id);
    keyed = null;
    gestures.end();
    project = model.project;
    draw();
    // An angle moved from a wall is picked now, and has its own handle.
    if (mine && (id === 'a' || id === 'b')) buttons.get('corner')?.focus({ preventScroll: true });
  }

  function hintOf(id: Id): string {
    const op = opOf(id);
    const words = shown?.list.find((x) => x.h.id === id)?.h.label ?? '';
    const copies = ['free', 'x', 'y', 'z', 'turn', 'sx', 'sy'].includes(op) && !placing;
    return usesFingers() ? `${words}. Un appui : taper une valeur.` : `${words}. Clic : taper une valeur.${copies ? ' Alt : copier.' : ''}`;
  }

  function follow(): void {
    frame = 0;
    const p = press;
    const e = lastMove;
    if (!p?.going || !e) return;
    const raw = p.read(e);
    if (!raw || !p.first) return;
    const turnsBy = p.op.kind === 'turn' || p.op.kind === 'bend';
    let v = raw.v - p.first.v;
    if (turnsBy) v = ((v + 540) % 360) - 180;
    const tol = catching && !e.ctrlKey ? (p.touch ? 16 : 9) * stage.pixelSize(v3(p.place.origin, p.place.z)) : null;
    const value: Value = { v, w: turnsBy ? 0 : p.op.kind === 'sx' || p.op.kind === 'sy' ? (e.shiftKey !== even ? 1 : 0) : raw.w - p.first.w };
    if (placing && p.id === 'free') {
      const { origin: o, u, v: n } = p.ctx;
      const to: Pt = [o[0] + value.v * u[0] + value.w * n[0], o[1] + value.v * u[1] + value.w * n[1]];
      const got = tol === null ? null : catchPoint(to, h.refs(new Set()), tol);
      pivot = got?.p ?? to;
      guide = got ? { g: got.guide, z: p.place.z } : null;
      say({ text: 'Pivot', label: got?.label, copy: false }, e);
      return draw();
    }
    const was = pivot;
    if (pivot && isWhole(p.ctx.pick) && ['free', 'x', 'y'].includes(p.op.kind)) pivot = null;
    gestures.to(value, tol, copying !== alt);
    if (was) pivot = carry(p);
    draw();
  }
  /** A pivot set by hand goes along with a slide. */
  function carry(p: NonNullable<typeof press>): Pt {
    const live = gestures.live();
    const { v, w } = live?.aim.value ?? ZERO;
    const { origin: o, u, v: n } = p.ctx;
    if (p.op.kind === 'free') return [o[0] + v * u[0] + w * n[0], o[1] + v * u[1] + w * n[1]];
    if (p.op.kind === 'x' || p.op.kind === 'y') { const d = p.op.kind === 'x' ? u : n; return [o[0] + v * d[0], o[1] + v * d[1]]; }
    return o;
  }

  let alt = false;
  /** Échap gives up, Alt copies: heard before anything else while a handle is held. */
  const keys = (e: KeyboardEvent) => {
    if (e.type === 'keyup' && e.key.startsWith('Arrow') && keyed) rest();
    else if (e.key === 'Escape' && (press || keyed || gestures.live())) {
      e.preventDefault();
      e.stopPropagation();
      if (e.type === 'keydown') cancel();
    } else if (press && ['Alt', 'Control', 'Shift'].includes(e.key)) {
      e.preventDefault();
      if (e.key === 'Alt' && e.type === 'keydown' && !e.repeat) alt = !alt;
      if (lastMove) lastMove = new PointerEvent('pointermove', { clientX: lastMove.clientX, clientY: lastMove.clientY, pointerType: lastMove.pointerType, pointerId: lastMove.pointerId, ctrlKey: e.key === 'Control' ? e.type === 'keydown' : lastMove.ctrlKey, shiftKey: e.key === 'Shift' ? e.type === 'keydown' : lastMove.shiftKey });
      frame ||= requestAnimationFrame(follow);
    }
  };
  window.addEventListener('keydown', keys, true);
  window.addEventListener('keyup', keys, true);
  window.addEventListener('blur', rest);

  function end(): { id: Id; still: boolean } | null {
    const p = press;
    if (!p) return null;
    if (frame) { cancelAnimationFrame(frame); follow(); }
    press = null;
    lastMove = null;
    alt = false;
    guide = null;
    if (p.going) stage.holdCamera(false);
    if (placing && p.going && p.id === 'free') { placing = false; say(null); h.hint('Pivot posé. Tourner et étirer partent de lui.'); }
    else if (p.going) gestures.end();
    project = model.project;
    draw();
    return { id: p.id, still: !p.going };
  }
  function release(clean: boolean): void {
    const was = end();
    if (!was?.still || !clean) return;
    // A press that did not move: a corner is picked, any other handle asks for its number.
    if (was.id === 'a' || was.id === 'b') { if (shown) model.select(context(was.id, shown.p).pick); }
    else if (!placing) ask(was.id);
  }
  function cancel(): void {
    const p = press;
    press = null;
    keyed = null;
    lastMove = null;
    alt = false;
    guide = null;
    cancelAnimationFrame(frame);
    frame = 0;
    if (p?.going) stage.holdCamera(false);
    if (placing && p?.id === 'free') { placing = false; pivot = null; say(null); }
    gestures.drop();
    h.hint('Geste annulé.');
    draw();
  }

  // --- words beside the hand -------------------------------------------------
  function say(s: Live['said'] | null, e: { clientX: number; clientY: number } | null = lastMove): void {
    tip.hidden = !s;
    if (!s) return;
    tip.replaceChildren(el('strong', { class: 'mono' }, `${s.copy ? 'Copie · ' : ''}${s.text}`),
      ...(s.label ? [el('span', { class: 'gz-snap' }, s.label)] : []), ...(s.limit ? [el('span', { class: 'gz-limit' }, s.limit)] : []));
    const b = rect();
    const finger = usesFingers() || !!press?.touch;
    const [x, y] = e ? [e.clientX - b.left, e.clientY - b.top] : shown ? on(shown.p.origin, shown.p.z) ?? [b.width / 2, b.height / 2] : [b.width / 2, b.height / 2];
    // Above a finger, which would hide it; beside a mouse.
    const [w, k] = [tip.offsetWidth, tip.offsetHeight];
    const left = finger ? x - w / 2 : x + 22;
    const top = finger ? y - k - 56 : y + 20;
    tip.style.transform = `translate(${Math.max(6, Math.min(b.width - w - 6, left))}px, ${Math.max(6, top < 6 ? y + 56 : Math.min(b.height - k - 6, top))}px)`;
  }

  // --- the number box --------------------------------------------------------
  function shut(): void {
    box?.remove();
    menu?.remove();
    box = menu = null;
    ball.setAttribute('aria-expanded', 'false');
  }
  function lay(n: HTMLElement, s: Pt): void {
    const [W, H] = [canvas.clientWidth, canvas.clientHeight];
    n.style.transform = `translate(${Math.max(6, Math.min(W - n.offsetWidth - 6, s[0] + 26))}px, ${Math.max(6, Math.min(H - n.offsetHeight - 6, s[1] - 20))}px)`;
  }
  /** Click a handle, type its value: metres or degrees. On a touch screen, with its own keys. */
  function ask(id: Id): void {
    const where = shown?.list.find((x) => x.h.id === id);
    if (!shown || !where) return;
    shut();
    const ctx = context(id, shown.p);
    const op = createOp(opOf(id), ctx);
    const wrong = el('p', { class: 'gz-wrong', role: 'alert' });
    const input = el('input', { class: 'inp mono', type: 'text', autocomplete: 'off', placeholder: op.example, 'aria-label': `${op.ask} (${op.unit === 'm' ? 'mètres' : 'degrés'})`, ...(usesFingers() ? { inputmode: 'none' } : {}) });
    const done = () => {
      // What is drawn may have changed under the box.
      if (ctx.blocks !== model.project.blocks) { shut(); return; }
      const bad = gestures.typed(op, ctx, input.value, copying, even);
      if (bad) { wrong.textContent = bad; return; }
      const back = buttons.get(id);
      shut();
      back?.focus({ preventScroll: true });
    };
    const key = (t: string, f: () => void, name?: string) => el('button', { type: 'button', class: 'btn', ...(name ? { 'aria-label': name } : {}), onclick: f }, t);
    const write = (t: string) => key(t, () => { input.value += t; });
    box = el('form', { class: 'gz-box', onsubmit: (e) => { e.preventDefault(); done(); }, onkeydown: (e) => {
      const k = (e as KeyboardEvent).key;
      e.stopPropagation();
      if (k === 'Escape') { shut(); buttons.get(id)?.focus({ preventScroll: true }); }
    } },
    el('label', {}, op.ask, el('span', { class: 'gz-in' }, input, el('span', { class: 'muted' }, op.unit))),
    ...(usesFingers() ? [el('div', { class: 'gz-pad' }, ...['7', '8', '9', '4', '5', '6', '1', '2', '3'].map(write), write(','), write('0'), 
      key('−', () => { const [, before, sign, rest] = /^(.*;\s*)?([-+−]?)(.*)$/.exec(input.value)!; input.value = `${before ?? ''}${sign ? '' : '-'}${rest}`; }, 'Changer de signe'), ...op.keys.map(write))] : []),
    el('div', { class: 'gz-end' }, ...(usesFingers() ? [key('Effacer', () => { input.value = input.value.slice(0, -1); })] : []), el('button', { type: 'button', class: 'btn', onclick: () => shut() }, 'Fermer'), el('button', { type: 'submit', class: 'btn primary' }, 'Appliquer')),
    wrong) as HTMLFormElement;
    root.append(box);
    lay(box, where.s);
    input.focus({ preventScroll: true });
  }

  // --- the menu --------------------------------------------------------------
  const ball = el('button', { class: 'gz-ball', type: 'button', title: 'Réglages du gizmo', 'aria-label': 'Réglages du gizmo : axes, copie, accrochage, pivot', 'aria-expanded': 'false', hidden: true, onclick: () => (menu ? shut() : openMenu()) });
  const three = svg('svg', { viewBox: '0 0 20 20', 'aria-hidden': 'true' });
  for (const cx of [4, 10, 16]) three.append(svg('circle', { cx, cy: 10, r: 1.9 }));
  ball.append(three);
  root.append(ball);
  function openMenu(): void {
    shut();
    if (!shown) return;
    const whole = isWhole(shown.p.pick);
    const again = () => { const was = document.activeElement?.textContent; openMenu(); [...(menu?.querySelectorAll('button') ?? [])].find((b) => b.textContent === was)?.focus(); };
    const chip = (text: string, on: boolean, f: () => void) => el('button', { type: 'button', class: `chip${on ? ' on' : ''}`, 'aria-pressed': String(on), onclick: f }, text);
    const row = (text: string, ...b: HTMLElement[]) => el('div', { class: 'gz-row', role: 'group', 'aria-label': text }, el('span', {}, text), ...b);
    menu = el('div', { class: 'gz-menu', onkeydown: (e) => { if ((e as KeyboardEvent).key === 'Escape') { e.stopPropagation(); shut(); ball.focus(); } } },
      ...(whole ? [
        row('Axes', ...ALIGN.map(([a, text]) => chip(text, align === a, () => void setAlign(a).then(again)))),
        row('Pivot', chip('Au centre', !pivot && !placing, () => { pivot = null; placing = false; draw(); again(); }), chip('Déplacer', placing, () => { placing = true; shut(); h.hint('Tirez le pivot vers un angle, un milieu ou une limite.'); draw(); })),
        row('En tirant', chip('Déplacer', !copying, () => { copying = false; again(); }), chip('Copier', copying, () => { copying = true; again(); })),
        row('En étirant', chip('Un sens', !even, () => { even = false; again(); }), chip('Proportions gardées', even, () => { even = true; again(); })),
      ] : [row('Choisir', el('button', { type: 'button', class: 'chip', onclick: () => { shut(); model.select({ block: shown!.p.pick.block }); } }, 'Volume entier'))]),
      row('Accrochage', chip('Oui', catching, () => { catching = true; again(); }), chip('Non', !catching, () => { catching = false; again(); })));
    root.append(menu);
    ball.setAttribute('aria-expanded', 'true');
    const b = ball.getBoundingClientRect();
    const r = rect();
    lay(menu, [b.left + b.width / 2 - r.left, b.top + b.height / 2 - r.top]);
  }
  async function setAlign(a: Align): Promise<void> {
    if (a === 'rue' && !street) {
      street = await h.street().catch(() => null);
      if (!street) { h.hint('Direction de la rue non trouvée ici : les axes suivent la limite.'); a = 'limite'; }
    }
    align = a;
    draw();
  }

  root.addEventListener('wheel', (e) => {
    if ((e.target as Element).closest('.gz-menu, .gz-box')) return;
    e.preventDefault();
    canvas.dispatchEvent(new WheelEvent('wheel', e));
  }, { passive: false });
  const stop = stage.onDraw(draw);

  return {
    draw,
    say,
    guide(g: Guide | undefined, z: number) { guide = g ? { g, z } : null; },
    extra(x: typeof extra) { extra = x; draw(); },
    /** The model changed. A pivot set by hand does not survive a change made elsewhere. */
    refresh() {
      if (!press && !keyed && model.project !== project) { project = model.project; if (pivot && !gestures.last()) pivot = null; }
      if (box && !press) shut();
      draw();
    },
    /** Where the gizmo is (commands use its pivot and axes). */
    where(): { pivot: Pt; u: Pt; v: Pt } | null { const p = place(); if (!p || !isWhole(p.pick)) return null; const { origin, u, v } = towards(p); return { pivot: origin, u, v }; },
    held: () => !!press,
    /** A finger that has not moved yet gives its place to a second one: both are for the view. */
    yield(): { id: number; at: Pt } | null {
      if (!press || press.going || !press.touch) return null;
      const got = { id: press.pointer, at: press.from };
      press = null;
      lastMove = null;
      return got;
    },
    cancel,
    /** Lets go of whatever is held, as a hand would: what was done stays, as one step. */
    letGo() { rest(); end(); },
    catching: () => catching,
    /** For the direct pull on a face, which shares the words and the guides. */
    copying: () => copying,
    axisOf: axis,
    dispose() {
      stop();
      cancelAnimationFrame(frame);
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('keyup', keys, true);
      window.removeEventListener('blur', rest);
      root.remove();
    },
  };
}
