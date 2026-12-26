/** 3D view (three.js). Same model, true metres; three's axes are x = east, y = up, z = south. */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { edge, moveWall } from './shape';
import { MAX_LEVELS, heightOf, testLevels, type Model } from './model';
import type { Pt } from './frame';
import { groundAt, type Ground, type Site3D } from './site3d';
import type { SunGrid } from './sunhours';

const SUN_DISTANCE = 600;
/** Half width (m) of the area that casts and receives shadows. */
const SHADOW_HALF = 170;

const colour = (name: string) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888');

/** Walls first (two triangles per wall, in outline order), then the roof. */
function prism(r: Pt[], z0: number, z1: number, holes: Pt[][] = []): THREE.BufferGeometry {
  const pos: number[] = [];
  for (const q of [r, ...holes]) {
    q.forEach((a, i) => {
      const b = q[(i + 1) % q.length];
      pos.push(a[0], z0, -a[1], b[0], z0, -b[1], b[0], z1, -b[1], a[0], z0, -a[1], b[0], z1, -b[1], a[0], z1, -a[1]);
    });
  }
  const v2 = (q: Pt[]) => q.map(([x, y]) => new THREE.Vector2(x, y));
  const all = [r, ...holes].flat();
  for (const t of THREE.ShapeUtils.triangulateShape(v2(r), holes.map(v2))) for (const k of t) pos.push(all[k][0], z1, -all[k][1]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  return g;
}

const loop = (r: Pt[], z: number, m: THREE.Material) =>
  new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(r.map(([x, y]) => new THREE.Vector3(x, z, -y))), m);

