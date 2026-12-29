/** Draws a theme in the 3D view: a painted ground, coloured buildings, the district around. Knows nothing of panels. */

import * as THREE from 'three';
import { onPaper } from '../map-layers/capture';
import type { Klass } from '../context/classes';
import type { MapBuilding } from '../context/data';
import type { Pt } from '../volume/frame';
import { CARD } from '../volume/maquette';
import { boardMesh, dropGroup } from '../volume/maquette-scene';
import { colour, GROUND_ORDER, type Stage3D } from '../volume/scene3d';
import { sheetOf } from '../volume/sheet';
import { groundAt, HALF, type Ground } from '../volume/site3d';
import { facesOf, type Block } from './blocks';
import { hatchOf } from './legend';

/** Above the workshop's ground, under the transport lines. */
const ORDER = GROUND_ORDER + 0.1;
/** Side of a tile (m): the view and the pointer skip those they do not meet. */
const TILE = 250;
const KINDS = { diagonal: 1, cross: 2, horizontal: 3, dots: 4 } as const;
const MOST = 10;
/** Shadows of the wide view, m from the middle to a corner. */
const wideHalf = (half: number) => half * 1.45;

/** The light shades a colour but never past these: the lit roof is the colour of the legend. */
const SHADE = { ground: 0.86, roof: [0.95, 1], wall: [0.91, 0.95] };
const TONE = /* glsl */`
  vec3 dvW = vec3(0.2126, 0.7152, 0.0722);
  float dvLight = clamp((dot(outgoingLight, dvW) / max(dot(diffuseColor.rgb, dvW), 0.004) - 0.45) / 0.55, 0.0, 1.0);`;

export interface Look { classes: Klass[]; of(b: MapBuilding): string }
export type Hit = { at: Pt; on: 'sol' | 'bati'; far: number };

