/**
 * « Recul dessiné » in the 3D view (a trial, off at the start; design/pages/workshop.md): a hatched strip on the real ground,
 * the part of the volumes that stands too near, one label per limit, and the limit in height of the one that is touched.
 * Dashed: the exercise. Solid: a rule of the PLU that the person confirmed. Not determined: words, and nothing drawn.
 */

import * as THREE from 'three';
import { el } from '../ui/dom';
import { lowOf, type Block } from './blocks';
import type { Pt } from './frame';
import { emptyGroup, fromPositions } from './mesh3d';
import type { Model } from './model';
import { blockGeometry } from './pitch-geo';
import { fieldOf, gapsOf, parallel, TEST, wordsOf, type Ask, type Field } from './recul';
import type { Stage3D } from './scene3d';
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

export function createRecul(stage: Stage3D, model: Model, parcel: Pt[], ground: THREE.Material, ink: { limit: THREE.Color; missing: THREE.Color; pale: THREE.Color }, asked: () => Ask[]) {
  const shared = { rcField: { value: null as THREE.Texture | null }, rcBox: { value: new THREE.Vector4(0, 0, 1, 1) }, rcOn: { value: 0 }, rcNeed: { value: 3 }, rcFirm: { value: 0 }, rcLow: { value: 0 }, rcPale: { value: ink.pale } };
  /** Keeps the light, the shadows and the cut of three's own material. */
  const patch = (m: THREE.Material, rcInk: THREE.Color, code: string, key: string) => {
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, shared, { rcInk: { value: rcInk } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 rcAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nrcAt = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${READ}`).replace('#include <color_fragment>', `#include <color_fragment>\n${code}`);
    };
    m.customProgramCacheKey = () => key;
    m.needsUpdate = true;
  };
  patch(ground, ink.limit, GROUND, 'recul-sol');
  const paint = new THREE.MeshLambertMaterial();
  patch(paint, ink.missing, BUILT, 'recul-manque');
  const veil = new THREE.MeshBasicMaterial({ color: ink.limit, transparent: true, opacity: 0.26, side: THREE.DoubleSide, depthWrite: false });
  const dash = new THREE.LineDashedMaterial({ color: ink.limit, dashSize: 0.8, gapSize: 0.45 });
  const solid = new THREE.LineBasicMaterial({ color: ink.limit });
  const group = new THREE.Group();
  stage.scene.add(group);
  const over = el('div', { class: 'rc', hidden: true });
  stage.host.append(over);

  let field: { of: string; f: Field } | null = null;
  let chosen: number | null = null;
  let hidden = true;
  let last: [Block[], boolean, number | undefined] = [[], true, undefined];
  const tags = new Map<number, HTMLButtonElement>();

  /** `less`: for each limit, what is taken off the distance: all of it for a fixed rule, nothing for one that grows with the height. */
  function measure(less: Map<number, number>): void {
    const of = `${[...less]} ${parcel}`;
    if (field?.of === of) return;
    const f = fieldOf(parcel, less);
    field = { of, f };
    shared.rcField.value?.dispose();
    const t = new THREE.DataTexture(Uint16Array.from(f.data, (v) => THREE.DataUtils.toHalfFloat(v)), f.n, f.n, THREE.RGFormat, THREE.HalfFloatType);
    t.minFilter = t.magFilter = THREE.LinearFilter;
    t.needsUpdate = true;
    shared.rcField.value = t;
    shared.rcBox.value.set(f.x0, f.y0, f.w, f.h);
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
    const v = (p: Pt, z: number) => new THREE.Vector3(p[0], z, -p[1]);
    const rim = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([...rows.map((r) => v(r[0], r[2])), ...rows.reverse().map((r) => v(r[1], r[2]))]), firm ? solid : dash);
    rim.computeLineDistances();
    group.add(sheet, rim);
  }

  /** `quiet`: another drawing is beside, or a picture is being made. `but`: the volume whose shape is being edited, drawn elsewhere. */
  function update(blocks: Block[], quiet: boolean, but: number | undefined): void {
    last = [blocks, quiet, but];
    emptyGroup(group);
    const p = model.project;
    const asks = quiet ? [] : asked();
    const sides = asks.map((a) => a.side);
    hidden = !asks.length;
    const set = asks.filter((a) => a.need);
    const firm = asks.some((a) => a.who !== TEST);
    shared.rcOn.value = set.length ? 1 : 0;
    shared.rcFirm.value = firm ? 1 : 0;
    over.hidden = hidden;
    if (hidden) return;
    if (set.length) measure(new Map(set.map((a) => [a.side, firm ? a.need!(0) : 0])));
    const gaps = gapsOf(blocks, parcel, asks);
    const base = p.baseZ - stage.datum() + lowOf(blocks);
    shared.rcLow.value = base;
    // The exercise has the same width on every side: the one the highest point asks for.
    const high = Math.max(0, ...gaps.map((g) => g.high));
    shared.rcNeed.value = firm ? 0 : Math.max(3, ...gaps.map((g) => g.need));
    if (gaps.some((g) => wordsOf(g).bad)) for (const b of blocks) {
      if (b.id === but) continue;
      // The same walls as on screen, so the same depth: painted over them, under the lines of the floors.
      const m = new THREE.Mesh(blockGeometry(b.roof ? { ...b, roof: undefined } : b, p.baseZ - stage.datum(), false), paint);
      m.receiveShadow = true;
      m.renderOrder = 0.5;
      group.add(m);
    }
    const held = set.find((a) => a.side === chosen);
    if (!held) chosen = null;
    else lean(held.side, held.need!, firm, base, high);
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
    if (hidden) return;
    const [W, H] = [stage.host.clientWidth, stage.host.clientHeight];
    const put: { x: number; y: number; w: number; h: number }[] = [];
    for (const [i, t] of tags) {
      const { a, b, out } = edge(parcel, i);
      const v = new THREE.Vector3((a[0] + b[0]) / 2 + out[0] * 5, model.project.baseZ - stage.datum(), -(a[1] + b[1]) / 2 - out[1] * 5).project(stage.camera);
      t.style.visibility = Math.abs(v.z) < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 ? '' : 'hidden';
      if (t.style.visibility) continue;
      const [w, h] = [t.offsetWidth, t.offsetHeight];
      const x = Math.max(8, Math.min(W - w - 8, ((v.x + 1) / 2) * W - w / 2));
      // Above the hint and the credit of the map.
      let y = Math.max(8, Math.min(H - h - 84, ((1 - v.y) / 2) * H - h / 2));
      for (const q of [...put].sort((p, r) => p.y - r.y)) if (Math.abs(q.x - x) < Math.max(q.w, w) && y < q.y + q.h + 8 && q.y < y + h + 8) y = q.y + q.h + 8;
      put.push({ x, y, w, h });
      t.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    }
  }
  const stop = stage.onDraw(place);

  return {
    update,
    dispose(): void {
      stop();
      emptyGroup(group);
      stage.scene.remove(group);
      over.remove();
      shared.rcField.value?.dispose();
      for (const m of [paint, veil, dash, solid]) m.dispose();
    },
  };
}
