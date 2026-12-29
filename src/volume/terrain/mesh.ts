/** The finished ground in the 3D view: a fine piece in place of IGN's cells on the parcel, retaining walls, what is dug and brought. */

import * as THREE from 'three';
import type { Pt } from '../frame';
import { signedArea } from '../frame';
import { intersectRings, subtractRings } from '../shape';
import { groundAt } from '../site3d';
import { along, cornersOf, heightIn, open, type Face } from './faces';
import { onLand, readGrid, type Finished, type Plot } from './grade';

/** Dug and brought: the usual yellow and red. Never the colour alone: the hatching leans the other way, and words carry a sign. */
export const DUG = '#c08a00';
export const BROUGHT = '#b23a2a';

/** Vertices as a place in the grid: first corner of the cell, then how far in it. */
interface Net { at: Int32Array; s: Float32Array; t: Float32Array; xy: Float32Array; inner: number; index: number[]; innerIndex: number; /** For each cell, where the triangles of its part of the parcel start; one more for the end. */ cells: Uint32Array }

/** Cells of the parcel, of its surroundings, and those the limit crosses cut in two. It does not depend on the building. */
function netOf(plot: Plot): Net {
  const { nx, ny, step, x0, y1, share, land } = plot;
  const w = nx + 1;
  const cells = new Uint32Array(nx * ny + 1);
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
      if (!outer) cells[r * nx + c] = tri.length;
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
  cells[nx * ny] = own.tri.length;
  const v = [...own.v, ...out.v];
  return {
    at: Int32Array.from(v, (q) => q[0]), s: Float32Array.from(v, (q) => q[1]), t: Float32Array.from(v, (q) => q[2]), xy: Float32Array.from(v.flatMap((q) => [q[3], q[4]])),
    inner: own.v.length, index: [...own.tri, ...out.tri.map((k) => k + own.v.length)], innerIndex: own.tri.length, cells,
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

/** A wall that stands partly on the neighbour's land: the pieces of it on the parcel, `t` along it. */
function onParcel(plot: Plot, a: Pt, b: Pt): [number, number][] {
  const ts = [0, 1];
  for (const r of plot.land) r.forEach((p, i) => {
    const q = r[(i + 1) % r.length];
    const of = (z: Pt, o: Pt, e: Pt) => (e[0] - o[0]) * (z[1] - o[1]) - (e[1] - o[1]) * (z[0] - o[0]);
    const [pa, pb, qa, qb] = [of(a, p, q), of(b, p, q), of(p, a, b), of(q, a, b)];
    if (pa > 0 !== pb > 0 && qa > 0 !== qb > 0) ts.push(pa / (pa - pb));
  });
  ts.sort((x, y) => x - y);
  return ts.slice(1).flatMap((t, i): [number, number][] => { const m = (t + ts[i]) / 2; return t - ts[i] > 1e-6 && onLand(plot, [a[0] + m * (b[0] - a[0]), a[1] + m * (b[1] - a[1])]) ? [[ts[i], t]] : []; });
}

/** `walls`: the retaining walls stop light, the ground does not. */
export function createEarth(plot: Plot, z0: number, ground: THREE.Material, wall: THREE.Material) {
  const net = netOf(plot);
  const count = net.at.length;
  const w = plot.nx + 1;
  let [pos, nor, uv, change] = [new Float32Array(count * 3), new Float32Array(count * 3), new Float32Array(count * 2), new Float32Array(count)];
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
  // Cells cut by a wall between platforms are left out of it, and drawn again after everything else.
  let index = Uint32Array.from(net.index);
  let inner = index.slice(0, net.innerIndex);
  geo.setIndex(new THREE.BufferAttribute(index, 1));
  const land = new THREE.Mesh(geo, ground);
  land.receiveShadow = true;
  land.frustumCulled = false;

  const hatch = new THREE.ShaderMaterial({ ...HATCH, uniforms: { dug: { value: new THREE.Color(DUG) }, brought: { value: new THREE.Color(BROUGHT) } }, transparent: true, depthWrite: false, clipping: true, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const over = new THREE.BufferGeometry();
  over.setAttribute('position', geo.attributes.position);
  over.setAttribute('normal', geo.attributes.normal);
  over.setAttribute('change', new THREE.BufferAttribute(change, 1));
  over.setIndex(new THREE.BufferAttribute(inner, 1));
  const tint = new THREE.Mesh(over, hatch);
  tint.frustumCulled = false;
  // Inside the ground's mesh: a pointer meets the ground, never its colour.
  land.add(tint);

  let wallPos = new Float32Array(plot.limit.length * 18);
  const wallGeo = new THREE.BufferGeometry();
  wallGeo.setAttribute('position', new THREE.BufferAttribute(wallPos, 3));
  const walls = new THREE.Mesh(wallGeo, wall);
  walls.castShadow = walls.receiveShadow = true;
  walls.frustumCulled = false;
  const group = new THREE.Group();
  group.add(land, walls);

  const { step } = plot;
  const [ex, ey] = [new Float32Array(plot.n.length), new Float32Array(plot.n.length)];
  /** Sides of cells that a wall crosses, by their first corner: 1 towards the east, 2 towards the south. */
  const barred = new Uint8Array(plot.n.length);
  /** Slopes of a grid of altitudes, towards the east and the north. Nothing is read across a wall: its light would be that of a slope. */
  function slopes(z: Float32Array): void {
    for (let r = 0; r <= plot.ny; r++) for (let c = 0; c <= plot.nx; c++) {
      const i = r * w + c;
      const a = c && !(barred[i - 1] & 1) ? c - 1 : c;
      const b = c < plot.nx && !(barred[i] & 1) ? c + 1 : c;
      const t = r && !(barred[i - w] & 2) ? r - 1 : r;
      const l = r < plot.ny && !(barred[i] & 2) ? r + 1 : r;
      ex[i] = (z[r * w + b] - z[r * w + a]) / ((b - a || 1) * step);
      ey[i] = (z[t * w + c] - z[l * w + c]) / ((l - t || 1) * step);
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

  let room = 0;
  /** Buffers of three.js keep their size: longer ones take their place, with some to spare for the next movement. */
  function make(more: number): void {
    if (more <= room) return;
    room = Math.max(600, more * 2);
    geo.dispose();
    over.dispose();
    const longer = <T extends Float32Array | Uint32Array>(old: T, from: number, to: number): T => { const a = new (old.constructor as new (n: number) => T)(to); a.set(old.subarray(0, from)); return a; };
    [pos, nor, uv, change] = [longer(pos, count * 3, (count + room) * 3), longer(nor, count * 3, (count + room) * 3), longer(uv, count * 2, (count + room) * 2), longer(change, count, count + room)];
    [index, inner] = [longer(index, net.index.length, net.index.length + room), longer(inner, net.innerIndex, net.innerIndex + room)];
    for (let k = 0; k < room; k++) index[net.index.length + k] = inner[net.innerIndex + k] = count + k;
    for (const g of [geo, over]) { g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); }
    over.setAttribute('position', geo.attributes.position);
    over.setAttribute('normal', geo.attributes.normal);
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    over.setAttribute('change', new THREE.BufferAttribute(change, 1));
    geo.setIndex(new THREE.BufferAttribute(index, 1));
    over.setIndex(new THREE.BufferAttribute(inner, 1));
  }
  let left: number[] = [];
  /** The cells cut by walls between platforms. Returns the faces of these walls. */
  function split(g: Finished | null): Face[] {
    const cells = g ? [...g.splits.keys()] : [];
    const faces: Face[] = [];
    if (!cells.length && !left.length) return faces;
    const extra: { p: Pt; z: number; like: number }[] = [];
    for (const cell of cells) {
      const got = open(g!, cell);
      const whole = plot.share[cell] > 1 - 1e-4;
      for (const t of got.triangles) {
        if (whole) { extra.push(...t); continue; }
        if (signedArea(t.map((q) => q.p)) < 1e-6) continue;
        for (const ring of intersectRings([t.map((q) => q.p)], plot.land)) {
          if (signedArea(ring) <= 0) continue;
          for (const k of THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(...p)), [])) extra.push(...k.map((q) => ({ p: ring[q], z: heightIn(t, ring[q]), like: t[1].like })));
        }
      }
      for (const e of got.faces) for (const [s, t] of whole ? [[0, 1]] : onParcel(plot, e.a, e.b)) {
        const at = (k: number): Pt => [e.a[0] + k * (e.b[0] - e.a[0]), e.a[1] + k * (e.b[1] - e.a[1])];
        const z = (k: number): [number, number] => [e.za[0] + k * (e.zb[0] - e.za[0]), e.za[1] + k * (e.zb[1] - e.za[1])];
        faces.push({ a: at(s), b: at(t), za: z(s), zb: z(t) });
      }
    }
    make(extra.length);
    // Cells of the last time come back, those of this one go: three times the same corner is no triangle.
    for (const a of [index, inner]) {
      for (const c of left) for (let k = net.cells[c]; k < net.cells[c + 1]; k++) a[k] = net.index[k];
      for (const c of cells) a.fill(0, net.cells[c], net.cells[c + 1]);
    }
    left = cells;
    extra.forEach((v, k) => {
      const i = count + k;
      const [nx, ny] = [-ex[v.like], ey[v.like]];
      const l = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      pos.set([v.p[0], v.z - z0, -v.p[1]], 3 * i);
      nor.set([nx * l, l, ny * l], 3 * i);
      uv.set([(v.p[0] + half) / (2 * half), (v.p[1] + half) / (2 * half)], 2 * i);
      change[i] = v.z - readGrid(plot, plot.n, v.p);
    });
    geo.setDrawRange(0, net.index.length + extra.length);
    over.setDrawRange(0, net.innerIndex + extra.length);
    geo.index!.needsUpdate = over.index!.needsUpdate = geo.attributes.uv.needsUpdate = true;
    return faces;
  }

  return {
    group, plot, z0,
    /** The colours of what is dug and brought: off under a map, whose own must be the only ones. */
    tinted(on: boolean): void { hatch.visible = on; },
    /** Null: the ground as it is, only finer. */
    fill(g: Finished | null): void {
      barred.fill(0);
      if (g) for (const [cell, s] of g.splits) {
        const [sw, , ne, nw] = cornersOf(cell, plot.nx);
        for (const { side } of s.ends) { if (side === 0) barred[sw] |= 1; else if (side === 1) barred[ne] |= 2; else barred[nw] |= side === 2 ? 1 : 2; }
      }
      lay(g?.f ?? plot.n, 0, net.inner);
      const faces = split(g);
      tint.visible = walls.visible = !!g;
      for (let i = 0; i < net.inner; i++) change[i] = pos[3 * i + 1] + z0 - read(plot.n, i);
      if (g) {
        for (const [a, b] of plot.limit) {
          for (const q of along(g, a, b) ?? [{ a, b, za: readGrid(plot, g.f, a), zb: readGrid(plot, g.f, b) }]) faces.push({ a: q.a, b: q.b, za: [readGrid(plot, plot.n, q.a), q.za], zb: [readGrid(plot, plot.n, q.b), q.zb] });
        }
        if (faces.length * 18 > wallPos.length) {
          wallGeo.dispose();
          wallPos = new Float32Array(faces.length * 27);
          wallGeo.setAttribute('position', new THREE.BufferAttribute(wallPos, 3));
          wallGeo.deleteAttribute('normal');
        }
        faces.forEach(({ a, b, za, zb }, i) => {
          const [fa, na, fb, nb] = [za[1] - z0, za[0] - z0, zb[1] - z0, zb[0] - z0];
          wallPos.set([a[0], na, -a[1], b[0], nb, -b[1], b[0], fb, -b[1], a[0], na, -a[1], b[0], fb, -b[1], a[0], fa, -a[1]], i * 18);
        });
        wallGeo.setDrawRange(0, faces.length * 6);
      }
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
  const over = (p: Pt, f = -Infinity) => [p[0], Math.max(groundAt(plot.ground, p), f) - z0 + 0.08, -p[1]];
  const line = (limit: [Pt, Pt][], built: boolean) => limit.flatMap(([a, b]) => (built
    ? along(g!, a, b) ?? [{ a, b, za: readGrid(g!.plot, g!.f, a), zb: readGrid(g!.plot, g!.f, b) }]
    : [{ a, b, za: undefined, zb: undefined }]).flatMap((q) => [...over(q.a, q.za), ...over(q.b, q.zb)]));
  // Pieces of the parcel the building does not stand on keep their ground.
  const on = g ? (g.plot === plot ? null : new Set(plot.parts.flatMap((p, k) => (g.plot.parts.includes(p) ? [k] : [])))) : new Set<number>();
  const pos = [...(g ? line(g.plot.limit, true) : []), ...(on ? line(plot.limit.filter((_, i) => !on.has(plot.limitOf[i])), false) : [])];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  return new THREE.LineSegments(geo, m);
}

