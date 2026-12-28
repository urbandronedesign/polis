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
import type { Model, Pick } from './model';
import { createOp, idsOf, m2, pickOf as picked, type OpContext, type Value } from './ops';
import { catchPoint, refsOf, type Guide, type Refs } from './refs';
import { edge, isValid } from './shape';
import { PLANT_HINT, planterOf } from './plant-tool';
import type { Neighbour } from './site3d';
import { isTouch, leapt, path, rests, slop, usesFingers } from '../ui/touch';
import { extent, longestDir, rectangle, squared, type Snap } from './snap';

export type Tool = 'push' | 'rect' | 'poly' | 'move' | 'split' | 'measure' | 'plant';

export interface ToolHooks {
  onTool(tool: Tool): void;
  onHint(text: string): void;
  onMeasure(text: string): void;
  /** Corners placed so far: what the keyboard does (Entrée, Échap) then needs buttons too. */
  onDrawing?(corners: number): void;
  /** Several volumes are being picked one after the other, without Maj. */
  onMany?(on: boolean): void;
  /** One finger turns the view, whatever the tool. */
  onTurning?(on: boolean): void;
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
  /** All the rings of the parcel: its other parts, and other people's land inside it. */
  land?: Pt[][];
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
  /** For the gizmo: an element of the same size over the view, where a point is on the page (null behind), and each image drawn. */
  over?: HTMLElement;
  screen?(p: Pt, up: number): [number, number] | null;
  onDraw?(f: () => void): () => void;
  /** IGN's buildings around. Never anything taken from Google's tiles. */
  neighbours?(): Neighbour[];
  /** Direction of the street before the parcel, when it can be known. */
  street?(): Promise<Pt | null>;
  /** The picture behind belongs to someone else (Google): only our own points are measured. */
  ownOnly?: boolean;
}


const HINT: Record<Tool, string> = {
  push: 'Cliquez un toit pour le volume, un mur ou un angle pour le modifier seul. Tirez pour pousser. Maj : en choisir plusieurs.',
  rect: 'Cliquez un premier coin, sur le sol ou sur un toit. Clic droit : tourner la vue.',
  poly: 'Cliquez les coins un par un, sur le sol ou sur un toit. Clic droit : tourner la vue.',
  move: 'Faites glisser un volume. Ce qui est posé dessus suit.',
  split: 'Cliquez deux points sur le toit : le volume est scindé le long de cette ligne.',
  measure: 'Cliquez deux points pour une distance, trois pour un angle et une surface. Échap : recommencer.',
  plant: '', // PLANT_HINT, said by the plan too
};
/** Said to a finger, which has no right button. */
const TOUCH_HINT: Partial<Record<Tool, string>> = {
  push: 'Touchez un toit pour choisir le volume, un mur ou un angle pour le modifier seul. Deux doigts : la vue.',
  measure: 'Touchez deux points pour une distance, trois pour un angle et une surface.',
  split: 'Touchez deux points sur le toit : le volume est scindé le long de cette ligne.',
  rect: 'Touchez un premier coin, puis l’autre, ou faites glisser. Deux doigts : déplacer et zoomer.',
  poly: 'Touchez les coins un par un, sur le sol ou sur un toit. Deux doigts : déplacer et zoomer.',
};

