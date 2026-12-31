/**
 * « Forme »: vertices, edges and faces of one volume, as in Blender. Steps 1 to 5 of design/shape-editing-plan.md: a trial.
 * Each change is a step of the project (shaped.ts): undone, saved and put in the variants like any other.
 */

import * as THREE from 'three';
import { createPress, isTouch, slop, tableScreen, usesFingers } from '../../ui/touch';
import { bare, byId, carriedBy, type Block } from '../blocks';
import { floorArea, lowestOf, pieceOf, roofLevel, roomAbove, shapeOf, simple, standsOn, storeysIn, withShape } from '../shaped';
import type { Pt } from '../frame';
import type { Model } from '../model';
import { readNumber } from '../numbers';
import { catchAxis, catchPlane, refsOf, type Refs } from '../refs';
import type { Stage3D } from '../scene3d';
import type { Neighbour } from '../site3d';
import { longestDir } from '../snap';
import { toView } from './mesh';
import { change, cross, cutLines, dot as times, edgeKey, edgesOf, endsOf, len, loopCut, loopOf, middle, normalOf, planeLines, sameHeight, scaler, seenEdges, sub, tidy, triangles, turnFold, turner, volumeOf, wrong, type P3, type Solid } from './solid';
import { connect, dissolveEdges, dissolveFaces, dissolveVertices, extrude, hold, inset, merge, pointOn, type Built } from './build';
import { ACROSS, bevels, bisect, faceOf, knife, onBorder, rails, separate, slide, type Rail } from './refine';
import { formOf } from './start';

export type Kind = 'vertex' | 'edge' | 'face';
export type Axis = 'x' | 'y' | 'z';
/** What the hand does with what is picked. */
export type Op = 'move' | 'turn' | 'scale' | Tool;
/** One arrow, one distance. */
type Tool = 'extrude' | 'inset' | 'bevel' | 'slide';
const isTool = (o: Op): o is Tool => o === 'extrude' || o === 'inset' || o === 'bevel' || o === 'slide';
/** What cuts: around an edge, by a plane, or along a line drawn by hand. */
export type Cutter = 'loop' | 'plane' | 'knife';
/** What was done last, to be done again with another value. */
interface Last {
  ask: string; unit: string; value: number; make(v: number, cuts?: number): Built | string;
  /** Of a bevel: into how many flat strips. */
  cuts?: number;
  /** Where the value is counted from, when it is along an edge. */
  zero?: P3;
  /** What it left picked. */
  on: string;
  what: Op | null; from: Solid; picked: string[]; project: unknown;
}
type Redo = Pick<Last, 'ask' | 'unit' | 'value' | 'make' | 'zero' | 'cuts'>;
/** `null`: anywhere on the level; for a scale, every way at once. */
type Way = Axis | null;

/** What the mode needs of a 3D view: the workshop's, or Google's (realistic/form-stage.ts). */
export type FormStage = Pick<Stage3D, 'host' | 'canvas' | 'camera' | 'datum' | 'onDraw'> & { orbit: { enabled: boolean } };

export interface FormHost {
  stage: FormStage;
  model: Model;
  parcel: Pt[];
  land?: Pt[][];
  neighbours(): Neighbour[];
  /** Shows this shape in place of the volume; null: the volumes as they are. */
  show(shape: { id: number; solid: Solid } | null): void;
  /** What can stand before the shape: ground, neighbours, other volumes. */
  before(): THREE.Object3D[];
  /** The drawing tools rest. */
  rest(on: boolean): void;
  say(text: string, bad?: boolean): void;
  /** Something the buttons show has changed. */
  changed(): void;
  /** Why the mode cannot open now. */
  off?(): string | null;
  /** « ? »: the list of the keys. */
  keys?(): void;
}

interface Gesture {
  op: Op;
  /** The shape when it began. */
  from: Solid;
  verts: number[];
  centre: P3;
  way: Way;
  /** Along the building, or along the compass once the same key is pressed again. */
  compass: boolean;
  typed: string;
  /** Where the pointer was: page. */
  at: [number, number];
  /** Of the handle, or of the key: a click then ends it. */
  handle: boolean;
  touch: boolean;
  refs: Refs;
  heights: { z: number; label: string }[];
  /** Where a corner goes; null: nowhere yet. */
  to: ((p: P3) => P3) | null;
  /** Metres, degrees, or how many times as large. */
  by: number;
  /** Where the hand was on the ring, and how far it has gone round (degrees). */
  last: number | null;
  turned: number;
  /** The ring is seen as a line. */
  edge: boolean;
  /** Length of a handle when it began (m). */
  arm: number;
  /** Of a tool with one arrow: where it is held, which way it goes, what it gives now. */
  hold: { at: P3; way: P3 } | null;
  /** Of « Glisser »: every way it can go, and the one it goes now. */
  rails: Rail[];
  rail: number;
  /** Its way was chosen by key: the hand no longer changes it. */
  pinned?: boolean;
  keys: string[];
  made: Built | null;
  label: string;
  bad: string | null;
}

