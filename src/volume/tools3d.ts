/**
 * Mouse tools: push/pull, rectangle, polygon, move. The same code drives the workshop's
 * 3D view and the realistic view; each is a `Stage`. Every edit goes through the one model.
 */

import * as THREE from 'three';
import { addBlock, allRings, byId, ownChange, pullTop, pushWall, ringsOf, shift, topOf, type Block } from './blocks';
import { ccw, type Pt } from './frame';
import { faceOf } from './mesh3d';
import type { Model, Pick, Project } from './model';
import { edge, isValid } from './shape';
import { isTouch, leapt, path, rests, slop, usesFingers } from '../ui/touch';
import { extent, longestDir, numbersIn, rectangle, snapTo, squared, type Snap } from './snap';

export type Tool = 'push' | 'rect' | 'poly' | 'move';

export interface ToolHooks {
  onTool(tool: Tool): void;
  onHint(text: string): void;
  onMeasure(text: string): void;
  /** Corners placed so far: what the keyboard does (Entrée, Échap) then needs buttons too. */
  onDrawing?(corners: number): void;
}

/** What the tools draw over the building; heights in metres above its lowest floor. */
export type Mark =
  | { kind: 'wall'; a: Pt; b: Pt; z0: number; z1: number }
  | { kind: 'flat'; rings: Pt[][]; z: number }
  | { kind: 'outline'; ring: Pt[]; z: number }
  | { kind: 'point'; p: Pt; z: number };

/** A 3D view the tools can work in. Rays and meshes use x = east, y = up, z = south, in metres. */
export interface Stage {
  canvas: HTMLCanvasElement;
  model: Model;
  parcel: Pt[];
  /** Points the raycaster through a pixel of the page. */
  aim(ray: THREE.Raycaster, clientX: number, clientY: number): void;
  /** Size of one pixel, in metres, at a point. */
  pixelSize(at: THREE.Vector3): number;
  /** One mesh per block, `userData.block` = its id. */
  volumes(): THREE.Object3D[];
  /** Ground and neighbours, when they should hide what is behind them. */
  context(): THREE.Object3D[];
  /** Height of the building's lowest floor in this view. */
  base(): number;
  /** Stops the camera while a face is dragged. */
  holdCamera(held: boolean): void;
  /** While drawing, the left button draws and the right one turns the view. */
  drawButtons(on: boolean): void;
  /** A finger the tools had taken is for the camera after all: a second one came to pinch with it. */
  giveFinger?(e: PointerEvent): void;
  show(marks: Mark[]): void;
  hooks: ToolHooks;
}