/** `street`: a point on the street side when known; the first view comes from there. */
export function createScene(host: HTMLElement, model: Model, parcel: Pt[], street: Pt | undefined, onHover: (p: Pt | null, x: number, y: number) => void) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  host.append(renderer.domElement);
  renderer.domElement.setAttribute('aria-label', 'Vue 3D du bâtiment et de ses voisins');

  const scene = new THREE.Scene();
  scene.background = colour('--sunken');
  const camera = new THREE.PerspectiveCamera(40, 1, 1, 3000);
  const orbit = new OrbitControls(camera, renderer.domElement);
  orbit.maxPolarAngle = Math.PI / 2 - 0.02;
  orbit.minDistance = 8;
  orbit.maxDistance = 600;
  // From the street if known, else from the south; steep enough to see over the neighbours.
  const reach = 45 + Math.max(...parcel.map((p) => Math.hypot(p[0], p[1])));
  const s = street && Math.hypot(...street) > 1 ? street : ([-0.5, -1] as Pt);
  const k = (reach * 0.75) / Math.hypot(s[0], s[1]);
  camera.position.set(s[0] * k, reach * 1.05, -s[1] * k);
  orbit.target.set(0, 5, 0);
  orbit.update();

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb8b2a2, 1.5));
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.12;
  Object.assign(sun.shadow.camera, { left: -SHADOW_HALF, right: SHADOW_HALF, top: SHADOW_HALF, bottom: -SHADOW_HALF, near: 100, far: 1100 });
  scene.add(sun, sun.target);

  const p0 = colour('--paper');
  const dark = p0.r + p0.g + p0.b < 1;
  const mats = {
    ground: new THREE.MeshLambertMaterial({ color: colour(dark ? '--hairline-2' : '--surface-2') }),
    neighbour: new THREE.MeshLambertMaterial({ color: colour(dark ? '--faint' : '--surface') }),
    existing: new THREE.MeshLambertMaterial({ color: colour(dark ? '--muted' : '--hairline-2') }),
    building: new THREE.MeshLambertMaterial({ color: colour('--accent') }),
    picked: new THREE.MeshBasicMaterial({ color: colour('--marginal'), polygonOffset: true, polygonOffsetFactor: -2 }),
    line: new THREE.LineBasicMaterial({ color: colour('--accent') }),
    floor: new THREE.LineBasicMaterial({ color: colour('--surface') }),
    test: new THREE.LineBasicMaterial({ color: colour('--marginal') }),
    edges: new THREE.LineBasicMaterial({ color: colour(dark ? '--hairline' : '--hairline-2') }),
  };

  const context = new THREE.Group();
  const project = new THREE.Group();
  scene.add(context, project);
  let building: THREE.Mesh | null = null;
  let z0 = model.project.baseZ; // altitude drawn at y = 0

  const empty = (g: THREE.Group) => {
    g.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    g.clear();
  };

  // --- render only when something changed ------------------------------------
  let queued = false;
  function render(shadows = false): void {
    if (shadows) renderer.shadowMap.needsUpdate = true;
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      renderer.render(scene, camera);
    });
  }
  orbit.addEventListener('change', () => render());

  function setSite(site: Site3D | null, showExisting: boolean): void {
    empty(context);
    const g = site?.ground;
    if (g) {
      const geo = new THREE.PlaneGeometry(2 * g.half, 2 * g.half, g.n - 1, g.n - 1).rotateX(-Math.PI / 2);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, g.z[i] - z0);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mats.ground);
      m.receiveShadow = true;
      context.add(m);
    } else {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), mats.ground);
      m.receiveShadow = true;
      context.add(m);
    }
    for (const [mat, list] of [
      [mats.neighbour, site?.neighbours.filter((n) => !n.onParcel)],
      [mats.existing, showExisting ? site?.neighbours.filter((n) => n.onParcel) : []],
    ] as const) {
      const geos = (list ?? []).map((n) => {
        const base = Number.isFinite(n.groundZ) ? n.groundZ - z0 : 0;
        return prism(n.ring, base - 1, base + (n.height ?? 0.2), n.holes);
      });
      if (!geos.length) continue;
      const all = mergeGeometries(geos);
      geos.forEach((x) => x.dispose());
      const m = new THREE.Mesh(all, mat);
      m.castShadow = m.receiveShadow = true;
      context.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(all, 30), mats.edges));
    }
    render(true);
  }

  function update(): void {
    empty(project);
    const p = model.project;
    const y = p.baseZ - z0;
    const H = heightOf(p);
    building = new THREE.Mesh(prism(p.outline, y, y + H), mats.building);
    building.castShadow = building.receiveShadow = true;
    project.add(building);
    for (let k = 1; k < p.levels; k++) project.add(loop(p.outline, y + k * p.floorH, mats.floor));
    project.add(loop(parcel, y + 0.08, mats.line));
    for (const t of testLevels(p, parcel)) {
      for (const r of t.region) {
        project.add(loop(r, y + t.level * p.floorH, mats.test), loop(r, y + (t.level + 1) * p.floorH, mats.test));
      }
    }
    if (model.selected !== null) {
      const { a, b } = edge(p.outline, model.selected);
      const face = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(
        [a[0], y, -a[1], b[0], y, -b[1], b[0], y + H, -b[1], a[0], y, -a[1], b[0], y + H, -b[1], a[0], y + H, -a[1]], 3));
      project.add(new THREE.Mesh(face, mats.picked));
    }
    render(true);
  }

  /** Drapes the sun-hours map on the ground; unlit, so its colours match the legend exactly. */
  let sunGround: Ground | null = null;
  let sunDatum = z0;
  let sunMap: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  function setSunMap(m: { grid: SunGrid; canvas: HTMLCanvasElement } | null, ground: Ground | null): void {
    const tex = sunMap?.material.map as THREE.CanvasTexture | undefined;
    if (m && tex && sunGround === ground && sunDatum === z0) {
      // Same cells, new colours: this path runs on every step of a drag.
      tex.image = m.canvas;
      tex.needsUpdate = true;
      return render();
    }
    if (sunMap) {
      scene.remove(sunMap);
      sunMap.geometry.dispose();
      sunMap.material.map?.dispose();
      sunMap.material.dispose();
      sunMap = null;
    }
    if (m) {
      sunGround = ground;
      sunDatum = z0;
      const { x0, y1, cell, cols, rows } = m.grid;
      const geo = new THREE.PlaneGeometry(cols * cell, rows * cell, cols, rows).rotateX(-Math.PI / 2).translate(x0 + (cols * cell) / 2, 0, -(y1 - (rows * cell) / 2));
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, (ground ? groundAt(ground, [p.getX(i), -p.getZ(i)]) - z0 : 0) + 0.12);
      const fresh = new THREE.CanvasTexture(m.canvas);
      fresh.colorSpace = THREE.SRGBColorSpace;
      fresh.magFilter = fresh.minFilter = THREE.NearestFilter;
      fresh.generateMipmaps = false;
      sunMap = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: fresh, alphaTest: 0.5, toneMapped: false }));
      scene.add(sunMap);
    }
    render();
  }

  function setSun(v: [number, number, number]): void {
    const up = v[2] > 0.01;
    sun.intensity = up ? 1.8 : 0;
    sun.position.set(v[0], v[2], -v[1]).multiplyScalar(SUN_DISTANCE);
    render(up);
  }

  // --- direct editing --------------------------------------------------------
  const ray = new THREE.Raycaster();
  const aim = (e: { clientX: number; clientY: number }) => {
    const b = renderer.domElement.getBoundingClientRect();
    ray.setFromCamera(new THREE.Vector2(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2), camera);
  };
  /** Distance along the line (o, u) of the point nearest to the pointer's ray. */
  const along = (o: THREE.Vector3, u: THREE.Vector3): number | null => {
    const d = ray.ray.direction;
    const r = o.clone().sub(ray.ray.origin);
    const b = u.dot(d);
    const den = 1 - b * b;
    return den < 0.01 ? null : (b * d.dot(r) - u.dot(r)) / den;
  };
  let move: ((e: PointerEvent) => void) | null = null;
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !building) return;
    aim(e);
    const hit = ray.intersectObjects([building, ...context.children.filter((c) => c instanceof THREE.Mesh)])[0];
    if (!hit || hit.object !== building) return;
    orbit.enabled = false;
    canvas.setPointerCapture(e.pointerId);
    const p = model.project;
    const wall = Math.floor(hit.faceIndex! / 2);
    if (wall < p.outline.length) {
      const { out } = edge(p.outline, wall);
      const u = new THREE.Vector3(out[0], 0, -out[1]);
      model.select(wall);
      move = (m) => {
        aim(m);
        const d = along(hit.point, u);
        const next = d === null ? null : moveWall(p.outline, wall, Math.round(d * 20) / 20);
        if (next) model.drag({ outline: next });
      };
    } else {
      model.select(null);
      move = (m) => {
        aim(m);
        const d = along(hit.point, new THREE.Vector3(0, 1, 0));
        const levels = d === null ? p.levels : Math.min(MAX_LEVELS, Math.max(1, p.levels + Math.round(d / p.floorH)));
        if (levels !== model.project.levels) model.drag({ levels });
      };
    }
  }, { capture: true });
  canvas.addEventListener('pointermove', (e) => {
    if (move) return move(e);
    if (!sunMap || e.buttons || !building) return;
    aim(e);
    const hit = ray.intersectObjects([sunMap, building, ...context.children.filter((c) => c instanceof THREE.Mesh)])[0];
    const b = canvas.getBoundingClientRect();
    onHover(hit?.object === sunMap ? [hit.point.x, -hit.point.z] : null, e.clientX - b.left, e.clientY - b.top);
  });
  canvas.addEventListener('pointerleave', () => onHover(null, 0, 0));
  const stop = () => {
    move = null;
    orbit.enabled = true;
    model.endDrag();
  };
  canvas.addEventListener('pointerup', stop);
  canvas.addEventListener('pointercancel', stop);

  const resize = new ResizeObserver(() => {
    const [w, h] = [host.clientWidth, host.clientHeight];
    if (!w || !h) return;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(w, h);
    render();
  });
  resize.observe(host);

  return {
    update,
    setSite,
    setSun,
    setSunMap,
    setDatum(z: number) { z0 = z; },
    /** Outline read back from the mesh on screen (used to check both views agree). */
    outline: (): Pt[] => {
      const a = building!.geometry.attributes.position;
      return model.project.outline.map((_, i): Pt => [a.getX(i * 6), -a.getZ(i * 6)]);
    },
    /** Draws now and waits for the graphics card, for speed tests. */
    drawNow() {
      renderer.shadowMap.needsUpdate = true;
      renderer.render(scene, camera);
      const gl = renderer.getContext();
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
    },
    /** Is this ground point (height y above the datum) in the building's shadow? */
    shaded(p: Pt, y: number): boolean {
      const r = new THREE.Raycaster(new THREE.Vector3(p[0], y, -p[1]), sun.position.clone().normalize());
      return r.intersectObject(building!).length > 0;
    },
    /** Sunlit steps at a point, by rays against the meshes on screen (checks the sun-hours map). */
    sunCheck(p: Pt, z: number, suns: [number, number, number][]): number {
      const solid = [building!, ...context.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh && c.castShadow)];
      const o = new THREE.Vector3(p[0], z - z0, -p[1]);
      return suns.filter(([x, y, u]) => !new THREE.Raycaster(o, new THREE.Vector3(x, u, -y)).intersectObjects(solid).length).length;
    },
    gpu(): string {
      const gl = renderer.getContext();
      const x = gl.getExtension('WEBGL_debug_renderer_info');
      return x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : 'inconnu';
    },
    dispose() {
      resize.disconnect();
      setSunMap(null, null);
      orbit.dispose();
      empty(context);
      empty(project);
      Object.values(mats).forEach((m) => m.dispose());
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
