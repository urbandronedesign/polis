/**
 * The drawn volumes inside the Cesium scene. They are the workshop's own meshes,
 * placed at the parcel, so both views show exactly the same thing; and the tools
 * aim at those meshes, never at Google's tiles.
 */

import type * as CesiumNS from 'cesium';
import * as THREE from 'three';
import { grounded, ringsOf, topOf, type Block } from '../volume/blocks';
import type { Frame } from '../volume/frame';
import { flatFace, loop, wallFace } from '../volume/mesh3d';
import { blockGeometry, blockLines, roofGeometry } from '../volume/pitch-geo';
import type { Pick } from '../volume/model';
import { idsOf } from '../volume/ops';
import { baked } from '../volume/plant-geo';
import { edge } from '../volume/shape';
import type { Mark, Stage } from '../volume/tools3d';
import { solidMesh } from '../volume/forme/mesh';
import type { Solid } from '../volume/forme/solid';
import type { Eye } from './form-stage';
import { groundMesh } from './ground';

type Cesium = typeof CesiumNS;
export type Layer = ReturnType<typeof createLayer>;

const FACE = '#F4F1E9';
const LINE = '#2F5170';
/** The other volumes while one is changed by its corners. */
const BEHIND = '#B9B4A6';
const PICKED = '#E0A100';
const GROUND = '#CFC8B8';
const RIM = '#A89F8B';

