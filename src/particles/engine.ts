/**
 * Draws moving particles over the 3D view, on a clear canvas of its own laid on the workshop's. The model is not drawn
 * again for each image: it keeps drawing itself only when it changes, with its soft light and its handles. This canvas
 * keeps the depth of the model, taken once after each of its images, so that buildings hide what is behind them.
 */

import * as THREE from 'three';
import type { Stage3D } from '../volume/scene3d';
import { EDGE, groundOf, LIMITS, RAMP, screen, type Ground } from './ink';
import { BIRTH, HEAD, LAYERS, ROW, SLOTS, type Trails } from './trails';

/** Longest step shown at once (s): after a hitch the particles go on from where they were. */
const HITCH = 0.1;
/** Slower than this for a while (ms an image), fewer particles are drawn. */
const SLOW = 25;
const WATCH = 60;
const FEWEST = 1000;

const VERTEX = /* glsl */`
precision highp float; precision highp int; precision highp sampler2DArray;
uniform sampler2DArray at;
uniform int cursor;
uniform float phase, zero, width, spread;
uniform vec2 size;
uniform vec4 cut;
uniform vec4 limits;
uniform vec3 ramp[4];
uniform bool own;
in vec3 tint;
out vec3 ink;
out float side, solid, along, half_;
ivec2 cell;
float life;
vec3 birth;
vec3 back(int i) {
  vec4 p = texelFetch(at, ivec3(cell, i <= 0 ? ${HEAD} : (cursor - i + 1 + ${2 * SLOTS}) % ${SLOTS}), 0);
  return floor(p.w / 64.0) == life ? p.xyz : birth;
}
// The last point slides towards the one before it, so that the trail keeps its length in time.
vec3 point(int i) { return i == ${SLOTS} ? mix(back(${SLOTS}), back(${SLOTS - 1}), phase) : back(i); }
vec4 onto(vec3 p) { return projectionMatrix * viewMatrix * vec4(p.x, p.z - zero, -p.y, 1.0); }
void main() {
  cell = ivec2(gl_InstanceID % ${ROW}, gl_InstanceID / ${ROW});
  vec4 head = texelFetch(at, ivec3(cell, ${HEAD}), 0);
  vec4 b = texelFetch(at, ivec3(cell, ${BIRTH}), 0);
  life = floor(head.w / 64.0);
  birth = b.xyz;
  float speed = head.w - 64.0 * life;
  int i = int(position.x);
  vec3 here = point(i);
  vec4 c = onto(here);
  vec4 front = onto(point(max(0, i - 1)));
  vec4 rear = onto(point(min(${SLOTS}, i + 1)));
  gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  solid = b.w; along = float(i) / ${SLOTS}.0; side = 0.0; ink = vec3(0.0); half_ = 1.0;
  if (b.w <= 0.0 || c.w < 1.0 || front.w < 1.0 || rear.w < 1.0) return;
  if (cut.x * here.x + cut.y * (here.z - zero) - cut.z * here.y + cut.w < 0.0) return;
  vec2 way = (front.xy / front.w - rear.xy / rear.w) * size;
  float l = length(way);
  way = l > 0.01 ? way / l : vec2(1.0, 0.0);
  int k = speed >= limits.w ? 3 : speed >= limits.z ? 2 : speed >= limits.y ? 1 : 0;
  ink = own ? tint : ramp[k];
  // Faster is also wider, for whoever does not tell the colours apart. The trail narrows to its end.
  half_ = (width + spread * float(k)) * 0.5 * mix(1.0, 0.45, along) + 1.0;
  side = position.y * half_;
  vec2 push = vec2(-way.y, way.x) * side;
  // Round the ends out, so that a particle that hardly moves is a dot and not nothing.
  if (i == 0) push += way * half_;
  if (i == ${SLOTS}) push -= way * 0.5;
  c.xy += push * 2.0 / size * c.w;
  gl_Position = c;
}`;