const m2 = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${m2(Math.abs(v))} m`;
const step = (v: number) => Math.round(v * 20) / 20;

const HINT: Record<Tool, string> = {
  push: 'Tirez ou poussez un mur ou un toit. Toit : par étages entiers.',
  rect: 'Cliquez un premier coin, sur le sol ou sur un toit. Clic droit : tourner la vue.',
  poly: 'Cliquez les coins un par un, sur le sol ou sur un toit. Clic droit : tourner la vue.',
  move: 'Faites glisser un volume. Ce qui est posé dessus suit.',
};
/** Said to a finger, which has no right button. */
const TOUCH_HINT: Partial<Record<Tool, string>> = {
  rect: 'Touchez un premier coin, puis l’autre, ou faites glisser. Deux doigts : déplacer et zoomer.',
  poly: 'Touchez les coins un par un, sur le sol ou sur un toit. Deux doigts : déplacer et zoomer.',
};

/** Why the tools rest: points are taken on the scan, or one of its crops is drawn on the plan. */
export type Rest = 'point' | 'crop';
const REST_HINT: Record<Rest, string> = {
  point: 'Touchez un point du scan. Glisser tourne la vue ; les outils de dessin attendent.',
  crop: 'Découpe du scan : dessinez-la sur le plan. Ici, glisser tourne la vue ; les outils de dessin attendent.',
};

type Hit = { block: Block; face: ReturnType<typeof faceOf>; level: number; point: THREE.Vector3 };
type Drawing = { z: number; host: Block | null; dir: Pt; pts: Pt[]; end: Snap | null; down: [number, number] | null };

export type Tools = ReturnType<typeof createTools>;

export function createTools(h: Stage) {
  const { canvas, model, hooks } = h;
  let shown = false;
  let held = false;
  let tool: Tool = 'push';
  let floorOnly = false;
  /** Someone is pointing at the scan: every press is for the camera and for them, none for the tools. */
  const waits = new Set<Rest>();
  const aiming = () => waits.size > 0;
  let drawing: Drawing | null = null;
  let drag: ((e: PointerEvent) => void) | null = null;
  let downAt: [number, number] | null = null;
  let letGo: (() => void) | null = null;
  /** Fingers on the view, where each was last seen; null once it is not to be trusted. */
  const fingers = new Map<number, [number, number] | null>();
  /** The finger that draws or pulls. The others never take its place. */
  let owner: number | null = null;
  /** It has moved enough to be a movement, not a tap. */
  let going = false;
  /** The drawing as it was before this finger. */
  let was: Drawing | null = null;
  let hoverKey = '';
  /** The last wall push, so a typed length can correct it. */
  let last: { before: Project; after: Project; pick: Pick; sign: number } | null = null;

  const show = (marks: Mark[]) => {
    if (!marks.length && !shown) return;
    shown = marks.length > 0;
    h.show(marks);
  };
  const clearMarks = () => { hoverKey = ''; show([]); };

  const ray = new THREE.Raycaster();
  const aim = (e: { clientX: number; clientY: number }) => h.aim(ray, e.clientX, e.clientY);
  /** Distance along the line (o, u) of the point nearest to the pointer's ray. */
  function along(o: THREE.Vector3, u: THREE.Vector3): number | null {
    const d = ray.ray.direction;
    const r = o.clone().sub(ray.ray.origin);
    const b = u.dot(d);
    const den = 1 - b * b;
    return den < 0.01 ? null : (b * d.dot(r) - u.dot(r)) / den;
  }
  function onPlane(z: number): THREE.Vector3 | null {
    return ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(h.base() + z)), new THREE.Vector3());
  }
  function volumeHit(hidden = true): Hit | null {
    const hit = ray.intersectObjects([...h.volumes(), ...(hidden ? h.context() : [])], false)[0];
    const block = hit && byId(model.project.blocks, hit.object.userData.block as number);
    if (!block) return null;
    const level = Math.min(block.levels - 1, Math.max(0, Math.floor((hit.point.y - h.base() - block.from) / block.floorH)));
    return { block, face: faceOf(ringsOf(block), hit.faceIndex!), level, point: hit.point };
  }
  // --- drawing ---------------------------------------------------------------
  function target(e: PointerEvent): Snap | null {
    aim(e);
    const at = onPlane(drawing!.z);
    if (!at || at.distanceTo(ray.ray.origin) > 900) return null;
    const p: Pt = [at.x, -at.z];
    const tol = (usesFingers() ? 18 : 10) * h.pixelSize(at);
    const { pts } = drawing!;
    if (tool === 'poly' && pts.length > 2 && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < tol * 1.3) return { p: pts[0], kind: 'corner' };
    return snapTo(p, [...allRings(model.project.blocks), h.parcel], tol);
  }

  function begin(e: PointerEvent): Drawing | null {
    aim(e);
    const hit = volumeHit(false);
    if (hit && hit.face !== 'roof') {
      hooks.onHint('On dessine sur le sol ou sur un toit, pas sur un mur.');
      return null;
    }
    return { z: hit ? topOf(hit.block) : 0, host: hit?.block ?? null, dir: longestDir(hit ? hit.block.outline : h.parcel), pts: [], end: null, down: null };
  }

  const rectSize = (d: Drawing): [number, number] => (d.end ? extent(d.pts[0], d.end.p, d.dir, d.end.kind === 'corner') : [0, 0]);
  function shape(): Pt[] {
    const d = drawing!;
    if (!d.end) return d.pts;
    if (tool === 'rect') return rectangle(d.pts[0], d.dir, ...rectSize(d));
    const next = d.end.kind === 'free' ? squared(d.pts[d.pts.length - 1], d.end.p, d.dir) : d.end.p;
    return next === d.pts[0] ? d.pts : [...d.pts, next];
  }

  function preview(): void {
    const d = drawing;
    const marks: Mark[] = [];
    if (d?.end) {
      const z = d.z + 0.04;
      const r = d.pts.length ? shape() : [];
      if (r.length > 1) marks.push({ kind: 'outline', ring: r, z });
      if (r.length > 2 && isValid(ccw(r))) marks.push({ kind: 'flat', rings: [ccw(r)], z });
      const at = d.pts.length && tool === 'poly' ? r[r.length - 1] : d.end.p;
      if (d.end.kind !== 'free' || !d.pts.length) marks.push({ kind: 'point', p: at, z });
      if (d.pts.length && tool === 'rect') hooks.onMeasure(rectSize(d).map((v) => m2(Math.abs(v))).join(' × '));
      if (d.pts.length && tool === 'poly') {
        const a = d.pts[d.pts.length - 1];
        const b = r.length > d.pts.length ? r[r.length - 1] : d.pts[0];
        hooks.onMeasure(`${m2(Math.hypot(b[0] - a[0], b[1] - a[1]))} m`);
      }
    }
    show(marks);
  }

  function finish(outline: Pt[]): boolean {
    const d = drawing!;
    const r = ccw(outline);
    if (!isValid(r)) {
      hooks.onHint('Forme impossible : murs de 0,50 m au moins, sans croisement.');
      return false;
    }
    const made = addBlock(model.project.blocks, r, d.z, d.host?.floorH ?? 3);
    drawing = null;
    clearMarks();
    model.edit({ blocks: made.blocks });
    model.select({ block: made.id });
    setTool('push');
    hooks.onHint(d.host ? 'Étage dessiné. Tirez son toit pour monter, ou poussez-le vers le bas pour creuser le volume.' : 'Étage dessiné. Tirez son toit pour ajouter des étages.');
    return true;
  }

  function drawDown(e: PointerEvent): void {
    if (!drawing?.pts.length) drawing = begin(e);
    if (!drawing) return;
    drawing.end = target(e);
    drawing.down = [e.clientX, e.clientY];
    if (tool === 'rect' && !drawing.pts.length && drawing.end) {
      if (drawing.end.dir) drawing.dir = drawing.end.dir; // follow the edge started from
      drawing.pts = [drawing.end.p];
      hooks.onHint(usesFingers() ? 'Touchez le coin opposé, ou tapez « largeur × profondeur » dans Mesure.' : 'Cliquez le coin opposé, ou tapez « largeur × profondeur » puis Entrée. Échap : annuler.');
      hooks.onDrawing?.(1);
    }
    preview();
  }
  function drawUp(e: PointerEvent): void {
    const d = drawing;
    if (!d?.down) return;
    const moved = Math.hypot(e.clientX - d.down[0], e.clientY - d.down[1]) > 8;
    d.down = null;
    d.end = target(e);
    if (!d.end) return;
    if (tool === 'rect') {
      const [w, l] = rectSize(d);
      if (moved || (Math.abs(w) >= 0.5 && Math.abs(l) >= 0.5)) finish(shape());
      return;
    }
    if (!d.pts.length) {
      if (d.end.dir) d.dir = d.end.dir;
      d.pts = [d.end.p];
      hooks.onHint(usesFingers() ? 'Coin suivant… « Fermer la forme » termine.' : 'Coin suivant… Cliquez le premier coin, ou Entrée, pour fermer. Échap : annuler.');
    } else {
      const r = shape();
      if (r.length === d.pts.length) return void finish(r);
      const [a, b] = [d.pts[d.pts.length - 1], r[r.length - 1]];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= 0.5) d.pts = r;
    }
    hooks.onDrawing?.(d.pts.length);
    preview();
  }

  // --- push/pull and move ----------------------------------------------------
  function pickOf(hit: Hit): Pick {
    return typeof hit.face === 'string' ? { block: hit.block.id } : { block: hit.block.id, ...hit.face, ...(floorOnly ? { level: hit.level } : {}) };
  }

  function grab(hit: Hit): void {
    const before = model.project;
    const { blocks } = before;
    const id = hit.block.id;
    const mine = ownChange(blocks);
    /** Only this volume, and those it carries: what changed elsewhere meanwhile stays. */
    const live = (next: Block[]): boolean => {
      const r = mine(model.project.blocks, next);
      model.drag({ blocks: r.blocks });
      return r.mixed;
    };
    if (tool === 'move') {
      model.select({ block: id });
      const z = hit.point.y - h.base();
      drag = (e) => {
        aim(e);
        const q = onPlane(z);
        if (!q) return;
        const [dx, dy] = [step(q.x - hit.point.x), step(hit.point.z - q.z)];
        live(shift(blocks, id, dx, dy));
        hooks.onMeasure(`${m2(Math.hypot(dx, dy))} m`);
      };
    } else if (typeof hit.face === 'string') {
      model.select({ block: id });
      if (hit.face === 'underside') return;
      const up = new THREE.Vector3(0, 1, 0);
      drag = (e) => {
        aim(e);
        const d = along(hit.point, up);
        if (d === null) return;
        const next = pullTop(blocks, id, d);
        const b = byId(next, id);
        const dug = !b || b.from !== hit.block.from || b.outline !== hit.block.outline;
        live(next);
        hooks.onMeasure(dug ? 'creusé' : `${b.levels} niv. · ${m2(b.levels * b.floorH)} m`);
      };
    } else {
      const { ring, wall } = hit.face;
      const pick = pickOf(hit);
      const { out } = edge(ringsOf(hit.block)[ring], wall);
      const u = new THREE.Vector3(out[0], 0, -out[1]);
      model.select(pick);
      drag = (e) => {
        aim(e);
        const raw = along(hit.point, u);
        const d = raw === null ? 0 : step(raw);
        const next = pushWall(blocks, id, ring, wall, d, pick.level ?? null);
        if (!next) return;
        const mixed = live(next);
        hooks.onMeasure(signed(d));
        // The floor being pushed is now a block of its own: its only level is 0.
        const now = pick.level === undefined || next === blocks ? pick : { ...pick, level: 0 };
        model.select(now);
        // A typed length starts again from before the push: not when something else has changed since.
        last = mixed ? null : { before, after: model.project, pick, sign: d < 0 ? -1 : 1 };
      };
    }
  }

  /** Shows which face a click would take. */
  function hover(e: PointerEvent): void {
    aim(e);
    const hit = volumeHit();
    const walls = hit && typeof hit.face !== 'string' ? hit.face : null;
    const key = !hit || hit.face === 'underside' ? '' : tool === 'move' ? `m${hit.block.id}` : walls ? `${hit.block.id}/${walls.ring}/${walls.wall}/${floorOnly ? hit.level : ''}` : `${hit.block.id}/roof`;
    canvas.style.cursor = !key ? '' : tool === 'move' ? 'move' : walls ? 'ew-resize' : 'ns-resize';
    if (key !== hoverKey) {
      hoverKey = key;
      const b = hit?.block;
      if (!key || !b) show([]);
      else if (walls && tool === 'push') {
        const w = edge(ringsOf(b)[walls.ring], walls.wall);
        const [z0, z1] = floorOnly ? [b.from + hit.level * b.floorH, b.from + (hit.level + 1) * b.floorH] : [b.from, topOf(b)];
        show([{ kind: 'wall', a: w.a, b: w.b, z0, z1 }]);
      } else show([{ kind: 'flat', rings: ringsOf(b), z: topOf(b) }]);
    }
  }

  // --- events ----------------------------------------------------------------
  const isDrawTool = () => tool === 'rect' || tool === 'poly';
  /** The corner this finger was placing is given up. */
  function undraw(): void {
    drawing = was;
    hooks.onDrawing?.(drawing?.pts.length ?? 0);
    if (!drawing) { hooks.onHint(idleHint()); hooks.onMeasure(''); }
    preview();
    owner = null;
    h.holdCamera(false);
  }
  /** A second finger. Two that land together are for the view; once the first has begun, it goes on alone. */
  function second(): void {
    downAt = null;
    if (owner === null || going) return;
    const first = owner;
    if (isDrawTool()) {
      undraw();
      return; // while drawing, the camera follows every finger already
    }
    release();
    const at = fingers.get(first);
    if (at) h.giveFinger?.(new PointerEvent('pointerdown', { pointerId: first, pointerType: 'touch', clientX: at[0], clientY: at[1], button: 0, buttons: 1 }));
  }
  const onDown = (e: PointerEvent) => {
    if (aiming()) return;
    if (isTouch(e)) {
      // A palm that rests is not a finger: whoever draws beside it is alone.
      const pulls = owner !== null && going;
      const palms = pulls ? [] : [...fingers.keys()].filter(rests);
      for (const id of palms) {
        fingers.delete(id);
        if (owner === id) (isDrawTool() ? undraw : release)();
      }
      // The camera still counts the palm: it must not take the two for a zoom.
      if (palms.length) h.holdCamera(isDrawTool());
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      if (fingers.size > 1) return second();
    } else if (owner !== null) return;
    downAt = [e.clientX, e.clientY];
    if (e.button !== 0) return;
    if (isDrawTool()) {
      if (isTouch(e)) {
        owner = e.pointerId;
        going = false;
        was = drawing && { ...drawing, pts: [...drawing.pts], down: null };
      }
      return drawDown(e);
    }
    aim(e);
    const hit = volumeHit();
    if (!hit) return;
    if (model.isHeld(hit.block.id)) return hooks.onHint('Ce volume est déjà tenu.');
    owner = e.pointerId;
    going = !isTouch(e);
    held = true;
    letGo = model.hold(hit.block.id, isTouch(e));
    h.holdCamera(true);
    canvas.setPointerCapture(e.pointerId);
    clearMarks();
    grab(hit);
  };
  /** Whether this event is the business of the tools. */
  function follows(e: PointerEvent): boolean {
    if (!isTouch(e)) return owner === null || owner === e.pointerId;
    const from = fingers.get(e.pointerId);
    if (!from) return false;
    if (leapt(from, path(e))) {
      // Two contacts taken for one another: nothing more is believed from this one until it lifts.
      fingers.set(e.pointerId, null);
      if (owner === e.pointerId) release();
      return false;
    }
    fingers.set(e.pointerId, [e.clientX, e.clientY]);
    if (owner !== e.pointerId) return false;
    if (!going && downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) >= slop(e)) {
      going = true;
      h.holdCamera(true); // from now on a second finger finds no camera to move
    }
    return going;
  }
  const onMove = (e: PointerEvent) => {
    if (aiming() || !follows(e)) return;
    if (drag) return drag(e);
    if (e.buttons & ~1) return; // turning the view
    if (isDrawTool()) {
      if (!drawing?.pts.length) drawing = quietBegin(e);
      if (drawing) drawing.end = target(e);
      return preview();
    }
    if (!e.buttons) hover(e);
  };
  /** Where a drawing would start, without complaining about walls. */
  function quietBegin(e: PointerEvent): Drawing | null {
    aim(e);
    const hit = volumeHit(false);
    return hit && hit.face !== 'roof' ? null : begin(e);
  }
  const onUp = (e: PointerEvent) => {
    if (aiming()) return;
    if (isTouch(e)) {
      const known = fingers.get(e.pointerId);
      fingers.delete(e.pointerId);
      if (owner !== null ? owner !== e.pointerId : !known || !downAt) return;
    } else if (owner !== null && owner !== e.pointerId) return;
    if (e.button === 0 && isDrawTool()) {
      if (isTouch(e)) {
        if (owner === null) return;
        owner = null;
        h.holdCamera(false);
      }
      return drawUp(e);
    }
    const still = downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < slop(e);
    if (!drag && still && e.button === 0 && !held) model.select(null); // a click beside the building
    release();
  };
  const release = () => {
    if (held || owner !== null) h.holdCamera(false);
    drag = null;
    held = false;
    owner = null;
    letGo?.();
    letGo = null;
    model.endDrag();
  };
  /** Taken by Windows, or lost: what was done stays, as one step. */
  const onCancel = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (owner === null || owner === e.pointerId) release();
  };
  const onLeave = () => {
    if (!drag && !drawing?.pts.length) clearMarks();
  };
  canvas.addEventListener('pointerdown', onDown, { capture: true });
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('pointerleave', onLeave);

  const idleHint = () => (floorOnly && tool === 'push' ? 'Étage seul : pousser un mur ne change que l’étage visé.' : (usesFingers() && TOUCH_HINT[tool]) || HINT[tool]);

  function setTool(t: Tool): void {
    tool = t;
    drawing = null;
    hooks.onDrawing?.(0);
    clearMarks();
    canvas.style.cursor = isDrawTool() && !aiming() ? 'crosshair' : '';
    h.drawButtons(isDrawTool() && !aiming());
    hooks.onTool(t);
    hooks.onHint(aiming() ? REST_HINT[waits.has('point') ? 'point' : 'crop'] : idleHint());
    hooks.onMeasure('');
  }
  setTool('push');

  return {
    setTool,
    /** The tools rest, the chosen one stays chosen, until every reason to rest is over. A drawing begun is given up. */
    setAiming(why: Rest, on: boolean) {
      if (waits.has(why) === on) return;
      const was = aiming();
      if (on) waits.add(why); else waits.delete(why);
      if (was !== aiming()) {
        release();
        fingers.clear();
        downAt = null;
      }
      setTool(tool);
    },
    /** The mesh was rebuilt: a face highlighted before may be gone. */
    refresh() { if (!drawing) clearMarks(); },
    setFloorOnly(on: boolean) {
      floorOnly = on;
      clearMarks();
      hooks.onHint(idleHint());
    },
    idleHint,
    /** Escape: first the drawing in progress, then back to push/pull. */
    cancel() { setTool(drawing?.pts.length ? tool : 'push'); },
    /** Enter closes a polygon. */
    close(): boolean {
      if (tool !== 'poly' || !drawing || drawing.pts.length < 3) return false;
      return finish(drawing.pts);
    },
    busy: () => !!drawing?.pts.length,
    /** A typed measure, exact. Returns what is wrong, or null when done. */
    typed(text: string): string | null {
      const v = numbersIn(text);
      if (drawing?.pts.length && tool === 'rect') {
        const [w, d] = v.map(Math.abs);
        if (v.length !== 2 || !(w >= 0.5 && d >= 0.5)) return 'Tapez deux longueurs, par exemple « 12,50 × 8 ».';
        const [sw, sd] = rectSize(drawing);
        const { pts, dir } = drawing;
        return finish(rectangle(pts[0], dir, sw < 0 ? -w : w, sd < 0 ? -d : d)) ? null : 'Forme impossible.';
      }
      if (drawing?.pts.length && tool === 'poly') {
        if (v.length !== 1 || !(v[0] >= 0.5)) return 'Tapez la longueur du mur, par exemple « 6,20 ».';
        const a = drawing.pts[drawing.pts.length - 1];
        const r = shape();
        const b = r.length > drawing.pts.length ? r[r.length - 1] : null;
        const len = b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
        if (!b || len < 0.01) return usesFingers() ? 'Touchez d’abord un point dans la direction du mur.' : 'Placez d’abord la souris dans la direction du mur.';
        drawing.pts = [...drawing.pts, [a[0] + ((b[0] - a[0]) / len) * v[0], a[1] + ((b[1] - a[1]) / len) * v[0]]];
        preview();
        return null;
      }
      const s = model.selected;
      if (!s) return 'Choisissez d’abord un mur ou un toit.';
      if (v.length !== 1) return 'Tapez une distance, par exemple « 1,50 » ou « -1,50 ».';
      const redo = last && last.after === model.project ? last : null;
      const from = redo?.before ?? model.project;
      const pick = redo?.pick ?? s;
      // Correcting a push keeps its direction, unless a sign is typed.
      const d = redo && !/^\s*[-+]/.test(text) ? v[0] * redo.sign : v[0];
      const next = pick.wall === undefined ? pullTop(from.blocks, pick.block, d) : pushWall(from.blocks, pick.block, pick.ring ?? 0, pick.wall, d, pick.level ?? null);
      if (!next) return 'Distance impossible pour ce mur.';
      if (next === from.blocks) return 'Aucun changement : un toit bouge par étages entiers.';
      if (redo) model.undo();
      model.edit({ blocks: next });
      if (pick.wall !== undefined) {
        model.select(pick.level === undefined ? pick : { ...pick, level: 0 });
        last = { before: from, after: model.project, pick, sign: d < 0 ? -1 : 1 };
        hooks.onMeasure(signed(d));
      }
      return null;
    },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown, { capture: true });
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      letGo?.();
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.style.cursor = '';
      clearMarks();
    },
  };
}
