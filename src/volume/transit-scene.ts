/** The transport layer of the 3D view: ribbons on the ground, masts at the stations, names, distant blocks. */

import * as THREE from 'three';
import { badges, inkOn } from '../context/themes/transports/draw';
import type { Poly } from '../context/geo';
import type { Network, Stop } from '../context/themes/transports/network';
import { el } from '../ui/dom';
import type { Pt } from './frame';
import { colour, GROUND_ORDER, type Stage3D } from './scene3d';
import { widen } from '../dataviz3d/camera';
import { groundAt, HALF, type Ground } from './site3d';
import { createPress, isTouch } from '../ui/touch';
import { REACH, type Route } from './transit-data';
import { groundRing, without, type Blocks } from './transit-far';
import { edges, lay, resample, strands, type Ribbon } from './transit-ribbons';

/** Same height for every mast: it lifts the name above the roofs and measures nothing. */
const MAST = 42;
/** Metres of width per vehicle an hour. */
export const WIDTH_PER_VEHICLE = 0.55;
/** Under this a ribbon cannot be seen from the district view. */
const THIN = 1.2;
/** Lines whose frequency is not known, or that do not run at that hour. */
const UNKNOWN = { rail: 4, bus: 2 };
/**
 * Over a theme of the model the lines are only context: dark and thin with a white edge, whatever the theme. Their official
 * colours would pass for classes of it (the orange of a line for a noise level); they stay on the badges of the stations.
 */
export const OVER_THEME = { rail: '#1c1b16', bus: '#615c4d', edge: '#ffffff', scale: 0.5, thin: { rail: 3.5, bus: 1.5 }, more: 1.5 };
/** Names of bus stops shown at once: more would hide the lines. */
const BUS_NAMES = { beside: 5, alone: 10 };
/** Nearer than this the site needs no sign, and its mast would stand in the drawing. */
const CLOSE = 250;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export type Target = { stop: Stop } | { route: Route } | null;
export interface SceneData { net: Network; routes: Route[]; stops: Stop[]; feet: Poly[][] | null }

