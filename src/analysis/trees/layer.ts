/** Trees on the model: full when seen, an outline when hidden; the sight lines, one name a species, and the edge of the canopy. */

import * as THREE from 'three';
import type { Poly } from '../../context/geo';
import type { Pt } from '../../volume/frame';
import type { Stage3D } from '../../volume/scene3d';
import { groundAt, HALF, type Ground } from '../../volume/site3d';
import { hidden, rayAt } from '../facades/layer';
import type { V3 } from '../views/engine';
import type { Target } from './seen';

export const SEEN = '#3f7d4f';
export const CANOPY = '#1f5c2b';
const SIGHT = '#1f3b63';
const TURN = 28;

export interface Scene {
  targets: Target[];
  /** Index in `targets`. */
  seen: number[];
  hidden: number[];
  eyes: V3[];
  sights: [V3, V3][];
  labels: { at: V3; text: string }[];
  canopy: Poly | null;
  ground: Ground | null;
  flat: number;
  dark: boolean;
}

export function createTrees3D(stage: Stage3D) {
  const root = new THREE.Group();
  root.name = 'arbres-vus';
  stage.scene.add(root);
  const waste: { dispose(): void }[] = [];
  /** Crowns of the workshop put away while ours are drawn. */
  let away: THREE.Object3D[] = [];
  let touch: { mesh: THREE.InstancedMesh; of: number[] }[] = [];
  const keep = <T extends { dispose(): void }>(x: T): T => { waste.push(x); return x; };

  function drop(): void {
    root.clear();
    touch = [];
    for (const w of waste.splice(0)) w.dispose();
  }
  function crownsOfStage(show: boolean): void {
    if (show) { for (const o of away) o.visible = true; away = []; return; }
    stage.scene.traverse((o) => {
      // The trunk stays: it also marks the trees of unknown size.
      if (o instanceof THREE.InstancedMesh && o.userData.trees && o.visible && o.geometry.type !== 'CylinderGeometry') { o.visible = false; away.push(o); }
    });
  }
  const segments = (pairs: number[], colour: string, over: boolean, order: number, opacity = 1): void => {
    if (!pairs.length) return;
    const geo = keep(new THREE.BufferGeometry());
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pairs, 3));
    const l = new THREE.LineSegments(geo, keep(new THREE.LineBasicMaterial({ color: colour, depthTest: !over, transparent: opacity < 1, opacity, toneMapped: false })));
    l.renderOrder = order;
    root.add(l);
  };
  function eggs(list: number[], targets: Target[], solid: boolean): void {
    if (!list.length) return;
    const mat = keep(solid ? new THREE.MeshLambertMaterial({ color: SEEN, flatShading: true }) : new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    const mesh = keep(new THREE.InstancedMesh(keep(new THREE.IcosahedronGeometry(1, 2)), mat, list.length));
    const m = new THREE.Matrix4();
    const y0 = stage.datum();
    list.forEach((k, i) => { const { c, r, half } = targets[k]; mesh.setMatrixAt(i, m.makeScale(r, half, r).setPosition(c[0], c[2] - y0, -c[1])); });
    mesh.computeBoundingSphere();
    root.add(mesh);
    touch.push({ mesh, of: list });
  }
  function label(at: V3, text: string): void {
    const cv = document.createElement('canvas');
    const g = cv.getContext('2d')!;
    const font = '600 34px "Segoe UI", system-ui, sans-serif';
    g.font = font;
    [cv.width, cv.height] = [Math.ceil(g.measureText(text).width) + 28, 52];
    g.font = font;
    g.fillStyle = '#fcfbf8';
    g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = SEEN;
    g.lineWidth = 4;
    g.strokeRect(2, 2, cv.width - 4, cv.height - 4);
    g.fillStyle = '#1c1b16';
    g.textBaseline = 'middle';
    g.fillText(text, 14, 27);
    const map = keep(new THREE.CanvasTexture(cv));
    map.colorSpace = THREE.SRGBColorSpace;
    const s = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map, depthTest: false, sizeAttenuation: false, toneMapped: false })));
    // Same size on the screen at any distance.
    s.scale.set((0.026 * cv.width) / cv.height, 0.026, 1);
    s.position.set(at[0], at[2] - stage.datum(), -at[1]);
    s.renderOrder = 40;
    root.add(s);
  }

  return {
    show(s: Scene): void {
      drop();
      crownsOfStage(false);
      const y0 = stage.datum();
      const put = ([x, y, z]: V3): [number, number, number] => [x, z - y0, -y];
      eggs(s.seen, s.targets, true);
      eggs(s.hidden, s.targets, false);
      const rims: number[] = [];
      for (const k of s.hidden) {
        const { c, r, half } = s.targets[k];
        const at = (ring: number, i: number): V3 => {
          const [u, v] = [Math.cos((2 * Math.PI * i) / TURN), Math.sin((2 * Math.PI * i) / TURN)];
          return ring === 0 ? [c[0] + r * u, c[1] + r * v, c[2]] : ring === 1 ? [c[0] + r * u, c[1], c[2] + half * v] : [c[0], c[1] + r * u, c[2] + half * v];
        };
        for (let ring = 0; ring < 3; ring++) for (let i = 0; i < TURN; i++) rims.push(...put(at(ring, i)), ...put(at(ring, i + 1)));
      }
      segments(rims, s.dark ? '#e8e2d2' : '#4a4638', false, 6);
      const trunks: number[] = [];
      for (const k of [...s.seen, ...s.hidden]) { const { c, half } = s.targets[k]; trunks.push(...put([c[0], c[1], c[2] - half]), ...put([c[0], c[1], s.ground ? groundAt(s.ground, [c[0], c[1]]) : s.flat])); }
      segments(trunks, '#7a6a4f', false, 5);
      segments(s.sights.flatMap(([a, b]) => [...put(a), ...put(b)]), s.dark ? '#9cc4f5' : SIGHT, true, 20, 0.75);

      if (s.eyes.length) {
        const geo = keep(new THREE.BufferGeometry());
        geo.setAttribute('position', new THREE.Float32BufferAttribute(s.eyes.flatMap(put), 3));
        for (const [size, colour, order] of [[10, '#fcfbf8', 30], [6, '#1c1b16', 31]] as const) {
          const p = new THREE.Points(geo, keep(new THREE.PointsMaterial({ color: colour, size, sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false })));
          p.renderOrder = order;
          root.add(p);
        }
      }
      if (s.canopy) {
        const on = (p: Pt): V3 => [p[0], p[1], (s.ground ? groundAt(s.ground, p) : s.flat) + 0.35];
        const edge: number[] = [];
        for (const r of [s.canopy.ring, ...s.canopy.holes]) r.forEach((a, i) => {
          const b = r[(i + 1) % r.length];
          if (Math.max(Math.abs(a[0]), Math.abs(a[1]), Math.abs(b[0]), Math.abs(b[1])) < HALF - 1) edge.push(...put(on(a)), ...put(on(b)));
        });
        segments(edge, s.dark ? '#8fd6a0' : CANOPY, false, 4);
      }
      for (const l of s.labels) label(l.at, l.text);
      stage.render();
    },
    /** Index in `targets` of the crown under a point of the page, unless a building stands before it. */
    pick(x: number, y: number): number | null {
      const ray = rayAt(stage, x, y);
      const hit = ray.intersectObjects(touch.map((t) => t.mesh), false)[0];
      if (!hit || hit.instanceId === undefined || hidden(stage, ray, hit.distance - 0.3)) return null;
      return touch.find((t) => t.mesh === hit.object)?.of[hit.instanceId] ?? null;
    },
    hide(): void { drop(); crownsOfStage(true); stage.render(); },
    dispose(): void { drop(); crownsOfStage(true); stage.scene.remove(root); },
  };
}
