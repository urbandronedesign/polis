/**
 * « Recul dessiné » in the 3D view (a trial, off at the start; design/pages/workshop.md): a hatched strip on the real ground,
 * the part of the volumes that stands too near, one label per limit, and the limit in height of the one that is touched.
 * Dashed: the exercise. Solid: a rule of the PLU that the person confirmed. Not determined: words, and nothing drawn.
 */

import * as THREE from 'three';
import { el } from '../ui/dom';
import { wallsOf, type Bay } from './bays';
import { lowOf, topOf, type Block } from './blocks';
import { freeSpot, type Box } from './free-spot';
import type { Pt } from './frame';
import { emptyGroup, fromPositions } from './mesh3d';
import type { Model } from './model';
import { blockGeometry, wallGeometry } from './pitch-geo';
import { CLOSE, fieldOf, gapsOf, parallel, TEST, wallGap, wordsOf, type Ask, type Field } from './recul';
import type { Stage3D } from './scene3d';
import { axes, type Cut } from './section';
import { edge } from './shape';

const READ = `uniform sampler2D rcField; uniform vec4 rcBox; uniform float rcOn; uniform float rcNeed; uniform float rcFirm; uniform float rcLow; uniform vec3 rcInk; uniform vec3 rcPale; varying vec3 rcAt;
vec2 rcDist() { return texture2D(rcField, (vec2(rcAt.x, -rcAt.z) - rcBox.xy) / rcBox.zw).rg; }
float rcLine(float u, float half_) { float w = max(fwidth(u), 0.001); return (1.0 - smoothstep(half_, half_ + w, abs(fract(u) - 0.5))) * (1.0 - smoothstep(0.25, 0.6, w)); }`;
const GROUND = `if (rcOn > 0.5) {
  vec2 f = rcDist();
  if (f.y > 0.0 && f.x < rcNeed) diffuseColor.rgb = mix(diffuseColor.rgb, rcInk, max(0.14, 0.75 * rcLine((rcAt.x + rcAt.z) * 0.8, 0.12)));
  if (f.y > 0.0 && abs(f.x - rcNeed) < max(0.07, fwidth(f.x)) && (rcFirm > 0.5 || fract((rcAt.x - rcAt.z) * 0.45) < 0.62)) diffuseColor.rgb = rcInk;
}`;
const BUILT = `if (rcDist().x >= (rcFirm > 0.5 ? 0.0 : max(3.0, (rcAt.y - rcLow) * 0.5)) - 0.01) discard;
diffuseColor.rgb = mix(rcInk, rcPale, 0.6 * rcLine((rcAt.x + rcAt.y + rcAt.z) * 0.8, 0.13));`;

/** One wall before one limit, for a rule that only speaks of some walls. */
const WALL = `vec2 p = vec2(rcAt.x, -rcAt.z); vec2 d = rcB - rcA; float t = clamp(dot(p - rcA, d) / dot(d, d), 0.0, 1.0);
float off = distance(p, rcA + t * d); if (dot(p - rcA, rcOut) > 0.0 && t > 0.0 && t < 1.0) off = -off;
if (off >= rcFar - 0.01) discard;
diffuseColor.rgb = mix(rcInk, rcPale, 0.6 * rcLine((rcAt.x + rcAt.y + rcAt.z) * 0.8, 0.13));`;
/** While walls are being marked: windows drawn on them, so the kind shows without its colour. 0 large, 1 small, 2 none. */
const BAYS_GLSL = `vec2 c = vec2(fract(rcU.x / (rcKind > 0.5 ? 1.8 : 3.0)) * (rcKind > 0.5 ? 1.8 : 3.0), fract(rcU.y / rcFloor) * rcFloor);
bool glass = rcKind < 0.5 ? c.x > 0.5 && c.x < 2.5 && c.y > 0.5 && c.y < min(2.4, rcFloor - 0.3) : rcKind < 1.5 && c.x > 0.6 && c.x < 1.2 && c.y > 1.3 && c.y < min(2.0, rcFloor - 0.3);
diffuseColor.rgb = glass ? rcGlass : rcKind > 1.5 ? mix(rcPale, rcGlass, 0.35 * rcLine((rcU.x + rcU.y) * 0.9, 0.05)) : rcPale;`;

