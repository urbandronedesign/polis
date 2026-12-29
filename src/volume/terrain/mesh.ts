/** The finished ground in the 3D view: a fine piece in place of IGN's cells on the parcel, retaining walls, what is dug and brought. */

import * as THREE from 'three';
import type { Pt } from '../frame';
import { signedArea } from '../frame';
import { intersectRings, subtractRings } from '../shape';
import { groundAt } from '../site3d';
import { readGrid, type Finished, type Plot } from './grade';

/** Dug and brought: the usual yellow and red. Never the colour alone: the hatching leans the other way, and words carry a sign. */
export const DUG = '#c08a00';
export const BROUGHT = '#b23a2a';

/** Vertices as a place in the grid: first corner of the cell, then how far in it. */
interface Net { at: Int32Array; s: Float32Array; t: Float32Array; xy: Float32Array; inner: number; index: number[]; innerIndex: number }

/** Cells of the parcel, of its surroundings, and those the limit crosses cut in two. It does not depend on the building. */
function netOf(plot: Plot): Net {
  const { nx, ny, step, x0, y1, share, land } = plot;
  const w = nx + 1;
  const side = (outer: boolean) => {
    const v: [number, number, number, number, number][] = [];
    const tri: number[] = [];
    const known = new Map<number, number>();
    const corner = (c: number, r: number): number => {
      const k = r * w + c;
      let i = known.get(k);
      if (i === undefined) {
        const [cc, rr] = [Math.min(c, nx - 1), Math.min(r, ny - 1)];
        known.set(k, i = v.push([rr * w + cc, c - cc, r - rr, x0 + c * step, y1 - r * step]) - 1);
      }
      return i;
    };
    for (let r = 0; r < ny; r++) for (let c = 0; c < nx; c++) {
      const s = outer ? 1 - share[r * nx + c] : share[r * nx + c];
      if (s < 1e-4) continue;
      if (s > 1 - 1e-4) {
        const [a, b, d, e] = [corner(c, r), corner(c + 1, r), corner(c, r + 1), corner(c + 1, r + 1)];
        tri.push(a, d, e, a, e, b);
        continue;
      }
      const [x, y] = [x0 + c * step, y1 - r * step];
      const cell: Pt[] = [[x, y - step], [x + step, y - step], [x + step, y], [x, y]];
      for (const ring of (outer ? subtractRings : intersectRings)([cell], land)) {
        if (signedArea(ring) <= 0) continue;
        const from = v.length;
        for (const p of ring) v.push([r * w + c, (p[0] - x) / step, (y - p[1]) / step, ...p]);
        for (const t of THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(...p)), [])) tri.push(...t.map((k) => from + k));
      }
    }
    return { v, tri };
  };
  const [own, out] = [side(false), side(true)];
  const v = [...own.v, ...out.v];
  return {
    at: Int32Array.from(v, (q) => q[0]), s: Float32Array.from(v, (q) => q[1]), t: Float32Array.from(v, (q) => q[2]), xy: Float32Array.from(v.flatMap((q) => [q[3], q[4]])),
    inner: own.v.length, index: [...own.tri, ...out.tri.map((k) => k + own.v.length)], innerIndex: own.tri.length,
  };
}

/** Strong on the banks, light where the ground was made flat: the steps of a stair are read from above. */
const HATCH = {
  vertexShader: `attribute float change; varying float d; varying vec2 at; varying float bank;
#include <clipping_planes_pars_vertex>
void main() { d = change; at = position.xz; bank = 1.0 - smoothstep(0.98, 0.999, normal.y);
  #include <begin_vertex>
  #include <project_vertex>
  #include <clipping_planes_vertex>
}`,
  fragmentShader: `uniform vec3 dug; uniform vec3 brought; varying float d; varying vec2 at; varying float bank;
#include <clipping_planes_pars_fragment>
void main() {
  #include <clipping_planes_fragment>
  if (abs(d) < 0.05) discard;
  float u = (d < 0.0 ? at.x + at.y : at.x - at.y) * 0.9;
  float w = max(fwidth(u), 0.001);
  float f = abs(fract(u) - 0.5);
  float line = (1.0 - smoothstep(0.07, 0.07 + w, f)) * (1.0 - smoothstep(0.25, 0.6, w));
  gl_FragColor = vec4(d < 0.0 ? dug : brought, mix(mix(0.16, 0.42, bank), mix(0.5, 0.98, bank), line));
  #include <colorspace_fragment>
}`,
};