export function createTransitScene(stage: Stage3D, ground: Ground | null, inner: () => Ground | null, data: SceneData, onHover: (t: Target, x: number, y: number) => void) {
  // Everything is built in altitudes, then lowered: the workshop may learn its own zero later.
  const { camera, orbit } = stage;
  const root = new THREE.Group();
  const zero = ground ? groundAt(ground, [0, 0]) : 0;
  const lift = (p: Pt): number => {
    const g = inner();
    if (!ground) return 0;
    return (g && Math.max(Math.abs(p[0]), Math.abs(p[1])) < g.half - 5 ? groundAt(g, p) : groundAt(ground, p)) - zero;
  };
  const place = () => { root.position.y = ground ? zero - stage.datum() : 0; };
  place();
  stage.scene.add(root);

  const ink = colour('--ink');
  const paper = colour('--surface');
  const grey = colour('--muted');
  const pale = colour('--faint');
  const accent = colour('--accent');
  const mats = {
    ground: new THREE.MeshLambertMaterial({ color: colour('--surface-2') }),
    block: new THREE.MeshLambertMaterial({ color: colour('--surface'), flatShading: true }),
    // Drawn just after the ground and before the buildings, which then cover it as they should.
    ribbon: new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
    // What stands behind a building shows through, lighter; the stencil keeps overlaps from adding up.
    ghost: new THREE.MeshBasicMaterial({
      vertexColors: true, transparent: true, opacity: 0.38, depthFunc: THREE.GreaterDepth, depthWrite: false, side: THREE.DoubleSide,
      stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc, stencilZPass: THREE.ReplaceStencilOp,
    }),
    mark: new THREE.MeshBasicMaterial({ vertexColors: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
    mast: new THREE.LineBasicMaterial({ color: ink }),
    foot: new THREE.MeshBasicMaterial({ color: accent, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
    footGhost: new THREE.MeshBasicMaterial({ color: accent, transparent: true, opacity: 0.35, depthFunc: THREE.GreaterDepth, depthWrite: false, side: THREE.DoubleSide }),
  };
  const dotTexture = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d')!;
    x.beginPath(); x.arc(16, 16, 15, 0, 7); x.fillStyle = '#fff'; x.fill();
    x.beginPath(); x.arc(16, 16, 10.5, 0, 7); x.fillStyle = '#000'; x.fill();
    return new THREE.CanvasTexture(c);
  })();
  const discTexture = (() => {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const x = c.getContext('2d')!;
    x.beginPath(); x.arc(16, 16, 15, 0, 7); x.fillStyle = '#fff'; x.fill();
    return new THREE.CanvasTexture(c);
  })();
  const points = {
    station: new THREE.PointsMaterial({ map: dotTexture, size: 13, sizeAttenuation: false, alphaTest: 0.5, transparent: true, depthTest: false }),
    bus: new THREE.PointsMaterial({ map: discTexture, color: grey, size: 6, sizeAttenuation: false, alphaTest: 0.5, transparent: true, depthTest: false }),
    on: new THREE.PointsMaterial({ map: dotTexture, size: 20, sizeAttenuation: false, alphaTest: 0.5, transparent: true, depthTest: false }),
  };

  const mesh = (position: ArrayLike<number>, index: ArrayLike<number>, m: THREE.Material, order: number, color?: number[]): THREE.Mesh => {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(position instanceof Float32Array ? position : new Float32Array(position), 3));
    if (color) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(color), 3));
    g.setIndex(new THREE.BufferAttribute(index instanceof Uint32Array ? index : new Uint32Array(index), 1));
    const o = new THREE.Mesh(g, m);
    o.renderOrder = order;
    return o;
  };
  const drop = (o: THREE.Object3D | null) => {
    if (!o) return;
    root.remove(o);
    o.traverse((x) => (x as THREE.Mesh).geometry?.dispose());
  };

  // --- ground, names, stops --------------------------------------------------
  /** Half side (m) of the middle square drawn by others: the workshop's own ground, or the wider one of a theme (src/dataviz3d). */
  let hole = HALF;
  let disc: THREE.Mesh | null = null;
  function layGround(): void {
    drop(disc);
    const wide = groundRing(ground, hole);
    disc = mesh(wide.position, wide.index, mats.ground, GROUND_ORDER);
    // Built in altitudes; everything else counts from `zero`.
    disc.position.y = ground ? -zero : 0;
    disc.geometry.computeVertexNormals();
    root.add(disc);
  }
  layGround();

  const at3 = (p: Pt, up = 0): THREE.Vector3 => new THREE.Vector3(p[0], lift(p) + up, -p[1]);
  const isBus = (s: Stop) => s.mode === 'bus';
  const stations = data.stops.filter((s) => !isBus(s));
  const buses = data.stops.filter(isBus);
  const dots = (list: THREE.Vector3[], m: THREE.PointsMaterial, order: number) => {
    const o = new THREE.Points(new THREE.BufferGeometry().setFromPoints(list), m);
    o.renderOrder = order;
    return o;
  };
  root.add(dots(buses.map((s) => at3(s.at, 1)), points.bus, 3), dots(stations.map((s) => at3(s.at, 1)), points.station, 4));
  const masts = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(stations.map((s) => s.at).flatMap((p) => [at3(p), at3(p, MAST)])), mats.mast);
  const siteMast = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints([at3([0, 0]), at3([0, 0], MAST)]), mats.mast);
  root.add(masts, siteMast);

  /** Dashed outline of an area lying on the ground: no line of transport is dashed. */
  function outline(ring: Pt[], pos: number[], idx: number[]): void {
    const all = resample([...ring, ring[0]], 6);
    for (let i = 0; i + 3 < all.length; i += 5) {
      const pts = all.slice(i, i + 4);
      strip(edges({ bus: false, key: '', pts, width: pts.map(() => 3), shift: pts.map(() => 0) }), pos, idx);
    }
  }
  function strip(e: [Pt, Pt][], pos: number[], idx: number[], more = 0.5): void {
    const n = pos.length / 3;
    e.forEach(([l, r], i) => {
      const y = lift([(l[0] + r[0]) / 2, (l[1] + r[1]) / 2]) + more;
      pos.push(l[0], y, -l[1], r[0], y, -r[1]);
      const k = n + 2 * i;
      if (i) idx.push(k - 2, k - 1, k, k, k - 1, k + 1);
    });
  }
  const feetTags: { p: Pt; text: string }[] = [];
  if (data.feet) {
    const pos: number[] = [];
    const idx: number[] = [];
    [5, 10].forEach((m, i) => {
      const ring = data.feet![i].reduce((a, b) => (b.ring.length > a.ring.length ? b : a)).ring;
      outline(ring, pos, idx);
      feetTags.push({ p: ring.reduce((a, q) => (q[1] < a[1] ? q : a)), text: `${m} min à pied` });
    });
    root.add(mesh(pos, idx, mats.foot, -1.5), mesh(pos, idx, mats.footGhost, 1));
  }

  // --- blocks ----------------------------------------------------------------
  let blocks: THREE.Mesh | null = null;
  let given: { b: Blocks; known: Set<string> } | null = null;
  function setBlocks(b: Blocks, known: Set<string>): void {
    given = { b, known };
    drop(blocks);
    blocks = mesh(b.position, without(b, known, hole > HALF ? hole : 0), mats.block, 0);
    blocks.position.y = ground ? -zero : 0;
    root.add(blocks);
    stage.render();
  }

  /** A theme draws the ground and the buildings of a wider square: twice the same faces would flicker. */
  function setHole(half: number): void {
    if (half === hole) return;
    hole = half;
    layGround();
    if (given) setBlocks(given.b, given.known);
    stage.render();
  }

  // --- ribbons ---------------------------------------------------------------
  const cut = strands(data.routes);
  const byKey = new Map(data.routes.map((r) => [r.key, r]));
  let ribbons: Ribbon[] = [];
  let drawnRibbons: THREE.Group | null = null;
  let rates = new Map<string, number | null>();
  let counted = false;
  let under = false;
  /** Null and zero are not widths: a thin pale line says "drawn here, not counted". */
  const widthOf = (key: string): number => {
    const v = rates.get(key) ?? null;
    // An uncounted bus adds nothing to the others of its street; alone, it keeps the thinnest ribbon.
    if (v === null) return byKey.get(key)?.mode === 'bus' ? 0 : UNKNOWN.rail;
    return v * WIDTH_PER_VEHICLE;
  };
  function setRates(next: Map<string, number | null>, known: boolean): void {
    rates = next;
    counted = known;
    drop(drawnRibbons);
    ribbons = cut.map((s) => lay(s, widthOf)).map((r) => ({ ...r, width: r.width.map((w) => Math.max(w, THIN)) }));
    if (!known) for (const r of ribbons) if (r.bus) r.width = r.width.map(() => UNKNOWN.bus);
    if (under) for (const r of ribbons) r.width = r.width.map((w) => Math.max(w * OVER_THEME.scale, OVER_THEME.thin[r.bus ? 'bus' : 'rail']));
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const ghosts: number[][] = [];
    const add = (list: Ribbon[], more: number, c: THREE.Color, own: boolean) => {
      const from = idx.length;
      for (const r of list) {
        const n = pos.length / 3;
        strip(edges(r, more), pos, idx);
        for (let i = n; i < pos.length / 3; i++) col.push(c.r, c.g, c.b);
      }
      if (own) ghosts.push(idx.slice(from));
    };
    // Painter's order: buses, then each line over them, each with an outline that keeps crossings apart.
    const keys = ['bus', ...data.routes.filter((r) => r.mode !== 'bus').map((r) => r.key).reverse()];
    for (const key of keys) {
      const list = ribbons.filter((r) => r.key === key);
      if (!list.length) continue;
      const v = rates.get(key);
      const off = key !== 'bus' && (v === 0 || (known && v === null));
      if (under) {
        add(list, OVER_THEME.more, new THREE.Color(OVER_THEME.edge), false);
        add(list, 0, new THREE.Color(key === 'bus' ? OVER_THEME.bus : OVER_THEME.rail), true);
        continue;
      }
      const c = key === 'bus' ? grey : off ? pale : new THREE.Color(byKey.get(key)!.color);
      add(list, Math.max(...list.map((r) => Math.max(...r.width))) < 3 ? 0.4 : 0.9, key === 'bus' ? paper : ink, false);
      add(list, key === 'bus' || off ? 0 : 0.1, c, true);
    }
    drawnRibbons = new THREE.Group();
    // The line on top comes first: the stencil keeps the first one drawn.
    drawnRibbons.add(mesh(pos, idx, mats.ribbon, -1, col), mesh(pos, ghosts.reverse().flat(), mats.ghost, 1, col));
    root.add(drawnRibbons);
    stage.render();
  }

  /** A theme takes the colours of the model, or gives them back. */
  function setUnder(on: boolean): void {
    if (on === under) return;
    under = on;
    layer.classList.toggle('under', on);
    for (const x of names) x.w = 0;
    setRates(rates, counted);
  }

  // --- names over the view ---------------------------------------------------
  const layer = el('div', { class: 'vt-names', 'aria-hidden': 'true' });
  stage.host.append(layer);
  interface Name { stop: Stop | null; site?: boolean; node: HTMLElement; at: THREE.Vector3; w: number; h: number; rank: number; value: HTMLElement | null }
  const LETTER: Partial<Record<Stop['mode'], string>> = { fer: 'G', metro: 'M', tram: 'T' };
  const badge = (name: string, c: string | null) => el('span', { class: 'vt-badge', style: c ? `background:${c};color:${inkOn(c)};border-color:${c}` : '' }, name);
  const names: Name[] = data.stops.map((s): Name => {
    const all = badges(data.net.lines, s.lines.filter((i) => !data.net.lines[i]?.night));
    const value = el('span', { class: 'vt-value' });
    const node = el('div', { class: `vt-name${isBus(s) ? ' small' : ''}` },
      el('span', { class: 'vt-title' }, LETTER[s.mode] ? el('span', { class: `vt-mode ${s.mode}` }, LETTER[s.mode]!) : null, s.name),
      el('span', { class: 'vt-lines' }, ...all.slice(0, 6).map((b) => badge(b.name, b.color)), all.length > 6 ? `+${all.length - 6}` : null),
      value);
    return { stop: s, node, at: at3(s.at, isBus(s) ? 6 : MAST), w: 0, h: 0, rank: Math.hypot(...s.at), value };
  });
  for (const t of feetTags) names.push({ stop: null, node: el('div', { class: 'vt-name foot' }, t.text), at: at3(t.p, 1), w: 0, h: 0, rank: 2e4, value: null });
  // One's own site is what everything else is read against.
  names.push({ stop: null, site: true, node: el('div', { class: 'vt-name site' }, 'Votre parcelle'), at: at3([0, 0], MAST), w: 0, h: 0, rank: -1, value: null });
  layer.append(...names.map((x) => x.node));
  let target: Target = null;

  /** `busiest`: which bus stops are named first; the nearest ones when nothing is known. */
  function setValues(text: (s: Stop) => string, busiest: (s: Stop) => number | null): void {
    for (const x of names) if (x.stop && isBus(x.stop)) x.rank = 1e4 - (busiest(x.stop) ?? -Math.hypot(...x.stop.at));
    names.sort((a, b) => a.rank - b.rank);
    for (const x of names) {
      if (x.stop && x.value) x.value.textContent = text(x.stop);
      x.w = 0;
    }
    stage.render();
  }

  const v = new THREE.Vector3();
  const project = (p: THREE.Vector3, w: number, h: number): [number, number] | null => {
    v.copy(p);
    v.y += root.position.y;
    v.project(stage.camera);
    return v.z > 1 || v.z < -1 ? null : [((v.x + 1) / 2) * w, ((1 - v.y) / 2) * h];
  };
  const tools = stage.host.querySelector<HTMLElement>('.vw-tools');
  /** A name without room is left out; it is still read by pointing at its stop or in the list. */
  function layNames(): void {
    const [w, h] = [stage.host.clientWidth, stage.host.clientHeight];
    if (!w || !h) return;
    for (const x of names) if (!x.w) { x.w = x.node.offsetWidth; x.h = x.node.offsetHeight; }
    const taken = (tools ? [...tools.children] as HTMLElement[] : []).map((c): [number, number, number, number] => {
      const [l, t] = [tools!.offsetLeft + c.offsetLeft, tools!.offsetTop + c.offsetTop];
      return [l - 4, t - 4, l + c.offsetWidth + 4, t + c.offsetHeight + 4];
    });
    const chosen = target && 'stop' in target ? target.stop : null;
    let left = under ? 0 : stations.length ? BUS_NAMES.beside : BUS_NAMES.alone;
    for (const x of chosen ? [...names].sort((a, b) => Number(b.stop === chosen) - Number(a.stop === chosen)) : names) {
      const on = x.stop !== null && x.stop === chosen;
      const bus = !!x.stop && isBus(x.stop);
      const p = on || (x.site ? siteMast.visible : !bus || left > 0) ? project(x.at, w, h) : null;
      let ok = false;
      if (p) {
        // Centred on its mast; beside it, then under the stop, when another name is in the way.
        const over = p[1] - x.h - (bus ? 4 : 0);
        const spots: Pt[] = [[p[0] - x.w / 2, over], [p[0] - 6, over], [p[0] - x.w + 6, over]];
        const foot = x.stop ? project(at3(x.stop.at), w, h) : null;
        if (foot) spots.push([foot[0] - x.w / 2, foot[1] + 10], [foot[0] + 12, foot[1] - x.h / 2], [foot[0] - x.w - 12, foot[1] - x.h / 2]);
        for (const [l, t] of spots.map((q) => q.map(Math.round))) {
          ok = l >= 2 && t >= 2 && l + x.w <= w - 2 && t + x.h <= h - 2 && !taken.some(([a, b, c, d]) => l < c && l + x.w > a && t < d && t + x.h > b);
          if (!ok) continue;
          taken.push([l - 2, t - 2, l + x.w + 2, t + x.h + 2]);
          x.node.style.transform = `translate(${l}px, ${t}px)`;
          if (bus) left--;
          break;
        }
      }
      x.node.classList.toggle('shown', ok);
      x.node.classList.toggle('on', on);
    }
  }
  const stopDrawing = stage.onDraw(layNames);
  const watch = () => { siteMast.visible = camera.position.distanceTo(orbit.target) > CLOSE; };
  orbit.addEventListener('change', watch);
  watch();

  // --- pointing --------------------------------------------------------------
  let mark: THREE.Object3D | null = null;
  function setTarget(t: Target): void {
    const same = t && target ? ('stop' in t && 'stop' in target ? t.stop === target.stop : 'route' in t && 'route' in target && t.route === target.route) : t === target;
    if (same) return;
    target = t;
    drop(mark);
    mark = null;
    if (t && 'stop' in t) mark = dots([at3(t.stop.at, 1)], points.on, 7);
    else if (t) {
      const own = strands([{ ...t.route, night: false }]).map((s) => lay(s, () => Math.max(widthOf(t.route.key), 6)));
      const pos: number[] = [];
      const idx: number[] = [];
      const col: number[] = [];
      for (const [more, c] of [[4, ink], [0, new THREE.Color(t.route.color)]] as const) {
        for (const r of own) {
          const n = pos.length / 3;
          strip(edges(r, more), pos, idx, 1);
          for (let i = n; i < pos.length / 3; i++) col.push(c.r, c.g, c.b);
        }
      }
      mark = mesh(pos, idx, mats.mark, 2, col);
    }
    if (mark) root.add(mark);
    stage.render();
  }

  const ray = new THREE.Raycaster();
  let asked = 0;
  function point(e: PointerEvent): void {
    cancelAnimationFrame(asked);
    // While something is drawn, pushed or turned, the layer keeps out of the way.
    if (e.buttons) return onHover(null, 0, 0);
    read(e);
  }
  function read(e: PointerEvent): void {
    asked = requestAnimationFrame(() => {
      const box = stage.canvas.getBoundingClientRect();
      const [x, y] = [e.clientX - box.left, e.clientY - box.top];
      ray.setFromCamera(new THREE.Vector2((x / box.width) * 2 - 1, 1 - (y / box.height) * 2), stage.camera);
      if (ray.intersectObjects(stage.volumes(), false).length) return onHover(null, 0, 0);
      let best: Target = null;
      let d = isTouch(e) ? 26 : 14;
      for (const s of data.stops) {
        for (const up of isBus(s) ? [1] : [1, MAST]) {
          const p = project(at3(s.at, up), box.width, box.height);
          const e2 = p ? Math.hypot(p[0] - x, p[1] - y) : Infinity;
          if (e2 < d) { d = e2; best = { stop: s }; }
        }
      }
      if (!best) best = ribbonAt();
      onHover(best, x, y);
    });
  }
  /** Rails only: a bus ribbon is several lines, which its stops name. */
  function ribbonAt(): Target {
    const { origin: o, direction: u } = ray.ray;
    if (u.y > -0.02) return null;
    let y = 0;
    let q: Pt = [0, 0];
    // The ground is not flat: a few steps settle on it.
    for (let i = 0; i < 4; i++) {
      const k = (root.position.y + y - o.y) / u.y;
      q = [o.x + u.x * k, -(o.z + u.z * k)];
      if (Math.hypot(...q) > REACH) return null;
      y = lift(q);
    }
    let best: Target = null;
    let d = Infinity;
    for (const r of ribbons) {
      if (r.bus) continue;
      const mid = edges({ ...r, width: r.width.map(() => 0) });
      r.pts.forEach((_, i) => {
        const e = Math.hypot(mid[i][0][0] - q[0], mid[i][0][1] - q[1]);
        if (e < d && e < r.width[i] / 2 + 6) { d = e; best = { route: byKey.get(r.key)! }; }
      });
    }
    return best;
  }
  const leave = (e: PointerEvent) => { if (isTouch(e)) return; cancelAnimationFrame(asked); onHover(null, 0, 0); };
  // A finger does not pass over things: its tap reads them.
  const tap = createPress();
  const down = (e: PointerEvent) => { if (isTouch(e)) tap.down(e); };
  const up = (e: PointerEvent) => { if (isTouch(e) && tap.up(e)) read(e); };
  stage.canvas.addEventListener('pointerdown', down, { passive: true });
  stage.canvas.addEventListener('pointerup', up, { passive: true });
  stage.canvas.addEventListener('pointermove', point, { passive: true });
  stage.canvas.addEventListener('pointerleave', leave);

  // --- camera ----------------------------------------------------------------
  const narrow = widen(stage);
  let home: { position: THREE.Vector3; target: THREE.Vector3 } | null = null;
  let moving = 0;
  function go(position: THREE.Vector3, to: THREE.Vector3): void {
    cancelAnimationFrame(moving);
    const [p0, t0, start] = [camera.position.clone(), orbit.target.clone(), performance.now()];
    const step = (now: number) => {
      const k = calm() ? 1 : Math.min(1, Math.max(0, (now - start) / 300));
      const s = 1 - (1 - k) ** 3;
      camera.position.lerpVectors(p0, position, s);
      orbit.target.lerpVectors(t0, to, s);
      orbit.update();
      stage.render();
      if (k < 1) moving = requestAnimationFrame(step);
    };
    if (calm()) step(start);
    else moving = requestAnimationFrame(step);
  }
  const halt = () => cancelAnimationFrame(moving);
  orbit.addEventListener('start', halt);
  /** Steps back to see the disc, from the side one was looking from. */
  function district(): void {
    if (!home) home = { position: camera.position.clone(), target: orbit.target.clone() };
    const flat = new THREE.Vector3().subVectors(camera.position, orbit.target).setY(0);
    if (flat.lengthSq() < 1) flat.set(0, 0, 1);
    flat.normalize();
    const half = (camera.fov * Math.PI) / 360;
    const far = REACH * Math.max(1.03 / Math.tan(half), 0.9 / (Math.tan(half) * camera.aspect));
    const tilt = (55 * Math.PI) / 180;
    // Aimed beyond the site: the tool bar covers the top of the view.
    const to = flat.clone().multiplyScalar(-REACH * 0.09);
    go(to.clone().addScaledVector(flat, far * Math.cos(tilt)).setY(far * Math.sin(tilt)), to);
  }
  function parcel(): void {
    if (home) go(home.position, home.target);
    home = null;
  }

  return {
    setRates, setValues, setBlocks, setHole, setUnder, setTarget, district, parcel, place,
    /** Names in sight, for an exported picture: they are not part of the 3D image. In pixels of the view. */
    labels: () => names.filter((x) => x.node.classList.contains('shown')).map((x) => {
      const [, l, t] = /translate\(([-\d.]+)px, ([-\d.]+)px\)/.exec(x.node.style.transform) ?? [];
      const lines = x.stop ? badges(data.net.lines, x.stop.lines.filter((i) => !data.net.lines[i]?.night)).slice(0, 6).map((b) => ({ name: b.name, color: b.color })) : [];
      return { x: Number(l), y: Number(t), w: x.w, h: x.h, title: x.stop?.name ?? x.node.textContent ?? '', site: !!x.site, lines, value: under ? '' : x.value?.textContent ?? '' };
    }),
    get away() { return home !== null; },
    dispose() {
      stopDrawing();
      cancelAnimationFrame(asked);
      halt();
      orbit.removeEventListener('start', halt);
      orbit.removeEventListener('change', watch);
      stage.canvas.removeEventListener('pointermove', point);
      stage.canvas.removeEventListener('pointerleave', leave);
      stage.canvas.removeEventListener('pointerdown', down);
      stage.canvas.removeEventListener('pointerup', up);
      if (home) {
        camera.position.copy(home.position);
        orbit.target.copy(home.target);
      }
      narrow();
      orbit.update();
      layer.remove();
      stage.scene.remove(root);
      root.traverse((x) => (x as THREE.Mesh).geometry?.dispose());
      for (const m of [...Object.values(mats), ...Object.values(points)]) m.dispose();
      dotTexture.dispose();
      discTexture.dispose();
      stage.render();
    },
  };
}