export function createLayer(C: Cesium, viewer: CesiumNS.Viewer, frame: Frame) {
  const { scene, camera } = viewer;
  const canvas = scene.canvas;
  const control = scene.screenSpaceCameraController;
  // Google's tiles carry their own light; ours needs one that does not depend on the hour.
  const place = (h: number) => C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(frame.lon0, frame.lat0, h));
  let matrix = place(0);
  let inverse = C.Matrix4.inverseTransformation(matrix, new C.Matrix4());
  const light = scene.light;
  scene.light = new C.DirectionalLight({
    direction: C.Cartesian3.normalize(C.Matrix4.multiplyByPointAsVector(matrix, new C.Cartesian3(0.45, 0.75, -0.9), new C.Cartesian3()), new C.Cartesian3()), intensity: 2,
  });

  const solid = scene.primitives.add(new C.PrimitiveCollection()) as CesiumNS.PrimitiveCollection;
  const ground = scene.primitives.add(new C.PrimitiveCollection()) as CesiumNS.PrimitiveCollection;
  const marks = scene.primitives.add(new C.PrimitiveCollection()) as CesiumNS.PrimitiveCollection;
  const woods = scene.primitives.add(new C.PrimitiveCollection()) as CesiumNS.PrimitiveCollection;
  let trees: () => THREE.Group | null = () => null;
  let meshes: THREE.Mesh[] = [];
  let last: { blocks: Block[]; pick: Pick | null; form: { id: number; solid: Solid } | null } = { blocks: [], pick: null, form: null };

  /** three (x east, y up, z south) → the parcel's own axes (east, north, up). */
  function geometry(g: THREE.BufferGeometry, lines: boolean): CesiumNS.Geometry {
    const turn = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) => {
      const out = new Float64Array(a.count * 3);
      for (let i = 0; i < a.count; i++) out.set([a.getX(i), -a.getZ(i), a.getY(i)], i * 3);
      return out;
    };
    const p = turn(g.attributes.position);
    const attributes = new C.GeometryAttributes();
    attributes.position = new C.GeometryAttribute({ componentDatatype: C.ComponentDatatype.DOUBLE, componentsPerAttribute: 3, values: p });
    if (!lines) attributes.normal = new C.GeometryAttribute({ componentDatatype: C.ComponentDatatype.FLOAT, componentsPerAttribute: 3, values: Float32Array.from(turn(g.attributes.normal)) });
    return new C.Geometry({
      attributes, primitiveType: lines ? C.PrimitiveType.LINES : C.PrimitiveType.TRIANGLES,
      boundingSphere: C.BoundingSphere.fromVertices(Array.from(p)),
    });
  }

  /** Drawn in the same frame, unlike Cesium's entities, which are rebuilt in the background and flicker. */
  function add(to: CesiumNS.PrimitiveCollection, list: THREE.BufferGeometry[], colour: string, o: { lines?: boolean; alpha?: number; flat?: boolean; front?: boolean } = {}): void {
    list = list.filter((g) => g.attributes.position.count > 0); // a shape too thin to have a surface
    if (!list.length) return;
    const c = C.Color.fromCssColorString(colour).withAlpha(o.alpha ?? 1);
    to.add(new C.Primitive({
      asynchronous: false, allowPicking: false, modelMatrix: matrix,
      geometryInstances: list.map((g) => new C.GeometryInstance({ geometry: geometry(g, !!o.lines), attributes: { color: C.ColorGeometryInstanceAttribute.fromColor(c) } })),
      appearance: new C.PerInstanceColorAppearance({
        flat: !!(o.lines || o.flat), translucent: c.alpha < 1, faceForward: true,
        renderState: { depthTest: { enabled: !o.front }, cull: { enabled: false }, ...(c.alpha < 1 ? { depthMask: false, blending: C.BlendingState.ALPHA_BLEND } : {}) },
      }),
    }));
    list.forEach((g) => g.dispose());
  }

  const none = new THREE.Material();
  /** A closed line as separate segments. */
  const segments = (ring: [number, number][], y: number) => {
    const g = loop(ring, y, none).geometry;
    const open = g.attributes.position;
    const pos: number[] = [];
    for (let i = 0; i < open.count; i++) for (const k of [i, (i + 1) % open.count]) pos.push(open.getX(k), open.getY(k), open.getZ(k));
    g.dispose();
    return new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  };

  /** `form`: the volume that « Forme » holds, as it is in the hand. */
  function setVolumes(blocks: Block[], pick: Pick | null, form: typeof last.form = null): void {
    last = { blocks, pick, form };
    solid.removeAll();
    meshes.forEach((m) => m.geometry.dispose());
    const on = grounded(blocks);
    const held = form && solidMesh(form.solid, 0, none, none);
    meshes = blocks.map((b) => {
      const m = held && b.id === form.id ? held.mesh : new THREE.Mesh(blockGeometry(b, 0, !on.has(b.id)));
      m.userData.block = b.id;
      return m;
    });
    const of = (mine: boolean) => meshes.filter((m) => !form || (m.userData.block === form.id) === mine).map((m) => m.geometry.clone());
    add(solid, of(true), FACE);
    if (form) add(solid, of(false), BEHIND);
    add(solid, blocks.map((b) => (held && b.id === form.id ? held.edges : blockLines(b, 0, none)).geometry), LINE, { lines: true });
    for (const id of idsOf(pick)) {
      const b = blocks.find((x) => x.id === id);
      if (!pick || !b || pick.corner !== undefined) continue;
      const w = pick.wall === undefined ? null : edge(ringsOf(b)[pick.ring ?? 0], pick.wall);
      const [z0, z1] = pick.level === undefined ? [b.from, topOf(b)] : [b.from + pick.level * b.floorH, b.from + (pick.level + 1) * b.floorH];
      const out = 0.03; // just off the surface, so the two do not fight
      add(solid, [w ? wallFace([w.a[0] + w.out[0] * out, w.a[1] + w.out[1] * out], [w.b[0] + w.out[0] * out, w.b[1] + w.out[1] * out], z0, z1) : roofGeometry(b, 0, out)], PICKED, { flat: true });
    }
    scene.requestRender();
  }

  /** The student's own trees, made anew by `make` when the level changes. Same colour and look: one primitive. */
  function setTrees(make: () => THREE.Group | null): void {
    trees = make;
    woods.removeAll();
    const group = make();
    const looks = new Map<string, ReturnType<typeof baked>>();
    for (const b of group ? baked(group) : []) {
      const k = `${b.colour} ${b.lines} ${b.alpha}`;
      looks.set(k, [...(looks.get(k) ?? []), b]);
    }
    for (const list of looks.values()) add(woods, list.map((b) => b.geo), list[0].colour, { lines: list[0].lines, alpha: list[0].alpha });
    scene.requestRender();
  }

  /** Plain ground under what is hidden. `height`: metres above the building's lowest floor. */
  function setGround(areas: { outline: [number, number][]; holes: [number, number][][] }[], height: (p: [number, number]) => number): void {
    ground.removeAll();
    // Just under the floor, so the two do not fight.
    const { top, rim, under } = groundMesh(areas, (p) => height(p) - 0.05);
    add(ground, [top], GROUND, { flat: true });
    add(ground, [rim, under], RIM, { flat: true });
    scene.requestRender();
  }

  function show(list: Mark[]): void {
    marks.removeAll();
    const faces = list.flatMap((m) => (m.kind === 'wall' ? [wallFace(m.a, m.b, m.z0, m.z1)] : m.kind === 'flat' ? [flatFace(m.rings, m.z)] : []));
    const lines = list.flatMap((m) => (m.kind === 'outline' ? [segments(m.ring, m.z)]
      : m.kind === 'point' ? [segments([[m.p[0] - 0.25, m.p[1]], [m.p[0], m.p[1] - 0.25], [m.p[0] + 0.25, m.p[1]], [m.p[0], m.p[1] + 0.25]], m.z)] : []));
    add(marks, faces, PICKED, { flat: true, alpha: 0.45, front: true });
    add(marks, lines, PICKED, { lines: true, front: true });
    scene.requestRender();
  }

  const buttons = { rotate: control.rotateEventTypes, tilt: control.tiltEventTypes, zoom: control.zoomEventTypes, look: control.lookEventTypes };
  const { CameraEventType: E } = C;
  const toLocal = (v: CesiumNS.Cartesian3, point: boolean) => {
    const q = point ? C.Matrix4.multiplyByPoint(inverse, v, new C.Cartesian3()) : C.Matrix4.multiplyByPointAsVector(inverse, v, new C.Cartesian3());
    return new THREE.Vector3(q.x, q.z, -q.y);
  };

  const stage: Omit<Stage, 'model' | 'parcel' | 'hooks'> = {
    canvas, show,
    aim(ray, x, y) {
      const b = canvas.getBoundingClientRect();
      const r = camera.getPickRay(new C.Cartesian2(x - b.left, y - b.top));
      if (r) ray.set(toLocal(r.origin, true), toLocal(r.direction, false).normalize());
    },
    pixelSize(at) {
      const f = camera.frustum as CesiumNS.PerspectiveFrustum;
      return (2 * toLocal(camera.positionWC, true).distanceTo(at) * Math.tan((f.fovy ?? 1) / 2)) / Math.max(1, canvas.clientHeight);
    },
    volumes: () => meshes,
    context: () => [],
    base: () => 0,
    holdCamera(held) { control.enableInputs = !held; },
    drawButtons(on) {
      control.rotateEventTypes = on ? E.MIDDLE_DRAG : buttons.rotate;
      control.tiltEventTypes = on ? [E.RIGHT_DRAG, E.PINCH] : buttons.tilt;
      control.zoomEventTypes = on ? [E.WHEEL, E.PINCH] : buttons.zoom;
      control.lookEventTypes = on ? [] : buttons.look;
    },
  };

  return {
    stage,
    setVolumes,
    /** Cesium's camera, in the axes of the tools. */
    eye: (): Eye => ({
      at: toLocal(camera.positionWC, true), right: toLocal(camera.rightWC, false), up: toLocal(camera.upWC, false), ahead: toLocal(camera.directionWC, false),
      fovy: (camera.frustum as CesiumNS.PerspectiveFrustum).fovy ?? 1,
    }),
    setTrees,
    setGround,
    /** Ellipsoidal height of the building's lowest floor. */
    setBase(h: number) {
      matrix = place(h);
      inverse = C.Matrix4.inverseTransformation(matrix, new C.Matrix4());
      setVolumes(last.blocks, last.pick, last.form);
      setTrees(trees);
    },
    /** Ground point under a pixel of the page, on the given heights; null towards the sky. */
    onGround(x: number, y: number, height: (p: [number, number]) => number): [number, number] | null {
      const ray = new THREE.Raycaster();
      stage.aim(ray, x, y);
      const { origin: o, direction: d } = ray.ray;
      let p: [number, number] | null = null;
      for (let i = 0, z = 0; i < 5; i++) {
        const t = (z - o.y) / d.y;
        if (!(d.y < -0.02) || !(t > 0)) return null;
        p = [o.x + d.x * t, -(o.z + d.z * t)];
        z = height(p);
      }
      return p;
    },
    /** Where a point is on the page; null behind the camera. */
    screen(p: [number, number], up: number): [number, number] | null {
      const v = C.Matrix4.multiplyByPoint(matrix, new C.Cartesian3(p[0], p[1], up), new C.Cartesian3());
      const ahead = C.Cartesian3.dot(C.Cartesian3.subtract(v, camera.positionWC, new C.Cartesian3()), camera.directionWC);
      const q = ahead > 0.5 ? C.SceneTransforms.worldToWindowCoordinates(scene, v) : undefined;
      if (!q) return null;
      const b = canvas.getBoundingClientRect();
      return [b.left + q.x, b.top + q.y];
    },
    /** The same, for a point known to be in sight (browser tests). */
    pixel(p: [number, number], up: number): [number, number] { return this.screen(p, up)!; },
    dispose() {
      stage.drawButtons(false);
      stage.holdCamera(false);
      scene.light = light;
      scene.primitives.remove(solid);
      scene.primitives.remove(ground);
      scene.primitives.remove(marks);
      scene.primitives.remove(woods);
      meshes.forEach((m) => m.geometry.dispose());
    },
  };
}