export function createLayer(stage: Stage3D) {
  const root = new THREE.Group();
  root.name = 'dataviz3d';
  const [floor, city, mark] = [new THREE.Group(), new THREE.Group(), new THREE.Group()];
  root.add(floor, city, mark);
  stage.scene.add(root);

  // --- materials -------------------------------------------------------------
  const u = {
    dvFill: { value: Array.from({ length: MOST }, () => new THREE.Color('#fff')) }, dvInk: { value: Array.from({ length: MOST }, () => new THREE.Color('#fff')) },
    dvKind: { value: new Array<number>(MOST).fill(0) }, dvPitch: { value: 3 }, dvWall: { value: new THREE.Color(CARD.block) }, dvRoof: { value: new THREE.Color(CARD.roof) },
  };
  const paint = new THREE.MeshLambertMaterial({ color: '#ffffff' });
  paint.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aClass;\nflat varying float vClass;\nvarying vec3 vAt;\nvarying vec3 vUp;')
      // Drawn a hair nearer along the line of sight: same pixels, never mixed with the same faces of the workshop.
      .replace('#include <project_vertex>', '#include <project_vertex>\nvClass = aClass;\nvAt = position;\nvUp = normal;\nmvPosition.xyz *= 0.9995;\ngl_Position = projectionMatrix * mvPosition;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      flat varying float vClass;\nvarying vec3 vAt;\nvarying vec3 vUp;
      uniform vec3 dvFill[${MOST}];\nuniform vec3 dvInk[${MOST}];\nuniform float dvKind[${MOST}];\nuniform float dvPitch;\nuniform vec3 dvWall;\nuniform vec3 dvRoof;
      float dvBand(float v, float w) { float d = abs(fract(v) - 0.5); float a = fwidth(v); return a > 0.7 ? w * 2.0 : 1.0 - smoothstep(w - a, w + a, d); }
      float dvHatch(float kind, vec2 q) {
        if (kind < 0.5) return 0.0;
        if (kind < 1.5) return dvBand(q.x + q.y, 0.15);
        if (kind < 2.5) return max(dvBand(q.x + q.y, 0.12), dvBand(q.x - q.y, 0.12));
        if (kind < 3.5) return dvBand(q.y, 0.16);
        float a = fwidth(q.x) + fwidth(q.y); return a > 1.0 ? 0.2 : 1.0 - smoothstep(0.26 - a * 0.5, 0.26 + a * 0.5, length(fract(q) - 0.5));
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        bool dvTop = vUp.y > 0.5;
        if (vClass < -0.5) diffuseColor.rgb = dvTop ? dvRoof : dvWall;
        else {
          int k = int(vClass + 0.5);
          vec2 q = (dvTop ? vAt.xz : vec2(dot(vAt.xz, normalize(vec2(-vUp.z, vUp.x) + 1e-5)), vAt.y)) / dvPitch;
          diffuseColor.rgb = mix(dvFill[k], dvInk[k], dvHatch(dvKind[k], q));
        }`)
      .replace('#include <opaque_fragment>', `${TONE}
        if (vClass > -0.5) outgoingLight = diffuseColor.rgb * mix(dvTop ? ${SHADE.roof[0]} : ${SHADE.wall[0]}, dvTop ? ${SHADE.roof[1].toFixed(1)} : ${SHADE.wall[1]}, dvLight);
        #include <opaque_fragment>`);
  };
  const draped = new THREE.MeshLambertMaterial({ color: '#ffffff', polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 });
  draped.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `${TONE}\noutgoingLight = diffuseColor.rgb * mix(${SHADE.ground}, 1.0, dvLight);\n#include <opaque_fragment>`);
  };
  const line = new THREE.LineBasicMaterial({ color: CARD.edge, transparent: true });
  line.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\nmvPosition.xyz *= 0.9985;\ngl_Position = projectionMatrix * mvPosition;');
  };
  const flat = (c: string) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, depthTest: false, depthWrite: false });
  const marks = { under: flat('#1c1b16'), over: flat('#ffd23f'), mast: new THREE.LineBasicMaterial({ color: '#1c1b16' }) };

  // --- ground ----------------------------------------------------------------
  let grounds: { near: Ground; far: Ground | null } | null = null;
  let texture: THREE.CanvasTexture | null = null;
  const halfOf = () => (grounds?.far ?? grounds?.near)?.half ?? HALF;
  const heightAt = (p: Pt): number => {
    if (!grounds) return 0;
    const { near, far } = grounds;
    return groundAt(!far || Math.max(Math.abs(p[0]), Math.abs(p[1])) <= near.half ? near : far, p);
  };
  /** `skip`: half side of the middle left to the finer ground; one more row of squares slips under it. */
  function sheet(g: Ground, half: number, z0: number, skip = 0): THREE.Mesh {
    const geo = skip ? around(g, half, z0, skip) : sheetOf(g, 0, g.half, half).translate(0, -z0, 0);
    const m = new THREE.Mesh(geo, draped);
    m.receiveShadow = true;
    m.renderOrder = ORDER;
    return m;
  }
  function around(g: Ground, half: number, z0: number, skip: number): THREE.BufferGeometry {
    const geo = new THREE.PlaneGeometry(2 * g.half, 2 * g.half, g.n - 1, g.n - 1).rotateX(-Math.PI / 2);
    const [pos, uv] = [geo.attributes.position, geo.attributes.uv];
    const step = (2 * g.half) / (g.n - 1);
    for (let i = 0; i < pos.count; i++) {
      const [x, y] = [pos.getX(i), -pos.getZ(i)];
      const r = Math.max(Math.abs(x), Math.abs(y));
      pos.setY(i, (Math.abs(r - skip) < 0.01 && grounds ? groundAt(grounds.near, [x, y]) : g.z[i] - (r < skip - 0.01 ? 1 : 0)) - z0);
      uv.setXY(i, 0.5 + x / (2 * half), 0.5 + y / (2 * half));
    }
    const all = geo.index!.array;
    const keep: number[] = [];
    for (let i = 0; i < all.length; i += 3) {
      const mid = [0, 1, 2].map((k) => [pos.getX(all[i + k]), pos.getZ(all[i + k])]);
      if (Math.max(Math.abs(mid.reduce((s, m) => s + m[0], 0) / 3), Math.abs(mid.reduce((s, m) => s + m[1], 0) / 3)) > skip - step) keep.push(all[i], all[i + 1], all[i + 2]);
    }
    geo.setIndex(keep);
    geo.computeVertexNormals();
    return geo;
  }
  const emptyOut = (g: THREE.Group) => { g.traverse((o) => { (o as THREE.Mesh).geometry?.dispose(); }); g.clear(); };

  function setGround(near: Ground, far: Ground | null): void {
    emptyOut(floor);
    grounds = { near, far };
    const z0 = stage.datum();
    // On the site its contour lines stay in sight; from afar they would stop at the old edge.
    draped.polygonOffsetFactor = far ? -1 : 0;
    floor.add(sheet(near, halfOf(), z0));
    if (far) {
      floor.add(sheet(far, halfOf(), z0, near.half));
      const side = boardMesh(far, z0);
      (side.material as THREE.Material).dispose();
      side.material = sides;
      floor.add(side);
    }
  }
  const sides = new THREE.MeshLambertMaterial({ color: CARD.side });
  function setPicture(c: HTMLCanvasElement): void {
    texture?.dispose();
    texture = new THREE.CanvasTexture(c);
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.anisotropy = 8;
    draped.map = texture;
    draped.needsUpdate = true;
  }

  // --- buildings -------------------------------------------------------------
  interface Span { b: Block; from: number; to: number }
  let tiles: { mesh: THREE.Mesh; spans: Span[]; own: boolean }[] = [];
  function setBlocks(all: Block[], card: boolean): void {
    emptyOut(city);
    tiles = [];
    const z0 = stage.datum();
    const by = new Map<string, Block[]>();
    for (const b of all) {
      const key = `${b.drawn ? 'site' : `${Math.floor(b.ring[0][0] / TILE)} ${Math.floor(b.ring[0][1] / TILE)}`}`;
      by.set(key, [...(by.get(key) ?? []), b]);
    }
    paint.shadowSide = card ? THREE.DoubleSide : null;
    const dark = colour('--paper').r < 0.4;
    u.dvWall.value.copy(card ? new THREE.Color(CARD.block) : colour(dark ? '--faint' : '--surface'));
    u.dvRoof.value.copy(card ? new THREE.Color(CARD.roof) : u.dvWall.value);
    for (const [key, list] of by) {
      const got = list.map((b) => facesOf(b, z0));
      const size = got.reduce((s, g) => s + g.faces.reduce((t, f) => t + f.length, 0), 0);
      const [pos, edges] = [new Float32Array(size), new Float32Array(got.reduce((s, g) => s + g.edges.length, 0))];
      const spans: Span[] = [];
      let [i, e] = [0, 0];
      got.forEach((g, k) => {
        const from = i / 3;
        for (const f of g.faces) { pos.set(f, i); i += f.length; }
        edges.set(g.edges, e);
        e += g.edges.length;
        spans.push({ b: list[k], from, to: i / 3 });
      });
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('aClass', new THREE.BufferAttribute(new Float32Array(size / 3).fill(-1), 1));
      geo.computeVertexNormals();
      const mesh = new THREE.Mesh(geo, paint);
      const own = key !== 'site';
      // The workshop's own blocks already cast these shadows.
      mesh.castShadow = own;
      mesh.receiveShadow = true;
      const lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(edges, 3)), line);
      lines.visible = own;
      mesh.visible = own;
      mesh.userData.edges = lines;
      city.add(mesh, lines);
      tiles.push({ mesh, spans, own });
    }
  }
  /** Null: buildings say nothing, and stay white. */
  function setLook(look: Look | null, pitch: number, veil: number): void {
    // White between coloured buildings, as on the main map; the card's own edge between white ones. Fainter from afar.
    line.color.set(look ? '#ffffff' : CARD.edge);
    line.opacity = grounds?.far ? 0.5 : look ? 0.75 : 1;
    look?.classes.forEach((c, i) => {
      u.dvFill.value[i].set(onPaper(c.fill, c.unknown ? 1 : veil));
      const h = hatchOf(c);
      u.dvInk.value[i].set(h?.color ?? '#ffffff');
      u.dvKind.value[i] = h ? KINDS[h.kind] : 0;
    });
    u.dvPitch.value = pitch;
    const index = new Map(look?.classes.map((c, i) => [c.id, i]));
    for (const { mesh, spans, own } of tiles) {
      const a = mesh.geometry.attributes.aClass as THREE.BufferAttribute;
      for (const s of spans) (a.array as Float32Array).fill(look ? index.get(s.b.of ? look.of(s.b.of) : 'inconnu') ?? -1 : -1, s.from, s.to);
      a.needsUpdate = true;
      mesh.visible = (mesh.userData.edges as THREE.Object3D).visible = own || !!look;
    }
  }

  // --- light -----------------------------------------------------------------
  const lights = new Map<THREE.DirectionalLight, { half: number; near: number; far: number; bias: number; wide: number }>();
  /** Beyond the site the workshop casts no shadow: the wide view asks its lights to reach further. Said again after each change of style. */
  function spread(half: number | null): void {
    for (const [l, w] of lights) {
      // Set anew by the workshop meanwhile: nothing to put back.
      if (l.parent && l.shadow.camera.right === w.wide) set(l, w.half, w.near, w.far, w.bias);
      lights.delete(l);
    }
    if (!half) return;
    stage.scene.traverse((o) => {
      if (!(o instanceof THREE.DirectionalLight) || !o.castShadow) return;
      const { right, near, far } = o.shadow.camera;
      const wide = wideHalf(half);
      lights.set(o, { half: right, near, far, bias: o.shadow.bias, wide });
      set(o, wide, -300, 1700, o.shadow.bias);
    });
  }
  function set(l: THREE.DirectionalLight, half: number, near: number, far: number, bias: number): void {
    Object.assign(l.shadow.camera, { left: -half, right: half, top: half, bottom: -half, near, far });
    l.shadow.bias = bias;
    l.shadow.camera.updateProjectionMatrix();
    l.shadow.needsUpdate = true;
  }

  // --- pointing --------------------------------------------------------------
  const ray = new THREE.Raycaster();
  /** What stands under a pixel of the page. Null over the project, a tree, or nothing. */
  function pick(x: number, y: number): Hit | null {
    if (!grounds) return null;
    const box = stage.canvas.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((x - box.left) / box.width) * 2 - 1, 1 - ((y - box.top) / box.height) * 2), stage.camera);
    const own = new Set<THREE.Object3D>(stage.volumes());
    const solids: THREE.Object3D[] = [];
    stage.scene.traverseVisible((o) => { if (o instanceof THREE.Mesh && o.castShadow) solids.push(o); });
    const hit = ray.intersectObjects(solids, false)[0];
    const g = onGround(ray.ray);
    if (hit && (!g || hit.distance < g.far)) {
      if (own.has(hit.object) || hit.object instanceof THREE.InstancedMesh) return null;
      // A little inside the wall, so that the outline holds it.
      const inward = hit.face!.normal.clone().multiplyScalar(-0.3);
      return { at: [hit.point.x + inward.x, -(hit.point.z + inward.z)], on: 'bati', far: hit.distance };
    }
    return g;
  }
  function onGround({ origin: o, direction: d }: THREE.Ray): Hit | null {
    if (d.y > -0.01) return null;
    const half = halfOf();
    const z0 = stage.datum();
    const above = (t: number) => o.y + d.y * t - (heightAt([o.x + d.x * t, -(o.z + d.z * t)]) - z0);
    // Steps of a metre or two of height, then halved down to the ground.
    const step = Math.max(2, Math.min(12, 1.5 / -d.y));
    for (let t = 0, i = 0; i < 4000; t += step, i++) {
      if (above(t + step) > 0) continue;
      let [a, b] = [t, t + step];
      for (let k = 0; k < 12; k++) { const m = (a + b) / 2; if (above(m) > 0) a = m; else b = m; }
      const at: Pt = [o.x + d.x * b, -(o.z + d.z * b)];
      return Math.max(Math.abs(at[0]), Math.abs(at[1])) <= half ? { at, on: 'sol', far: b } : null;
    }
    return null;
  }

  /** Outline of what was read, on the ground or at the eaves; a point when it has no outline. Drawn over all, like a pencil mark. */
  function setMark(m: { ring: Pt[]; top?: number } | { at: Pt } | null): void {
    emptyOut(mark);
    if (m) {
      const w = halfOf() / 200;
      const z0 = stage.datum();
      for (const [mat, wide, order] of [[marks.under, 3 * w, 8], [marks.over, 1.8 * w, 9]] as const) {
        const pos: number[] = [];
        if ('at' in m) {
          const y = heightAt(m.at) - z0 + 0.3;
          for (let i = 0; i < 24; i++) {
            const at = (k: number) => [m.at[0] + Math.cos((k * Math.PI) / 12) * wide, y, -m.at[1] + Math.sin((k * Math.PI) / 12) * wide];
            pos.push(m.at[0], y, -m.at[1], ...at(i), ...at(i + 1));
          }
        } else {
          m.ring.forEach((a, i) => {
            const b = m.ring[(i + 1) % m.ring.length];
            const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
            if (len < 0.05) return;
            const [dx, dy] = [(b[0] - a[0]) / len, (b[1] - a[1]) / len];
            const n = m.top === undefined ? Math.max(1, Math.ceil(len / 8)) : 1;
            const p = (t: number, s: number) => {
              const q: Pt = [a[0] + dx * t - dy * s, a[1] + dy * t + dx * s];
              return [q[0], (m.top ?? heightAt(q)) - z0 + 0.3, -q[1]];
            };
            for (let k = 0; k < n; k++) {
              const [t, v] = [k ? (len * k) / n : -wide / 2, k === n - 1 ? len + wide / 2 : (len * (k + 1)) / n];
              pos.push(...p(t, wide / 2), ...p(v, wide / 2), ...p(v, -wide / 2), ...p(t, wide / 2), ...p(v, -wide / 2), ...p(t, -wide / 2));
            }
          });
        }
        const g = new THREE.BufferGeometry();
        g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        const o = new THREE.Mesh(g, mat);
        o.renderOrder = order;
        mark.add(o);
      }
    }
    stage.render();
  }

  // --- where one's own parcel is ----------------------------------------------
  let mast: THREE.LineSegments | null = null;
  let tall = 0;
  /** Its height in metres: enough to clear the roofs, and no measure. 0: none. */
  function setMast(h: number): void {
    tall = h;
    if (mast) { root.remove(mast); mast.geometry.dispose(); mast = null; }
    if (!h) return;
    const y = heightAt([0, 0]) - stage.datum();
    mast = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, y, 0), new THREE.Vector3(0, y + h, 0)]), marks.mast);
    root.add(mast);
  }
  /** Top of the mast in pixels of the view; null when there is none or it is behind. */
  function mastTop(): Pt | null {
    if (!mast) return null;
    const v = new THREE.Vector3(0, heightAt([0, 0]) - stage.datum() + tall, 0).project(stage.camera);
    return v.z > 1 ? null : [((v.x + 1) / 2) * stage.host.clientWidth, ((1 - v.y) / 2) * stage.host.clientHeight];
  }

  /** Where a point stands in pixels of the view; `up`: metres over the zero of the view. Null behind the eye. */
  function project(p: Pt, up: number): Pt | null {
    const v = new THREE.Vector3(p[0], up, -p[1]).project(stage.camera);
    return v.z > 1 || v.z < -1 ? null : [((v.x + 1) / 2) * stage.host.clientWidth, ((1 - v.y) / 2) * stage.host.clientHeight];
  }
  /** Level of the parcel's own ground over the zero of the view. */
  const level = (): number => (grounds ? heightAt([0, 0]) : stage.datum()) - stage.datum();
  /** Point of the flat ground, at the parcel's level, under a pixel of the view. */
  function flatAt(x: number, y: number): Pt | null {
    ray.setFromCamera(new THREE.Vector2((x / stage.host.clientWidth) * 2 - 1, 1 - (y / stage.host.clientHeight) * 2), stage.camera);
    const { origin: o, direction: d } = ray.ray;
    const t = (level() - o.y) / d.y;
    return d.y > -0.02 || t <= 0 ? null : [o.x + d.x * t, -(o.z + d.z * t)];
  }

  function clear(): void {
    for (const g of [floor, city, mark]) emptyOut(g);
    tiles = [];
    grounds = null;
    setMast(0);
    spread(null);
    texture?.dispose();
    texture = draped.map = null;
  }
  return {
    setGround, setPicture, setBlocks, setLook, spread, pick, setMark, setMast, mastTop, project, flatAt, level, clear, heightAt,
    get size() { return { tiles: tiles.length, triangles: tiles.reduce((s, t) => s + t.mesh.geometry.attributes.position.count / 3, 0) }; },
    dispose(): void {
      clear();
      stage.scene.remove(root);
      dropGroup(root);
      for (const m of [paint, draped, line, sides, ...Object.values(marks)]) m.dispose();
    },
  };
}
