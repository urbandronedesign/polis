/** 3D view (three.js). Same model, true metres; three's axes are x = east, y = up, z = south. */

import type { Bay } from './bays';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { grounded, ringsOf, topOf, type Block } from './blocks';
import { blockGeometry, blockLines, roofGeometry } from './pitch-geo';
import { emptyGroup, flatFace, loop, prism, wallFace } from './mesh3d';
import { edge, inside } from './shape';
import { testLevels, type Model } from './model';
import { createTools, type Mark, type ToolHooks } from './tools3d';
import type { Pt } from './frame';
import { idsOf } from './ops';
import { groundAt, HALF, type Site3D, type Neighbour } from './site3d';
import { clipRing } from '../context/geo';
import { CARD, type Tree } from './maquette';
import { roofMesh } from './lod2';
import { solidMesh } from './forme/mesh';
import type { Solid as Form } from './forme/solid';
import { createEarth, drape, withoutHole } from './terrain/mesh';
import { groundWith, onLand, type Finished, type Plot } from './terrain/grade';
import { boardMesh, capMeshes, dropGroup, lowestOf, reachOf, reliefMesh, treeMeshes, type Woods } from './maquette-scene';
import { HORIZON } from '../studies/eye';
import { axes, type Cut } from './section';
import type { Solid } from './shade';
import { createSoftLight } from './softlight';
import { createRecul } from './recul-layer';
import { testAsks, type Ask } from './recul';
import { trialOn } from './trials';

