/**
 * The tools by mouse and by finger: pick, push/pull, move, rectangle, polygon, cut, measure, and the gizmo. The same code drives the workshop's
 * 3D view and the realistic view; each is a `Stage`. Every edit goes through the one model.
 */

import * as THREE from 'three';
import { addBlock, byId, ringsOf, topOf, type Block } from './blocks';
import { leftOf, split, withCarried } from './edits';
import { readNumber, readSizes } from './numbers';
import { ccw, type Pt } from './frame';
import { togglePick } from './commands';
import { faceOf } from './mesh3d';
import { createGestures } from './gesture';
import { createGizmo, type Gizmo, type GizmoHost } from './gizmo';
import type { Pick } from './model';
import { createOp, idsOf, m2, pickOf as picked, type OpContext, type Value } from './ops';
import { catchPoint, refsOf, type Guide, type Refs } from './refs';
import { edge, isValid } from './shape';
import { PLANT_HINT, planterOf } from './plant-tool';
import { createMeasure } from './measure-tool';
import { createPlantPick, offLine } from './plant-pick';
import { HINT, REST_HINT, TOUCH_HINT, type Mark, type Rest, type Stage, type Tool } from './tool-types';
import { isTouch, leapt, path, rests, slop, usesFingers } from '../ui/touch';
import { extent, longestDir, rectangle, squared, type Snap } from './snap';

export type { Mark, Rest, Stage, Tool, ToolHooks } from './tool-types';

type Hit = { block: Block; face: ReturnType<typeof faceOf>; level: number; point: THREE.Vector3 };
type Drawing = { z: number; host: Block | null; dir: Pt; pts: Pt[]; end: Snap | null; down: [number, number] | null };

export type Tools = ReturnType<typeof createTools>;

