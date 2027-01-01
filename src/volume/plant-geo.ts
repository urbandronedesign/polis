/** The student's trees in the 3D views. Blue like the project, with a ring on the ground: never taken for the existing ones. */

import * as THREE from 'three';
import type { Pt } from './frame';
import type { Tree } from './maquette';
import { dropGroup, treeMeshes } from './maquette-scene';
import type { Model } from './model';
import type { Block } from './blocks';
import { plantsOf, standing, treeOf, type Plant } from './plant';
import { groundAt, type Ground } from './site3d';
import { planterOf } from './plant-tool';
import { colour, type Stage3D } from './scene3d';

export const PLANT_CROWN = '#7fa3bd';
export const PLANT_LINE = '#2f5170';

/** Crowns, trunks, then a ring at the size of each crown lying on the ground. `z0`: altitude drawn at y = 0. */
export function plantMeshes(trees: Tree[], ground: Ground | null, z0: number, winter: boolean): THREE.Group {
  const group = treeMeshes(trees, ground, z0, { essences: false, pick: null, winter, tint: PLANT_CROWN });
  if (!trees.length) return group;
  const pos: number[] = [];
  const at = ([x, y]: Pt): [number, number, number] => [x, (ground ? groundAt(ground, [x, y]) - z0 : 0) + 0.12, -y];
  for (const t of trees) {
    const r = t.crown?.radius ?? 0.5;
    const p = Array.from({ length: 33 }, (_, i) => at([t.at[0] + r * Math.cos((i * Math.PI) / 16), t.at[1] + r * Math.sin((i * Math.PI) / 16)]));
    for (let i = 0; i < 32; i++) pos.push(...p[i], ...p[i + 1]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  group.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: PLANT_LINE })));
  return group;
}

/** Round the foot of the tree picked, and seen through what stands before it: a crown hides a ring under it. */
function pickedMark(t: Tree, ground: Ground | null, z0: number): THREE.Mesh {
  const r = Math.max(0.6, t.crown?.radius ?? 0.5) + 0.15;
  const ring = new THREE.Mesh(new THREE.RingGeometry(r, r + 0.35, 48), new THREE.MeshBasicMaterial({ color: colour('--marginal'), side: THREE.DoubleSide, depthTest: false, transparent: true }));
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(t.at[0], (ground ? groundAt(ground, t.at) - z0 : 0) + 0.15, -t.at[1]);
  ring.renderOrder = 5;
  return ring;
}

/** The same trees as plain shapes, one by one, for a view that is not drawn by three.js. The group is used up. */
export function baked(group: THREE.Group): { geo: THREE.BufferGeometry; colour: string; lines: boolean; alpha: number }[] {
  const out: ReturnType<typeof baked> = [];
  const m = new THREE.Matrix4();
  for (const o of group.children) {
    const mat = (o as THREE.Mesh).material as THREE.MeshLambertMaterial;
    if (!mat?.colorWrite) continue; // bare crowns, and shadows of branches: nothing to see
    if (o instanceof THREE.InstancedMesh) {
      const flat = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      const c = new THREE.Color();
      for (let i = 0; i < o.count; i++) {
        o.getMatrixAt(i, m);
        const geo = flat.clone().applyMatrix4(m);
        geo.computeVertexNormals();
        if (o.instanceColor) o.getColorAt(i, c); else c.copy(mat.color);
        out.push({ geo, colour: `#${c.getHexString()}`, lines: false, alpha: mat.transparent ? mat.opacity : 1 });
      }
      flat.dispose();
    } else if (o instanceof THREE.LineSegments) out.push({ geo: o.geometry.clone(), colour: `#${(o.material as THREE.LineBasicMaterial).color.getHexString()}`, lines: true, alpha: 1 });
  }
  dropGroup(group);
  return out;
}

/**
 * The trees in the workshop's 3D view, in a layer of their own: they are there in « Étude » as in « Maquette ».
 * `update` before the view redraws its shadows (scene.update).
 */
export function createPlantLayer(stage: Stage3D, model: Model, ground: (mine: boolean) => Ground | null, beside: () => { blocks: Block[]; plants: Plant[] } | null = () => null) {
  const mine = new THREE.Group();
  const other = new THREE.Group();
  other.visible = false;
  const mark3 = new THREE.Group();
  stage.scene.add(mine, other, mark3);
  const planter = planterOf(model);
  let marked = '';
  let winter = false;
  let absent = false;
  const seen = new Map<THREE.Group, string>();
  const same = new Map<Plant, number>();
  /** Numbers for lists of trees, so that nothing is rebuilt while a volume is dragged elsewhere. */
  const mark = (p: Plant): number => { if (!same.has(p)) { if (same.size > 5000) same.clear(); same.set(p, ++count); } return same.get(p)!; };
  let count = 0;
  function fill(g: THREE.Group, plants: Plant[]): boolean {
    const land = plants.length ? ground(g === mine) : null;
    // Their foot, not the ground itself: it is another one at every step of a volume that slides.
    const key = `${winter} ${stage.datum()} ${plants.map((p) => `${mark(p)}:${land ? groundAt(land, p.at).toFixed(2) : ''}`).join()}`;
    if (seen.get(g) === key) return false;
    seen.set(g, key);
    dropGroup(g);
    if (plants.length) g.add(...plantMeshes(plants.map(treeOf), land, stage.datum(), winter).children);
    return true;
  }
  function update(): void {
    const p = model.project;
    const v = beside();
    const a = fill(mine, absent ? [] : standing(plantsOf(p), p.blocks));
    const b = fill(other, v ? standing(v.plants, v.blocks) : []);
    const c = pointOut(absent ? undefined : standing(plantsOf(p), p.blocks).find((t) => t.id === planter.picked));
    if (a || b || c) stage.render();
  }
  function pointOut(t: Plant | undefined): boolean {
    const land = t ? ground(true) : null;
    const key = t ? `${mark(t)} ${stage.datum()} ${land ? groundAt(land, t.at).toFixed(2) : ''}` : '';
    if (key === marked) return false;
    marked = key;
    dropGroup(mark3);
    if (t) mark3.add(pickedMark(treeOf(t), land, stage.datum()));
    return true;
  }
  const unpick = planter.subscribe(() => update());
  const unside = stage.onSide((project) => { mine.visible = mark3.visible = project; other.visible = !project; });
  update();
  return {
    update,
    setWinter(on: boolean): void { if (on !== winter) { winter = on; update(); } },
    /** The view shows the site without the project. */
    setAbsent(on: boolean): void { if (on !== absent) { absent = on; planter.setAbsent(on); update(); } },
    dispose(): void {
      unside();
      unpick();
      planter.setAbsent(false);
      dropGroup(mark3);
      dropGroup(mine);
      dropGroup(other);
      stage.scene.remove(mine, other, mark3);
    },
  };
}