const FRAGMENT = /* glsl */`
precision highp float;
uniform sampler2D depth;
uniform vec2 size;
uniform vec3 edge;
uniform float strength, rim;
in vec3 ink;
in float side, solid, along, half_;
out vec4 colour;
void main() {
  if (gl_FragCoord.z > texture(depth, gl_FragCoord.xy / size).r + 1e-6) discard;
  float d = half_ - abs(side);
  float a = clamp(d, 0.0, 1.0) * solid * strength * mix(1.0, 0.1, along);
  if (a < 0.01) discard;
  colour = vec4(mix(edge, ink, clamp(d - rim, 0.0, 1.0)) * a, a);
}`;

export interface StreamLook {
  /** Width in pixels of the slowest class, and what each class adds. */
  width: number;
  spread?: number;
  /** Width of the dark edge, in pixels. */
  rim?: number;
  /** A colour for each particle (red, green, blue, 0 to 1) instead of the speed classes. */
  tint?: Float32Array;
  /** Drawn this much higher (m), so that what runs on the ground is not lost in its bumps. */
  lift?: number;
  /** Fewer particles when the computer is slow. Never for particles that are counted. */
  spare?: boolean;
  /** Told how many seconds have just been shown, before each move. */
  each?: (shown: number) => void;
}

export interface Stream {
  /** Seconds of the data in one second of the reader. */
  speed: number;
  readonly paused: boolean;
  pause(on: boolean): void;
  /** Takes other particles; the old ones are forgotten. */
  use(t: Trails, look: StreamLook): void;
  /** Hidden while a picture is made or the arrows stand in for them. */
  show(on: boolean): void;
  readonly ground: Ground;
  /** Image times (ms) of the last second or so, and how many particles are drawn: for tests. */
  state(): { frames: number; mean: number; worst: number; count: number; /** Of those, seen or behind something: the others found no value. */ alive: number; running: boolean };
  dispose(): void;
}

function alive(t: Trails): number {
  let n = 0;
  for (let i = 0; i < t.count; i++) if (t.data[(BIRTH * t.rows * ROW + i) * 4 + 3] > 0) n++;
  return n;
}

/** What hides particles: solid faces of the model, and nothing that is see-through. */
function hides(o: THREE.Object3D): o is THREE.Mesh {
  const m = o as THREE.Mesh;
  if (!m.isMesh || !m.geometry?.attributes.position || (m as THREE.SkinnedMesh).isSkinnedMesh) return false;
  const list = Array.isArray(m.material) ? m.material : [m.material];
  return list.some((x) => x.visible && x.depthWrite && x.depthTest && x.colorWrite && !x.transparent && !(x as THREE.ShaderMaterial).isShaderMaterial);
}

/** Copies the solid part of a scene for another graphics context, without copying its numbers. */
function createDouble(scene: THREE.Scene) {
  const own = new THREE.Scene();
  own.matrixWorldAutoUpdate = false;
  const mat = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  let kept = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
  let doubles: THREE.Mesh[] = [];
  const drop = () => { for (const d of doubles) if ((d as THREE.InstancedMesh).isInstancedMesh) (d as THREE.InstancedMesh).dispose(); };
  return {
    scene: own,
    follow(): void {
      const next = new Map<THREE.BufferGeometry, THREE.BufferGeometry>();
      drop();
      doubles = [];
      scene.traverseVisible((o) => {
        if (!hides(o)) return;
        const g = o.geometry;
        let mine = next.get(g) ?? kept.get(g);
        // The same arrays in a shell of our own: letting go of it frees our copy and leaves the workshop's alone.
        if (!mine || mine.attributes.position !== g.attributes.position || mine.index !== g.index) {
          mine?.dispose();
          mine = new THREE.BufferGeometry();
          mine.setAttribute('position', g.attributes.position);
          mine.setIndex(g.index);
          mine.boundingSphere = g.boundingSphere;
        }
        mine.setDrawRange(g.drawRange.start, g.drawRange.count);
        next.set(g, mine);
        const many = o as THREE.InstancedMesh;
        let d: THREE.Mesh;
        if (many.isInstancedMesh) {
          const x = new THREE.InstancedMesh(mine, mat, 0);
          x.instanceMatrix = many.instanceMatrix;
          x.count = many.count;
          d = x;
        } else d = new THREE.Mesh(mine, mat);
        d.matrixAutoUpdate = false;
        d.frustumCulled = o.frustumCulled && !many.isInstancedMesh;
        d.matrixWorld.copy(o.matrixWorld);
        doubles.push(d);
      });
      for (const [g, mine] of kept) if (next.get(g) !== mine) mine.dispose();
      kept = next;
      own.children = doubles;
    },
    dispose(): void {
      drop();
      for (const g of kept.values()) g.dispose();
      kept.clear();
      own.children = [];
      mat.dispose();
    },
  };
}