export function createTools(h: Stage) {
  const { canvas, model, hooks } = h;
  const planter = planterOf(model);
  let shown = false;
  let held = false;
  let tool: Tool = 'push';
  let floorOnly = false;
  /** Someone is pointing at the scan: every press is for the camera and for them, none for the tools. */
  const waits = new Set<Rest>();
  const aiming = () => waits.size > 0;
  /** « Tourner la vue »: what the right button does, for a finger. What was begun stays. */
  let turning = false;
  let drawing: Drawing | null = null;
  let drag: ((e: PointerEvent) => void) | null = null;
  let downAt: [number, number] | null = null;
  /** Fingers on the view, where each was last seen; null once it is not to be trusted. */
  const fingers = new Map<number, [number, number] | null>();
  /** The finger that draws or pulls. The others never take its place. */
  let owner: number | null = null;
  /** It has moved enough to be a movement, not a tap. */
  let going = false;
  /** The drawing as it was before this finger. */
  let was: Drawing | null = null;
  let hoverKey = '';
  /** Several volumes are picked one after the other. */
  let many = false;
  /** The last press that picked something: a second one, at once, takes the whole volume. */
  let tapped: { t: number; at: [number, number]; block: number } | null = null;
  let gizmo: Gizmo | null = null;
  const gestures = createGestures(model, (live) => {
    if (live) {
      gizmo?.guide(live.aim.guide, live.op.kind === 'push' ? topOf(byId(live.ctx.blocks, live.ctx.pick.block)!) : guideZ);
      gizmo?.say(live.said, at ?? undefined);
      hooks.onMeasure(live.said.text.split(/ · | \(/)[0]);
    } else {
      gizmo?.guide(undefined, 0);
      gizmo?.say(null);
    }
  });
  /** Height at which what was caught is shown. */
  let guideZ = 0;
  /** Where the pointer is, while a face is pulled directly. */
  let at: { clientX: number; clientY: number } | null = null;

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
  /** Triangles of a volume with a sloped roof; none is an underside when it stands on the ground. */
  const facesOf = (b: Block, m: THREE.Mesh) => (!b.roof ? undefined : m.geometry.userData.under ? m.geometry.attributes.position.count / 3 : Infinity);
  function volumeHit(hidden = true): Hit | null {
    const hit = ray.intersectObjects([...h.volumes(), ...(hidden ? h.context() : [])], false)[0];
    const block = hit && byId(model.project.blocks, hit.object.userData.block as number);
    if (!block) return null;
    const level = Math.min(block.levels - 1, Math.max(0, Math.floor((hit.point.y - h.base() - block.from) / block.floorH)));
    // A free shape is picked whole: it is changed with « Forme ».
    return { block, face: block.shape ? 'underside' : faceOf(ringsOf(block), hit.faceIndex!, facesOf(block, hit.object as THREE.Mesh)), level, point: hit.point };
  }
  const refs = (without: Set<number> = new Set(), street: Pt | null = null): Refs =>
    refsOf({ parcel: h.parcel, land: h.land, blocks: model.project.blocks, without, neighbours: h.neighbours?.(), baseZ: model.project.baseZ, street });
  /** Kept during a drawing: the same for every movement of the pointer. */
  let drawRefs: { of: unknown; list: Refs } | null = null;
  const forDrawing = (): Refs => {
    if (drawRefs?.of !== model.project) drawRefs = { of: model.project, list: refs() };
    return drawRefs!.list;
  };
  let caught: { label: string; guide: Guide } | null = null;
  // --- drawing ---------------------------------------------------------------
  function target(e: PointerEvent): Snap | null {
    aim(e);
    caught = null;
    const q = onPlane(drawing!.z);
    if (!q || q.distanceTo(ray.ray.origin) > 900) return null;
    const p: Pt = [q.x, -q.z];
    const tol = (usesFingers() ? 18 : 10) * h.pixelSize(q);
    const { pts } = drawing!;
    if (tool === 'poly' && pts.length > 2 && Math.hypot(p[0] - pts[0][0], p[1] - pts[0][1]) < tol * 1.3) return { p: pts[0], kind: 'corner' };
    if (gizmo && !gizmo.catching()) return { p, kind: 'free' };
    const got = catchPoint(p, forDrawing(), tol);
    caught = got && { label: got.label, guide: got.guide };
    return got ?? { p, kind: 'free' };
  }

  function begin(e: PointerEvent): Drawing | null {
    aim(e);
    const hit = volumeHit(false);
    if (tool === 'split') {
      // The volume picked is cut wherever the line starts; else the one under the pointer.
      const b = (model.selected && byId(model.project.blocks, model.selected.block)) ?? hit?.block;
      if (!b) hooks.onHint('Choisissez d’abord un volume, ou cliquez sur son toit.');
      return b ? { z: topOf(b), host: b, dir: longestDir(b.outline), pts: [], end: null, down: null } : null;
    }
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
      if (tool !== 'split' && r.length > 2 && isValid(ccw(r))) marks.push({ kind: 'flat', rings: [ccw(r)], z });
      const at = d.pts.length && tool !== 'rect' ? r[r.length - 1] : d.end.p;
      if (d.end.kind !== 'free' || !d.pts.length) marks.push({ kind: 'point', p: at, z });
      if (d.pts.length && tool === 'rect') hooks.onMeasure(rectSize(d).map((v) => m2(Math.abs(v))).join(' × '));
      if (d.pts.length && (tool === 'poly' || tool === 'split')) {
        const a = d.pts[d.pts.length - 1];
        const b = r.length > d.pts.length ? r[r.length - 1] : d.pts[0];
        hooks.onMeasure(`${m2(Math.hypot(b[0] - a[0], b[1] - a[1]))} m`);
      }
    }
    show(marks);
    if (gizmo) {
      // The cut is drawn over the roof, whose colour is that of the marks.
      if (tool === 'split') gizmo.extra(d?.end && d.pts.length ? { path: [shape().map((p) => [p, d.z])], dots: shape().map((p) => [p, d.z]), tags: [] } : null);
      gizmo.guide(caught?.guide, (d?.z ?? 0) + 0.04);
      const size = d?.pts.length && d.end ? (tool === 'rect' ? rectSize(d).map((v) => m2(Math.abs(v))).join(' × ') : lengthNow(d)) : '';
      gizmo.say(d?.end && (size || caught) ? { text: size ? `${size}${tool === 'rect' ? ' m' : ''}` : 'Départ', label: caught?.label, copy: false } : null, at ?? undefined);
      gizmo.draw();
    }
  }
  function lengthNow(d: Drawing): string {
    const r = shape();
    const [a, b] = [d.pts[d.pts.length - 1], r.length > d.pts.length ? r[r.length - 1] : d.pts[0]];
    return `${m2(Math.hypot(b[0] - a[0], b[1] - a[1]))} m`;
  }
  /** The line drawn cuts the volumes picked, or the one it was drawn on. */
  function cutAlong(a: Pt, b: Pt): boolean {
    const d = drawing!;
    gizmo?.extra(null);
    const ids = model.selected && idsOf(model.selected).includes(d.host!.id) ? idsOf(model.selected) : [d.host!.id];
    const got = split(model.project.blocks, ids, a, b);
    if (!got) { hooks.onHint('Cette ligne ne traverse pas le volume.'); return false; }
    if (!model.edit({ blocks: got.blocks })) { hooks.onHint(model.why()); return false; }
    setTool('push');
    model.select({ block: got.ids[got.ids.length - 1] });
    hooks.onHint(`Volume scindé en ${got.ids.length - ids.length + 1}. ${idsOf(model.selected).length > 1 ? 'Tout le groupe est choisi.' : 'Une partie est choisie.'}`);
    return true;
  }

  function finish(outline: Pt[]): boolean {
    const d = drawing!;
    const r = ccw(outline);
    if (!isValid(r)) {
      hooks.onHint('Forme impossible : murs de 0,50 m au moins, sans croisement.');
      return false;
    }
    const made = addBlock(model.project.blocks, r, d.z, d.host?.floorH ?? 3);
    if (!model.edit({ blocks: made.blocks })) { hooks.onHint(model.why()); return false; }
    drawing = null;
    clearMarks();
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
    if (tool === 'split' && d.pts.length) {
      const r = shape();
      const b = r[r.length - 1];
      if (r.length > 1 && Math.hypot(b[0] - d.pts[0][0], b[1] - d.pts[0][1]) >= 0.3) cutAlong(d.pts[0], b);
      else preview();
      return;
    }
    if (tool === 'rect') {
      const [w, l] = rectSize(d);
      if (moved || (Math.abs(w) >= 0.5 && Math.abs(l) >= 0.5)) finish(shape());
      return;
    }
    if (!d.pts.length) {
      if (d.end.dir) d.dir = d.end.dir;
      d.pts = [d.end.p];
      hooks.onHint(tool === 'split' ? 'Second point de la ligne…' : usesFingers() ? 'Coin suivant… « Fermer la forme » termine.' : 'Coin suivant… Cliquez le premier coin, ou Entrée, pour fermer. Échap : annuler.');
    } else {
      const r = shape();
      if (r.length === d.pts.length) return void finish(r);
      const [a, b] = [d.pts[d.pts.length - 1], r[r.length - 1]];
      if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= 0.5) d.pts = r;
    }
    hooks.onDrawing?.(d.pts.length);
    preview();
  }

  // --- measuring -------------------------------------------------------------
  const measure = createMeasure({ h, ray, aim, onPlane }, () => gizmo);
  // --- planting --------------------------------------------------------------
  const { soil, plantNear } = createPlantPick({ h, ray, aim, onPlane }, planter);
  /** The tree a finger or the mouse holds. */
  let carried: ReturnType<typeof planter.grab> = null;
  /** True when the press is on a planted tree, which is then held. */
  function lift(e: PointerEvent): boolean {
    const t = plantNear(e);
    if (!t) return false;
    const got = planter.grab(t.id, isTouch(e));
    if (!got) { hooks.onHint('Cet arbre est déjà tenu.'); return true; }
    const z = planter.level(t.at);
    aim(e);
    const from = onPlane(z);
    carried = got;
    owner = e.pointerId;
    going = !isTouch(e);
    held = true;
    h.holdCamera(true);
    canvas.setPointerCapture(e.pointerId);
    drag = (m) => {
      aim(m);
      const q = onPlane(z);
      if (!from || !q || q.distanceTo(ray.ray.origin) > 900) return;
      hooks.onHint(got.to([t.at[0] + q.x - from.x, t.at[1] - (q.z - from.z)]) ?? planter.words());
    };
    return true;
  }

  // --- push/pull and move ----------------------------------------------------
  function pickOf(hit: Hit): Pick {
    return typeof hit.face === 'string' ? { block: hit.block.id } : { block: hit.block.id, ...hit.face, ...(floorOnly ? { level: hit.level } : {}) };
  }

  /** Holds a face, or the volume with the « Déplacer » tool. The same operations as the gizmo's handles. */
  function grab(hit: Hit, finger: boolean): boolean {
    const id = hit.block.id;
    /** Level of the point held, over a floor that may follow the building: the plane it slides on stays where it was. */
    const base = h.base();
    const z = hit.point.y - base;
    const s = model.selected;
    // One of several volumes picked: they all go.
    const mine = s && s.wall === undefined && s.corner === undefined && idsOf(s).includes(id) ? s : { block: id };
    const start = (kind: 'free' | 'height' | 'push', pick: Pick, u: Pt, read: () => number[] | null): boolean => {
      model.select(pick);
      const now = kind === 'free' ? model.selected! : pick;
      const ctx: OpContext = { blocks: model.project.blocks, pick: now, parcel: h.parcel, land: h.land, refs: refs(kind === 'push' ? new Set([id]) : withCarried(model.project.blocks, idsOf(now))), refsCopy: () => refs(), origin: [hit.point.x, -hit.point.z], u, v: leftOf(u) };
      const op = createOp(kind, ctx);
      if (!gestures.start(op, ctx, finger)) return false;
      drag = (e) => {
        aim(e);
        const raw = read();
        if (!raw) return;
        at = e;
        guideZ = z;
        const value: Value = { v: raw[0], w: raw[1] ?? 0 };
        const tol = (gizmo && !gizmo.catching()) || e.ctrlKey ? null : (finger ? 16 : 9) * h.pixelSize(hit.point);
        gestures.to(value, tol, kind === 'free' && (gizmo?.copying() ?? false) !== e.altKey);
      };
      return true;
    };
    if (tool === 'move') {
      const u = gizmo?.axisOf(hit.block.outline) ?? longestDir(hit.block.outline);
      return start('free', picked(idsOf(mine)), u, () => {
        const q = onPlane(z + base - h.base());
        if (!q) return null;
        const [dx, dy] = [q.x - hit.point.x, hit.point.z - q.z];
        return [dx * u[0] + dy * u[1], -dx * u[1] + dy * u[0]];
      });
    }
    const straight = (dir: THREE.Vector3) => () => { const d = along(hit.point, dir); return d === null ? null : [d]; };
    if (typeof hit.face === 'string') {
      if (hit.face === 'underside') { model.select({ block: id }); return true; }
      return start('height', { block: id }, [1, 0], straight(new THREE.Vector3(0, 1, 0)));
    }
    const { ring, wall } = hit.face;
    const { out } = edge(ringsOf(hit.block)[ring], wall);
    return start('push', pickOf(hit), out, straight(new THREE.Vector3(out[0], 0, -out[1])));
  }

  /** The upright edge nearest to a press, when it is close: a corner is picked by a click beside it. */
  function cornerNear(hit: Hit, e: PointerEvent): Pick | null {
    if (!h.screen || floorOnly || hit.face === 'underside') return null;
    const reach = isTouch(e) ? 18 : 9;
    let best: Pick | null = null;
    let d = reach;
    ringsOf(hit.block).forEach((r, ring) => r.forEach((p, corner) => {
      if (typeof hit.face !== 'string' && (ring !== hit.face.ring || (corner !== hit.face.wall && corner !== (hit.face.wall + 1) % r.length))) return;
      const [lo, hi] = [h.screen!(p, hit.block.from), h.screen!(p, topOf(hit.block))];
      if (!hi || !lo) return;
      const k = hit.face === 'roof' ? Math.hypot(hi[0] - e.clientX, hi[1] - e.clientY) : offLine([e.clientX, e.clientY], lo, hi);
      if (k < d) [best, d] = [{ block: hit.block.id, ring, corner }, k];
    }));
    return best;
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
  const isDrawTool = () => tool === 'rect' || tool === 'poly' || tool === 'split';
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
    canvas.focus({ preventScroll: true }); // the keys that move the page elsewhere add floors here
    if (aiming() || turning) return;
    if (gizmo?.held()) {
      // A finger on a handle that has not moved yet: with this one, it is for the view.
      const first = isTouch(e) ? gizmo.yield() : null;
      if (!first) return;
      fingers.set(first.id, first.at);
      fingers.set(e.pointerId, [e.clientX, e.clientY]);
      h.giveFinger?.(new PointerEvent('pointerdown', { pointerId: first.id, pointerType: 'touch', clientX: first.at[0], clientY: first.at[1], button: 0, buttons: 1 }));
      return;
    }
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
    if (tool === 'measure') {
      if (isTouch(e)) { owner = e.pointerId; going = false; }
      return;
    }
    if (tool === 'plant') { lift(e); return; } // free ground: the camera has the press, and a tap plants
    if (!e.shiftKey && !many && lift(e)) return clearMarks(); // a planted tree before a volume, with the usual tools too
    aim(e);
    const hit = volumeHit();
    if (!hit) return;
    if (model.isHeld(hit.block.id)) return hooks.onHint('Ce volume est déjà tenu.');
    pressed = { hit, adds: e.shiftKey || many };
    if (pressed.adds) {
      // Picked when it lifts, unless the finger was for the view.
      owner = e.pointerId;
      going = !isTouch(e);
      if (!isTouch(e)) { held = true; h.holdCamera(true); }
      return;
    }
    owner = e.pointerId;
    going = !isTouch(e);
    held = true;
    h.holdCamera(true);
    canvas.setPointerCapture(e.pointerId);
    clearMarks();
    if (!grab(hit, isTouch(e))) { release(); hooks.onHint('Ce volume est déjà tenu.'); }
  };
  let pressed: { hit: Hit; adds: boolean } | null = null;
  /** The press has become a pull. */
  let moved = false;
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
    if (aiming() || turning || !follows(e)) return;
    if (drag) {
      // The hand trembles before a click: nothing moves yet.
      if (!moved && downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < slop(e)) return;
      moved = true;
      return drag(e);
    }
    if (pressed?.adds) return;
    if (e.buttons & ~1) return; // turning the view
    if (tool === 'measure') { if (!e.buttons) measure.move(e); return; }
    if (tool === 'plant') return;
    at = e;
    if (isDrawTool()) {
      if (!drawing?.pts.length) drawing = quietBegin(e);
      if (drawing) drawing.end = target(e);
      return preview();
    }
    if (e.buttons) return;
    if (!many && !e.shiftKey && plantNear(e)) { clearMarks(); canvas.style.cursor = 'grab'; } else hover(e);
  };
  /** Where a drawing would start, without complaining about walls. */
  function quietBegin(e: PointerEvent): Drawing | null {
    aim(e);
    const hit = volumeHit(false);
    return hit && hit.face !== 'roof' ? null : begin(e);
  }
  const onUp = (e: PointerEvent) => {
    if (aiming() || turning) return;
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
    const still = !moved && downAt && Math.hypot(e.clientX - downAt[0], e.clientY - downAt[1]) < slop(e);
    const p = pressed;
    const tree = carried;
    release();
    if (!still || e.button !== 0) return;
    if (tool === 'measure') return measure.click(e);
    if (tree) return hooks.onHint(tool === 'plant' ? planter.words() : planter.told());
    if (tool === 'plant') {
      const at = soil(e);
      return hooks.onHint(typeof at === 'string' ? at : planter.plant(at) ?? `Planté : ${planter.words()}`);
    }
    if (!p) {
      if (!many) { model.select(null); planter.pick(null); } // a click beside the building
      return;
    }
    const id = p.hit.block.id;
    if (p.adds) return togglePick(model, id);
    const twice = tapped && tapped.block === id && e.timeStamp - tapped.t < 420 && Math.hypot(e.clientX - tapped.at[0], e.clientY - tapped.at[1]) < 14;
    tapped = twice ? null : { t: e.timeStamp, at: [e.clientX, e.clientY], block: id };
    if (twice) model.select({ block: id });
    else if (tool === 'push') { const c = cornerNear(p.hit, e); if (c) model.select(c); }
  };
  const release = () => {
    if (held || owner !== null) h.holdCamera(false);
    drag = null;
    held = false;
    moved = false; // or the next tap would pass for the end of this pull
    owner = null;
    pressed = null;
    at = null;
    carried?.end();
    carried = null;
    if (!gizmo?.held()) gestures.end();
  };
  /** Taken by Windows, or lost: what was done stays, as one step. */
  const onCancel = (e: PointerEvent) => {
    fingers.delete(e.pointerId);
    if (owner === null || owner === e.pointerId) release();
  };
  const onLeave = () => {
    if (tool === 'measure') { gizmo?.guide(undefined, 0); gizmo?.say(null); if (measure.count()) measure.redraw(); }
    if (!drag && !drawing?.pts.length) clearMarks();
  };
  if (canvas.tabIndex < 0) canvas.tabIndex = -1; // written down, a canvas can then hold the keyboard
  canvas.addEventListener('pointerdown', onDown, { capture: true });
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('pointerleave', onLeave);

  function setTurning(on: boolean): void {
    if (turning === on) return;
    release();
    gizmo?.letGo();
    fingers.clear();
    downAt = null;
    turning = on;
    h.drawButtons(isDrawTool() && !aiming() && !on);
    hooks.onTurning?.(on);
    hooks.onHint(on ? 'Un doigt tourne la vue, deux la déplacent. Touchez « Tourner la vue » pour reprendre l’outil.' : drawing?.pts.length || measure.count() ? 'On reprend où l’on en était.' : idleHint());
    gizmo?.draw();
  }

  /** Without Maj, for fingers: every volume touched is added. */
  function setMany(on: boolean): void {
    if (many === on) return;
    many = on;
    if (on && tool !== 'push' && tool !== 'move') setTool('push');
    hooks.onMany?.(on);
    hooks.onHint(on ? 'Touchez les volumes à choisir ensemble ; un second appui en retire un.' : idleHint());
  }

  const idleHint = () => (tool === 'plant' ? PLANT_HINT() : floorOnly && tool === 'push' ? 'Étage seul : pousser un mur ne change que l’étage visé.' : (usesFingers() && TOUCH_HINT[tool]) || HINT[tool]);

  function setTool(t: Tool): void {
    // Someone may still be pulling (the other person at the table, a key): it ends as if they had let go.
    if (drag || pressed || held || owner !== null) release();
    gizmo?.letGo();
    downAt = null;
    moved = false;
    if (turning) { turning = false; hooks.onTurning?.(false); }
    tool = t;
    planter.setOn(t === 'plant');
    if (isDrawTool() || t === 'measure') planter.pick(null);
    drawing = null;
    drawRefs = caught = null;
    measure.clear();
    if (many && t !== 'push' && t !== 'move') { many = false; hooks.onMany?.(false); }
    hooks.onDrawing?.(0);
    clearMarks();
    canvas.style.cursor = (isDrawTool() || tool === 'measure' || tool === 'plant') && !aiming() ? 'crosshair' : '';
    h.drawButtons(isDrawTool() && !aiming());
    hooks.onTool(t);
    hooks.onHint(aiming() ? REST_HINT[(['compare', 'form', 'point', 'crop', 'baies'] as const).find((w) => waits.has(w))!] : idleHint());
    hooks.onMeasure('');
  }
  if (h.over && h.screen && h.onDraw) {
    let street: Pt | null = null;
    gizmo = createGizmo({
      stage: h as GizmoHost['stage'],
      gestures, aim, ray, along, onPlane,
      refs: (without) => refs(without, street),
      street: async () => (street = (await h.street?.()) ?? null),
      open: () => !aiming() && !turning && (tool === 'push' || tool === 'move') && !(drag && moved),
      free: () => owner === null && ![...fingers.keys()].some((i) => !rests(i)),
      hint: (t) => hooks.onHint(t ?? idleHint()),
    });
  }
  setTool('push');
  // Another drawing: what was begun, or pressed and not yet moved, belonged to the one before. The tool stays chosen.
  let era = model.era;
  const unload = model.subscribe(() => { if (era !== model.era) { era = model.era; setTool(tool); } });
  // The panel and the other view have the same button.
  const unplant = planter.subscribe(() => { if (planter.on !== (tool === 'plant')) setTool(planter.on ? 'plant' : 'push'); });

  return {
    setTool,
    setMany,
    many: () => many,
    setTurning,
    turning: () => turning,
    /** The pivot and the axes that the commands use. */
    where: () => gizmo?.where() ?? null,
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
    refresh() { if (!drawing) clearMarks(); gizmo?.refresh(); },
    setFloorOnly(on: boolean) {
      floorOnly = on;
      clearMarks();
      hooks.onHint(idleHint());
    },
    idleHint,
    /** Something else has the view, and says its own hint. */
    resting: () => aiming(),
    /** The keyboard is for this view. */
    focused: () => { const a = document.activeElement; return !!a && (a === canvas || !!h.over?.contains(a)); },
    /** Escape: first the drawing in progress, then back to push/pull. */
    cancel() {
      if (gestures.live()) { gizmo ? gizmo.cancel() : gestures.drop(); drag = null; return; }
      if (measure.count()) { measure.clear(); hooks.onDrawing?.(0); hooks.onMeasure(''); hooks.onHint(idleHint()); return; }
      if (planter.picked !== null) return planter.pick(null);
      if (!drawing?.pts.length && tool === 'push') { setMany(false); model.select(null); }
      setTool(drawing?.pts.length ? tool : 'push');
    },
    /** Enter closes a polygon. */
    close(): boolean {
      if (tool !== 'poly' || !drawing || drawing.pts.length < 3) return false;
      return finish(drawing.pts);
    },
    busy: () => !!drawing?.pts.length || tool === 'measure' || tool === 'plant',
    /** A typed measure, exact. Returns what is wrong, or null when done. */
    typed(text: string): string | null {
      if (planter.picked !== null || tool === 'plant') return 'Tapez la hauteur et la couronne de l’arbre dans leurs cases.';
      if (drawing?.pts.length && tool === 'rect') {
        const [w, d] = readSizes(text) ?? [0, 0];
        if (!(w >= 0.5 && d >= 0.5)) return 'Tapez deux longueurs, par exemple « 12,50 × 8 ».';
        const [sw, sd] = rectSize(drawing);
        const { pts, dir } = drawing;
        return finish(rectangle(pts[0], dir, sw < 0 ? -w : w, sd < 0 ? -d : d)) ? null : 'Forme impossible.';
      }
      if (drawing?.pts.length && (tool === 'poly' || tool === 'split')) {
        const v = readNumber(text);
        if (!v || v.sign || !(v.v >= 0.5)) return 'Tapez la longueur du mur, par exemple « 6,20 ».';
        const a = drawing.pts[drawing.pts.length - 1];
        const r = shape();
        const b = r.length > drawing.pts.length ? r[r.length - 1] : null;
        const len = b ? Math.hypot(b[0] - a[0], b[1] - a[1]) : 0;
        if (!b || len < 0.01) return usesFingers() ? 'Touchez d’abord un point dans la direction du mur.' : 'Placez d’abord la souris dans la direction du mur.';
        drawing.pts = [...drawing.pts, [a[0] + ((b[0] - a[0]) / len) * v.v, a[1] + ((b[1] - a[1]) / len) * v.v]];
        preview();
        return null;
      }
      if (gestures.last()) return gestures.correct(text);
      const s = model.selected;
      if (!s) return 'Choisissez d’abord un volume, un mur ou un angle.';
      // Nothing was moved yet: the usual measure of what is picked.
      const b = byId(model.project.blocks, s.block)!;
      const u = s.wall === undefined ? longestDir(b.outline) : edge(ringsOf(b)[s.ring ?? 0], s.wall).out;
      const kind = s.wall !== undefined ? 'push' : s.corner !== undefined ? 'corner' : idsOf(s).length > 1 ? 'free' : 'height';
      const ctx: OpContext = { blocks: model.project.blocks, pick: s, parcel: h.parcel, land: h.land, refs: refs(new Set(idsOf(s))), origin: b.outline[0], u, v: leftOf(u) };
      return gestures.typed(createOp(kind, ctx), ctx, text);
    },
    dispose() {
      canvas.removeEventListener('pointerdown', onDown, { capture: true });
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      unplant();
      unload();
      gestures.dispose();
      gizmo?.dispose();
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.style.cursor = '';
      clearMarks();
    },
  };
}