export function createRecul(stage: Stage3D, model: Model, parcel: Pt[], ground: THREE.Material, ink: { limit: THREE.Color; missing: THREE.Color; pale: THREE.Color; glass: THREE.Color }, asked: () => Ask[], marking: () => Bay | null = () => null, cut: () => Cut | null = () => null) {
  const shared = { rcField: { value: null as THREE.Texture | null }, rcBox: { value: new THREE.Vector4(0, 0, 1, 1) }, rcOn: { value: 0 }, rcNeed: { value: 3 }, rcFirm: { value: 0 }, rcLow: { value: 0 }, rcPale: { value: ink.pale } };
  /** Keeps the light, the shadows and the cut of three's own material. */
  const patch = (m: THREE.Material, rcInk: THREE.Color, code: string, key: string, own: Record<string, THREE.IUniform> = {}, more = '') => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { rcInk: { value: rcInk } }, own);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 rcAt;${more.includes('rcU') ? 'attribute vec2 rcUv; varying vec2 rcU;' : ''}`).replace('#include <begin_vertex>', `#include <begin_vertex>\nrcAt = (modelMatrix * vec4(transformed, 1.0)).xyz;${more.includes('rcU') ? 'rcU = rcUv;' : ''}`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${READ}${more}`).replace('#include <color_fragment>', `#include <color_fragment>\n${code}`);
    };
    m.customProgramCacheKey = () => key;
    m.needsUpdate = true;
  };
  patch(ground, ink.limit, GROUND, 'recul-sol');
  const paint = new THREE.MeshLambertMaterial();
  /** Of the rules that speak of the whole building. */
  const wide = { value: null as THREE.Texture | null };
  patch(paint, ink.missing, BUILT, 'recul-manque', { rcField: wide });
  const near = new Map<number, THREE.MeshLambertMaterial>();
  const nearOf = (side: number, far: number): THREE.Material => {
    let m = near.get(side);
    if (!m) {
      const { a, b, out } = edge(parcel, side);
      const rcFar = { value: far };
      m = new THREE.MeshLambertMaterial();
      patch(m, ink.missing, WALL, 'recul-mur', { rcA: { value: new THREE.Vector2(...a) }, rcB: { value: new THREE.Vector2(...b) }, rcOut: { value: new THREE.Vector2(...out) }, rcFar }, 'uniform vec2 rcA; uniform vec2 rcB; uniform vec2 rcOut; uniform float rcFar;');
      m.userData.far = rcFar;
      near.set(side, m);
    }
    (m.userData.far as { value: number }).value = far;
    return m;
  };
  const floor = { value: 3 };
  const shown = Object.fromEntries((['main', 'other', 'blind'] as const).map((k, i) => {
    const m = new THREE.MeshLambertMaterial();
    patch(m, ink.missing, BAYS_GLSL, 'recul-baies', { rcKind: { value: i }, rcGlass: { value: ink.glass }, rcFloor: floor }, 'varying vec2 rcU; uniform float rcKind; uniform float rcFloor; uniform vec3 rcGlass;');
    return [k, m];
  })) as Record<Bay, THREE.MeshLambertMaterial>;
  const veil = new THREE.MeshBasicMaterial({ color: ink.limit, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false, depthTest: false });
  // Seen through the volumes: on a narrow parcel the limit stands inside them.
  const dash = new THREE.LineDashedMaterial({ color: ink.limit, dashSize: 0.8, gapSize: 0.45, depthTest: false });
  const solid = new THREE.LineBasicMaterial({ color: ink.limit, depthTest: false });
  const group = new THREE.Group();
  /** Where the limit that is held meets the section. */
  const met = new THREE.Group();
  stage.scene.add(group, met);
  let held3: { rows: [Pt, Pt, number][]; firm: boolean } | null = null;
  const over = el('div', { class: 'rc', hidden: true });
  stage.host.append(over);

  const fields = new Map<string, { f: Field; t: THREE.Texture }>();
  let chosen: number | null = null;
  let hidden = true;
  let last: [Block[], boolean, number | undefined] = [[], true, undefined];
  const tags = new Map<number, HTMLButtonElement>();

  /** `less`: for each limit, what is taken off the distance: all of it for a fixed rule, nothing for one that grows with the height. */
  function measure(less: Map<number, number>): THREE.Texture {
    const of = `${[...less]}`;
    const old = fields.get(of);
    if (old) return old.t;
    const f = fieldOf(parcel, less);
    const t = new THREE.DataTexture(Uint16Array.from(f.data, (v) => THREE.DataUtils.toHalfFloat(v)), f.n, f.n, THREE.RGFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    // The ground's and the building's: two are in use at most.
    if (fields.size > 3) { const [k, v] = [...fields][0]; v.t.dispose(); fields.delete(k); }
    fields.set(of, { f, t });
    shared.rcBox.value.set(f.x0, f.y0, f.w, f.h);
    return t;
  }

  /** From the ground to a little above the volumes. The exercise: upright to 6 m, then leaning in. */
  function lean(side: number, need: (high: number) => number, firm: boolean, base: number, high: number): void {
    const faces: number[] = [];
    const rows: [Pt, Pt, number][] = [];
    const top = Math.max(high, 6) + 1.5;
    for (let h = 0; ; h = Math.min(top, h < 6 ? 6 : h + 0.5)) {
      const s = parallel(parcel, side, need(h));
      if (!s) break;
      rows.push([...s, base + h]);
      if (h >= top) break;
    }
    const at = ([x, y]: Pt, z: number) => [x, z, -y];
    for (let i = 1; i < rows.length; i++) {
      const [[a, b, y0], [c, d, y1]] = [rows[i - 1], rows[i]];
      faces.push(...at(a, y0), ...at(b, y0), ...at(d, y1), ...at(a, y0), ...at(d, y1), ...at(c, y1));
    }
    if (!faces.length) return;
    const sheet = new THREE.Mesh(fromPositions(faces), veil);
    sheet.renderOrder = 3;
    const v = (p: Pt, z: number) => new THREE.Vector3(p[0], z, -p[1]);
    const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([...rows.map((r) => v(r[0], r[2])), ...rows.reverse().map((r) => v(r[1], r[2]))]), firm ? solid : dash);
    rim.computeLineDistances();
    rim.renderOrder = 4;
    group.add(sheet, rim);
    held3 = { rows, firm };
    cross();
  }
  /** Before the line of the cut, below zero; behind it, above. */
  const behind = (c: Cut): ((p: Pt) => number) => { const { look } = axes(c); return (p: Pt) => (p[0] - c.a[0]) * look[0] + (p[1] - c.a[1]) * look[1]; };
  function cross(): void {
    emptyGroup(met);
    const c = cut();
    if (!c || !held3) return;
    const side = behind(c);
    const points = held3.rows.flatMap(([a, b, z]) => {
      const [p, q] = [side(a), side(b)];
      if (p > 0 === q > 0) return [];
      const k = p / (p - q);
      return [new THREE.Vector3(a[0] + k * (b[0] - a[0]), z, -(a[1] + k * (b[1] - a[1])))];
    });
    if (points.length < 2) return;
    const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), held3.firm ? solid : dash);
    line.computeLineDistances();
    line.renderOrder = 4;
    met.add(line);
  }
  /** What the section leaves of a limit; null when it is taken away. */
  function left(i: number): [Pt, Pt] | null {
    const { a, b } = edge(parcel, i);
    const c = cut();
    if (!c) return [a, b];
    const side = behind(c);
    const [p, q] = [side(a), side(b)];
    if (p <= 0 && q <= 0) return null;
    if (p > 0 && q > 0) return [a, b];
    const k = p / (p - q);
    const m: Pt = [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
    return p > 0 ? [a, m] : [m, b];
  }

  /** Windows on the walls that were marked, in metres along and up each wall. */
  function drawBays(blocks: Block[], but: number | undefined): void {
    const y = model.project.baseZ - stage.datum();
    floor.value = blocks[0]?.floorH ?? 3;
    for (const b of blocks) if (b.id !== but) for (const w of wallsOf(b)) {
      if (!w.kind) continue;
      const g = wallGeometry(b, y, w.face);
      const at = g.attributes.position;
      const along = w.rings[0].map((q) => -q[0] * w.out[1] + q[1] * w.out[0]);
      const from = Math.min(...along);
      g.setAttribute('rcUv', new THREE.Float32BufferAttribute(Array.from({ length: at.count }, (_, i) => [-at.getX(i) * w.out[1] - at.getZ(i) * w.out[0] - from, at.getY(i) - y - b.from]).flat(), 2));
      const m = new THREE.Mesh(g, shown[w.kind]);
      m.receiveShadow = true;
      m.renderOrder = 0.5;
      group.add(m);
    }
  }

  /** `quiet`: another drawing is beside, or a picture is being made. `but`: the volume whose shape is being edited, drawn elsewhere. */
  function update(blocks: Block[], quiet: boolean, but: number | undefined): void {
    last = [blocks, quiet, but];
    emptyGroup(group);
    emptyGroup(met);
    held3 = null;
    const p = model.project;
    const asks = quiet ? [] : asked();
    const say = quiet ? null : marking();
    if (say) drawBays(blocks, but);
    const sides = asks.map((a) => a.side);
    hidden = !asks.length;
    const set = asks.filter((a) => a.need);
    const firm = asks.some((a) => a.who !== TEST);
    shared.rcOn.value = set.length ? 1 : 0;
    shared.rcFirm.value = firm ? 1 : 0;
    // The walls must be free to be touched: the panel says the same in the meantime.
    over.hidden = hidden || !!say;
    if (hidden) return;
    const less = (l: Ask[]) => new Map(l.map((a) => [a.side, firm ? a.need!(0) : 0]));
    const whole = set.filter((a) => !a.on);
    if (whole.length) wide.value = measure(less(whole));
    if (set.length) shared.rcField.value = measure(less(set));
    const gaps = gapsOf(blocks, parcel, asks);
    const base = p.baseZ - stage.datum() + lowOf(blocks);
    shared.rcLow.value = base;
    // The exercise has the same width on every side: the one the highest point asks for.
    const high = Math.max(0, ...gaps.map((g) => g.high));
    shared.rcNeed.value = firm ? 0 : Math.max(3, ...gaps.map((g) => g.need));
    // The windows are being said: nothing red over them.
    if (!say) for (const a of set) if (a.on) for (const b of blocks) if (b.id !== but) for (const w of wallsOf(b)) {
      const has = w.kind && a.on.includes(w.kind) ? wallGap(w, parcel, a.side) : null;
      if (has === null || a.need!(0) - has <= CLOSE) continue;
      const m = new THREE.Mesh(wallGeometry(b, p.baseZ - stage.datum(), w.face), nearOf(a.side, a.need!(0)));
      m.receiveShadow = true;
      m.renderOrder = 0.5;
      group.add(m);
    }
    if (!say && whole.some((a) => gaps.some((g) => g.side === a.side && wordsOf(g).bad))) for (const b of blocks) {
      if (b.id === but) continue;
      // The same walls as on screen, so the same depth: painted over them, under the lines of the floors.
      const m = new THREE.Mesh(blockGeometry(b.roof ? { ...b, roof: undefined } : b, p.baseZ - stage.datum(), false), paint);
      m.receiveShadow = true;
      m.renderOrder = 0.5;
      group.add(m);
    }
    const held = set.find((a) => a.side === chosen);
    if (!held) chosen = null;
    else lean(held.side, held.need!, firm, base, Math.max(high, ...blocks.map((b) => topOf(b) - lowOf(blocks))));
    for (const [i, t] of tags) if (!sides.includes(i)) { t.remove(); tags.delete(i); }
    for (const a of asks) {
      const i = a.side;
      let t = tags.get(i);
      if (!t) {
        t = el('button', { class: 'rc-tag', type: 'button', onclick: () => {
          chosen = chosen === i ? null : i;
          update(...last);
          stage.render();
        } });
        tags.set(i, t);
        over.append(t);
      }
      const g = gaps.find((k) => k.side === i);
      const w = g ? wordsOf(g) : !a.need ? { short: 'Non déterminé', long: `${a.who} : aucune règle retenue`, bad: false }
        : { short: 'Aucun volume', long: `${a.who} : ${a.need(0).toFixed(2).replace('.', ',')} m au moins`, bad: false };
      t.title = a.title ?? (a.need ? 'Montrer la limite de ce côté' : 'Retenez une règle dans l’étape « Règles »');
      t.disabled = !a.need;
      t.classList.toggle('firm', firm && !!a.need);
      t.classList.toggle('bad', w.bad);
      t.setAttribute('aria-pressed', String(chosen === i));
      t.replaceChildren(el('strong', {}, w.short), el('span', {}, w.long));
    }
  }

  function place(): void {
    if (hidden || gone) return;
    const [W, H] = [stage.host.clientWidth, stage.host.clientHeight];
    // Little height is left when the section is open: the figure alone, the rest in the label that is touched.
    over.classList.toggle('tight', !!cut());
    const host = stage.host.getBoundingClientRect();
    /** What must stay readable or free to be touched: levels of the ground, handles of the section, tools and their hint, credit. */
    const put: Box[] = [...stage.host.querySelectorAll<HTMLElement>('.tr-level, .vc-handles button, .vw-tools > *, .vw-credit')].flatMap((t) => {
      const r = t.getBoundingClientRect();
      return r.width && r.height ? [{ x: r.left - host.left, y: r.top - host.top, w: r.width, h: r.height }] : [];
    });
    // Nor over the limit that is shown, or the line of the section.
    const c = cut();
    const dot = (p: Pt, z: number) => {
      if (c && behind(c)(p) < -0.01) return;
      const v = new THREE.Vector3(p[0], z, -p[1]).project(stage.camera);
      if (v.z < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1) put.push({ x: ((v.x + 1) / 2) * W - 2, y: ((1 - v.y) / 2) * H - 2, w: 4, h: 4 });
    };
    if (held3) {
      const rows = held3.rows;
      for (const [a, b, z] of [rows[0], rows[rows.length - 1]]) for (let k = 0; k <= 12; k++) dot([a[0] + ((b[0] - a[0]) * k) / 12, a[1] + ((b[1] - a[1]) * k) / 12], z);
      rows.slice(1).forEach(([a, b, z], i) => { for (let k = 0, [p, q, y] = rows[i], n = Math.max(1, Math.ceil((z - y) / 2)); k < n; k++) for (const [s, t] of [[p, a], [q, b]]) dot([s[0] + ((t[0] - s[0]) * k) / n, s[1] + ((t[1] - s[1]) * k) / n], y + ((z - y) * k) / n); });
    }
    if (c) {
      const { at, length } = axes(c);
      for (let k = 0; k <= 40; k++) {
        const q = at((length * k) / 40);
        dot(q, model.project.baseZ - stage.datum());
      }
    }
    for (const [i, t] of tags) {
      const s = left(i);
      const { out } = edge(parcel, i);
      const v = s && new THREE.Vector3((s[0][0] + s[1][0]) / 2 + out[0] * 5, model.project.baseZ - stage.datum(), -(s[0][1] + s[1][1]) / 2 - out[1] * 5).project(stage.camera);
      t.style.visibility = v && Math.abs(v.z) < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 ? '' : 'hidden';
      if (!v || t.style.visibility) continue;
      const [w, h] = [t.offsetWidth, t.offsetHeight];
      const at = freeSpot(((v.x + 1) / 2) * W - w / 2, ((1 - v.y) / 2) * H - h / 2, w, h, W, H, put);
      put.push({ ...at, w, h });
      t.style.transform = `translate(${Math.round(at.x)}px, ${Math.round(at.y)}px)`;
    }
  }
  let gone = false;
  // Once every other label of this image is in its place.
  const stop = stage.onDraw(() => queueMicrotask(place));

  return {
    update,
    /** The section moved. */
    cross,
    /** The wall of this volume a ray meets first; null: a roof, or none. */
    wallAt(ray: THREE.Raycaster, id: number): number | null {
      const b = model.project.blocks.find((x) => x.id === id);
      if (!b) return null;
      const m = new THREE.Mesh(undefined, new THREE.MeshBasicMaterial());
      let best: { face: number; d: number } | null = null;
      for (const w of wallsOf(b)) {
        m.geometry = wallGeometry(b, model.project.baseZ - stage.datum(), w.face);
        const d = ray.intersectObject(m, false)[0]?.distance;
        m.geometry.dispose();
        if (d !== undefined && (!best || d < best.d)) best = { face: w.face, d };
      }
      m.material.dispose();
      return best && best.face;
    },
    dispose(): void {
      gone = true;
      stop();
      emptyGroup(group);
      emptyGroup(met);
      stage.scene.remove(group, met);
      over.remove();
      for (const f of fields.values()) f.t.dispose();
      for (const m of [paint, veil, dash, solid, ...near.values(), ...Object.values(shown)]) m.dispose();
    },
  };
}
