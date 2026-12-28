/** What is seen, laid on the model: ground, walls and roofs in one colour, the limit at eye level, and where the eye stands. */

import * as THREE from 'three';
import type { Pt } from '../../volume/frame';
import type { Stage3D } from '../../volume/scene3d';
import { groundAt, HALF, type Ground } from '../../volume/site3d';
import type { Cells } from '../facades/cells';
import { createCells3D } from '../facades/layer';
import type { Seen, V3 } from './engine';
import { INK } from './look';

export function createView3D(stage: Stage3D) {
  const walls = createCells3D(stage, 'vues-murs');
  const root = new THREE.Group();
  root.name = 'vues';
  stage.scene.add(root);
  let soil: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  let of: { ground: Ground | null; flat: number; datum: number } | null = null;
  const eye = new THREE.Group();
  eye.visible = false;
  root.add(eye);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 1, 8), new THREE.MeshBasicMaterial({ color: '#1c1b16', toneMapped: false }));
  eye.add(mast);
  for (const [size, colour, order] of [[19, '#fcfbf8', 30], [13, '#1c1b16', 31]] as const) {
    const m = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0], 3)),
      new THREE.PointsMaterial({ color: colour, size, sizeAttenuation: false, depthTest: false, transparent: true, toneMapped: false }));
    m.renderOrder = order;
    eye.add(m);
  }
  function drop(): void {
    if (!soil) return;
    root.remove(soil);
    soil.geometry.dispose();
    soil.material.map?.dispose();
    soil.material.dispose();
    soil = null;
  }
  /** A sheet that follows the terrain, a little over it. */
  function sheet(ground: Ground | null, flat: number, datum: number): THREE.BufferGeometry {
    const n = ground?.n ?? 2;
    const step = (2 * HALF) / (n - 1);
    const geo = new THREE.PlaneGeometry(2 * HALF, 2 * HALF, n - 1, n - 1).rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const at: Pt = [-HALF + (i % n) * step, HALF - Math.floor(i / n) * step];
      p.setY(i, (ground ? groundAt(ground, at) : flat) - datum + 0.15);
    }
    return geo;
  }
  return {
    show(s: Seen, cells: Cells | null, at: V3, ground: Ground | null, flat: number): void {
      const datum = stage.datum();
      if (!soil || of?.ground !== ground || of.flat !== flat || of.datum !== datum || (soil.material.map!.image as { width: number }).width !== s.soil.n) {
        drop();
        const tex = new THREE.DataTexture(new Uint8Array(4 * s.soil.n ** 2), s.soil.n, s.soil.n);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.magFilter = tex.minFilter = THREE.LinearFilter; // with alphaTest: a smooth edge, not squares
        soil = new THREE.Mesh(sheet(ground, flat, datum), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.75, alphaTest: 0.375, depthWrite: false, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
        root.add(soil);
        of = { ground, flat, datum };
      }
      const c = [1, 3, 5].map((i) => parseInt(INK.seen.slice(i, i + 2), 16));
      const data = (soil.material.map!.image as { data: Uint8Array }).data;
      s.soil.seen.forEach((v, i) => { data.set([c[0], c[1], c[2], v ? 255 : 0], 4 * i); });
      soil.material.map!.needsUpdate = true;
      const lit = s.walls.seen;
      walls.show(new Map(cells && !s.coarse ? [['murs', { tri: cells.tri, of: cells.of, colour: (i: number) => (lit[i] ? INK.seen : null) }]] : []));
      // The limit at eye level: dashed at the edge of the model, where the view does not end.
      const { from, step, far, end, closed } = s.level;
      const skip = s.coarse ? 1 : 2;
      const p = (i: number): V3 => { const a = ((from + i * step) * Math.PI) / 180; return [at[0] + Math.sin(a) * far[i], at[1] + Math.cos(a) * far[i], at[2]]; };
      const pairs: number[] = [];
      for (let i = 0, k = 0; i + (closed ? 0 : skip) < far.length; i += skip, k++) {
        const j = (i + skip) % far.length;
        if ((end[i] === 0 || end[i] === 5) && k % 4 > 1) continue;
        pairs.push(...p(i), ...p(j));
      }
      walls.outline(Float32Array.from(pairs));
      const foot = (ground ? groundAt(ground, [at[0], at[1]]) : flat) - datum;
      const up = at[2] - datum;
      mast.scale.y = Math.max(0.1, up - foot);
      mast.position.y = -(up - foot) / 2;
      eye.position.set(at[0], up, -at[1]);
      eye.visible = true;
      stage.render();
    },
    /** The place chosen, before the answer. */
    hide(): void { drop(); walls.hide(); eye.visible = false; stage.render(); },
    dispose(): void {
      drop();
      walls.dispose();
      stage.scene.remove(root);
      for (const m of eye.children as (THREE.Mesh | THREE.Points)[]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
    },
  };
}
