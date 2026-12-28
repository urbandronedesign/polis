/** Lines, bands and posts laid on the ground of the model, over the workshop's own. Shared by the three analyses of this family. */

import * as THREE from 'three';
import type { Pt } from '../../volume/frame';
import { dropGroup } from '../../volume/maquette-scene';
import { GROUND_ORDER, type Stage3D } from '../../volume/scene3d';
import { groundAt, HALF, type Ground, type Site3D } from '../../volume/site3d';
import { createWalls, type Walls } from './walls';

export interface Band { pts: Pt[]; closed?: boolean; color: string; /** Metres. */ width: number; /** Seen through buildings. */ over?: boolean }
export interface Post { at: Pt; color: string; tall: number }

const LIMIT = HALF - 2;
const inside = (p: Pt) => Math.max(Math.abs(p[0]), Math.abs(p[1])) < LIMIT;

export function createOverlay(stage: Stage3D) {
  const root = new THREE.Group();
  root.name = 'analyse-forme';
  stage.scene.add(root);
  let made: THREE.Material[] = [];
  let ground: Ground | null = null;
  let site: Site3D | null = null;
  let walls: Walls | null = null;
  const height = (p: Pt) => (ground ? groundAt(ground, p) : stage.datum()) - stage.datum();

  function clear(): void {
    dropGroup(root);
    root.clear();
    made.forEach((m) => m.dispose());
    made = [];
  }
  const paint = (color: string, over = false) => {
    const m = new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, depthTest: !over, depthWrite: false, transparent: over, opacity: over ? 0.85 : 1, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    made.push(m);
    return m;
  };
  function band({ pts, closed, color, width, over }: Band): void {
    // A point every 4 m, so that the band follows the ground.
    const line = (closed ? [...pts, pts[0]] : pts);
    const fine: Pt[] = [];
    line.forEach((p, i) => {
      if (!i) return void fine.push(p);
      const q = line[i - 1];
      const n = Math.max(1, Math.ceil(Math.hypot(p[0] - q[0], p[1] - q[1]) / 4));
      for (let k = 1; k <= n; k++) fine.push([q[0] + ((p[0] - q[0]) * k) / n, q[1] + ((p[1] - q[1]) * k) / n]);
    });
    const pos: number[] = [];
    for (let i = 1; i < fine.length; i++) {
      const [a, b] = [fine[i - 1], fine[i]];
      if (!inside(a) || !inside(b)) continue;
      const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const [ux, uy] = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
      const h = width / 2;
      const corner = (p: Pt, way: number, end: number) => { const q: Pt = [p[0] + uy * h * way + ux * end, p[1] - ux * h * way + uy * end]; return [q[0], height(q) + 0.25, -q[1]]; };
      const [p, q, r, s] = [corner(a, 1, -h * 0.4), corner(a, -1, -h * 0.4), corner(b, 1, h * 0.4), corner(b, -1, h * 0.4)];
      pos.push(...p, ...q, ...r, ...r, ...q, ...s);
    }
    if (!pos.length) return;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const m = new THREE.Mesh(g, paint(color, over));
    m.renderOrder = over ? 5 : GROUND_ORDER + 0.3;
    root.add(m);
  }
  function post({ at, color, tall }: Post): void {
    if (!inside(at)) return;
    const y = height(at);
    const dark = paint('#1c1b16');
    dark.polygonOffset = false;
    dark.depthWrite = true;
    const head = paint(color);
    head.polygonOffset = false;
    head.depthWrite = true;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, tall, 6).translate(at[0], y + tall / 2, -at[1]), dark);
    const ball = new THREE.Mesh(new THREE.SphereGeometry(2, 14, 10).translate(at[0], y + tall, -at[1]), head);
    root.add(stick, ball);
  }

  return {
    set(now: Site3D | null, bands: Band[], posts: Post[] = []): void {
      clear();
      ground = now?.ground ?? null;
      if (now !== site) walls = null;
      site = now;
      bands.forEach(band);
      posts.forEach(post);
      stage.render();
    },
    clear(): void { clear(); stage.render(); },
    /** Point of the plan under a pixel of the page: on a roof, the point of the building touched, not the street behind it. */
    pick(clientX: number, clientY: number): Pt | null {
      const box = stage.canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((clientX - box.left) / box.width) * 2 - 1, 1 - ((clientY - box.top) / box.height) * 2), stage.camera);
      const { origin: o, direction: d } = ray.ray;
      walls ??= site ? createWalls(site.neighbours) : null;
      for (let s = 0; s < 1500; s += 1) {
        const p: Pt = [o.x + d.x * s, -(o.z + d.z * s)];
        if (!inside(p)) continue;
        const y = o.y + d.y * s;
        const z = height(p);
        if (y > z + 80) continue;
        if (y <= z) return p;
        const i = walls?.at(p) ?? -1;
        if (i >= 0 && y <= z + (site!.neighbours[i].height ?? 0)) return p;
      }
      return null;
    },
    dispose(): void { clear(); stage.scene.remove(root); },
  };
}
export type Overlay = ReturnType<typeof createOverlay>;
