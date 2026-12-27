/** 3D view (three.js). Same model, true metres; three's axes are x = east, y = up, z = south. */

import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { ringsOf, topOf } from './blocks';
import { emptyGroup, flatFace, floorLines, loop, prism, wallFace } from './mesh3d';
import { edge } from './shape';
import { testLevels, type Model } from './model';
import { createTools, type Mark, type ToolHooks } from './tools3d';
import type { Pt } from './frame';
import { groundAt, type Ground, type Site3D } from './site3d';
import type { SunGrid } from './sunhours';

const SUN_DISTANCE = 600;
/** Half width (m) of the area that casts and receives shadows. */
const SHADOW_HALF = 170;

const colour = (name: string) => new THREE.Color(getComputedStyle(document.documentElement).getPropertyValue(name).trim() || '#888');

/** `street`: a point on the street side when known; the first view comes from there. */
export function createScene(host: HTMLElement, model: Model, parcel: Pt[], street: Pt | undefined, hooks: ToolHooks) {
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
  let volumes: THREE.Mesh[] = [];
  let z0 = model.project.baseZ; // altitude drawn at y = 0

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
    emptyGroup(context);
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
    emptyGroup(project);
    const p = model.project;
    const y = p.baseZ - z0;
    volumes = p.blocks.map((b) => {
      const m = new THREE.Mesh(prism(b.outline, y + b.from, y + topOf(b), b.holes, b.from > 0), mats.building);
      m.castShadow = m.receiveShadow = true;
      m.userData.block = b.id;
      project.add(m, floorLines(ringsOf(b), y + b.from, b.levels, b.floorH, mats.floor));
      return m;
    });
    project.add(loop(parcel, y + 0.08, mats.line));
    for (const t of testLevels(p, parcel)) for (const r of t.region) project.add(loop(r, y + t.z, mats.test), loop(r, y + t.top, mats.test));
    const s = model.selected;
    const b = s && p.blocks.find((x) => x.id === s.block);
    if (s && b) {
      if (s.wall === undefined) project.add(new THREE.Mesh(flatFace(ringsOf(b), y + topOf(b)), mats.picked));
      else {
        const w = edge(ringsOf(b)[s.ring ?? 0], s.wall);
        const [z1, z2] = s.level === undefined ? [b.from, topOf(b)] : [b.from + s.level * b.floorH, b.from + (s.level + 1) * b.floorH];
        project.add(new THREE.Mesh(wallFace(w.a, w.b, y + z1, y + z2), mats.picked));
      }
    }
    tools.refresh();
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

  const canvas = renderer.domElement;
  const meshes = (g: THREE.Group) => g.children.filter((c): c is THREE.Mesh => c instanceof THREE.Mesh);
  const overlay = new THREE.Group();
  scene.add(overlay);
  const markMats = {
    face: new THREE.MeshBasicMaterial({ color: colour('--marginal'), transparent: true, opacity: 0.35, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }),
    line: new THREE.LineBasicMaterial({ color: colour('--marginal'), depthTest: false }),
    point: new THREE.PointsMaterial({ color: colour('--marginal'), size: 9, sizeAttenuation: false, depthTest: false }),
  };
  function show(marks: Mark[]): void {
    emptyGroup(overlay);
    const y = model.project.baseZ - z0;
    for (const m of marks) {
      overlay.add(m.kind === 'wall' ? new THREE.Mesh(wallFace(m.a, m.b, y + m.z0, y + m.z1), markMats.face)
        : m.kind === 'flat' ? new THREE.Mesh(flatFace(m.rings, y + m.z), markMats.face)
          : m.kind === 'outline' ? loop(m.ring, y + m.z, markMats.line)
            : new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(m.p[0], y + m.z, -m.p[1])]), markMats.point));
    }
    render();
  }
  const tools = createTools({
    canvas, model, parcel, hooks, show,
    aim(ray, x, y) {
      const b = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), camera);
    },
    pixelSize: (at) => (2 * camera.position.distanceTo(at) * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, canvas.clientHeight),
    volumes: () => volumes,
    context: () => meshes(context),
    sunMap: () => sunMap,
    base: () => model.project.baseZ - z0,
    holdCamera: (held) => { orbit.enabled = !held; },
    drawButtons: (on) => {
      orbit.mouseButtons = on
        ? { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE }
        : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
    },
  });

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
    tools,
    /** Outline of the first volume read back from the mesh on screen (used to check both views agree). */
    outline: (): Pt[] => {
      const a = volumes[0].geometry.attributes.position;
      return model.project.blocks[0].outline.map((_, i): Pt => [a.getX(i * 6), -a.getZ(i * 6)]);
    },
    /** Where a point (metres, height above the lowest floor) is on the page (browser tests). */
    pixel(p: Pt, up: number): [number, number] {
      const v = new THREE.Vector3(p[0], model.project.baseZ - z0 + up, -p[1]).project(camera);
      const b = canvas.getBoundingClientRect();
      return [b.left + ((v.x + 1) / 2) * b.width, b.top + ((1 - v.y) / 2) * b.height];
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
      return r.intersectObjects(volumes).length > 0;
    },
    /** Sunlit steps at a point, by rays against the meshes on screen (checks the sun-hours map). */
    sunCheck(p: Pt, z: number, suns: [number, number, number][]): number {
      const solid = [...volumes, ...meshes(context).filter((c) => c.castShadow)];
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
      tools.dispose();
      setSunMap(null, null);
      orbit.dispose();
      emptyGroup(context);
      emptyGroup(project);
      for (const m of [...Object.values(mats), ...Object.values(markMats)]) m.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