/** `onLost`: the graphics card gave this canvas up; the caller shows the arrows instead. */
export function createStream(stage: Stage3D, onLost: () => void = () => {}): Stream {
  const renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  canvas.className = 'pt-canvas';
  canvas.setAttribute('aria-hidden', 'true');
  renderer.autoClear = false;
  renderer.setClearColor(0, 0);
  stage.canvas.after(canvas);

  const depth = new THREE.WebGLRenderTarget(1, 1, { depthTexture: new THREE.DepthTexture(1, 1, THREE.UnsignedIntType), generateMipmaps: false });
  const double = createDouble(stage.scene);
  const size = new THREE.Vector2(1, 1);
  const material = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader: FRAGMENT, depthTest: false, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: {
      at: { value: null }, cursor: { value: 0 }, phase: { value: 0 }, zero: { value: 0 }, width: { value: 1 }, spread: { value: 0 }, size: { value: size },
      cut: { value: new THREE.Vector4(0, 0, 0, 1) }, limits: { value: new THREE.Vector4(...LIMITS) }, ramp: { value: RAMP.light.map(screen) }, own: { value: false },
      depth: { value: depth.depthTexture }, edge: { value: screen(EDGE.light) }, strength: { value: 1 }, rim: { value: 0.6 },
    },
  });
  const u = material.uniforms;
  let ribbon = strip(new Float32Array(3));
  /** A new one for each flow: three keeps the first number of copies it met. */
  function strip(tint: Float32Array): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= SLOTS; i++) {
      pos.push(i, -1, 0, i, 1, 0);
      if (i) idx.push(2 * i - 2, 2 * i - 1, 2 * i, 2 * i, 2 * i - 1, 2 * i + 1);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('tint', new THREE.InstancedBufferAttribute(tint, 3));
    g.setIndex(idx);
    return g;
  }
  const mesh = new THREE.Mesh(ribbon, material);
  mesh.frustumCulled = false;
  const scene = new THREE.Scene();
  scene.add(mesh);

  // The section of the workshop is a setting of its renderer, which is only met while it draws.
  let theirs: THREE.WebGLRenderer | null = null;
  // Three corners at one place: nothing to see, but whoever walks through the scene finds an ordinary object.
  const probe = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3)), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
  probe.frustumCulled = false;
  probe.raycast = () => {};
  probe.onBeforeRender = (r) => { theirs = r; };
  stage.scene.add(probe);

  let trails: Trails | null = null;
  let look: StreamLook = { width: 2 };
  let texture: THREE.DataArrayTexture | null = null;
  /** The card has met this texture: before that, all of it must go, not only what changed. */
  let met = false;
  let speed = 1;
  let [paused, shown, seen, gone, stale] = [false, true, true, false, true];
  let ground: Ground = 'light';
  let frame = 0;
  let last = 0;
  const times: number[] = [];

  function use(t: Trails, l: StreamLook): void {
    texture?.dispose();
    met = false;
    trails = t;
    look = l;
    // The card reads what is drawn, not every particle's whole past: only the layers that changed are sent.
    texture = new THREE.DataArrayTexture(t.data as Float32Array<ArrayBuffer>, ROW, t.rows, LAYERS);
    texture.format = THREE.RGBAFormat;
    texture.type = THREE.FloatType;
    texture.needsUpdate = true;
    t.changed.clear();
    u.at.value = texture;
    u.width.value = l.width;
    u.spread.value = l.spread ?? 0;
    u.own.value = !!l.tint;
    ribbon.dispose();
    ribbon = mesh.geometry = strip(l.tint ?? new Float32Array(3 * t.size));
    u.rim.value = l.rim ?? 0.6;
    times.length = 0;
    draw();
    wake();
  }

  function fit(): boolean {
    const [w, h] = [stage.host.clientWidth, stage.host.clientHeight];
    if (!w || !h) return false;
    const ratio = Math.min(devicePixelRatio, 1.5);
    const [pw, ph] = [Math.floor(w * ratio), Math.floor(h * ratio)];
    if (pw !== size.x || ph !== size.y) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(w, h);
      depth.setSize(pw, ph);
      size.set(pw, ph);
      stale = true;
    }
    return true;
  }

  function draw(): void {
    if (gone || !trails || !shown || !fit()) return;
    const { camera } = stage;
    if (stale) {
      stale = false;
      double.follow();
      const planes = theirs?.clippingPlanes ?? [];
      renderer.clippingPlanes = planes;
      const c = planes[0];
      if (c) u.cut.value.set(c.normal.x, c.normal.y, c.normal.z, c.constant); else u.cut.value.set(0, 0, 0, 1);
      ground = groundOf(stage.scene);
      u.ramp.value = RAMP[ground].map(screen);
      u.edge.value = screen(EDGE[ground]);
      renderer.setRenderTarget(depth);
      renderer.clear(true, true, false);
      renderer.render(double.scene, camera);
      renderer.setRenderTarget(null);
      renderer.clippingPlanes = [];
    }
    u.zero.value = stage.datum() - (look.lift ?? 0);
    u.cursor.value = trails.cursor;
    u.phase.value = trails.phase;
    if (trails.changed.size) {
      if (met) for (const k of trails.changed) texture!.addLayerUpdate(k);
      trails.changed.clear();
      texture!.needsUpdate = true;
    }
    ribbon.instanceCount = trails.count;
    renderer.clear();
    renderer.render(scene, camera);
    met = true;
  }

  // --- only while there is something to move --------------------------------
  const live = () => !gone && !!trails && !paused && shown && seen && !document.hidden;
  function wake(): void {
    if (frame || !live()) return;
    last = 0;
    frame = requestAnimationFrame(tick);
  }
  function tick(now: number): void {
    frame = 0;
    if (!live()) return;
    frame = requestAnimationFrame(tick);
    const real = last ? now - last : 16;
    if (last) watch(real);
    last = now;
    const s = Math.min(HITCH, Math.max(0, real / 1000));
    look.each?.(s);
    trails!.step(s * speed, s);
    draw();
  }
  let slow = 0;
  function watch(ms: number): void {
    times.push(ms);
    if (times.length > WATCH) times.shift();
    if (!look.spare || times.length < WATCH || ++slow < WATCH) return;
    slow = 0;
    if ([...times].sort((a, b) => a - b)[WATCH >> 1] > SLOW) trails!.count = Math.max(Math.min(FEWEST, trails!.size), Math.floor(trails!.count * 0.7));
  }

  // The workshop has just drawn: another point of view, or something moved. Drawn again at once, or trails would lag behind.
  const stop = stage.onDraw(() => {
    stale = true;
    draw();
  });
  const away = new IntersectionObserver((e) => { seen = e[e.length - 1].isIntersecting; wake(); });
  away.observe(stage.host);
  const hidden = () => wake();
  document.addEventListener('visibilitychange', hidden);
  const lost = (e: Event) => { e.preventDefault(); if (!gone) onLost(); };
  canvas.addEventListener('webglcontextlost', lost);
  stage.render();

  return {
    get speed() { return speed; },
    set speed(v: number) { speed = v; },
    get paused() { return paused; },
    pause(on) { paused = on; if (!on) wake(); },
    use,
    show(on) {
      shown = on;
      canvas.hidden = !on;
      if (on) { draw(); wake(); }
    },
    get ground() { return ground; },
    state() {
      const mean = times.reduce((a, b) => a + b, 0) / (times.length || 1);
      return { frames: times.length, mean, worst: Math.max(0, ...times), count: trails?.count ?? 0, alive: trails ? alive(trails) : 0, running: live() && frame !== 0 };
    },
    dispose() {
      if (gone) return;
      gone = true;
      cancelAnimationFrame(frame);
      stop();
      away.disconnect();
      document.removeEventListener('visibilitychange', hidden);
      canvas.removeEventListener('webglcontextlost', lost);
      stage.scene.remove(probe);
      probe.geometry.dispose();
      probe.material.dispose();
      double.dispose();
      texture?.dispose();
      ribbon.dispose();
      material.dispose();
      depth.depthTexture?.dispose();
      depth.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
      trails = null;
    },
  };
}