const COLOUR: Record<Axis, string> = { x: '#c0392b', y: '#2e7d4f', z: '#2459a8' };
const PICKED = '#e0a100';
const INK = '#1c1b16';
/** Length of a handle on the screen (px). */
const ARM = 74;
const m2 = (v: number) => v.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const deg = (v: number) => `${v < 0 ? '−' : '+'}${Math.abs(v).toLocaleString('fr-FR', { maximumFractionDigits: 1 })}°`;
const signed = (v: number) => `${v < 0 ? '−' : '+'}${m2(Math.abs(v))}`;
const HELP: Record<Op, [string, string, string]> = {
  move: ['Déplacer à plat', 'Déplacer le long de cet axe', 'Monter ou descendre'],
  turn: ['', 'Pencher autour de cet axe', 'Tourner à plat'],
  scale: ['Agrandir ou réduire', 'Étirer le long de cet axe', 'Étirer en hauteur'],
  extrude: ['Pousser ou tirer la face', '', ''],
  inset: ['Décaler vers l’intérieur', '', ''],
  bevel: ['Largeur du chanfrein', '', ''],
  slide: ['Glisser le long des arêtes voisines', '', ''],
};
const DOING: Record<Op, string> = { move: 'Déplacer', turn: 'Tourner', scale: 'Échelle', extrude: 'Extruder', inset: 'Décaler dans la face', bevel: 'Chanfrein', slide: 'Glisser' };
const DONE: Record<Op, string> = { move: 'Déplacé', turn: 'Tourné', scale: 'Taille changée', extrude: 'Extrudé', inset: 'Décalé', bevel: 'Chanfreiné', slide: 'Glissé' };
const UNIT: Record<Op, string> = { move: 'm', turn: '°', scale: '×', extrude: 'm', inset: 'm', bevel: 'm', slide: 'm' };
const GRIP: Record<Op, string> = { move: 'une flèche', turn: 'un anneau', scale: 'un carré', extrude: 'la flèche', inset: 'la flèche', bevel: 'la flèche', slide: 'la flèche' };
const NAMES: Record<Kind, [string, string]> = { vertex: ['sommet', 'sommets'], edge: ['arête', 'arêtes'], face: ['face', 'faces'] };
const esc = (s: string) => s.replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`);

export type FormSession = ReturnType<typeof createForm>;

export function createForm(h: FormHost) {
  const { stage, model } = h;
  const { canvas, camera, orbit } = stage;
  /** What was picked in each state of the volume, for « Annuler ». */
  const chosen = new WeakMap<Block, { kind: Kind; picked: string[] }>();
  let block: Block | null = null;
  /** A volume on a lower platform starts under ±0,00. */
  /** As low as the ground, or as it already goes: a platform that follows the slope may have taken it lower. */
  const low = () => (block ? Math.min(0, lowestOf(block)) : 0);
  let solid: Solid | null = null; // as drawn: the gesture's while one runs
  let kind: Kind = 'edge';
  let op: Op = 'move';
  let picked = new Set<string>();
  let over: string | null = null;
  let many = false;
  let through = false;
  let boxing = false;
  let box: { id: number; a: [number, number]; b: [number, number] } | null = null;
  let cutting: Cutter | null = null;
  /** Where the plane would cut: across the building, along it, or level. */
  let across: Axis = 'x';
  let slice: { k: number; low: number; at: P3; label: string; lines: [P3, P3][] } | null = null;
  /** The line of the knife so far, and where the next point would go. */
  let line0: P3[] = [];
  let tipAt: { p: P3; label: string; close: boolean; bad: string | null } | null = null;
  /** Strips of a bevel. */
  let cuts = 1;
  let rail = 0;
  let cut: { key: string; t: number; label: string; lines: [P3, P3][] } | null = null;
  let g: Gesture | null = null;
  let last: Last | null = null;
  /** A tool was refused by its key: the X, Y or Z typed for it is not « Supprimer ». Until when. */
  let deaf = 0;
  /** A volume that stood on this one no longer does. */
  let left = false;
  /** At arm's length, on the table for two: larger still. */
  const large = () => tableScreen() || document.documentElement.hasAttribute('data-table');
  /** How much longer the handles are than for a mouse. */
  const size = () => (large() ? 1.7 : usesFingers() ? 1.35 : 1);
  const back = () => `${usesFingers() ? '« Annuler » pour revenir.' : 'Ctrl+Z pour annuler.'}${left ? ' Le volume posé dessus ne touche plus le toit : déplacez-le.' : ''}`;
  /** Several things lie under the last tap: « Suivant » goes from one to the next. */
  let pile: { list: string[]; i: number } | null = null;
  let pointer: [number, number] | null = null;

  // --- what is drawn over the view ------------------------------------------
  const root = document.createElement('div');
  root.className = 'gz fm';
  root.hidden = true;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('class', 'gz-lines');
  svg.setAttribute('aria-hidden', 'true');
  const tip = document.createElement('div');
  tip.className = 'gz-tip fm-tip';
  tip.hidden = true;
  const next = document.createElement('button');
  next.type = 'button';
  next.className = 'btn fm-next';
  next.hidden = true;
  next.onclick = () => {
    if (!pile) return;
    picked.delete(pile.list[pile.i]);
    pile.i = (pile.i + 1) % pile.list.length;
    picked.add(pile.list[pile.i]);
    refresh();
  };
  /** Where the head of each handle is drawn now. */
  const heads = new Map<Axis | 'free', [number, number]>();
  /** Where on its ring each head sits (degrees from the point nearest to the eye). */
  const onRing = new Map<Axis, number>();
  /** The element that has the pointer: hidden, it would lose it. */
  let holding: HTMLElement | null = null;
  /** The finger or button that pulls a handle. Another person's, on the same handle or the next, changes nothing. */
  let grip: number | null = null;
  const handles = (['free', 'x', 'y', 'z'] as const).map((id) => {
    const el = document.createElement('div');
    el.className = 'gz-h fm-h';
    let pulled = false;
    el.addEventListener('pointerdown', (e) => {
      if (e.button || g) return;
      pulled = false;
      pointer = [e.clientX, e.clientY];
      e.preventDefault();
      e.stopPropagation();
      // Two handles may overlap: the one whose head is nearest, not the one that lies on top.
      const [x, y] = local(e.clientX, e.clientY);
      const [want] = [...heads].sort((a, b) => Math.hypot(a[1][0] - x, a[1][1] - y) - Math.hypot(b[1][0] - x, b[1][1] - y))[0] ?? [id];
      holding = el;
      if (!start(want === 'free' ? null : want, [e.clientX, e.clientY], true, isTouch(e))) return;
      grip = e.pointerId;
      el.setPointerCapture(e.pointerId);
      orbit.enabled = false;
    });
    el.addEventListener('pointermove', (e) => {
      if (g?.handle && e.pointerId !== grip) return;
      pointer = [e.clientX, e.clientY];
      if (!g?.handle || !el.hasPointerCapture(e.pointerId)) return;
      if (e.buttons & 2) return giveUp();
      pulled ||= Math.hypot(e.clientX - g.at[0], e.clientY - g.at[1]) >= slop(e);
      if (pulled) follow(e);
    });
    el.addEventListener('pointerup', (e) => {
      if (g?.handle && e.pointerId !== grip) return;
      pointer = [e.clientX, e.clientY];
      if (!g?.handle) return;
      if (pulled) finish();
      // A click, not a pull: it was meant for what lies under the handle.
      else { giveUp(); click(e); }
      pulled = false;
    });
    el.addEventListener('pointercancel', (e) => { if (g?.handle && e.pointerId === grip) giveUp(); });
    return { id, el };
  });
  root.append(svg, ...handles.map((x) => x.el), tip, next);
  stage.host.append(root);
  // Over a handle the wheel still zooms, and the browser's own menu stays shut.
  root.addEventListener('wheel', (e) => { e.preventDefault(); canvas.dispatchEvent(new WheelEvent('wheel', e)); }, { passive: false });
  root.addEventListener('contextmenu', (e) => e.preventDefault());

  // --- from the page to the shape and back ------------------------------------
  const base = () => model.project.baseZ - stage.datum();
  const world = (p: P3) => new THREE.Vector3(...toView(p, base()));
  function screen(p: P3): [number, number] | null {
    const v = world(p).project(camera);
    return v.z > 1 ? null : [((v.x + 1) / 2) * canvas.clientWidth, ((1 - v.y) / 2) * canvas.clientHeight];
  }
  const local = (x: number, y: number): [number, number] => { const b = canvas.getBoundingClientRect(); return [x - b.left, y - b.top]; };
  const ray = new THREE.Raycaster();
  function aim([x, y]: [number, number]): THREE.Ray {
    const [a, b] = local(x, y);
    ray.setFromCamera(new THREE.Vector2((a / canvas.clientWidth) * 2 - 1, 1 - (b / canvas.clientHeight) * 2), camera);
    return ray.ray;
  }
  const pixel = (p: P3) => (2 * camera.position.distanceTo(world(p)) * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, canvas.clientHeight);

  let shell: { of: Solid; y: number; tri: { face: number; p: [THREE.Vector3, THREE.Vector3, THREE.Vector3] }[] } | null = null;
  function skin() {
    if (shell?.of !== solid || shell!.y !== base()) {
      shell = { of: solid!, y: base(), tri: solid!.f.flatMap((f, face) => triangles(solid!.v, f).map((t) => ({ face, p: t.map((i) => world(solid!.v[i])) as [THREE.Vector3, THREE.Vector3, THREE.Vector3] }))) };
    }
    return shell!.tri;
  }
  const hit = new THREE.Vector3();
  /** Faces crossed by a ray, nearest first. */
  function crossed(r: THREE.Ray, back: boolean): { face: number; far: number }[] {
    const out = new Map<number, number>();
    for (const { face, p } of skin()) {
      if (!r.intersectTriangle(...p, !back, hit)) continue;
      const far = hit.distanceTo(r.origin);
      if (far < (out.get(face) ?? Infinity)) out.set(face, far);
    }
    return [...out].map(([face, far]) => ({ face, far })).sort((a, b) => a.far - b.far);
  }
  /** Nothing of the shape itself stands before this point. */
  function seen(p: P3): boolean {
    const to = world(p);
    const far = to.distanceTo(camera.position);
    const r = new THREE.Ray(camera.position.clone(), to.clone().sub(camera.position).normalize());
    return !skin().some(({ p: t }) => r.intersectTriangle(...t, false, hit) && hit.distanceTo(r.origin) < far - Math.max(0.03, far * 1e-3));
  }
  /** A neighbour, the ground or another volume stands before this point. */
  function behind(p: P3): boolean {
    const to = world(p);
    ray.set(camera.position, to.clone().sub(camera.position).normalize());
    ray.far = to.distanceTo(camera.position) - 0.5;
    const yes = ray.far > 0 && ray.intersectObjects(h.before(), false).length > 0;
    ray.far = Infinity;
    return yes;
  }
  /** The dots hidden by what stands around, looked at once the view rests: a town is long to go through. */
  let around: { key: string; off: Set<number> } = { key: '', off: new Set() };
  let looking = 0;
  function lookAround(): void {
    const key = `${camera.matrixWorld.elements.map((x) => x.toFixed(3)).join()} ${solid!.v.length}`;
    if (kind !== 'vertex' || through || g || key === around.key) return;
    clearTimeout(looking);
    looking = window.setTimeout(() => {
      if (!solid) return;
      around = { key, off: new Set(solid.v.flatMap((p, i) => (behind(p) ? [i] : []))) };
      paint();
    }, 120);
  }
  const v = (k: string | number) => solid!.v[Number(k)];
  const ends = (key: string) => endsOf(key).map(v) as [P3, P3];
  /** The part of a segment that is before the eye: `t0` and `t1` say where it begins and ends. Zoomed in, one end is often behind. */
  function ahead(a: P3, b: P3): { p: [number, number]; q: [number, number]; t0: number; t1: number } | null {
    const [da, db] = [depth(a), depth(b)];
    const near = camera.near * 1.01;
    if (da < near && db < near) return null;
    const at = (near - da) / (db - da || 1);
    const [t0, t1] = [da < near ? at : 0, db < near ? at : 1];
    const [p, q] = [screen(between([a, b], t0)), screen(between([a, b], t1))];
    return p && q ? { p, q, t0, t1 } : null;
  }
  const eye = new THREE.Vector3();
  const depth = (p: P3) => world(p).sub(camera.position).dot(camera.getWorldDirection(eye));
  const between = ([a, b]: [P3, P3], t: number): P3 => [a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1]), a[2] + t * (b[2] - a[2])];
  /** Where along an edge the pointer is nearest, on the screen: distance (px) and place (0 to 1). */
  function offEdge(key: string, [x, y]: [number, number]): { d: number; t: number } | null {
    const [a, b] = ends(key);
    const s0 = ahead(a, b);
    if (!s0) return null;
    const { p, q, t0, t1 } = s0;
    const [dx, dy] = [q[0] - p[0], q[1] - p[1]];
    const s = Math.min(1, Math.max(0, ((x - p[0]) * dx + (y - p[1]) * dy) / (dx * dx + dy * dy || 1)));
    // The middle of the screen's line is not the middle of the edge: perspective.
    const [wa, wb] = [depth(between([a, b], t0)), depth(between([a, b], t1))];
    return { d: Math.hypot(p[0] + s * dx - x, p[1] + s * dy - y), t: t0 + ((t1 - t0) * (s * wa)) / (s * wa + (1 - s) * wb) };
  }

  /** What a click here would take, best first. */
  function under(at: [number, number], touch: boolean, want: Kind = kind, reach = large() ? 28 : touch ? 22 : 14): string[] {
    const here = local(...at);
    const r = aim(at);
    // Another building or the ground before the shape: it hides what is behind.
    const wall = through ? Infinity : ray.intersectObjects(h.before(), false)[0]?.distance ?? Infinity;
    const open = (p: P3) => through || (world(p).distanceTo(camera.position) < wall + 0.5 && seen(p));
    if (want === 'face') return crossed(r, through).filter((f) => f.far < wall).slice(0, through ? 6 : 1).map((f) => String(f.face));
    if (want === 'vertex') {
      const used = new Set(seenEdges(solid!).flatMap(endsOf));
      return [...used].flatMap((i) => { const p = screen(v(i)); const d = p ? Math.hypot(p[0] - here[0], p[1] - here[1]) : Infinity; return d < reach ? [{ i, d }] : []; })
        .sort((a, b) => a.d - b.d).filter(({ i }) => open(v(i))).map(({ i }) => String(i));
    }
    return seenEdges(solid!).flatMap((key) => { const o = offEdge(key, here); return o && o.d < reach ? [{ key, ...o }] : []; })
      .sort((a, b) => a.d - b.d).filter(({ key, t }) => open(between(ends(key), t))).map(({ key }) => key);
  }

  // --- the selection ----------------------------------------------------------
  const vertsOf = (k: Kind, keys: Iterable<string>): number[] =>
    [...new Set([...keys].flatMap((x) => (k === 'vertex' ? [Number(x)] : k === 'edge' ? endsOf(x) : solid!.f[Number(x)]?.flat() ?? [])))];
  const verts = () => vertsOf(kind, picked);
  function setKind(k: Kind): void {
    if (!solid || g || k === kind) return;
    const on = new Set(verts());
    // Downwards everything is kept; upwards only what is complete.
    picked = new Set(k === 'vertex' ? [...on].map(String)
      : k === 'edge' ? (kind === 'face' ? [...picked].flatMap((f) => solid!.f[Number(f)].flatMap((r) => r.map((a, i) => edgeKey(a, r[(i + 1) % r.length])))) : seenEdges(solid).filter((e) => endsOf(e).every((i) => on.has(i))))
        : solid.f.flatMap((f, i) => (f.flat().every((x) => on.has(x)) ? [String(i)] : [])));
    if (k === 'edge') { const known = new Set(seenEdges(solid)); picked = new Set([...picked].filter((e) => known.has(e))); }
    kind = k;
    fit();
    over = null;
    pile = null;
    setCutting(null);
    h.say(idle());
    refresh();
  }
  /** A tool that has nothing to do with what is picked now gives its place to the arrows. */
  const fit = () => { if (isTool(op) && !{ extrude: ['face'], inset: ['face'], bevel: ['edge'], slide: ['vertex', 'edge'] }[op].includes(kind)) op = 'move'; };
  const all = (): string[] => (kind === 'vertex' ? [...new Set(seenEdges(solid!).flatMap(endsOf))].map(String) : kind === 'edge' ? seenEdges(solid!) : solid!.f.map((_, i) => String(i)));
  function pick(keys: string[], add: boolean): void {
    pile = null;
    if (!add) picked = new Set(keys);
    else for (const k of keys) if (picked.has(k)) picked.delete(k); else picked.add(k);
    h.say(idle());
    refresh();
  }
  const facts = (): string => {
    if (!solid) return '';
    if (!picked.size) return `Rien de choisi · ${seenEdges(solid).length} arêtes, ${solid.f.length} faces`;
    const count = `${picked.size} ${NAMES[kind][picked.size > 1 ? 1 : 0]}`;
    const zs = verts().map((i) => solid!.v[i][2]);
    const [lo, hi] = [Math.min(...zs), Math.max(...zs)];
    const high = hi - lo < 0.005 ? `à ${m2(lo)} m` : `de ${m2(lo)} à ${m2(hi)} m`;
    const long = kind === 'edge' ? ` · ${m2([...picked].reduce((s, k) => s + len(sub(...ends(k))), 0))} m` : '';
    return `${count}${long} · ${high}`;
  };

  // --- in and out ---------------------------------------------------------------
  function why(): string | null {
    const s = model.selected;
    if (model.busy()) return 'Un volume est tenu.';
    const b = s && byId(model.project.blocks, s.block);
    if (!b) return 'Choisissez d’abord un volume.';
    return h.off?.() ?? null;
  }
  function enter(): boolean {
    if (block) return true;
    const no = why();
    if (no) { h.say(no, true); return false; }
    const asked = byId(model.project.blocks, model.selected!.block)!;
    const s = formOf(asked);
    if (!s) { h.say('Le faîtage passe trop près d’un angle : changez un peu le toit, ou retirez-le d’abord.', true); return false; }
    // Each change would be refused for what is wrong already: better said now.
    const bad = wrong(s, Math.min(0, lowestOf(asked)));
    if (bad) { h.say(asked.roof ? 'Avec son toit en pente, ce volume se touche quelque part : retirez d’abord le toit, ou changez sa pente.' : asked.shape ? 'Cette forme se croise ou se touche quelque part : annulez, ou choisissez « Revenir au volume simple ».' : 'Ce contour se touche lui-même quelque part, par exemple une cour contre la façade : écartez-les d’abord.', true); return false; }
    block = asked;
    model.select({ block: block.id });
    solid = s;
    op = 'move';
    picked.clear();
    root.hidden = false;
    h.rest(true);
    canvas.focus({ preventScroll: true });
    draw3d();
    h.say(usesFingers() ? 'Touchez une arête, puis tirez une flèche. Un doigt tourne la vue.' : 'Cliquez une arête, puis tirez une flèche ou tapez G. Échap : revenir aux volumes.');
    refresh();
    return true;
  }
  function leave(text?: string): void {
    if (!block) return;
    if (g) giveUp();
    block = solid = cut = pile = cutting = null;
    boxing = false;
    clearCut();
    box = null;
    over = null;
    picked.clear();
    orbit.enabled = true;
    canvas.style.cursor = '';
    root.hidden = true;
    h.show(null);
    h.rest(false);
    h.say(text ?? 'Retour aux volumes.');
    h.changed();
  }
  const unsub = model.subscribe(() => {
    if (!block) return h.changed();
    const now = byId(model.project.blocks, block.id);
    if (!now || !formOf(now)) leave('Le volume a changé : la forme est fermée.');
    else if (now !== block) take(now);
    else if (model.selected?.block !== block.id) leave();
  });

  // --- acting -------------------------------------------------------------------
  const draw3d = () => h.show({ id: block!.id, solid: solid! });
  /** What the next state of the volume will have picked. */
  let coming: { kind: Kind; picked: string[] } | null = null;
  /** The volume as it is now: after a change made here, « Annuler », or anyone else's. */
  function take(now: Block): void {
    // Moved while the hand held a corner: the hand let go.
    g = null;
    orbit.enabled = !boxing;
    block = now;
    solid = formOf(now)!;
    pile = null;
    clearCut();
    over = null;
    const was = coming ?? chosen.get(now);
    if (was) { kind = was.kind; picked = new Set(was.picked); fit(); }
    const known = new Set(all());
    picked = new Set([...picked].filter((k) => known.has(k)));
    draw3d();
    refresh();
  }
  /** Judged as it will be written, rounded. */
  const unfit = (now: Solid): string | null => wrong(shapeOf(withShape(bare(block!), tidy(now).solid))!, low());
  /** One step of the project: kept, saved and undone like any other. Says why when it is refused. */
  function keep(raw: Solid, k = kind, keys = [...picked], did: Pick<Last, 'what' | 'from' | 'picked'> = { what: null, from: solid!, picked: [] }, by = 0): string | null {
    // A level roof brings its storeys with it, and the volumes that stand on it.
    const pulled = did.what === 'extrude' ? keys.flatMap((x) => roofLevel(raw, Number(x)) ?? []) : [];
    const pairs = did.what === 'extrude' ? did.picked.map((x, i) => [Number(x), Number(keys[i])]) : did.what && (did.what === 'slide' || !isTool(did.what)) ? did.from.f.map((_, i) => [i, i]) : [];
    const others = model.project.blocks.filter((o) => o.id !== block!.id && !o.ground && standsOn(did.from, o));
    const up = new Map<number, number>();
    for (const [a, b] of pairs) {
      const [z0, z1] = [roofLevel(did.from, a), roofLevel(raw, b)];
      if (z0 !== null && z1 !== null && Math.abs(z1 - z0) > 1e-4) for (const o of others) if (!up.has(o.id) && standsOn(did.from, o, [a])) for (const i of [o.id, ...carriedBy(model.project.blocks, o.id)]) up.set(i, z1 - z0);
    }
    const lifted = (o: Block): Block => (up.has(o.id) ? { ...o, from: Math.round((o.from + up.get(o.id)!) * 1000) / 1000 } : o);
    // Its corners and faces are numbered anew: what is picked follows them. A sloped roof is now part of the shape.
    const { solid: now, face } = tidy(raw);
    const next = withShape({ ...bare(block!), levels: storeysIn(block!, now, pulled.length ? by > 0 ? { upTo: Math.max(...pulled) } : { lowered: true } : {}) }, now);
    const at = new Map([...new Set(now.f.flat(2))].sort((a, b) => a - b).map((i, n) => [i, n]));
    const as = (x: string) => (k === 'face' ? String(face(Number(x))) : k === 'vertex' ? String(at.get(Number(x))) : edgeKey(...endsOf(x).map((i) => at.get(i)!) as [number, number]));
    chosen.set(block!, { kind, picked: [...picked] });
    coming = { kind: k, picked: keys.map(as) };
    chosen.set(next, coming);
    left = others.some((o) => !standsOn(now, lifted(o)));
    const ok = model.edit({ blocks: model.project.blocks.map((b) => (b.id === next.id ? next : lifted(b))) });
    coming = null;
    if (ok) return null;
    solid = formOf(block!)!;
    draw3d();
    refresh();
    return model.why();
  }
  /** Back to the stacked floors, as one step. */
  function plain(): void {
    if (!block?.shape || g) return;
    const id = block.id;
    picked.clear();
    if (model.edit({ blocks: model.project.blocks.map((b) => (b.id === id ? simple(b) : b)) })) h.say(`Volume simple. ${usesFingers() ? '« Annuler » pour retrouver la forme.' : 'Ctrl+Z pour retrouver la forme.'}`);
    else h.say(model.why(), true);
  }
  function step(back: boolean): void {
    if (!block) return;
    if (g) return giveUp();
    if (!(back ? model.undo() : model.redo())) h.say(back ? 'Rien à annuler.' : 'Rien à rétablir.');
    else if (block) h.say(back ? 'Annulé.' : 'Rétabli.');
  }

  function axis(way: Axis, compass: boolean): P3 {
    if (way === 'z') return [0, 0, 1];
    const [x, y] = compass ? [1, 0] : longestDir(block!.outline);
    return way === 'x' ? [x, y, 0] : [-y, x, 0];
  }
  function start(way: Way, at: [number, number], handle: boolean, touch: boolean, what = op): boolean {
    if (!picked.size) { h.say(`Choisissez d’abord ${kind === 'vertex' ? 'un sommet' : kind === 'edge' ? 'une arête' : 'une face'}.`, true); return false; }
    const on = verts();
    const no = needs(what);
    if (no) { h.say(no, true); return false; }
    setCutting(null);
    pile = null;
    over = null;
    op = what;
    const refs = refsOf({ parcel: h.parcel, land: h.land, blocks: model.project.blocks, without: new Set([block!.id]), neighbours: h.neighbours(), baseZ: model.project.baseZ });
    const moving = new Set(on);
    const heights = refs.heights.map((x) => ({ z: x.z, label: x.label }));
    solid!.v.forEach((p, i) => {
      if (moving.has(i)) return;
      refs.points.push({ p: [p[0], p[1]], label: 'un sommet de la forme', far: true });
      heights.push({ z: p[2], label: 'même hauteur' });
    });
    const centre = middle(on.map((i) => solid!.v[i]));
    g = { op, from: solid!, verts: on, centre, way: way ?? (op === 'turn' ? 'z' : null), compass: false, typed: '', at, handle, touch, refs, heights, to: null, by: op === 'scale' ? 1 : 0, hold: isTool(op) ? held(op) : null, rails: op === 'slide' ? ways() : [], rail, keys: [...picked], made: null, last: null, turned: 0, edge: false, arm: arm(centre), label: '', bad: null };
    g.edge = edgeOn();
    g.last = round(at);
    // The keys go to the gesture, not to a field that had the cursor.
    if (handle) canvas.focus({ preventScroll: true });
    if (!handle) h.say(isTool(op) ? `Bougez, ou tapez une distance${{ extrude: ' (− pour creuser)', inset: '', bevel: '. ↑ ↓ : nombre de facettes', slide: ' (− change de sens)' }[op]}. Clic ou Entrée : valider. Échap : annuler.` : op === 'turn' ? 'X, Y ou Z : autour de quel axe. Tapez des degrés. Clic ou Entrée : valider. Échap : annuler.'
      : op === 'scale' ? 'X, Y ou Z : un seul sens. Tapez un nombre : 2 double, 0,5 réduit de moitié. Clic ou Entrée : valider.'
        : 'X, Y ou Z : un seul axe. Tapez une valeur. Clic ou Entrée : valider. Échap : annuler.');
    refresh();
    return true;
  }
  /** Distance along a line of the point nearest to the pointer. */
  function along(at: [number, number], o: THREE.Vector3, u: THREE.Vector3): number | null {
    const r = aim(at);
    const w = o.clone().sub(r.origin);
    const b = u.dot(r.direction);
    const den = 1 - b * b;
    return den < 0.01 ? null : (b * r.direction.dot(w) - u.dot(w)) / den;
  }
  function onLevel(at: [number, number], z: number): Pt | null {
    const q = aim(at).intersectPlane(new THREE.Plane(new THREE.Vector3(0, 1, 0), -(base() + z)), new THREE.Vector3());
    return q && q.distanceTo(camera.position) < 900 ? [q.x, -q.z] : null;
  }
  const arm = (c: P3) => ARM * size() * pixel(c);
  const add = (a: P3, b: P3, k = 1): P3 => [a[0] + k * b[0], a[1] + k * b[1], a[2] + k * b[2]];
  const place = (p: THREE.Vector3): P3 => [p.x, -p.z, p.y - base()];
  /** Two directions square to an axis: the first one towards the eye, then a quarter turn on. */
  function ring(c: P3, u: P3): [P3, P3] {
    const eyeAt = sub(place(camera.position), c);
    let e = add(eyeAt, u, -times(eyeAt, u));
    if (len(e) < 1e-3 * len(eyeAt)) e = cross(u, Math.abs(u[2]) > 0.9 ? [0, 1, 0] : [0, 0, 1]);
    e = e.map((x) => x / len(e)) as P3;
    return [e, cross(u, e)];
  }
  const ringPoint = (c: P3, [e, w]: [P3, P3], r: number, a: number): P3 => add(add(c, e, r * Math.cos((a * Math.PI) / 180)), w, r * Math.sin((a * Math.PI) / 180));
  function edgeOn(): boolean {
    if (g?.op !== 'turn' || !g.way) return false;
    const u = axis(g.way, g.compass);
    return Math.abs(world(g.centre).sub(camera.position).normalize().dot(new THREE.Vector3(u[0], u[2], -u[1]))) < 0.25;
  }
  /** Where the pointer is on the plane of the turn (degrees); null when it is over none of it, above the horizon. */
  function round(at: [number, number]): number | null {
    if (g?.op !== 'turn' || !g.way || g.edge) return null;
    const u = axis(g.way, g.compass);
    const r = aim(at);
    const w = new THREE.Vector3(u[0], u[2], -u[1]);
    const q = r.intersectPlane(new THREE.Plane().setFromNormalAndCoplanarPoint(w, world(g.centre)), new THREE.Vector3());
    if (!q) return null;
    const d = sub(place(q), g.centre);
    const [e, k] = ring(g.centre, u);
    return (Math.atan2(times(d, k), times(d, e)) * 180) / Math.PI;
  }
  const typedNow = () => (g?.typed ? readNumber(g.typed)?.v ?? null : null);
  function apply(to: Gesture['to'], by: number, label = ''): void {
    if (!g) return;
    g.to = to;
    g.by = by;
    g.label = label;
    solid = to ? change(g.from, g.verts, to) : g.from;
    // Said while the hand still holds it; every pair of triangles is looked at, so not on a very large shape.
    g.bad = to && skin().length < 260 ? wrong(solid, low()) : null;
    draw3d();
    refresh();
  }
  const step3 = (d: P3) => (len(d) ? (p: P3) => add(p, d) : null);
  function follow(e: { clientX: number; clientY: number; ctrlKey?: boolean; shiftKey?: boolean }): void {
    if (!g || typedNow() !== null) return;
    const now: [number, number] = [e.clientX, e.clientY];
    const c = g.centre;
    if (g.hold) return followTool(now, e.ctrlKey ? 0.001 : e.shiftKey ? 0.01 : 0.05, !e.ctrlKey && !e.shiftKey);
    if (g.op === 'turn') return followTurn(now, e.ctrlKey ? 0.1 : e.shiftKey ? 1 : 5);
    if (g.op === 'scale') return followScale(now, e.ctrlKey ? 0.001 : e.shiftKey ? 0.01 : 0.05);
    const tol = e.ctrlKey ? 0 : (g.touch ? 16 : 9) * pixel(c);
    const grain = e.shiftKey ? 0.01 : 0.05;
    const even = (x: number) => Math.round(x / grain) * grain;
    const corners = g.verts.map((i): Pt => [g!.from.v[i][0], g!.from.v[i][1]]);
    if (g.way === null) {
      const [a, b] = [onLevel(g.at, c[2]), onLevel(now, c[2])];
      if (!a || !b) return;
      const d: Pt = [b[0] - a[0], b[1] - a[1]];
      const got = tol ? catchPlane(corners, d, g.refs, tol) : null;
      const to: P3 = got ? [got.d[0], got.d[1], 0] : [even(d[0]), even(d[1]), 0];
      return apply(step3(to), len(to), got?.label);
    }
    const u = axis(g.way, g.compass);
    const [o, w] = [world(c), new THREE.Vector3(u[0], u[2], -u[1])];
    const [a, b] = [along(g.at, o, w), along(now, o, w)];
    if (a === null || b === null) return;
    let d = even(b - a);
    let label = '';
    if (tol && g.way === 'z') {
      let best = tol;
      for (const z of new Set(g.verts.map((i) => g!.from.v[i][2]))) for (const x of g.heights) { const k = Math.abs(z + b - a - x.z); if (k < best) { best = k; d = x.z - z; label = x.label; } }
    } else if (tol) {
      const got = catchAxis(corners, [u[0], u[1]], b - a, g.refs, tol);
      if (got) { d = got.d; label = got.label; }
    }
    apply(step3([u[0] * d, u[1] * d, u[2] * d]), d, label);
  }
  function followTool(now: [number, number], grain: number, whole: boolean): void {
    if (!g?.hold) return;
    if (g.op === 'slide') toward(now);
    const { at, way: u } = g.hold;
    const w = new THREE.Vector3(u[0], u[2], -u[1]);
    // Seen end on, the arrow says nothing: up is further.
    const flat = Math.abs(world(at).sub(camera.position).normalize().dot(w)) > 0.97;
    const [a, b] = flat ? [0, (g.at[1] - now[1]) * pixel(at)] : [along(g.at, world(at), w), along(now, world(at), w)];
    if (a === null || b === null) return;
    const d = b - a;
    if (g.op === 'slide') return toolBy(Math.min(Math.round(d / grain) * grain, Math.floor(g.rails[g.rail].most * 100) / 100));
    // A level roof goes by storeys, counted from the foot of the volume.
    if (g.op === 'extrude' && u[2] > 0.999 && whole) {
      const from = at[2] - block!.from;
      const to = Math.round((from + d) / block!.floorH) * block!.floorH;
      const n = Math.round(to / block!.floorH);
      if (Math.abs(from + d - to) < 0.3 * block!.floorH) return toolBy(Math.round((to - from) * 1000) / 1000, n > 0 ? `${n} niveau${n > 1 ? 'x' : ''}` : '');
    }
    toolBy(Math.round(d / grain) * grain);
  }
  const make = (o: Tool, s: Solid, keys: string[], by: number, r: Rail | undefined, k = kind, n = cuts): Built | string =>
    (o === 'extrude' ? extrude(s, keys.map(Number), by) : o === 'inset' ? inset(s, keys.map(Number), Math.max(0, by)) : o === 'bevel' ? bevels(s, keys, Math.max(0, by), n)
      : r && k !== 'face' ? slide(s, k, keys, r, Math.max(0, by)) : STILL);
  const STILL = 'Rien ne peut glisser ici : choisissez une seule arête, ou un seul sommet.';
  /** Every way what is picked can slide, kept as long as neither it nor the shape changes. */
  let slides: { of: Solid; key: string; list: Rail[] } | null = null;
  function ways(): Rail[] {
    if (!solid || kind === 'face' || !picked.size) return [];
    const key = `${kind} ${[...picked].join()}`;
    if (slides?.of !== solid || slides.key !== key) {
      const before = slides?.list[rail]?.way;
      slides = { of: solid, key, list: rails(solid, kind, [...picked]) };
      // The same way as last time, when there is one.
      rail = before ? slides.list.reduce((m, r, i, l) => (times(r.way, before) > times(l[m].way, before) ? i : m), 0) : 0;
    }
    return slides.list;
  }
  /** Where the one arrow of a tool stands. */
  function held(o: Tool): { at: P3; way: P3 } | null {
    if (o !== 'slide') return hold(solid!, o, [...picked], place(camera.position));
    const r = ways()[rail];
    return r ? { at: middle(verts().map(v)), way: r.way } : null;
  }
  /** Of the ways it can slide, the one the hand goes. */
  function toward(now: [number, number]): void {
    const o = g!.hold && screen(g!.hold.at);
    const [x, y] = [now[0] - g!.at[0], now[1] - g!.at[1]];
    if (!o || g!.pinned || Math.hypot(x, y) < 6) return;
    let best = -Infinity;
    g!.rails.forEach((r, i) => {
      const q = screen(add(g!.hold!.at, r.way, g!.arm));
      const k = q ? (x * (q[0] - o[0]) + y * (q[1] - o[1])) / (Math.hypot(q[0] - o[0], q[1] - o[1]) || 1) : -Infinity;
      if (k > best) { best = k; g!.rail = rail = i; }
    });
    g!.hold = { at: g!.hold!.at, way: g!.rails[g!.rail].way };
  }
  /** The other way along. */
  function turnRail(): void {
    const list = g ? g.rails : ways();
    if (list.length < 2) return;
    rail = (rail + 1) % list.length;
    if (g?.hold) { g.pinned = true; g.rail = rail; g.hold = { at: g.hold.at, way: list[rail].way }; toolBy(g.by); } else refresh();
  }
  /** Of the bevel in hand, or of the one just made. Says why not. */
  function setCuts(n: number): string | null {
    const next = Math.max(1, Math.min(8, Math.round(n)));
    const l = rounded();
    if (next === (l?.cuts ?? cuts)) return null;
    if (g?.op === 'bevel') { cuts = next; toolBy(g.by); return null; }
    if (g) return null;
    if (l?.cuts) { const bad = again(l.value, next); if (bad) { h.changed(); return bad; } }
    cuts = next;
    refresh();
    return null;
  }
  function toolBy(by: number, label = ''): void {
    if (!g || !isTool(g.op)) return;
    g.by = g.op === 'extrude' ? by : Math.max(0, by);
    g.label = label;
    const got = make(g.op, g.from, g.keys, g.by, g.rails[g.rail]);
    g.made = typeof got === 'string' ? null : got;
    solid = g.made?.solid ?? g.from;
    g.bad = typeof got === 'string' ? got : Math.abs(g.by) > 1e-6 && skin().length < 260 ? wrong(solid, low()) : null;
    draw3d();
    refresh();
  }
  /** Kept, and ready to be done again with another value. Says why when it is refused. */
  function commit(got: Built, redo: Redo | null, what: Op | null = null, by = 0): string | null {
    const did = { what, from: solid!, picked: [...picked] };
    const no = unfit(got.solid) ?? keep(got.solid, got.kind, got.keys, did, by);
    if (no) return softer(no, what, redo?.cuts);
    last = redo && { ...redo, ...did, on: held0(), project: model.project };
    h.changed();
    return null;
  }
  const held0 = () => `${kind} ${[...picked].join()}`;
  /** The bevel just made, as long as nothing else is picked: « Facettes » changes it. */
  const rounded = () => { const l = lately(); return l?.cuts && !g && l.on === held0() ? l : null; };
  /** What an arc of facets asks for may be too much: said as something to do. */
  const softer = (bad: string, what: Op | null, n?: number) => (what === 'bevel' && (n ?? 1) > 1 && !/^Trop/.test(bad) ? `${bad} Essayez moins large, ou une seule facette.` : bad);
  const lately = () => (block && last?.project === model.project ? last : null);
  /** « Dernière action »: the same with another value, still one step to undo. Says why not. */
  function again(value: number, n = lately()?.cuts): string | null {
    const l = lately();
    if (!l || g || (value === l.value && n === l.cuts)) return null;
    const got = l.make(value, n);
    if (typeof got === 'string') return got;
    if (got.solid === l.from) return l.what === 'inset' || l.what === 'bevel' || l.what === 'slide' ? 'Une distance plus grande que 0.' : `Cette valeur ne change rien. ${back()}`;
    const no = unfit(got.solid);
    if (no) return `${softer(no, l.what, n)} Rien n’a changé.`;
    if (!model.undo()) return 'Un volume est tenu : lâchez-le d’abord.';
    const bad = keep(got.solid, got.kind, got.keys, l, value);
    if (bad) { model.redo(); return bad; }
    last = { ...l, value, cuts: n, on: held0(), project: model.project };
    h.say(`${l.ask} : ${value.toLocaleString('fr-FR', { maximumFractionDigits: 3 })} ${l.unit}${n && n > 1 ? `, ${n} facettes` : ''}.${left ? ` ${back()}` : ''}`);
    h.changed();
    return null;
  }
  function followTurn(now: [number, number], grain: number): void {
    if (!g?.way) return;
    const u = axis(g.way, g.compass);
    const a = round(now);
    if (!g.edge) {
      if (a === null) return; // over the horizon: as it was

      // Counted turn after turn: the hand may go round more than once.
      if (g.last !== null) g.turned += ((((a - g.last) % 360) + 540) % 360) - 180;
      g.last = a;
    } else {
      // Edge on, the ring is a line: the hand goes along it.
      const r = ring(g.centre, u);
      const [p, q] = [0, 1].map((k) => screen(ringPoint(g!.centre, r, g!.arm, (onRing.get(g!.way!) ?? 40) + k)));
      if (!p || !q) return;
      const [x, y] = [q[0] - p[0], q[1] - p[1]];
      g.turned = Math.max(-180, Math.min(180, ((now[0] - g.at[0]) * x + (now[1] - g.at[1]) * y) / Math.max(0.2, x * x + y * y)));
    }
    turnBy(Math.round(g.turned / grain) * grain);
  }
  const turnBy = (by: number) => apply(by % 360 ? turner(g!.centre, axis(g!.way!, g!.compass), by) : null, by);
  function followScale(now: [number, number], grain: number): void {
    if (!g) return;
    let f = 1;
    if (g.way) {
      const u = axis(g.way, g.compass);
      const [o, w] = [world(g.centre), new THREE.Vector3(u[0], u[2], -u[1])];
      const [a, b] = [along(g.at, o, w), along(now, o, w)];
      if (a === null || b === null) return;
      f = Math.abs(a) > 0.3 * g.arm ? b / a : 1 + (b - a) / g.arm;
    } else {
      const o = screen(g.centre);
      if (!o) return;
      const [a, b] = [g.at, now].map((p) => { const q = local(...p); return Math.hypot(q[0] - o[0], q[1] - o[1]); });
      // From the middle itself: to the right or up is larger.
      f = !g.handle && a > 30 ? b / a : 1 + (now[0] - g.at[0] - (now[1] - g.at[1])) / 160;
    }
    scaleBy(Math.max(0, Math.round(f / grain) * grain));
  }
  const scaleBy = (f: number) => apply(f === 1 ? null : scaler(g!.centre, g!.way && axis(g!.way, g!.compass), f), f);
  /** The value typed so far, along the axis chosen. */
  function typing(): void {
    if (!g) return;
    const x = typedNow();
    if (x !== null && isTool(g.op)) return toolBy(x);
    if (x !== null && g.op === 'turn') return turnBy(x);
    if (x !== null && g.op === 'scale') return scaleBy(x);
    if (x === null && !g.typed) {
      if (g.hold) toolBy(0); else apply(null, g.op === 'scale' ? 1 : 0);
      if (pointer) follow({ clientX: pointer[0], clientY: pointer[1] });
    }
    if (g.way === null || x === null) return paint();
    const u = axis(g.way, g.compass);
    apply(step3([u[0] * x, u[1] * x, u[2] * x]), x);
  }
  function setWay(w: Axis): void {
    if (!g) return;
    if (g.hold) return h.say('Cet outil n’a qu’un sens : bougez, ou tapez une distance.');
    if (g.way === w) g.compass = w !== 'z' && !g.compass;
    else { g.way = w; g.compass = false; }
    g.turned = 0;
    g.edge = edgeOn();
    g.last = round(g.at);
    if (typedNow() !== null) typing();
    else if (pointer) follow({ clientX: pointer[0], clientY: pointer[1] });
    paint();
  }
  function giveUp(): void {
    if (!g) return;
    solid = g.from;
    g = null;
    orbit.enabled = true;
    draw3d();
    h.say(idle());
    refresh();
  }
  function finish(): boolean {
    if (!g) return false;
    if (g.typed && typedNow() === null) { h.say('Nombre incompris. Exemple : 1,5 ou −0,30.', true); return false; }
    if (g.op === 'move' && g.typed && g.way === null) { h.say('Dans quel sens ? Tapez X, Y ou Z.', true); return false; }
    const { from, op: what, verts: on, centre, way, compass, by, made, keys, hold: tool, rails: list, rail: r } = g;
    const now = solid!;
    const asked = tool ? Math.abs(by) > 1e-6 : !!g.to;
    const to = now !== from;
    const refused = tool && asked && !made ? g.bad : null;
    solid = from;
    g = null;
    orbit.enabled = true;
    if (refused) {
      draw3d();
      h.say(`${refused} La forme est restée comme avant.`, true);
      refresh();
      return false;
    }
    if (to && asked) {
      const u = way && axis(way, compass);
      const picks = [...picked];
      const k = kind;
      const redo = tool && isTool(what) ? (v: number, n?: number) => make(what, from, keys, v, list[r], k, n)
        : what === 'move' && !u ? null : (v: number): Built => ({ solid: change(from, on, what === 'turn' ? turner(centre, u!, v) : what === 'scale' ? scaler(centre, u, Math.max(0, v)) : (p) => add(p, u!, v)), kind: k, keys: picks });
      const bad = commit(made ?? { solid: now, kind: k, keys: picks }, redo && { ask: `${DOING[what]}${way ? ` · ${way.toUpperCase()}` : ''}`, unit: UNIT[what], value: Math.round(by * 1e4) / 1e4, make: redo, ...(what === 'bevel' ? { cuts } : {}) }, what, by);
      if (bad) { draw3d(); refresh(); h.say(`${bad} La forme est restée comme avant.`, true); return false; }
      h.say(`${DONE[what]}. ${back()}`);
    } else { draw3d(); refresh(); h.say(asked ? 'Rien ne change dans ce sens.' : idle()); }
    return true;
  }
  const NONE = 'Choisissez d’abord un sommet, une arête ou une face.';
  const ALONE = 'Un sommet seul ne se tourne pas et n’a pas de taille : choisissez-en au moins deux.';
  /** What a gesture does, without any gesture. Says why not. */
  function put(to: (v: number) => (p: P3) => P3, value: number, ask: string, what: 'move' | 'turn' | 'scale' = 'move'): string | null {
    if (!solid || g) return null;
    if (!picked.size) return NONE;
    const [from, on, k, keys] = [solid, verts(), kind, [...picked]];
    const make = (v: number): Built => ({ solid: change(from, on, to(v)), kind: k, keys });
    const got = make(value);
    if (got.solid === from) return null;
    const bad = commit(got, { ask, unit: UNIT[what], value, make }, what, value);
    if (!bad) h.say(`${DONE[what]}. ${back()}`);
    return bad && `${bad} Rien n’a changé.`;
  }
  /** The value typed in the panel, for the tool in hand. */
  function exact(way: Way, by: number): string | null {
    if (!solid || g) return null;
    const on = verts();
    if (!on.length) return NONE;
    const no = needs(op);
    if (no) return no;
    if (isTool(op)) {
      if (op !== 'extrude' && by <= 0) return 'Une distance plus grande que 0.';
      const [o, from, keys, k, r] = [op, solid, [...picked], kind, op === 'slide' ? ways()[rail] : undefined];
      const got = make(o, from, keys, by, r);
      const bad = typeof got === 'string' ? got : commit(got, { ask: DOING[o], unit: 'm', value: by, make: (v, n) => make(o, from, keys, v, r, k, n), ...(o === 'bevel' ? { cuts } : {}) }, o, by);
      if (!bad) h.say(`${DONE[o]}. ${back()}`);
      return bad && `${bad} Rien n’a changé.`;
    }
    if (op === 'scale' && by < 0) return 'Un nombre plus grand que 0 : 2 double, 0,5 réduit de moitié.';
    const c = middle(on.map((i) => solid!.v[i]));
    const u = way && axis(way, false);
    const o = op;
    return put((v) => (o === 'move' ? (p) => add(p, u ?? [0, 0, 1], v) : o === 'turn' ? turner(c, u ?? [0, 0, 1], v) : scaler(c, u, Math.max(0, v))), by, `${DOING[o]}${way ? ` · ${way.toUpperCase()}` : ''}`, o);
  }
  /** The middle of what is picked, put at this place: east, north or height. */
  function reach(k: 0 | 1 | 2, to: number): string | null {
    const on = solid && !g ? verts() : [];
    if (!on.length) return null;
    const now = middle(on.map((i) => solid!.v[i]))[k];
    return Math.abs(to - now) < 0.001 ? null : put((z) => (p) => p.map((x, i) => (i === k ? x + z - now : x)) as P3, to, ['Est', 'Nord', 'Hauteur'][k]);
  }
  /** Everything picked at one height: their mean. */
  function flatten(): void {
    if (!solid || g || !picked.size) return;
    const z = Math.round(middle(verts().map(v))[2] * 100) / 100;
    const bad = put((h) => (p) => [p[0], p[1], h], z, 'Hauteur');
    h.say(bad ?? `De niveau, à ${m2(z)} m.${left ? ` ${back()}` : ''}`, !!bad);
  }
  /** What a tool still waits for; null when it can start. */
  function needs(o: Op): string | null {
    if (o === 'extrude' || o === 'inset') return kind === 'face' && picked.size ? null : 'Choisissez une face (3).';
    if (o === 'bevel') return kind === 'edge' && picked.size ? null : 'Choisissez une ou plusieurs arêtes (2).';
    if (o === 'slide') return kind === 'face' || !picked.size ? 'Choisissez un sommet ou une arête (1 ou 2).' : g || ways().length ? null : STILL;
    if (!picked.size) return NONE;
    return o !== 'move' && verts().length < 2 ? ALONE : null;
  }
  /** One click, one change. */
  function act(got: Built | string, done: string): void {
    const bad = typeof got === 'string' ? got : commit(got, null);
    h.say(bad ?? `${done} ${back()}`, !!bad);
  }
  const free = () => (g ? null : solid);
  function link(): void {
    const s = free();
    if (s) act(kind === 'vertex' && picked.size === 2 ? connect(s, ...[...picked].map(Number) as [number, number]) : 'Choisissez deux sommets d’une même face (1, puis Maj + clic).', 'Reliés.');
  }
  function weld(): void {
    const s = free();
    const on = [...picked].map(Number);
    if (s) act(kind === 'vertex' && on.length > 1 ? merge(s, on, on[on.length - 1]) : 'Choisissez au moins deux sommets (1, puis Maj + clic) : ils vont sur le dernier choisi.', 'Fusionnés sur le dernier choisi.');
  }
  function remove(): void {
    const s = free();
    if (!s) return;
    if (!picked.size) return h.say(NONE, true);
    act(kind === 'vertex' ? dissolveVertices(s, [...picked].map(Number)) : kind === 'edge' ? dissolveEdges(s, [...picked]) : dissolveFaces(s, [...picked].map(Number)), 'Supprimé : les faces voisines se referment.');
  }
  function point(): void {
    const s = free();
    if (!s) return;
    if (kind !== 'edge' || picked.size !== 1) return h.say('Choisissez une seule arête (2).', true);
    const [key] = picked;
    const long = len(sub(...ends(key)));
    const got = pointOn(s, key);
    const bad = typeof got === 'string' ? got : commit(got, { ask: 'Point, depuis « 0 »', unit: 'm', zero: ends(key)[0], value: Math.round(long * 500) / 1000, make: (x) => (x > 0 && x < long ? pointOn(s, key, x / long) : 'Hors de l’arête.') });
    h.say(bad ?? 'Point ajouté au milieu. Sa place se change dans « Dernière action », depuis le bout marqué « 0 ».', !!bad);
  }
  /** Along a cut, or around the faces picked: each piece becomes a volume. */
  function split(): void {
    const s = free();
    if (!s) return;
    if (kind === 'vertex' || !picked.size) return h.say('Choisissez le tour d’une coupe (2), ou les faces d’un côté (3).', true);
    const got = separate(s, kind, [...picked]);
    if (typeof got === 'string') return h.say(got, true);
    const { blocks } = model.project;
    const id = Math.max(...blocks.map((b) => b.id)) + 1;
    const made = got.map((p, i) => pieceOf(bare(block!), p, i ? id + i - 1 : block!.id));
    const pieces = made.filter((p) => p !== null);
    if (pieces.length < made.length) return h.say('Un morceau serait trop mince pour être un volume : coupez plus loin du bord.', true);
    const [was, now] = [floorArea(simple(bare(block!)) === block ? block! : withShape(bare(block!), s)), pieces.reduce((n, p) => n + floorArea(p), 0)];
    const stood = blocks.filter((o) => o.id !== block!.id && !o.ground && standsOn(s, o));
    const lost = stood.some((o) => !got.some((p) => standsOn(p, o)));
    chosen.set(block!, { kind, picked: [...picked] });
    coming = { kind, picked: [] };
    const ok = model.edit({ blocks: [...blocks.map((b) => (b.id === block!.id ? pieces[0] : b)), ...pieces.slice(1)] });
    coming = null;
    left = lost;
    h.say(ok ? `${pieces.length} volumes. Celui-ci reste ouvert ; Échap pour prendre l’autre. ${Math.abs(now - was) > 1 ? `Planchers : ${Math.round(was)} → ${Math.round(now)} m², car les étages se comptent depuis le pied de chaque volume. ` : ''}${back()}` : model.why(), !ok);
  }
  /** The storey that fits under the roof, counted from now on. */
  function count(): void {
    if (!block || !solid || g || !roomAbove(block, solid)) return;
    const next = withShape({ ...bare(block), levels: block.levels + 1 }, solid);
    chosen.set(next, { kind, picked: [...picked] });
    const ok = model.edit({ blocks: model.project.blocks.map((b) => (b.id === next.id ? next : b)) });
    h.say(ok ? `${next.levels} niveaux comptés.` : model.why(), !ok);
  }
  const foldPicked = () => (kind === 'edge' && picked.size === 1 && !!solid?.folds.has([...picked][0]) ? [...picked][0] : null);
  function otherFold(): void {
    const key = foldPicked();
    if (!solid || g || !key) return;
    const got = turnFold(solid, key);
    const bad = typeof got === 'string' ? got : unfit(got.solid) ?? keep(got.solid, 'edge', [got.edge]);
    h.say(bad ?? 'Le pli suit l’autre diagonale.', !!bad);
  }
  /** The handles of another tool. */
  function setOp(o: Op): void {
    if (!solid || g) return;
    setCutting(null);
    op = o;
    h.say(idle());
    refresh();
  }

  function clearCut(): void { cut = slice = tipAt = null; line0 = []; }
  function setCutting(to: Cutter | null): void {
    if (!solid || to === cutting || (to && g)) return;
    // Three corners say where a plane goes: nothing left to aim at.
    if (to === 'plane' && kind === 'vertex' && picked.size === 3) return byThree();
    if (boxing) setBoxing(false);
    cutting = to;
    clearCut();
    canvas.style.cursor = to ? 'crosshair' : '';
    h.say(to === 'loop' ? (usesFingers() ? 'Touchez une arête : la coupe fait le tour du volume à cet endroit.' : 'Passez sur une arête, puis cliquez : la coupe fait le tour. Elle s’accroche au milieu et aux étages.')
      : to === 'plane' ? `${usesFingers() ? 'Touchez le volume : il est coupé à cet endroit' : 'Passez sur le volume, puis cliquez. X, Y ou Z : le sens du plan'}. Pour un plan penché : choisissez trois sommets avant.`
        : to === 'knife' ? `${usesFingers() ? 'Touchez' : 'Cliquez'} une arête, puis une autre. Entre les deux, des points sur la face. Ou refermez le trait sur son premier point : une fenêtre.` : idle());
    refresh();
  }
  function byThree(): void {
    const [a, b, c] = [...picked].map(v);
    const n = cross(sub(b, a), sub(c, a));
    const s = solid!;
    act(len(n) < 0.01 ? 'Ces trois sommets sont sur une même ligne.' : bisect(s, a, n.map((x) => x / len(n)) as P3), 'Coupé par les trois sommets. « Séparer » (P) en fait des volumes.');
  }
  /** Where the eye meets the shape. */
  function touchAt(at: [number, number]): { p: P3; f: number } | null {
    const r = aim(at);
    const wall = ray.intersectObjects(h.before(), false)[0]?.distance ?? Infinity;
    const [first] = crossed(r, false);
    return first && first.far < wall + 0.5 ? { p: place(r.origin.clone().addScaledVector(r.direction, first.far)), f: first.face } : null;
  }
  const near = (list: { k: number; label: string }[], k: number, tol: number) => list.reduce<{ k: number; label: string } | null>((m, x) => (Math.abs(x.k - k) < (m ? Math.abs(m.k - k) : tol) ? x : m), null);
  const fine = (k: number) => Math.round(k * 20) / 20;
  function aimPlane(at: [number, number], touch: boolean, free: boolean): void {
    slice = null;
    const got = touchAt(at);
    if (!got) return;
    const u = axis(across, false);
    const used = [...new Set(solid!.f.flat(2))].map(v);
    const ks = used.map((p) => times(p, u));
    const [low, high] = [Math.min(...ks), Math.max(...ks)];
    const k = times(got.p, u);
    const marks = [...ks.filter((x) => x > low + 0.02 && x < high - 0.02).map((x) => ({ k: x, label: 'un sommet' })), { k: (low + high) / 2, label: 'milieu' }];
    if (across === 'z') for (let n = 1; n < block!.levels; n++) marks.unshift({ k: block!.from + n * block!.floorH, label: `plancher ${n === 1 ? 'du 1er étage' : `du ${n}e étage`}` });
    const hit = free ? null : near(marks, k, (touch ? 26 : 12) * pixel(got.p));
    const to = hit?.k ?? (free ? k : low + fine(k - low));
    slice = { k: to, low, at: got.p, label: `${hit ? `${hit.label} · ` : ''}${m2(to - low)} | ${m2(high - to)} m`, lines: planeLines(solid!, u.map((x) => x * to) as P3, u) };
  }
  function makePlane(): void {
    if (!slice || !solid) return void h.say('Pas de volume ici.', true);
    const { k, low } = slice;
    const [s, u] = [solid, axis(across, false)];
    const zero = s.f.flat(2).map((i) => s.v[i]).reduce((m, p) => (times(p, u) < times(m, u) - 1e-6 ? p : m));
    const at = (x: number) => bisect(s, u.map((c) => c * (low + x)) as P3, u);
    const got = at(k - low);
    if (typeof got === 'string') return void h.say(got, true);
    setCutting(null);
    const bad = commit(got, { ask: 'Plan, depuis « 0 »', unit: 'm', value: Math.round((k - low) * 1000) / 1000, zero, make: at });
    h.say(bad ?? 'Coupé : tout le tour est choisi. « Séparer » (P) en fait des volumes.', !!bad);
  }
  function setAcross(w: Axis): void {
    across = w;
    if (cutting === 'plane' && pointer) aimPlane(pointer, false, false);
    refresh();
  }
  function aimKnife(at: [number, number], touch: boolean, free: boolean): void {
    tipAt = null;
    // Less than elsewhere: a point near an edge may be meant for the face.
    const reach = touch ? 15 : 12;
    const [from, to] = [line0[0], line0.at(-1)];
    const here = local(...at);
    const told = (p: P3, label: string, close = false) => {
      const long = to ? len(sub(p, to)) : 0;
      const apart = !!to && long > 0.01 && faceOf(solid!, to, p) < 0 && !seenEdges(solid!).some((k) => { const [a, b] = ends(k); return [to, p].every((q) => Math.abs(len(sub(q, a)) + len(sub(q, b)) - len(sub(a, b))) < 1e-3); });
      tipAt = { p, close, label: `${to ? `${m2(long)} m${label ? ' · ' : ''}` : ''}${label}`, bad: apart ? ACROSS : null };
    };
    if (line0.length > 2) { const q = screen(from!); if (q && Math.hypot(q[0] - here[0], q[1] - here[1]) < reach) return told(from!, 'refermer', true); }
    const [corner] = under(at, touch, 'vertex', reach);
    if (corner) return told(v(corner), 'sommet');
    const [key] = under(at, touch, 'edge', reach);
    if (key) {
      const e = ends(key);
      const long = len(sub(...e));
      const d = sub(e[1], e[0]).map((x) => x / long) as P3;
      const k = offEdge(key, here)!.t * long;
      const marks = [{ k: long / 2, label: 'milieu' }, ...line0.map((q) => ({ k: times(sub(q, e[0]), d), label: 'd’équerre' }))].filter((m) => m.k > 0.01 && m.k < long - 0.01);
      const hit = free ? null : near(marks, k, reach * pixel(between(e, k / long)));
      return told(add(e[0], d, hit?.k ?? (free ? k : Math.max(0.05, Math.min(long - 0.05, fine(k))))), hit?.label ?? '');
    }
    const got = touchAt(at);
    if (!got) return;
    if (free) return told(got.p, '');
    // On the face, by its own two axes: in line with the points already there, else 5 cm by 5 cm from the last one.
    const n = normalOf(solid!.v, solid!.f[got.f][0]);
    const u = Math.abs(n[2]) > 0.999 ? axis('x', false) : cross([0, 0, 1], n).map((x, _, l) => x / Math.hypot(...l)) as P3;
    const w = cross(n, u);
    const o = to ?? v(solid!.f[got.f][0][0]);
    const tol = reach * pixel(got.p);
    const same = line0.filter((q) => Math.abs(times(sub(q, got.p), n)) < 0.01);
    const [a, b] = [u, w].map((x) => {
      const k = times(sub(got.p, o), x);
      const hit = near(same.map((q) => ({ k: times(sub(q, o), x), label: 'aligné' })), k, tol);
      return hit ?? { k: fine(k), label: '' };
    });
    // Put back on the plane: o may be on another face.
    const p = add(add(o, u, a.k), w, b.k);
    told(add(p, n, times(sub(got.p, p), n)), a.label || b.label);
  }
  function stab(): void {
    if (!tipAt || !solid) return void h.say('Pas de volume ici.', true);
    const { p, close, bad } = tipAt;
    const last = line0.at(-1);
    if (last && len(sub(p, last)) < 0.01) return;
    if (bad) return h.say(bad, true);
    const edge = onBorder(solid, p);
    if (!last || (!close && !edge)) {
      line0.push(p);
      h.say(!last ? (edge ? 'Puis une autre arête, ou des points sur la face.' : 'Le trait commence dans la face : refermez-le sur son premier point.') : `${line0.length} points. ${usesFingers() ? '« Couteau » pour renoncer.' : 'Retour arrière : ôter le dernier. Échap : renoncer.'}`);
      return refresh();
    }
    if (!close && !onBorder(solid, line0[0])) return h.say('Ce trait a commencé dans la face : refermez-le sur son premier point.', true);
    const got = knife(solid, close ? line0 : [...line0, p], close);
    // Along an edge that is there already: the line goes on from its end.
    if (got === 'Ces points sont déjà reliés.') { line0 = [p]; return refresh(); }
    const no = typeof got === 'string' ? got : commit(got, null);
    if (no) return h.say(no, true);
    line0 = close ? [] : [p];
    h.say(close ? 'Fenêtre tracée. Choisissez sa face (3), puis « Extruder » : − pour creuser.' : `Coupé. Continuez depuis ce point, ou ${usesFingers() ? 'touchez « Couteau » pour finir' : 'Échap pour finir'}.`);
    refresh();
  }
  const aimAt = (at: [number, number], touch: boolean, free: boolean) => (cutting === 'plane' ? aimPlane : cutting === 'knife' ? aimKnife : aimCut)(at, touch, free);
  function aimCut(at: [number, number], touch: boolean, free: boolean): void {
    cut = null;
    const key = under(at, touch, 'edge')[0];
    if (!key) return;
    const e = ends(key);
    let { t } = offEdge(key, local(...at))!;
    const long = len(sub(...e));
    const tol = free ? 0 : ((touch ? 26 : 12) * pixel(between(e, t))) / long;
    const marks = [{ t: 0.5, label: 'milieu' }];
    const rise = e[1][2] - e[0][2];
    if (Math.abs(rise) / long > 0.9) for (let k = 1; k < block!.levels; k++) marks.push({ t: (block!.from + k * block!.floorH - e[0][2]) / rise, label: `plancher ${k === 1 ? 'du 1er étage' : `du ${k}e étage`}` });
    let label = '';
    let best = tol;
    for (const m of marks) if (m.t > 0 && m.t < 1 && Math.abs(m.t - t) < best) { best = Math.abs(m.t - t); label = m.label; }
    if (label) t = marks.find((m) => m.label === label)!.t;
    cut = { key, t, label: `${label ? `${label} · ` : ''}${m2(t * long)} | ${m2((1 - t) * long)} m`, lines: cutLines(solid!, key, t) };
  }
  function makeCut(): void {
    if (!cut || !solid) return void h.say('Pas d’arête ici.', true);
    const [s, key, long] = [solid, cut.key, len(sub(...ends(cut.key)))];
    const at = (t: number): Built | string => { const c = loopCut(s, key, t); return typeof c === 'string' ? c : { solid: c.solid, kind: 'edge', keys: c.edges }; };
    const value = Math.round(cut.t * long * 1000) / 1000;
    const [zero] = ends(cut.key);
    const got = at(cut.t);
    if (typeof got === 'string') return void h.say(got, true);
    setCutting(null);
    const bad = commit(got, { ask: 'Couper, depuis « 0 »', unit: 'm', value, zero, make: (x) => (x > 0 && x < long ? at(x / long) : 'Hors de l’arête.') });
    if (bad) return void h.say(bad, true);
    h.say('Coupé : tout le tour est choisi. Pour un faîtage, choisissez seulement l’arête du haut, puis montez-la.');
  }

  // --- pointer ------------------------------------------------------------------
  const press = createPress();
  const onDown = (e: PointerEvent) => {
    if (!block) return;
    canvas.focus({ preventScroll: true });
    pointer = [e.clientX, e.clientY];
    if (g && e.button === 2) { giveUp(); e.stopImmediatePropagation(); return; }
    if (boxing && e.button === 0 && e.isPrimary) {
      box = { id: e.pointerId, a: local(e.clientX, e.clientY), b: local(e.clientX, e.clientY) };
      canvas.setPointerCapture(e.pointerId);
      e.stopImmediatePropagation();
      return;
    }
    press.down(e);
  };
  const onMove = (e: PointerEvent) => {
    if (!block) return;
    pointer = [e.clientX, e.clientY];
    if (box?.id === e.pointerId) { box.b = local(e.clientX, e.clientY); return paint(); }
    if (g && !g.handle) return follow(e);
    if (g || isTouch(e) || e.buttons) return;
    if (cutting) { aimAt(pointer, false, e.ctrlKey); return paint(); }
    const now = under(pointer, false)[0] ?? null;
    canvas.style.cursor = now ? 'pointer' : '';
    if (now !== over) { over = now; paint(); }
  };
  const onUp = (e: PointerEvent) => {
    if (!block) return;
    if (box?.id === e.pointerId) return endBox(e.shiftKey || many);
    if (press.up(e)) click(e);
  };
  function click(e: PointerEvent): void {
    const at: [number, number] = [e.clientX, e.clientY];
    const touch = isTouch(e);
    if (g) { if (!g.handle) finish(); return; }
    if (cutting) { aimAt(at, touch, e.ctrlKey); return cutting === 'plane' ? makePlane() : cutting === 'knife' ? stab() : makeCut(); }
    const list = under(at, touch);
    const add = e.shiftKey || many;
    if (!list.length) { if (!add) pick([], false); return; }
    pick(e.altKey && kind === 'edge' ? loopOf(solid!, list[0]) : [list[0]], add);
    if (touch && list.length > 1 && !add) { pile = { list, i: 0 }; refresh(); }
  }
  const onLeave = () => { if (over || cut || slice || tipAt) { over = cut = slice = tipAt = null; paint(); } };
  const onCancel = () => { if (box) { box = null; paint(); } };
  const onMenu = (e: Event) => { if (block) e.preventDefault(); };
  function endBox(add: boolean): void {
    const { a, b } = box!;
    box = null;
    setBoxing(false);
    const [x0, x1, y0, y1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[1], b[1])];
    if (x1 - x0 < 5 && y1 - y0 < 5) return refresh();
    const inBox = (p: P3) => { const q = screen(p); return !!q && q[0] >= x0 && q[0] <= x1 && q[1] >= y0 && q[1] <= y1; };
    const good = all().filter((k) => {
      const pts = vertsOf(kind, [k]).map(v);
      return pts.every(inBox) && (through || (!behind(middle(pts)) && (kind === 'vertex' ? seen(pts[0]) : kind === 'edge' ? seen(middle(pts)) : crossedFront(Number(k)))));
    });
    if (add) good.forEach((k) => picked.add(k)); else picked = new Set(good);
    pile = null;
    refresh();
    h.say(good.length ? `${good.length} ${NAMES[kind][good.length > 1 ? 1 : 0]} dans le cadre.` : 'Rien d’entier dans ce cadre.');
  }
  /** One of its triangles is seen from here. */
  const crossedFront = (f: number) => triangles(solid!.v, solid!.f[f]).some((t) => seen(middle(t.map(v))) && facing(t));
  const facing = (t: number[]) => {
    const [a, b, c] = t.map((i) => world(v(i)));
    return b.sub(a).cross(c.clone().sub(a)).dot(camera.position.clone().sub(a)) > 0;
  };
  function setBoxing(on: boolean): void {
    if (!block || (on && g)) return;
    if (on) setCutting(null);
    boxing = on;
    orbit.enabled = !on;
    canvas.style.cursor = on ? 'crosshair' : '';
    if (on) h.say('Tracez un cadre autour de ce qu’il faut choisir. Échap : renoncer.');
    refresh();
  }
  canvas.addEventListener('pointerdown', onDown, { capture: true });
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onCancel);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('contextmenu', onMenu);

  // --- keys ---------------------------------------------------------------------
  const focused = () => document.activeElement === canvas;
  /** True when the key was one of ours. While the mode is on, no letter reaches the tools behind it. */
  function key(e: KeyboardEvent): boolean {
    const on = e.target as Element;
    if (on.closest?.('input, textarea, select, [contenteditable], dialog')) return false;
    const k = e.key.toLowerCase();
    if (k === 'tab') {
      if (!focused() || e.ctrlKey || e.altKey || e.shiftKey || g) return !!g;
      if (block) { leave(); return true; }
      if (!model.selected) return false;
      enter(); // or says why not
      return true;
    }
    if (!block) return false;
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z') step(!e.shiftKey);
      else if (k === 'y') step(false);
      else if (k === 'r') setCutting(cutting === 'loop' ? null : 'loop'); // the browser would reload the page
      else if (k === 'b') begin('bevel');
      else if (k === 'd' || k === 'g' || k === 'a') h.say('Revenez aux volumes pour cela (Échap).', true);
      else return false;
      return true;
    }
    if (e.altKey) { if (k !== 'z') return false; through = !through; refresh(); return true; }
    if (g) {
      if (k === 'x' || k === 'y' || k === 'z') setWay(k);
      else if (k === 'g' && g.op === 'move' && !g.handle) { giveUp(); begin('slide'); }
      else if ((k === 'arrowup' || k === 'arrowdown') && g.op === 'bevel') setCuts(cuts + (k === 'arrowup' ? 1 : -1));
      else if (k === 'enter') finish();
      else if (k === 'escape') giveUp();
      else if (k === 'backspace') { g.typed = g.typed.slice(0, -1); typing(); }
      else {
        // The number row of a French keyboard gives « & é " » without Maj: the figure on the key is what is meant, except for its « - ».
        const c = /^[\d,.\-−]$/.test(k) ? k : /^Digit\d$/.test(e.code) ? e.code.slice(5) : '';
        if ((c === '-' || c === '−') && g.op === 'slide') turnRail();
        else if (c === '-' || c === '−') g.typed = g.op === 'scale' || g.op === 'inset' || g.op === 'bevel' ? g.typed : g.typed.startsWith('-') ? g.typed.slice(1) : `-${g.typed}`;
        else if (c) g.typed += c;
        if (c) typing();
      }
      return true;
    }
    const lost = deaf > Date.now() && (k === 'x' || k === 'y' || k === 'z');
    deaf = 0;
    if (lost) return true;
    if (k === 'enter' || k === ' ') return false; // a button may have the keyboard
    if (cutting === 'plane' && (k === 'x' || k === 'y' || k === 'z')) { setAcross(k); return true; }
    if (cutting && cutting !== 'plane' && k === 'x' || cutting && k === 'delete') { h.say('Finissez d’abord la coupe (Échap), puis supprimez.', true); return true; }
    if (cutting === 'knife' && k === 'backspace') { line0.pop(); tipAt = null; refresh(); return true; }
    if (k === '?') h.keys?.();
    else if (e.code === 'Digit1') setKind('vertex');
    else if (e.code === 'Digit2') setKind('edge');
    else if (e.code === 'Digit3') setKind('face');
    else if (k === 'g') begin('move');
    else if (k === 'r') begin('turn');
    else if (k === 's') begin('scale');
    else if (k === 'e') begin('extrude');
    else if (k === 'i') begin('inset');
    else if (k === 'j') link();
    else if (k === 'k') setCutting(cutting === 'knife' ? null : 'knife');
    else if (k === 'p') split();
    else if (k === 'm') weld();
    else if (k === 'a') pick(picked.size === all().length ? [] : all(), false);
    else if (k === 'b') setBoxing(!boxing);
    else if (k === 'escape') {
      if (box || boxing) { box = null; setBoxing(false); h.say(idle()); }
      else if (line0.length) { clearCut(); h.say('Trait abandonné.'); refresh(); }
      else if (cutting) setCutting(null);
      else if (picked.size) pick([], false);
      else leave();
    } else if (k === 'delete' || k === 'backspace' || k === 'x') remove();
    else if (k === 'n') nextOne(e.shiftKey ? -1 : 1);
    else if (k.startsWith('page')) h.say('Revenez aux volumes pour cela (Échap).', true);
    else return k.length === 1; // no tool behind may answer
    return true;
  }
  /** N, Maj+N: from one to the next, for whoever has no pointer. */
  function nextOne(way: 1 | -1): void {
    const list = all();
    const i = picked.size === 1 ? list.indexOf([...picked][0]) : -1;
    pick([list[(i < 0 ? (way > 0 ? 0 : list.length - 1) : i + way + list.length) % list.length]], false);
  }
  /** G, R, S, or « Déplacer »: follows the pointer until a click. Fingers have the arrows and the field. */
  function begin(what: Op = 'move'): void {
    if (g || !solid) return;
    const c = picked.size ? screen(middle(verts().map(v))) : null;
    const b = canvas.getBoundingClientRect();
    if (!start(null, pointer ?? (c ? [b.left + c[0], b.top + c[1]] : [b.left, b.top]), false, false, what)) deaf = Date.now() + 2000;
  }
  const alone = () => needs(op) !== null;
  const idle = () => (!block ? '' : picked.size && alone() ? needs(op)! : picked.size ? (usesFingers() ? `Tirez ${GRIP[op]}, ou donnez une valeur dans le panneau.` : `Tirez ${GRIP[op]}, ou ${{ move: 'G puis X, Y ou Z et une valeur', turn: 'R puis X, Y ou Z et des degrés', scale: 'S puis un nombre : 2 double', extrude: 'E puis une distance', inset: 'I puis une distance', bevel: 'Ctrl+B puis une largeur', slide: 'G deux fois puis une distance' }[op]}.`) : `Choisissez ${kind === 'vertex' ? 'un sommet' : kind === 'edge' ? 'une arête' : 'une face'}. Glisser tourne la vue.`);

  // --- drawing ------------------------------------------------------------------
  const line = (a: P3, b: P3) => { const s = ahead(a, b); return s ? `M${s.p[0].toFixed(1)} ${s.p[1].toFixed(1)}L${s.q[0].toFixed(1)} ${s.q[1].toFixed(1)}` : ''; };
  /** White under every line: what is behind can be any colour. */
  const stroke = (d: string, colour: string, w: number, more = '') => (d ? `<path d="${d}" stroke="#fff" stroke-width="${w + 3}" opacity=".85"/><path d="${d}" stroke="${colour}" stroke-width="${w}" ${more}/>` : '');
  function faceShape(f: number, fill: string, edge: number): string {
    const d = solid!.f[f].map((r) => {
      const p = r.flatMap((i, k) => { const s = ahead(v(i), v(r[(k + 1) % r.length])); return s ? [s.p, s.q] : []; });
      return p.length > 2 ? `M${p.map((q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`).join('L')}Z` : '';
    }).join('');
    return `<path d="${d}" fill="${fill}" fill-rule="evenodd"/>${edge ? stroke(d, PICKED, edge) : ''}`;
  }
  function paint(): void {
    if (!block || !solid) return;
    lookAround();
    let out = '';
    const dot = (p: P3, r: number, fill: string, ring = INK) => { const q = screen(p); if (q) out += `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${r}" fill="${fill}" stroke="#fff" stroke-width="4"/><circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="${r}" fill="${fill}" stroke="${ring}" stroke-width="1.5"/>`; };
    const known = edgesOf(solid);
    if (kind === 'face') {
      for (const f of picked) if (solid.f[Number(f)]) out += faceShape(Number(f), 'rgb(224 161 0 / 45%)', 3);
      if (over && !picked.has(over) && solid.f[Number(over)]) out += faceShape(Number(over), 'rgb(224 161 0 / 22%)', 0);
    } else if (kind === 'edge') {
      if (over && !picked.has(over) && known.has(over)) out += stroke(line(...ends(over)), INK, 3);
      for (const k of picked) if (known.has(k)) out += stroke(line(...ends(k)), PICKED, 4);
      if (picked.size === 1) {
        const [k] = picked;
        const p = known.has(k) && !g ? screen(middle(ends(k))) : null;
        if (p) out += `<text class="fm-len" fill="${INK}" stroke="#fff" x="${p[0].toFixed(1)}" y="${(p[1] + 26).toFixed(1)}">${m2(len(sub(...ends(k))))} m</text>`;
      }
    } else {
      for (const i of new Set(seenEdges(solid, known).flatMap(endsOf))) if (!picked.has(String(i)) && (through || (!around.off.has(i) && seen(solid.v[i])))) dot(solid.v[i], 3, INK);
      if (over && !picked.has(over)) dot(v(over), 6, '#fff');
      for (const k of picked) dot(v(k), 6, PICKED);
      // Where « Fusionner » brings the others.
      if (picked.size > 1 && !g) dot(v([...picked].at(-1)!), 11, 'none', PICKED);
    }
    const zero = !g && !cut && lately()?.zero;
    if (zero) { const q = screen(zero); dot(zero, 4, '#fff'); if (q) out += `<text class="fm-len" fill="${INK}" stroke="#fff" x="${(q[0] - 14).toFixed(1)}" y="${(q[1] + 5).toFixed(1)}">0</text>`; }
    if (cut) {
      out += stroke(cut.lines.map(([a, b]) => line(a, b)).join(''), PICKED, 2.5, 'stroke-dasharray="7 4"');
      dot(between(ends(cut.key), cut.t), 5, PICKED);
    }
    if (slice) out += stroke(slice.lines.map(([a, b]) => line(a, b)).join(''), PICKED, 2.5, 'stroke-dasharray="7 4"');
    if (cutting === 'knife') {
      out += stroke(line0.slice(1).map((p, i) => line(line0[i], p)).join(''), PICKED, 3);
      if (tipAt && line0.length) out += stroke(line(line0.at(-1)!, tipAt.p), tipAt.bad ? '#b3261e' : PICKED, 2.5, 'stroke-dasharray="7 4"');
      line0.forEach((p, i) => dot(p, i ? 4 : 6, i ? PICKED : '#fff'));
      if (tipAt) dot(tipAt.p, 5, tipAt.close ? '#fff' : PICKED);
    }
    if (op === 'slide' && !cutting && !boxing) {
      const at0 = g?.from ?? solid;
      (g ? g.rails : ways()).forEach((r, i) => { out += stroke([...r.to].map(([a, b]) => line(at0.v[a], at0.v[b])).join(''), INK, i === rail ? 2.5 : 1.2, i === rail ? '' : 'stroke-dasharray="3 5"'); });
    }
    if (box) out += `<rect fill="rgb(224 161 0 / 15%)" stroke="${INK}" stroke-width="1.5" stroke-dasharray="5 3" x="${Math.min(box.a[0], box.b[0])}" y="${Math.min(box.a[1], box.b[1])}" width="${Math.abs(box.a[0] - box.b[0])}" height="${Math.abs(box.a[1] - box.b[1])}"/>`;

    const head = (id: Axis, q: [number, number]) => `${op === 'scale' ? `<rect x="${(q[0] - 8).toFixed(1)}" y="${(q[1] - 8).toFixed(1)}" width="16" height="16"` : `<circle cx="${q[0].toFixed(1)}" cy="${q[1].toFixed(1)}" r="8"`} fill="${COLOUR[id]}" stroke="#fff" stroke-width="2"/><text class="fm-axis" fill="#fff" x="${q[0].toFixed(1)}" y="${(q[1] + 3.5).toFixed(1)}">${id.toUpperCase()}</text>`;
    // The handles: at the middle of what is picked. While one is held, the others wait.
    const on = verts();
    const free = on.length > 0 && !cutting && !boxing && (!g || g.handle);
    // A tool with one arrow is held where it works, not in the middle.
    const arrow = isTool(op) && picked.size && !needs(op) ? g?.hold ?? held(op) : null;
    const c = arrow ? (g?.hold ? add(arrow.at, arrow.way, g.by) : arrow.at) : on.length ? middle(on.map(v)) : null;
    const o = c && screen(c);
    heads.clear();
    const apart = large() ? 60 : usesFingers() ? 48 : 30;
    for (const { id, el } of handles) {
      let at: [number, number] | null = null;
      if (free && c && o && (!g || (g.way ?? 'free') === id)) {
        if (alone()) { el.hidden = true; continue; } // nothing to turn or to make larger
        if (arrow) {
          if (id !== 'free') { el.hidden = true; continue; }
          at = screen(add(c, arrow.way, arm(c)));
          // Seen end on, it stands beside what it pulls.
          if (!at || Math.hypot(at[0] - o[0], at[1] - o[1]) < 24) at = [o[0], o[1] - 40];
          const s = `M${o[0].toFixed(1)} ${o[1].toFixed(1)}L${at[0].toFixed(1)} ${at[1].toFixed(1)}`;
          out += `<path d="${s}" stroke="#fff" stroke-width="6"/><path d="${s}" stroke="${INK}" stroke-width="3"/><circle cx="${at[0].toFixed(1)}" cy="${at[1].toFixed(1)}" r="9" fill="${PICKED}" stroke="${INK}" stroke-width="2"/>`;
        } else if (id === 'free') at = op === 'turn' ? null : o;
        else if (op === 'turn') {
          const u = axis(id, g?.handle ? g.compass : false);
          const [r, size] = [ring(c, u), arm(c)];
          const round = Array.from({ length: 49 }, (_, i) => ringPoint(c, r, size, i * 7.5));
          const d = round.slice(1).map((p, i) => line(round[i], p)).join('');
          // Beside the point nearest to the eye, away from the other heads.
          let a = g ? onRing.get(id) ?? 40 : 40;
          if (!g) for (const more of [40, 65, 90, 15, -40, -65]) {
            const q = screen(ringPoint(c, r, size, a = more));
            if (q && Math.hypot(q[0] - o[0], q[1] - o[1]) > 20 && ![...heads].some(([, p]) => Math.hypot(q[0] - p[0], q[1] - p[1]) < apart)) break;
          }
          onRing.set(id, a);
          at = screen(ringPoint(c, r, size, a + (g ? g.by : 0)));
          out += `<path d="${d}" stroke="#fff" stroke-width="5" opacity=".85"/><path d="${d}" stroke="${COLOUR[id]}" stroke-width="2.5"/>`;
          if (at) out += head(id, at);
        } else {
          const u = axis(id, false);
          // Two axes can look alike from here: the second one is then drawn longer.
          for (const more of [1, 1.7, 2.4]) {
            const k = ARM * size() * more * pixel(c);
            at = screen([c[0] + u[0] * k, c[1] + u[1] * k, c[2] + u[2] * k]);
            if (!at || ![...heads].some(([, q]) => Math.hypot(q[0] - at![0], q[1] - at![1]) < apart)) break;
          }
          if (at && Math.hypot(at[0] - o[0], at[1] - o[1]) < 20) at = null; // seen end on
          if (at) out += `<path d="M${o[0].toFixed(1)} ${o[1].toFixed(1)}L${at[0].toFixed(1)} ${at[1].toFixed(1)}" stroke="#fff" stroke-width="6"/><path d="M${o[0].toFixed(1)} ${o[1].toFixed(1)}L${at[0].toFixed(1)} ${at[1].toFixed(1)}" stroke="${COLOUR[id]}" stroke-width="3"/>${head(id, at)}`;
        }
        if (id === 'free' && at && !arrow) out += `<rect x="${(o[0] - 7).toFixed(1)}" y="${(o[1] - 7).toFixed(1)}" width="14" height="14" rx="2" fill="${INK}" stroke="#fff" stroke-width="2"/>`;
      }
      if (at) heads.set(id, at);
      el.hidden = !at && !(g?.handle && el === holding);
      el.title = HELP[op][id === 'free' ? 0 : id === 'z' ? 2 : 1];
      if (at) el.style.transform = `translate(${at[0]}px, ${at[1]}px) translate(-50%, -50%)`;
    }
    if (g && !g.handle && g.way && c) {
      const u = axis(g.way, g.compass);
      const far = 400 * pixel(c);
      if (g.op === 'turn') { const r = ring(c, u); out += stroke(Array.from({ length: 48 }, (_, i) => line(ringPoint(c, r, g!.arm, i * 7.5), ringPoint(c, r, g!.arm, (i + 1) * 7.5))).join(''), COLOUR[g.way], 2); }
      out += stroke(line([c[0] - u[0] * far, c[1] - u[1] * far, c[2] - u[2] * far], [c[0] + u[0] * far, c[1] + u[1] * far, c[2] + u[2] * far]), COLOUR[g.way], 1.5);
    }
    svg.innerHTML = out;

    const says = g ? sayMove() : cut ? { head: 'Couper autour', rest: cut.label, bad: '' } : slice ? { head: 'Couper par un plan', rest: slice.label, bad: '' } : tipAt ? { head: 'Couteau', rest: tipAt.label, bad: tipAt.bad ?? '' } : null;
    tip.hidden = !says;
    const by = g ? o : cut ? screen(between(ends(cut.key), cut.t)) : slice ? screen(slice.at) : tipAt ? screen(tipAt.p) : null;
    if (says && by) {
      tip.innerHTML = `<strong>${esc(says.head)}</strong><span>${esc(says.rest)}</span>${says.bad ? `<span class="fm-bad">${esc(says.bad)}</span>` : ''}`;
      const [w, hh] = [tip.offsetWidth, tip.offsetHeight];
      const x = by[0] + 26 + w > canvas.clientWidth - 8 ? by[0] - 26 - w : by[0] + 26;
      tip.style.transform = `translate(${Math.max(8, x)}px, ${Math.min(canvas.clientHeight - hh - 8, Math.max(8, by[1] + 22))}px)`;
    }
    next.hidden = !(pile && pile.list.length > 1 && !g && !cutting);
    if (!next.hidden) {
      next.textContent = `Suivant (${pile!.i + 1}/${pile!.list.length})`;
      if (o) next.style.transform = `translate(${Math.min(canvas.clientWidth - 150, Math.max(8, o[0] + 40))}px, ${Math.min(canvas.clientHeight - 56, Math.max(8, o[1] + 44))}px)`;
    }
  }
  function sayMove(): { head: string; rest: string; bad: string } {
    const { way, compass, by: value, typed, label, bad } = g!;
    const names = compass ? { x: 'X (est)', y: 'Y (nord)', z: 'Z' } : { x: 'X', y: 'Y', z: 'Z' };
    const front = way ? `${names[way]} · ` : '';
    const half = typed && typedNow() === null ? typed : null;
    if (g!.hold) return { head: `${half ?? signed(value).replace(op === 'extrude' ? '' : '+', '')} m`, rest: `${typed ? 'valeur tapée' : label || DOING[op]}${op === 'bevel' && cuts > 1 ? ` · ${cuts} facettes` : ''}`, bad: bad ?? '' };
    if (op === 'turn') return { head: `${front}${half ?? deg(value)}`, rest: typed ? 'valeur tapée' : 'Tourner', bad: bad ?? '' };
    if (op === 'scale') {
      // How long it becomes says more than how many times.
      const u = way && axis(way, compass);
      const long = (s: Solid) => { const k = g!.verts.map((i) => (u ? times(s.v[i], u) : 0)); return Math.max(...k) - Math.min(...k); };
      const size = u ? `${m2(long(g!.from))} → ${m2(long(solid!))} m` : 'Échelle';
      return { head: `${front}× ${half ?? value.toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 3 })}`, rest: size, bad: bad ?? '' };
    }
    const by = way ? signed(value) : m2(value);
    return { head: `${front}${half ?? by} m`, rest: typed && !way ? 'X, Y ou Z ?' : typed ? 'valeur tapée' : label || 'Déplacer', bad: bad ?? '' };
  }
  function refresh(): void {
    root.classList.toggle('table', large());
    paint();
    h.changed();
  }
  const undraw = stage.onDraw(() => { if (block) paint(); });

  return {
    enter, leave, key, why, plain, setKind, setOp, begin, step, exact, reach, flatten, otherFold, again, link, weld, remove, point, count, split, turnRail, setCuts, setAcross, setCutting, setBoxing,
    on: () => !!block,
    focus: () => canvas.focus({ preventScroll: true }),
    loop: () => { if (solid && !g && kind === 'edge' && picked.size) pick([...picked].flatMap((k) => loopOf(solid!, k)).filter((k, i, l) => l.indexOf(k) === i), false); },
    level: () => { if (solid && !g && kind !== 'face' && picked.size) pick(sameHeight(solid, kind, picked), false); },
    tell: (why: string) => h.say(why, true),
    setMany: (x: boolean) => { many = x; h.changed(); },
    setThrough: (x: boolean) => { through = x; refresh(); },
    state: () => ({
      on: !!block, kind, op, needs: Object.fromEntries((['turn', 'scale', 'extrude', 'inset', 'bevel', 'slide'] as const).map((o) => [o, block ? needs(o) : null])) as Record<Exclude<Op, 'move'>, string | null>,
      last: lately() && { cuts: last!.cuts, ask: last!.ask, unit: last!.unit, value: last!.value }, room: !!block && !!solid && !g && !!block.shape && roomAbove(block, solid), fold: !!foldPicked(), at: solid && picked.size ? middle(verts().map(v)) : null, count: picked.size, many, through, boxing, cutting, across, cuts: rounded()?.cuts ?? cuts, round: !!rounded(), ways: op === 'slide' && block ? (g ? g.rails : ways()).length : 0, moving: !!g, facts: facts(),
      canUndo: model.canUndo(), canRedo: model.canRedo(), block, free: !!block?.shape, volume: solid ? volumeOf(solid) : 0, solid, picked: [...picked],
    }),
    /** Where a point of the shape is on the page (browser tests). */
    pixel: (p: P3) => { const q = screen(p); const b = canvas.getBoundingClientRect(); return q && [b.left + q[0], b.top + q[1]]; },
    dispose() {
      clearTimeout(looking);
      unsub();
      undraw();
      canvas.removeEventListener('pointerdown', onDown, { capture: true });
      canvas.removeEventListener('pointermove', onMove);
      canvas.removeEventListener('pointerup', onUp);
      canvas.removeEventListener('pointercancel', onCancel);
      canvas.removeEventListener('pointerleave', onLeave);
      canvas.removeEventListener('contextmenu', onMenu);
      root.remove();
    },
  };
}