/** `walls`: the retaining walls stop light, the ground does not. */
export function createEarth(plot: Plot, z0: number, ground: THREE.Material, wall: THREE.Material) {
  const net = netOf(plot);
  const count = net.at.length;
  const w = plot.nx + 1;
  const [pos, nor, uv, change] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 2), new Float32Array(count)];
  const { half } = plot.ground;
  for (let i = 0; i < count; i++) {
    const [x, y] = [net.xy[2 * i], net.xy[2 * i + 1]];
    pos[3 * i] = x;
    pos[3 * i + 2] = -y;
    uv[2 * i] = (x + half) / (2 * half);
    uv[2 * i + 1] = (y + half) / (2 * half);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.setIndex(net.index);
  const land = new THREE.Mesh(geo, ground);
  land.receiveShadow = true;
  land.frustumCulled = false;

  const hatch = new THREE.ShaderMaterial({ ...HATCH, uniforms: { dug: { value: new THREE.Color(DUG) }, brought: { value: new THREE.Color(BROUGHT) } }, transparent: true, depthWrite: false, clipping: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const over = new THREE.BufferGeometry();
  over.setAttribute('position', geo.attributes.position);
  over.setAttribute('normal', geo.attributes.normal);
  over.setAttribute('change', new THREE.BufferAttribute(change, 1));
  over.setIndex(net.index.slice(0, net.innerIndex));
  const tint = new THREE.Mesh(over, hatch);
  tint.frustumCulled = false;
  // Inside the ground's mesh: a pointer meets the ground, never its colour.
  land.add(tint);

  const wallPos = new Float32Array(plot.limit.length * 18);
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.BufferAttribute(wallPos, 3));
  const walls = new THREE.Mesh(wallGeo, wall);
  walls.castShadow = walls.receiveShadow = true;
  walls.frustumCulled = false;
  const group = new THREE.Group();
  group.add(land, walls);

  const { step } = plot;
  const [ex, ey] = [new Float32Array(plot.n.length), new Float32Array(plot.n.length)];
  /** Slopes of a grid of altitudes, towards the east and the north. */
  function slopes(z: Float32Array): void {
    for (let r = 0; r <= plot.ny; r++) for (let c = 0; c <= plot.nx; c++) {
      const i = r * w + c;
      const [a, b] = [Math.max(0, c - 1), Math.min(plot.nx, c + 1)];
      const [t, l] = [Math.max(0, r - 1), Math.min(plot.ny, r + 1)];
      ex[i] = (z[r * w + b] - z[r * w + a]) / ((b - a) * step);
      ey[i] = (z[t * w + c] - z[l * w + c]) / ((l - t) * step);
    }
  }
  const read = (z: Float32Array, i: number): number => {
    const [k, s, t] = [net.at[i], net.s[i], net.t[i]];
    return (z[k] * (1 - s) + z[k + 1] * s) * (1 - t) + (z[k + w] * (1 - s) + z[k + w + 1] * s) * t;
  };
  function lay(z: Float32Array, from: number, to: number): void {
    slopes(z);
    for (let i = from; i < to; i++) {
      const [nx, ny] = [-read(ex, i), read(ey, i)];
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      pos[3 * i + 1] = read(z, i) - z0;
      nor[3 * i] = nx * l;
      nor[3 * i + 1] = l;
      nor[3 * i + 2] = ny * l;
    }
  }
  lay(plot.n, net.inner, count);

  return {
    group, plot, z0,
    /** The colours of what is dug and brought: off under a map, whose own must be the only ones. */
    tinted(on: boolean): void { hatch.visible = on; },
    /** Null: the ground as it is, only finer. */
    fill(g: Finished | null): void {
      lay(g?.f ?? plot.n, 0, net.inner);
      tint.visible = walls.visible = !!g;
      for (let i = 0; i < net.inner; i++) change[i] = pos[3 * i + 1] + z0 - read(plot.n, i);
      if (g) plot.limit.forEach(([a, b], i) => {
        const [fa, na, fb, nb] = [readGrid(plot, g.f, a), readGrid(plot, plot.n, a), readGrid(plot, g.f, b), readGrid(plot, plot.n, b)];
        const up = [fa, na, fb, nb].map((z) => z - z0);
        wallPos.set([a[0], up[1], -a[1], b[0], up[3], -b[1], b[0], up[2], -b[1], a[0], up[1], -a[1], b[0], up[2], -b[1], a[0], up[0], -a[1]], i * 18);
      });
      for (const n of ['position', 'normal']) geo.attributes[n].needsUpdate = true;
      over.attributes.change.needsUpdate = true;
      wallGeo.attributes.position.needsUpdate = true;
      wallGeo.computeVertexNormals();
      // Kept by three.js from the first pointer on: at another level, it would miss the ground.
      geo.boundingSphere = wallGeo.boundingSphere = null;
    },
    dispose(): void {
      for (const x of [geo, over, wallGeo, hatch]) x.dispose();
    },
  };
}

/** IGN's cells without those the fine piece replaces: indices of a grid of triangles, two a cell, row by row. */
export function withoutHole(index: ArrayLike<number>, across: number, { c0, c1, r0, r1 }: Plot['hole']): number[] {
  const out: number[] = [];
  for (let i = 0; i < index.length; i += 6) {
    const [c, r] = [(i / 6) % across, Math.floor(i / 6 / across)];
    if (c >= c0 && c < c1 && r >= r0 && r < r1) continue;
    for (let k = 0; k < 6; k++) out.push(index[i + k]);
  }
  return out;
}

/** The limit of the parcel lying on the ground: on top of the retaining walls where there are any. */
export function drape(plot: Plot, g: Finished | null, z0: number, m: THREE.Material): THREE.LineSegments {
  const line = (limit: [Pt, Pt][], built: boolean) => limit.flatMap(([a, b]) => [a, b].flatMap((p) => {
    const z = groundAt(plot.ground, p);
    return [p[0], (built ? Math.max(z, readGrid(g!.plot, g!.f, p)) : z) - z0 + 0.08, -p[1]];
  }));
  // Pieces of the parcel the building does not stand on keep their ground.
  const on = g ? (g.plot === plot ? null : new Set(plot.parts.flatMap((p, k) => (g.plot.parts.includes(p) ? [k] : [])))) : new Set<number>();
  const pos = [...(g ? line(g.plot.limit, true) : []), ...(on ? line(plot.limit.filter((_, i) => !on.has(plot.limitOf[i])), false) : [])];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(geo, m);
}

