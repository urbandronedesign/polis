/** The maps on the ground, walls and roofs of the 3D view. Colours are not lit, so they match the legend exactly. */

import * as THREE from 'three';
import type { Stage3D } from '../volume/scene3d';
import { classIn, isGap, valueIn, type Scale, type View } from './classes';
import type { Group } from './engine';
import type { Receivers } from './receivers';
import type { SentLayer as Sent } from './worker';

export interface Hit { group: Group; value: number; calm: number | null; p: [number, number, number]; n: [number, number, number] }

interface Shown { key: string; layer: Sent; r: Receivers; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; tex: THREE.DataTexture; /** Altitudes on screen. */ laid: Float32Array }

export function createLayer3D(stage: Stage3D) {
  const root = new THREE.Group();
  root.name = 'simulation';
  stage.scene.add(root);
  /** Cells already received, by key: the calculation sends them once. */
  const known = new Map<string, Receivers>();
  const shown = new Map<Group, Shown>();
  let datum = stage.datum();
  let scale: Scale | null = null;
  let view: View = 'avec';
  const rgb = new Map<string, [number, number, number]>();
  const colour = (hex: string) => {
    let c = rgb.get(hex);
    if (!c) rgb.set(hex, (c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number]));
    return c;
  };

  const valueOf = (l: Sent, i: number): number => valueIn(l, view, i);
  /** Once the earth is moved, the ground's cells are read where they then are; without the project, where they were. */
  const movedIn = (l: Sent) => (view === 'avec' || isGap(view) ? l.moved : null);
  function lay(s: Shown): void {
    const from = movedIn(s.layer)?.position ?? s.r.mesh.position;
    if (s.laid === from) return;
    s.laid = from;
    const at = s.mesh.geometry.attributes.position;
    for (let i = 0; i < at.count; i++) at.setY(i, from[3 * i + 2] - datum);
    at.needsUpdate = true;
    // Kept by three.js from the first pointer on.
    s.mesh.geometry.boundingSphere = null;
  }

  function paint(s: Shown): void {
    const data = s.tex.image.data as Uint8Array;
    const { texels } = s.r;
    for (let i = 0; i < texels.length; i++) {
      let v = texels[i] < 0 ? NaN : valueOf(s.layer, texels[i]);
      // A ground cell half under a building has no value: it takes its neighbour's, so that no gap runs along the walls.
      if (Number.isNaN(v) && s.layer.group === 'sol') for (const j of [i - 1, i + 1, i - s.r.w, i + s.r.w]) if (j >= 0 && j < texels.length && !Number.isNaN(valueOf(s.layer, j))) { v = valueOf(s.layer, j); break; }
      if (Number.isNaN(v) || !scale) { data[4 * i + 3] = 0; continue; }
      const [r, g, b] = colour(scale.colours[classIn(scale, v)]);
      data[4 * i] = r; data[4 * i + 1] = g; data[4 * i + 2] = b; data[4 * i + 3] = 255;
    }
    s.tex.needsUpdate = true;
  }

  function drop(g: Group): void {
    const s = shown.get(g);
    if (!s) return;
    root.remove(s.mesh);
    s.mesh.geometry.dispose();
    s.mesh.material.dispose();
    s.tex.dispose();
    shown.delete(g);
  }

  function build(l: Sent, r: Receivers): Shown {
    const { position, uv, index } = r.mesh;
    const at = new Float32Array(position.length);
    for (let i = 0; i < at.length; i += 3) { at[i] = position[i]; at[i + 1] = position[i + 2] - datum; at[i + 2] = -position[i + 1]; }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(at, 3));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    if (index) geo.setIndex(new THREE.BufferAttribute(index, 1));
    const tex = new THREE.DataTexture(new Uint8Array(4 * r.w * r.h), r.w, r.h);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = tex.minFilter = THREE.NearestFilter;
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    root.add(mesh);
    return { key: l.key, layer: l, r, mesh, tex, laid: position };
  }

  /** Where the pointer is on something solid. The trees are looked through. */
  function pick(x: number, y: number): Hit | null {
    if (!shown.size) return null;
    const b = stage.canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), stage.camera);
    const mine = ray.intersectObjects([...shown.values()].map((s) => s.mesh), false)[0];
    if (!mine?.uv) return null;
    const solid: THREE.Object3D[] = [];
    stage.scene.traverseVisible((o) => { if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh) && o.castShadow) solid.push(o); });
    ray.far = mine.distance - 0.3;
    if (ray.intersectObjects(solid, false).length) return null;
    for (const [group, s] of shown) {
      if (s.mesh !== mine.object) continue;
      const i = s.r.texels[Math.min(s.r.h - 1, Math.floor(mine.uv.y * s.r.h)) * s.r.w + Math.min(s.r.w - 1, Math.floor(mine.uv.x * s.r.w))];
      const v = i < 0 ? NaN : valueOf(s.layer, i);
      if (Number.isNaN(v)) return null;
      const three = (a: Float32Array): [number, number, number] => [a[3 * i], a[3 * i + 1], a[3 * i + 2]];
      return { group, value: v, calm: s.layer.calm ? valueIn(s.layer.calm, view, i) : null, p: three(movedIn(s.layer)?.pos ?? s.r.pos), n: three(movedIn(s.layer)?.nrm ?? s.r.nrm) };
    }
    return null;
  }

  // The point being read, on top of everything.
  const dot = new THREE.Group();
  for (const [size, colour] of [[15, '#fcfbf8'], [10, '#1c1b16']] as const) {
    const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3));
    const m = new THREE.Points(g, new THREE.PointsMaterial({ color: colour, size, sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false }));
    m.renderOrder = 20 + (size === 10 ? 1 : 0);
    dot.add(m);
  }
  dot.visible = false;
  stage.scene.add(dot);

  return {
    /** False when cells are missing: the answer belongs to surroundings since replaced. */
    show(layers: Sent[], s: Scale, v: View): boolean {
      scale = s;
      view = v;
      for (const l of layers) if (l.receivers) known.set(l.key, l.receivers);
      if (layers.some((l) => !known.has(l.key))) return false;
      const z = stage.datum();
      if (z !== datum) { for (const g of [...shown.keys()]) drop(g); datum = z; }
      for (const g of [...shown.keys()]) if (!layers.some((l) => l.group === g)) drop(g);
      for (const l of layers) {
        let now = shown.get(l.group);
        if (now?.key !== l.key) {
          drop(l.group);
          now = build(l, known.get(l.key)!);
          shown.set(l.group, now);
        }
        now.layer = l;
        lay(now);
        // Walls that are not there in this view have nothing to show.
        now.mesh.visible = v === 'avec' || !!(v.endsWith('actuel') ? l.current : l.before);
        paint(now);
      }
      for (const k of known.keys()) if (k.startsWith('projet') && !layers.some((l) => l.key === k)) known.delete(k);
      stage.render();
      return true;
    },
    cells: (key: string) => known.get(key) ?? null,
    /** The surroundings change: their cells too. */
    forget(): void { known.clear(); },
    hide(): void {
      for (const g of [...shown.keys()]) drop(g);
      dot.visible = false;
      stage.render();
    },
    pick,
    mark(p: [number, number, number] | null): void {
      dot.visible = !!p;
      if (p) dot.position.set(p[0], p[2] - stage.datum(), -p[1]);
      stage.render();
    },
    /** For browser tests. */
    shown: () => [...shown.entries()].map(([g, s]) => ({ group: g, key: s.key, cells: s.layer.values.length, pixels: [s.r.w, s.r.h] })),
    dispose(): void {
      for (const g of [...shown.keys()]) drop(g);
      stage.scene.remove(root, dot);
      for (const m of dot.children as THREE.Points[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    },
  };
}