/** Why the tools rest: points are taken on the scan, or one of its crops is drawn on the plan. */
export type Rest = 'point' | 'crop' | 'compare';
const REST_HINT: Record<Rest, string> = {
  point: 'Touchez un point du scan. Glisser tourne la vue ; les outils de dessin attendent.',
  crop: 'Découpe du scan : dessinez-la sur le plan. Ici, glisser tourne la vue ; les outils de dessin attendent.',
  compare: 'Comparaison de deux variantes : on regarde, on ne dessine pas.',
};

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
  let measured: { p: Pt; z: number }[] = [];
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
  const facesOf = (b: Block, m: THREE.Mesh) => (!b.roof ? undefined : b.from > 0 ? m.geometry.attributes.position.count / 3 : Infinity);
  function volumeHit(hidden = true): Hit | null {
    const hit = ray.intersectObjects([...h.volumes(), ...(hidden ? h.context() : [])], false)[0];
    const block = hit && byId(model.project.blocks, hit.object.userData.block as number);
    if (!block) return null;
    const level = Math.min(block.levels - 1, Math.max(0, Math.floor((hit.point.y - h.base() - block.from) / block.floorH)));
    return { block, face: faceOf(ringsOf(block), hit.faceIndex!, facesOf(block, hit.object as THREE.Mesh)), level, point: hit.point };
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
  /** A corner or a middle near the pointer, on the ground, a floor or a roof; else the surface under it. */
  function measurePoint(e: { clientX: number; clientY: number }): { p: Pt; z: number; label?: string } | null {
    aim(e);
    const hit = ray.intersectObjects([...h.volumes(), ...h.context()], false)[0];
    const ground = hit ? null : onPlane(0);
    const far = hit?.distance ?? ground?.distanceTo(ray.ray.origin) ?? 900;
    let best: { p: Pt; z: number; label?: string } | null = null;
    let d = usesFingers() ? 20 : 11;
    const offer = (p: Pt, z: number, label: string) => {
      const s = h.screen?.(p, z);
      if (!s) return;
      const k = Math.hypot(s[0] - e.clientX, s[1] - e.clientY);
      if (k >= d || new THREE.Vector3(p[0], h.base() + z, -p[1]).distanceTo(ray.ray.origin) > far + 2) return;
      [best, d] = [{ p, z, label }, k];
    };
    const ring = (r: Pt[], z: number, name: string) => r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      offer(a, z, `angle ${name}`);
      offer([(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], z, `milieu, ${name}`);
    });
    ring(h.parcel, 0, 'de la parcelle');
    model.project.blocks.forEach((b, i) => { for (const r of ringsOf(b)) for (const z of [b.from, topOf(b)]) ring(r, z, `du volume ${i + 1}`); });
    for (const n of h.neighbours?.() ?? []) {
      if (n.onParcel || !Number.isFinite(n.groundZ) || !n.ring.some((q) => Math.hypot(q[0], q[1]) < 150)) continue;
      for (const z of [0, ...(n.height ? [n.height] : [])]) ring(n.ring, n.groundZ - model.project.baseZ + z, 'du voisin (IGN)');
    }
    if (best) return best;
    const own = hit?.object.userData.block !== undefined;
    if (h.ownOnly && !own) return null;
    const q = hit?.point ?? ground;
    return q && q.distanceTo(ray.ray.origin) < 900 ? { p: [q.x, -q.z], z: q.y - h.base() } : null;
  }
  const flatArea = (l: { p: Pt }[]) => Math.abs(l.reduce((s, a, i) => { const b = l[(i + 1) % l.length]; return s + a.p[0] * b.p[1] - b.p[0] * a.p[1]; }, 0)) / 2;
  function readMeasure(next: { p: Pt; z: number } | null): string {
    const l = next ? [...measured, next] : measured;
    if (l.length < 2) { gizmo?.extra(l.length ? { path: [], dots: l.map((x) => [x.p, x.z]), tags: [] } : null); return ''; }
    const tags = l.slice(1).map((b, i) => {
      const a = l[i];
      const [flat, up] = [Math.hypot(b.p[0] - a.p[0], b.p[1] - a.p[1]), b.z - a.z];
      return { at: [[(a.p[0] + b.p[0]) / 2, (a.p[1] + b.p[1]) / 2], (a.z + b.z) / 2] as [Pt, number], text: `${m2(Math.hypot(flat, up))} m`, flat, up };
    });
    const { flat, up, text } = tags[tags.length - 1];
    let words = Math.abs(up) > 0.02 && flat > 0.02 ? `${text} (à plat ${m2(flat)} m, hauteur ${m2(Math.abs(up))} m)` : text;
    if (l.length > 2) {
      const [a, b, c] = l.slice(-3);
      const angle = Math.abs((((Math.atan2(a.p[1] - b.p[1], a.p[0] - b.p[0]) - Math.atan2(c.p[1] - b.p[1], c.p[0] - b.p[0])) * 180) / Math.PI + 540) % 360 - 180);
      words = `${words} · angle ${angle.toLocaleString('fr-FR', { maximumFractionDigits: 1 })}° · surface à plat ${flatArea(l).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} m²`;
    }
    gizmo?.extra({ path: [[...l, ...(l.length > 2 ? [l[0]] : [])].map((x) => [x.p, x.z])], dots: l.map((x) => [x.p, x.z]), tags });
    return words;
  }
  function measureMove(e: PointerEvent): void {
    const q = measurePoint(e);
    const words = measured.length ? readMeasure(q) : '';
    if (words) hooks.onMeasure(words.split(' (')[0].split(' · ')[0]);
    gizmo?.guide(q?.label ? { at: q.p } : undefined, q?.z ?? 0);
    // Beside the pointer the length alone: all of it is in the line of help, clear of what is measured.
    if (words) hooks.onHint(`Mesure : ${words}.${again()}`);
    gizmo?.say(words || q?.label ? { text: words.split(' (')[0].split(' · ')[0] || 'Départ', label: q?.label, copy: false } : null, e);
    gizmo?.draw();
  }
  function measureClick(e: PointerEvent): void {
    const q = measurePoint(e);
    if (!q) return hooks.onHint(h.ownOnly ? 'Ici, on ne mesure que vos volumes, la parcelle et les angles des bâtiments IGN : les conditions de Google interdisent de mesurer son image.' : 'Rien à mesurer ici.');
    const first = measured[0];
    if (measured.length > 2 && first && Math.hypot(q.p[0] - first.p[0], q.p[1] - first.p[1], q.z - first.z) < 0.01) { hooks.onHint(`Mesure : ${readMeasure(null)}.${again()}`); return; }
    measured = [...measured, { p: q.p, z: q.z }];
    const words = readMeasure(null);
    gizmo?.guide(undefined, 0);
    gizmo?.say(null);
    hooks.onHint(words ? `Mesure : ${words}.${again()}` : 'Point suivant…');
    hooks.onDrawing?.(measured.length);
    if (words) hooks.onMeasure(words.split(' (')[0].split(' · ')[0]);
  }
  const again = () => (usesFingers() ? '' : ' Échap : recommencer.');
  // --- planting --------------------------------------------------------------
  /** Free ground under the pointer; else why there is none. The ground is IGN's, in the realistic view too. */
  function soil(e: { clientX: number; clientY: number }): Pt | string {
    aim(e);
    const hit = ray.intersectObjects([...h.volumes(), ...h.context()], false)[0];
    // Of what surrounds the project, the ground alone casts no shadow.
    if (hit && (hit.object.userData.block !== undefined || hit.object.castShadow)) return 'On plante au sol, pas sur un bâtiment.';
    if (hit) return [hit.point.x, -hit.point.z];
    let p: Pt = [0, 0];
    for (let i = 0, z = 0; i < 5; i++) {
      const q = onPlane(z);
      if (!q || q.distanceTo(ray.ray.origin) > 900) return 'Pas de sol ici.';
      p = [q.x, -q.z];
      z = planter.level(p);
    }
    return p;
  }
  /** The planted tree under the pointer: near its trunk, or on its crown, unless a building stands before it. */
  function plantNear(e: PointerEvent): { id: number; at: Pt } | null {
    if (!h.screen) return null;
    aim(e);
    const eye = ray.ray.origin.clone();
    const wall = ray.intersectObjects([...h.volumes(), ...h.context().filter((o) => o.castShadow)], false)[0]?.distance ?? Infinity;
    let best: { id: number; at: Pt } | null = null;
    let d = isTouch(e) ? 22 : 10;
    for (const t of planter.trees()) {
      const z = planter.level(t.at);
      const r = t.crown?.radius ?? 0;
      const mid = new THREE.Vector3(t.at[0], h.base() + z + t.height * 0.64, -t.at[1]);
      const [foot, heart] = [h.screen(t.at, z), h.screen(t.at, z + t.height * 0.64)];
      if (!foot || !heart || mid.distanceTo(eye) - r > wall) continue;
      const k = Math.min(offLine([e.clientX, e.clientY], foot, heart), Math.max(0, Math.hypot(heart[0] - e.clientX, heart[1] - e.clientY) - (0.7 * r) / h.pixelSize(mid)));
      if (k < d) [best, d] = [{ id: t.planted!.id, at: t.at }, k];
    }
    return best;
  }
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

  function unmeasure(): void { measured = []; gizmo?.extra(null); gizmo?.guide(undefined, 0); gizmo?.say(null); }

  // --- push/pull and move ----------------------------------------------------
  function pickOf(hit: Hit): Pick {
    return typeof hit.face === 'string' ? { block: hit.block.id } : { block: hit.block.id, ...hit.face, ...(floorOnly ? { level: hit.level } : {}) };
  }

  /** Holds a face, or the volume with the « Déplacer » tool. The same operations as the gizmo's handles. */
  function grab(hit: Hit, finger: boolean): boolean {
    const id = hit.block.id;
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
        guideZ = hit.point.y - h.base();
        const value: Value = { v: raw[0], w: raw[1] ?? 0 };
        const tol = (gizmo && !gizmo.catching()) || e.ctrlKey ? null : (finger ? 16 : 9) * h.pixelSize(hit.point);
        gestures.to(value, tol, kind === 'free' && (gizmo?.copying() ?? false) !== e.altKey);
      };
      return true;
    };
    if (tool === 'move') {
      const z = hit.point.y - h.base();
      const u = gizmo?.axisOf(hit.block.outline) ?? longestDir(hit.block.outline);
      return start('free', picked(idsOf(mine)), u, () => {
        const q = onPlane(z);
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
  const offLine = (p: Pt, a: Pt, b: Pt) => {
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(a[0] + t * dx - p[0], a[1] + t * dy - p[1]);
  };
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
    if (tool === 'measure') { if (!e.buttons) measureMove(e); return; }
    if (tool === 'plant') return;
    at = e;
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
    if (tool === 'measure') return measureClick(e);
    if (tool === 'plant') {
      if (tree) return hooks.onHint(planter.words());
      const at = soil(e);
      return hooks.onHint(typeof at === 'string' ? at : planter.plant(at) ?? `Planté : ${planter.words()}`);
    }
    if (!p) {
      if (!many) model.select(null); // a click beside the building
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
    if (tool === 'measure') { gizmo?.guide(undefined, 0); gizmo?.say(null); if (measured.length) readMeasure(null); }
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
    hooks.onHint(on ? 'Un doigt tourne la vue, deux la déplacent. Touchez « Tourner la vue » pour reprendre l’outil.' : drawing?.pts.length || measured.length ? 'On reprend où l’on en était.' : idleHint());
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
    drawing = null;
    drawRefs = caught = null;
    unmeasure();
    if (many && t !== 'push' && t !== 'move') { many = false; hooks.onMany?.(false); }
    hooks.onDrawing?.(0);
    clearMarks();
    canvas.style.cursor = (isDrawTool() || tool === 'measure' || tool === 'plant') && !aiming() ? 'crosshair' : '';
    h.drawButtons(isDrawTool() && !aiming());
    hooks.onTool(t);
    hooks.onHint(aiming() ? REST_HINT[(['compare', 'point', 'crop'] as const).find((w) => waits.has(w))!] : idleHint());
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
    /** The keyboard is for this view. */
    focused: () => { const a = document.activeElement; return !!a && (a === canvas || !!h.over?.contains(a)); },
    /** Escape: first the drawing in progress, then back to push/pull. */
    cancel() {
      if (gestures.live()) { gizmo ? gizmo.cancel() : gestures.drop(); drag = null; return; }
      if (measured.length) { unmeasure(); hooks.onDrawing?.(0); hooks.onMeasure(''); hooks.onHint(idleHint()); return; }
      if (tool === 'plant' && planter.picked !== null) return planter.pick(null);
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
      if (tool === 'plant') return 'Tapez la hauteur et la couronne de l’arbre dans leurs cases.';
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
      gestures.dispose();
      gizmo?.dispose();
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.style.cursor = '';
      clearMarks();
    },
  };
}