const SUN_DISTANCE = 600;
/** Half width (m) of the area that casts and receives shadows. */
const SHADOW_HALF = 170;
/** Still for this long (ms) before the soft light of the card model is worked out. */
const STILL = 160;
/** Same shape, with the faces looking up in a group of their own (1), so roofs can have their own tone. */
function topsApart(geo: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = geo.index ? geo.toNonIndexed() : geo;
  if (g !== geo) geo.dispose();
  const [pos, nor] = [g.attributes.position.array as Float32Array, g.attributes.normal.array as Float32Array];
  const [walls, tops]: number[][] = [[], []];
  for (let i = 0; i < pos.length; i += 9) (nor[i + 1] > 0.5 ? tops : walls).push(i);
  const order = [...walls, ...tops];
  const [p, n] = [new Float32Array(pos.length), new Float32Array(pos.length)];
  order.forEach((from, k) => { p.set(pos.subarray(from, from + 9), k * 9); n.set(nor.subarray(from, from + 9), k * 9); });
  g.dispose();
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(p, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  out.addGroup(0, walls.length * 3, 0);
  out.addGroup(walls.length * 3, tops.length * 3, 1);
  return out;
}

const BOARD_BOX = { x0: -HALF, y0: -HALF, x1: HALF, y1: HALF };

/** The ground is drawn first, so that a layer can lie on it without being cut by its bumps (transit-scene.ts). */
export const GROUND_ORDER = -2;

let paper: HTMLElement | null = null;
/** A colour token as on light paper: the model, and so its pictures in documents, look the same in both themes. */
export function inkOf(name: string): string {
  if (!paper?.isConnected) {
    paper = document.createElement('i');
    paper.className = 'paper';
    paper.hidden = true;
    document.body.append(paper);
  }
  return getComputedStyle(paper).getPropertyValue(name).trim() || '#888';
}
export const colour = (name: string) => new THREE.Color(inkOf(name));

/** What an extra layer of the 3D view needs. */
export interface Stage3D {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  orbit: OrbitControls;
  host: HTMLElement;
  canvas: HTMLCanvasElement;
  render(): void;
  /** Altitude drawn at y = 0. */
  datum(): number;
  volumes(): THREE.Mesh[];
  /** Called after each image; returns how to stop. */
  onDraw(f: () => void): () => void;
  /** Two drawings side by side: called before each half with « is it the project's? », then with true. Returns how to stop. */
  onSide(f: (mine: boolean) => void): () => void;
}

/**
 * `street`: a point on the street side when known; the first view comes from there. `limits`: what the confirmed rules ask along
 * the limits that were marked; null while they are not shown. `bays`: walls are being marked with this kind of windows.
 */
export function createScene(host: HTMLElement, model: Model, parcel: Pt[], street: Pt | undefined, hooks: ToolHooks, streetWay?: () => Promise<Pt | null>, land: Pt[][] = [parcel], limits: () => Ask[] | null = () => null, bays: () => Bay | null = () => null) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, stencil: true, powerPreference: 'high-performance' });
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

  const ambient = new THREE.HemisphereLight(0xffffff, 0xb8b2a2, 1.5);
  scene.add(ambient);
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
    /** Retaining walls: seen from both sides. */
    retaining: new THREE.MeshLambertMaterial({ color: colour('--faint'), side: THREE.DoubleSide }),
    neighbour: new THREE.MeshLambertMaterial({ color: colour(dark ? '--faint' : '--surface') }),
    existing: new THREE.MeshLambertMaterial({ color: colour(dark ? '--muted' : '--hairline-2') }),
    neighbourRoof: new THREE.MeshLambertMaterial({ color: colour(dark ? '--faint' : '--surface') }),
    existingRoof: new THREE.MeshLambertMaterial({ color: colour(dark ? '--muted' : '--hairline-2') }),
    building: new THREE.MeshLambertMaterial({ color: colour('--accent') }),
    /** The other volumes, while the shape of one is edited. */
    behind: new THREE.MeshLambertMaterial({ color: colour('--accent').lerp(colour('--surface'), 0.6) }),
    /** Leaves the depth of the volume as it was: what `recul` paints still shows on a chosen roof. */
    picked: new THREE.MeshBasicMaterial({ color: colour('--marginal'), depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 }),
    line: new THREE.LineBasicMaterial({ color: colour('--accent') }),
    floor: new THREE.LineBasicMaterial({ color: colour('--surface') }),
    test: new THREE.LineBasicMaterial({ color: colour('--marginal') }),
    edges: new THREE.LineBasicMaterial({ color: colour(dark ? '--hairline' : '--hairline-2') }),
  };

  const context = new THREE.Group();
  const project = new THREE.Group();
  /** Base and trees of the card model. */
  const decor = new THREE.Group();
  const woods = new THREE.Group();
  scene.add(context, project, decor, woods);
  /** Another drawing, side by side with the project: one scene, one camera, drawn twice (compare.ts). */
  const rivals = new THREE.Group();
  rivals.visible = false;
  scene.add(rivals);
  let rival: { blocks: Block[]; /** Altitude of its lowest floor. */ z: number; /** The project is on the right. */ right: boolean; names: [string, string] } | null = null;
  /** Only the other one is drawn, for its picture in « Études ». */
  let alone = false;
  const sides = new Set<(mine: boolean) => void>();
  function paintAll(): void {
    if (!rival) return renderer.render(scene, camera);
    const size = renderer.getSize(new THREE.Vector2());
    const w = Math.floor(size.x / 2);
    renderer.setScissorTest(true);
    for (const mine of [true, false]) {
      [project.visible, rivals.visible, own.group.visible, theirs.group.visible] = [mine, !mine, mine, !mine];
      sides.forEach((f) => f(mine));
      const x = mine === rival.right ? size.x - w : 0;
      renderer.setViewport(x, 0, w, size.y);
      renderer.setScissor(x, 0, w, size.y);
      renderer.shadowMap.needsUpdate = true; // each has its own shadows
      renderer.render(scene, camera);
    }
    [project.visible, rivals.visible, own.group.visible, theirs.group.visible] = [true, false, true, false];
    sides.forEach((f) => f(true));
    renderer.setScissorTest(false);
    renderer.setViewport(0, 0, size.x, size.y);
  }
  const study = { background: scene.background as THREE.Color, ground: mats.ground.color.clone(), neighbour: mats.neighbour.color.clone(), existing: mats.existing.color.clone(), edges: mats.edges.color.clone() };
  let card: { base: THREE.CanvasTexture; trees: Tree[] } | null = null;
  let wood: Woods = { essences: false, pick: null, winter: false };
  let soft: ReturnType<typeof createSoftLight> | null = null;
  let last: { site: Site3D | null; showExisting: boolean } = { site: null, showExisting: false };
  let volumes: THREE.Mesh[] = [];
  let z0 = model.project.baseZ; // altitude drawn at y = 0

  // --- render only when something changed ------------------------------------
  const drawn = new Set<() => void>();
  let queued = false;
  let still = 0;
  let softFrame = 0;
  /** While a picture is being made, the view waits. */
  let posing = false;
  /** Something of the picture changed while it was being made. */
  let spoiled = false;
  let gone = false;
  function settle(): void {
    clearTimeout(still);
    cancelAnimationFrame(softFrame);
    soft?.restart();
    if (!soft || posing || rival) return;
    still = window.setTimeout(function more() {
      if (soft && !soft.step()) softFrame = requestAnimationFrame(more);
    }, STILL);
  }
  function render(shadows = false): void {
    if (posing || gone) return;
    if (shadows) renderer.shadowMap.needsUpdate = true;
    settle();
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      if (posing) return;
      settleGround();
      // The soft light leaves the shadows of its last direction behind.
      if (soft) renderer.shadowMap.needsUpdate = true;
      paintAll();
      drawn.forEach((f) => f());
    });
  }
  orbit.addEventListener('change', () => render());

  // --- the ground that answers to the building -------------------------------
  let coarse: { mesh: THREE.Mesh; index: THREE.BufferAttribute } | null = null;
  let soil: { plot(): Plot | null; finished(): Finished | null; /** The same for the one beside. */ rival(): Finished | null } | null = null;
  /** The parcel's ground for one drawing: its surface, its limit, its contour lines and its trees. */
  function createPiece() {
    const group = new THREE.Group();
    const lines = new THREE.Group();
    const trees = new THREE.Group();
    group.add(lines, trees);
    let fine: ReturnType<typeof createEarth> | null = null;
    let edgeOfLand: THREE.LineSegments | null = null;
    let now: { plot: Plot; g: Finished | null } | null = null;
    let planted = '';
    const ground = () => (now?.g ? groundWith(now.g) : last.site?.ground ?? null);
    return {
      group, trees,
      get finished() { return now?.g ?? null; },
      tinted(on: boolean): void { fine?.tinted(on); },
      /** `open`: the fine surface is shown; else IGN's own is there, and only the limit lies on it. */
      lay(plot: Plot | null, g: Finished | null, open: boolean): void {
        now = plot && { plot, g };
        const on = open ? g?.plot ?? plot : null;
        if (on && (fine?.plot !== on || fine.z0 !== z0)) {
          if (fine) group.remove(fine.group);
          fine?.dispose();
          fine = createEarth(on, z0, mats.ground, mats.retaining);
          (fine.group.children[0] as THREE.Mesh).renderOrder = GROUND_ORDER;
          fine.group.children[0].children[0].renderOrder = GROUND_ORDER + 0.5;
          group.add(fine.group);
        }
        if (fine) fine.group.visible = !!on;
        if (on) { fine!.fill(g); fine!.tinted(!mapped); }
        if (edgeOfLand) { group.remove(edgeOfLand); edgeOfLand.geometry.dispose(); }
        edgeOfLand = plot && drape(plot, g, z0, mats.line);
        if (edgeOfLand) group.add(edgeOfLand);
        this.contours();
      },
      contours(): void {
        dropGroup(lines);
        const under = ground();
        if (now && under && (card || cut)) lines.add(reliefMesh(under, z0, { land: now.plot.land, keep: 'inside' }));
      },
      /** Trees on the parcel stand on its ground: none is told to be cut down or saved by the earthworks. */
      plant(list: Tree[], again: boolean): void {
        const under = ground();
        const key = list.map((t) => `${card!.trees.indexOf(t)}:${under ? groundAt(under, t.at).toFixed(2) : ''}`).join();
        if (!again && key === planted) return;
        planted = key;
        dropGroup(trees);
        if (list.length) trees.add(treeMeshes(list, under, z0, wood));
      },
      meshes: (): THREE.Mesh[] => (fine?.group.visible ? meshes(fine.group) : []),
      dispose(): void {
        fine?.dispose();
        edgeOfLand?.geometry.dispose();
        dropGroup(lines);
        dropGroup(trees);
      },
    };
  }
  const [own, theirs] = [createPiece(), createPiece()];
  theirs.group.visible = false;
  scene.add(own.group, theirs.group);
  /** What the ground on screen was drawn from. */
  let laid: { g: Finished | null; h: Finished | null; plot: Plot | null; open: boolean; pair: boolean; z0: number } = { g: null, h: null, plot: null, open: false, pair: false, z0: 0 };
  let stale = false;
  let mapped = false;
  /** Only the site with the project has a finished ground. */
  const finishedNow = () => (absent && !rival ? null : soil?.finished() ?? null);
  /** Once an image, however many times the drawing changed: before anything that shows the ground. */
  function settleGround(force = false): void {
    if (!stale && !force) return;
    stale = false;
    const plot = soil?.plot() ?? null;
    const g = alone ? null : plot && finishedNow();
    const h = plot && rival ? soil!.rival() : null;
    // Opened for both halves of a comparison, or IGN's cells would stick out of one of them.
    const open = !!plot && (!!g || !!h || !!last.site?.ground?.patches?.length);
    const was = laid;
    const again = force || plot !== was.plot || open !== was.open || z0 !== was.z0;
    if (!again && g === was.g && h === was.h && !!rival === was.pair) return;
    laid = { g, h, plot, open, pair: !!rival, z0 };
    own.lay(plot, g, open);
    theirs.lay(rival ? plot : null, h, open);
    if (coarse && again) coarse.mesh.geometry.setIndex(open ? withoutHole(coarse.index.array, last.site!.ground!.n - 1, plot!.hole) : coarse.index);
    if (again) drawDecor();
    else { layBoard(); drawTrees(); }
    renderer.shadowMap.needsUpdate = true;
  }
  /** Ground and what surrounds the project: what a pointer can meet. */
  const around = (): THREE.Mesh[] => [...meshes(context), ...own.meshes()];

  function setSite(site: Site3D | null, showExisting: boolean): void {
    coarse = null;
    spoiled = true;
    last = { site, showExisting };
    emptyGroup(context);
    const g = site?.ground;
    if (g) {
      const geo = new THREE.PlaneGeometry(2 * g.half, 2 * g.half, g.n - 1, g.n - 1).rotateX(-Math.PI / 2);
      const p = geo.attributes.position;
      for (let i = 0; i < p.count; i++) p.setY(i, g.z[i] - z0);
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, mats.ground);
      m.receiveShadow = true;
      m.renderOrder = GROUND_ORDER;
      context.add(m);
      coarse = { mesh: m, index: geo.index! };
    } else {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2), mats.ground);
      m.receiveShadow = true;
      m.renderOrder = GROUND_ORDER;
      context.add(m);
    }
    for (const [mat, top, all] of [
      [mats.neighbour, mats.neighbourRoof, site?.neighbours.filter((n) => !n.onParcel)],
      [mats.existing, mats.existingRoof, showExisting ? site?.neighbours.filter((n) => n.onParcel) : []],
    ] as const) {
      const list = all ?? [];
      // A roof across the edge of the board can't be cut cleanly: that building stays a block.
      const whole = (n: Neighbour) => n.roof && n.roof.method !== 'bloc' && !(card && n.ring.some((p) => Math.abs(p[0]) > HALF || Math.abs(p[1]) > HALF));
      const shaped = list.flatMap((n) => (whole(n) ? [n.roof!] : []));
      if (shaped.length) {
        const r = roofMesh(shaped, z0);
        const geo = new THREE.BufferGeometry();
        const pos = new Float32Array(r.roof.length + r.walls.length);
        pos.set(r.roof);
        pos.set(r.walls, r.roof.length);
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.computeVertexNormals();
        geo.addGroup(0, r.roof.length / 3, 1);
        geo.addGroup(r.roof.length / 3, r.walls.length / 3, 0);
        const m = new THREE.Mesh(geo, [mat, top]);
        m.castShadow = m.receiveShadow = true;
        const lines = new THREE.BufferGeometry();
        lines.setAttribute('position', new THREE.BufferAttribute(r.edges, 3));
        context.add(m, new THREE.LineSegments(lines, mats.edges));
      }
      const geos = list.filter((n) => !whole(n)).flatMap((n) => {
        const base = Number.isFinite(n.groundZ) ? n.groundZ - z0 : 0;
        // On the card model, buildings stop at the edge of the board.
        const [ring, holes] = card ? [clipRing(n.ring, BOARD_BOX), n.holes.map((h) => clipRing(h, BOARD_BOX)).filter((h) => h.length > 2)] : [n.ring, n.holes];
        return ring.length > 2 ? [prism(ring, base - 1, base + (n.height ?? 0.2), holes)] : [];
      });
      if (!geos.length) continue;
      const blocks = topsApart(mergeGeometries(geos));
      geos.forEach((x) => x.dispose());
      const m = new THREE.Mesh(blocks, [mat, top]);
      m.castShadow = m.receiveShadow = true;
      context.add(m, new THREE.LineSegments(new THREE.EdgesGeometry(blocks, 30), mats.edges));
    }
    drawDecor();
    settleGround(true);
    render(true);
  }

  let board: { mesh: THREE.Mesh; low: number } | null = null;
  /** Goes down with a pit deeper than it is thick. */
  function layBoard(): void {
    if (!card && !cut) return;
    const ground = last.site?.ground ?? null;
    const low = lowestOf(ground, [laid.g, laid.h]);
    if (board?.low === low) return;
    if (board) { decor.remove(board.mesh); board.mesh.geometry.dispose(); (board.mesh.material as THREE.Material).dispose(); }
    board = { mesh: boardMesh(ground, z0, low), low };
    decor.add(board.mesh);
  }
  function drawDecor(): void {
    dropGroup(decor);
    const ground = last.site?.ground ?? null;
    board = null;
    layBoard();
    if (ground && (card || cut)) decor.add(reliefMesh(ground, z0, laid.plot ? { land: laid.plot.land, keep: 'outside' } : undefined));
    own.contours();
    theirs.contours();
    planted = '';
    drawTrees();
  }
  let planted = '';
  /** Only the trees, and only when others are shown than before: this runs on every step of a drag. */
  function drawTrees(): void {
    if (!card) { for (const w of [woods, own.trees, theirs.trees]) dropGroup(w); return; }
    // A tree standing where the project is drawn would stick out of it; one across the section would show as a hollow shell.
    const free = card.trees.filter((t) => (last.showExisting || ![...(alone ? [] : model.project.blocks), ...(rival?.blocks ?? [])].some((b) => inside(t.at, b.outline)))
      && (!cut || rival || cut.plane.distanceToPoint(new THREE.Vector3(t.at[0], 0, -t.at[1])) > reachOf(t)));
    const again = planted === '' || !woods.children.length;
    const here = laid.plot ? free.filter((t) => onLand(laid.plot!, t.at)) : [];
    own.plant(here, again);
    theirs.plant(rival ? here : [], again);
    const now = `${here.length} ${free.map((t) => card!.trees.indexOf(t)).join()}`;
    if (now === planted && !again) return;
    planted = now;
    dropGroup(woods);
    woods.add(treeMeshes(here.length ? free.filter((t) => !here.includes(t)) : free, last.site?.ground ?? null, z0, wood));
  }

  // --- the site cut open -----------------------------------------------------
  const caps = new THREE.Group();
  scene.add(caps);
  let cut: { line: Cut; plane: THREE.Plane } | null = null;
  /** Takes away what stands before the section line and fills what it cuts. */
  function setCut(line: Cut | null, solids: Solid[]): void {
    spoiled = true;
    const was = !!cut;
    dropGroup(caps);
    cut = null;
    renderer.clippingPlanes = [];
    if (line) {
      const { look } = axes(line);
      // A finger's width before the filled faces, so that they are not cut themselves.
      const plane = new THREE.Plane(new THREE.Vector3(look[0], 0, -look[1]), -(line.a[0] * look[0] + line.a[1] * look[1]) + 0.03);
      cut = { line, plane };
      renderer.clippingPlanes = rival ? [] : [plane];
      settleGround();
      caps.add(capMeshes(line, solids, model.project, last.site?.ground ?? null, z0, finishedNow()));
    }
    recul.cross();
    if (was !== !!cut) drawDecor();
    else drawTrees();
    render(true);
  }
  /** Turns the view so that the cut faces it. */
  function faceCut(): void {
    if (!cut) return;
    const { look, at, length } = axes(cut.line);
    const c = at(length / 2);
    const far = Math.max(60, length * 0.95);
    const y = model.project.baseZ - z0;
    camera.position.set(c[0] - look[0] * far, y + far * 0.45, -(c[1] - look[1] * far));
    orbit.target.set(c[0], y + far * 0.12, -c[1]);
    orbit.update();
    render(true);
  }

  /** Colour by species, species pointed at, leaves on or off. */
  function setWoods(next: Woods): void {
    if (next.essences === wood.essences && next.pick === wood.pick && next.winter === wood.winter) return;
    wood = next;
    if (!card) return;
    spoiled = true;
    planted = '';
    drawTrees();
    render(true);
  }

  /** The tree under a pixel of the page, unless a building stands before it. */
  function treeAt(x: number, y: number): Tree | null {
    if (!card || posing || rival) return null;
    const b = canvas.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), camera);
    if (cut && cut.plane.distanceToPoint(ray.ray.origin) < 0) ray.near = ray.ray.distanceToPlane(cut.plane) ?? Infinity;
    const crowns = [...woods.children, ...own.trees.children].flatMap((g) => g.children).filter((o) => o.userData.trees);
    const hit = ray.intersectObjects(crowns, false)[0];
    if (!hit) return null;
    ray.far = hit.distance;
    if (ray.intersectObjects([...volumes, ...around()], false).length) return null;
    return (hit.object.userData.trees as Tree[])[hit.instanceId!] ?? null;
  }

  /** Card model: white blocks, painted base, trees, soft light. Null: the plain study view. */
  function setCard(next: { base: HTMLCanvasElement; trees: Tree[] } | null): void {
    spoiled = true;
    card?.base.dispose();
    soft?.dispose();
    soft = null;
    card = null;
    if (next) {
      const base = new THREE.CanvasTexture(next.base);
      base.colorSpace = THREE.SRGBColorSpace;
      base.anisotropy = 8;
      card = { base, trees: next.trees };
      soft = createSoftLight(renderer, scene, camera, sun, ambient);
    }
    scene.background = card ? new THREE.Color(CARD.table) : study.background;
    mats.ground.map = card?.base ?? null;
    mats.ground.needsUpdate = true;
    mats.ground.color.copy(card ? new THREE.Color('#fff') : study.ground);
    mats.neighbour.color.copy(card ? new THREE.Color(CARD.block) : study.neighbour);
    mats.existing.color.copy(card ? new THREE.Color(CARD.existing) : study.existing);
    mats.neighbourRoof.color.copy(card ? new THREE.Color(CARD.roof) : study.neighbour);
    mats.existingRoof.color.copy(card ? new THREE.Color(CARD.existingRoof) : study.existing);
    mats.edges.color.copy(card ? new THREE.Color(CARD.edge) : study.edges);
    // Shade from both faces: the plain view only needs the far one, but light would then creep in under the walls.
    for (const m of [mats.neighbour, mats.existing, mats.neighbourRoof, mats.existingRoof, mats.building]) m.shadowSide = card ? THREE.DoubleSide : null;
    ambient.intensity = card ? 2.7 : 1.5;
    const half = card ? HALF * Math.SQRT2 : SHADOW_HALF;
    Object.assign(sun.shadow.camera, { left: -half, right: half, top: half, bottom: -half });
    sun.shadow.camera.updateProjectionMatrix();
    setSite(last.site, last.showExisting);
  }

  /** The view as it is, `width` pixels wide, with its credit on a line below. Null when the drawing changed meanwhile. */
  async function picture(width: number, credit: string): Promise<Blob | null> {
    const ratio = renderer.getPixelRatio();
    clearTimeout(still);
    cancelAnimationFrame(softFrame);
    if (posing) return null;
    settleGround();
    posing = true;
    spoiled = false;
    orbit.enabled = false;
    const light = soft;
    try {
      renderer.setPixelRatio(Math.max(ratio, width / Math.max(1, host.clientWidth)));
      if (light && !rival) {
        light.restart();
        while (!light.step()) {
          await new Promise((r) => { setTimeout(r, 0); });
          if (spoiled) return null;
        }
      } else {
        renderer.shadowMap.needsUpdate = true;
        paintAll();
      }
      const out = document.createElement('canvas');
      const line = Math.round(canvas.width / 50);
      out.width = canvas.width;
      out.height = canvas.height + 2 * line;
      const c = out.getContext('2d')!;
      c.fillStyle = '#fff';
      c.fillRect(0, 0, out.width, out.height);
      c.drawImage(canvas, 0, 0);
      c.fillStyle = '#1c1b16';
      c.font = `${line * 0.8}px sans-serif`;
      c.textBaseline = 'middle';
      c.fillText(credit, line, canvas.height + line, out.width - 2 * line);
      if (rival) for (const i of [0, 1]) {
        const x = (i * out.width) / 2;
        const name = rival.names[i];
        c.fillStyle = '#fff';
        c.fillRect(x, 0, Math.min(out.width / 2, c.measureText(name).width + 2 * line), 2 * line);
        c.fillRect(out.width / 2 - 1, 0, 2, canvas.height);
        c.fillStyle = '#1c1b16';
        c.fillText(name, x + line, line, out.width / 2 - 2 * line);
      }
      return await new Promise((r) => { out.toBlob(r, 'image/png'); });
    } finally {
      posing = false;
      if (!gone) {
        orbit.enabled = true;
        renderer.setPixelRatio(ratio);
        render(true);
      }
    }
  }

  /**
   * Pictures of several drawings, each alone on the site, seen by somebody who stands in the street: eyes level, walls upright.
   * The view waits until `end`, which must come. Null when it is busy.
   */
  function poses() {
    if (posing || rival) return null;
    clearTimeout(still);
    cancelAnimationFrame(softFrame);
    posing = alone = true;
    const [ratio, size, clip] = [renderer.getPixelRatio(), renderer.getSize(new THREE.Vector2()), renderer.clippingPlanes];
    const hidden = [caps, overlay, own.group, project];
    renderer.clippingPlanes = [];
    tools.setAiming('compare', true);
    const eye = new THREE.PerspectiveCamera(50, 1, 0.4, 1500);
    return {
      /** `up`: altitude of the eyes; `half`: half of what they see from left to right (radians). */
      take(d: { blocks: Block[]; z: number }, at: Pt, to: Pt, up: number, half: number, w: number, h: number): HTMLCanvasElement {
        rival = { blocks: d.blocks, z: d.z, right: false, names: ['', ''] };
        update();
        settleGround();
        for (const g of hidden) g.visible = false;
        rivals.visible = theirs.group.visible = true;
        sides.forEach((f) => f(false));
        // The horizon is low in the picture, without tilting the head: only the top of a taller view is kept.
        const tall = 2 * HORIZON * h;
        eye.fov = (2 * Math.atan((Math.tan(half) * tall) / w) * 180) / Math.PI;
        eye.aspect = w / tall;
        eye.setViewOffset(w, tall, 0, 0, w, h);
        eye.position.set(at[0], up - z0, -at[1]);
        eye.lookAt(to[0], up - z0, -to[1]);
        renderer.setPixelRatio(1);
        renderer.setSize(w, h, false);
        renderer.shadowMap.needsUpdate = true;
        renderer.render(scene, eye);
        const out = document.createElement('canvas');
        [out.width, out.height] = [w, h];
        out.getContext('2d')!.drawImage(canvas, 0, 0);
        return out;
      },
      end(): void {
        rival = null;
        posing = alone = false;
        if (gone) return;
        for (const g of hidden) g.visible = true;
        rivals.visible = theirs.group.visible = false;
        sides.forEach((f) => f(true));
        renderer.clippingPlanes = clip;
        tools.setAiming('compare', false);
        renderer.setPixelRatio(ratio);
        renderer.setSize(size.x, size.y);
        shape();
        update();
      },
    };
  }

  /** The drawn project is put aside while the view shows the site without it. */
  let absent = false;
  /** A map lies on the ground: its colours are the only ones there. */
  function setMapped(on: boolean): void {
    if (mapped === on) return;
    mapped = on;
    own.tinted(!on);
    theirs.tinted(!on);
    update();
  }
  function setAbsent(on: boolean): void {
    if (absent === on) return;
    absent = on;
    update();
  }
  /** The volume whose shape is being edited, drawn in place of its block (forme/session.ts). */
  let form: { id: number; solid: Form } | null = null;
  function update(): void {
    spoiled = true;
    emptyGroup(project);
    const p = model.project;
    const y = p.baseZ - z0;
    const build = (into: THREE.Group, blocks: Block[], y: number, on = grounded(blocks)) => blocks.map((b) => {
      const shaped = form?.id === b.id && into === project ? solidMesh(form.solid, y, mats.building, mats.floor) : null;
      const m = shaped?.mesh ?? new THREE.Mesh(blockGeometry(b, y, !on.has(b.id)), form && into === project ? mats.behind : mats.building);
      m.castShadow = m.receiveShadow = true;
      m.userData.block = b.id;
      const lines = shaped?.edges ?? blockLines(b, y, mats.floor);
      lines.renderOrder = 1; // over what `recul` paints on the walls
      into.add(m, lines);
      return m;
    });
    stale = true;
    volumes = build(project, absent && !rival ? [] : p.blocks, y);
    const flat = soil?.plot() ? [] : land;
    for (const r of flat) project.add(loop(r, y + 0.08, mats.line));
    emptyGroup(rivals);
    if (rival) {
      build(rivals, rival.blocks, rival.z - z0);
      for (const r of flat) rivals.add(loop(r, rival.z - z0 + 0.08, mats.line));
    }
    recul.update(absent ? [] : p.blocks, !!rival, form?.id);
    for (const t of rival || trialOn('recul') ? [] : testLevels(p, parcel)) for (const r of t.region) project.add(loop(r, y + t.z, mats.test), loop(r, y + t.top, mats.test));
    const s = model.selected;
    const mark = (g: THREE.BufferGeometry) => { const k = new THREE.Mesh(g, mats.picked); k.renderOrder = 0.3; project.add(k); };
    for (const id of absent || rival || form ? [] : idsOf(s)) {
      const b = p.blocks.find((x) => x.id === id);
      if (!s || !b || s.corner !== undefined) continue;
      if (s.wall === undefined) mark(roofGeometry(b, y));
      else {
        const w = edge(ringsOf(b)[s.ring ?? 0], s.wall);
        const [z1, z2] = s.level === undefined ? [b.from, topOf(b)] : [b.from + s.level * b.floorH, b.from + (s.level + 1) * b.floorH];
        mark(wallFace(w.a, w.b, y + z1, y + z2));
      }
    }
    drawTrees();
    tools.refresh();
    render(true);
  }

  /** Drapes the sun-hours map on the ground; unlit, so its colours match the legend exactly. */

  function setSun(v: [number, number, number]): void {
    spoiled = true;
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
    if (posing || (!marks.length && !overlay.children.length)) return;
    emptyGroup(overlay);
    const y = model.project.baseZ - z0;
    for (const m of marks) {
      overlay.add(m.kind === 'wall' ? new THREE.Mesh(wallFace(m.a, m.b, y + m.z0, y + m.z1), markMats.face)
        : m.kind === 'flat' ? new THREE.Mesh(flatFace(m.rings, y + m.z), markMats.face)
          : m.kind === 'outline' ? loop(m.ring, y + m.z, markMats.line)
            : new THREE.Points(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(m.p[0], y + m.z, -m.p[1])]), markMats.point));
    }
    // The pointer passing over the building must not undo the soft light.
    if (soft?.ready && !queued && !posing) soft.under(overlay);
    else render();
  }
  const stage: Stage3D = {
    scene, camera, orbit, host, canvas,
    render: () => render(),
    datum: () => z0,
    volumes: () => volumes,
    onDraw(f) {
      drawn.add(f);
      return () => { drawn.delete(f); };
    },
    onSide(f) {
      sides.add(f);
      return () => { sides.delete(f); };
    },
  };

  const recul = createRecul(stage, model, parcel, mats.ground, { limit: colour('--marginal'), missing: colour('--nogo'), pale: colour('--surface'), glass: colour('--ink') }, () => (trialOn('recul') ? limits() ?? testAsks(model.project, parcel) : []), () => (trialOn('recul') ? bays() : null), () => cut?.line ?? null);

  const tools = createTools({
    canvas, model, parcel, land, hooks, show,
    aim(ray, x, y) {
      const b = canvas.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), camera);
      // What the section took away cannot be picked.
      ray.near = 0;
      if (cut && cut.plane.distanceToPoint(ray.ray.origin) < 0) ray.near = ray.ray.distanceToPlane(cut.plane) ?? Infinity;
    },
    pixelSize: (at) => (2 * camera.position.distanceTo(at) * Math.tan((camera.fov * Math.PI) / 360)) / Math.max(1, canvas.clientHeight),
    volumes: () => volumes,
    context: around,
    base: () => model.project.baseZ - z0,
    holdCamera: (held) => { orbit.enabled = !held; },
    over: host,
    screen(p, up) {
      const v = new THREE.Vector3(p[0], model.project.baseZ - z0 + up, -p[1]).project(camera);
      const b = canvas.getBoundingClientRect();
      return v.z > 1 ? null : [b.left + ((v.x + 1) / 2) * b.width, b.top + ((1 - v.y) / 2) * b.height];
    },
    onDraw: (f) => stage.onDraw(f),
    neighbours: () => last.site?.neighbours ?? [],
    street: streetWay,
    // The controls were off when this finger landed. Told to them alone: for the rest of the page it is no new press.
    giveFinger: (e) => { (orbit as unknown as { _onPointerDown(e: PointerEvent): void })._onPointerDown(e); },
    drawButtons: (on) => {
      orbit.mouseButtons = on
        ? { LEFT: null, MIDDLE: THREE.MOUSE.ROTATE, RIGHT: THREE.MOUSE.ROTATE }
        : { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
      // One finger draws; two always move the view.
      orbit.touches = { ONE: on ? null : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };
    },
  });

  /** Shows another drawing beside the project; null: the project alone. The section and the drawing tools wait meanwhile. */
  function setRival(next: typeof rival): void {
    const was = !!rival;
    rival = next;
    if (was !== !!next) {
      renderer.clippingPlanes = !next && cut ? [cut.plane] : [];
      caps.visible = !next;
      tools.setAiming('compare', !!next);
      shape();
    }
    update();
  }
  /** Each of them has half of the view. */
  function shape(): void {
    camera.aspect = host.clientWidth / Math.max(1, host.clientHeight) / (rival ? 2 : 1);
    camera.updateProjectionMatrix();
  }
  const resize = new ResizeObserver(() => {
    const [w, h] = [host.clientWidth, host.clientHeight];
    if (!w || !h) return;
    spoiled = true;
    shape();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
    renderer.setSize(w, h);
    render();
  });
  resize.observe(host);

  return {
    stage,
    update,
    setSite,
    setAbsent, setMapped,
    setRival,
    /** The ground answers to the building from now on; null: IGN's, as it is. */
    setSoil(next: typeof soil): void { soil = next; stale = true; update(); },
    setForm(next: { id: number; solid: Form } | null) { form = next; update(); },
    /** What can hide the volume being edited. */
    before: () => [...volumes.filter((m) => m.userData.block !== form?.id), ...around()],
    setSun,
    setCard,
    setWoods,
    treeAt,
    setCut,
    faceCut,
    /** The view is cut open now: not while two drawings are compared. */
    cutShown: () => !!cut && !rival,
    /** The wall of a drawn volume under a pixel of the page, when nothing stands before it. `block` alone: its roof. */
    wallAt(x: number, y: number): { block: number; face: number | null } | null {
      if (rival) return null;
      const b = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), camera);
      if (cut && cut.plane.distanceToPoint(ray.ray.origin) < 0) ray.near = ray.ray.distanceToPlane(cut.plane) ?? Infinity;
      const block = ray.intersectObjects([...volumes, ...around()], false)[0]?.object.userData.block as number | undefined;
      return block === undefined ? null : { block, face: recul.wallAt(ray, block) };
    },
    /** Ground position of what is under a pixel of the page, taken just inside the face that is hit. */
    pointAt(x: number, y: number): Pt | null {
      if (rival) return null;
      const b = canvas.getBoundingClientRect();
      const ray = new THREE.Raycaster();
      ray.setFromCamera(new THREE.Vector2(((x - b.left) / b.width) * 2 - 1, 1 - ((y - b.top) / b.height) * 2), camera);
      if (cut && cut.plane.distanceToPoint(ray.ray.origin) < 0) ray.near = ray.ray.distanceToPlane(cut.plane) ?? Infinity;
      const faces = caps.children.flatMap((g) => meshes(g as THREE.Group));
      const hit = ray.intersectObjects([...volumes, ...around(), ...faces], false)[0];
      if (!hit || hit.object.userData.block !== undefined || hit.object.name === 'projet') return null;
      if (cut && faces.includes(hit.object as THREE.Mesh)) {
        // On a cut face: the building is just behind it, whatever the angle of view.
        const inward = cut.plane.normal;
        return [hit.point.x + inward.x * 0.1, -(hit.point.z + inward.z * 0.1)];
      }
      const p = hit.point.addScaledVector(ray.ray.direction, 0.15);
      return [p.x, -p.z];
    },
    picture,
    poses,
    /** Whether the soft light is finished (browser tests). */
    settled: () => !soft || soft.ready,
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
    drawNow(shadows = true) {
      settleGround();
      renderer.shadowMap.needsUpdate = shadows;
      paintAll();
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
      const solid = [...volumes, ...around().filter((c) => c.castShadow)];
      const o = new THREE.Vector3(p[0], z - z0, -p[1]);
      return suns.filter(([x, y, u]) => !new THREE.Raycaster(o, new THREE.Vector3(x, u, -y)).intersectObjects(solid).length).length;
    },
    /** What the graphics card holds and drew last (leak and load tests). */
    load: () => ({ ...renderer.info.memory, triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }),
    gpu(): string {
      const gl = renderer.getContext();
      const x = gl.getExtension('WEBGL_debug_renderer_info');
      return x ? String(gl.getParameter(x.UNMASKED_RENDERER_WEBGL)) : 'inconnu';
    },
    dispose() {
      gone = spoiled = true;
      dropGroup(woods);
      resize.disconnect();
      posing = true;
      clearTimeout(still);
      cancelAnimationFrame(softFrame);
      soft?.dispose();
      card?.base.dispose();
      dropGroup(decor);
      dropGroup(caps);
      tools.dispose();
      recul.dispose();
      orbit.dispose();
      emptyGroup(context);
      emptyGroup(project);
      emptyGroup(rivals);
      own.dispose();
      theirs.dispose();
      for (const m of [...Object.values(mats), ...Object.values(markMats)]) m.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
