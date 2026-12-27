/**
 * The scan drawn with Spark (MIT, WebGL 2), loaded only when a scan is opened.
 *
 * The scan has its own image, without the view's smoothing (four samples a pixel, useless on splats and twice the
 * cost) and smaller while the view moves. The volumes' depth is drawn in that image first, so they hide splats; the
 * image is then laid over the view. When nothing changed, the last image serves again.
 */

import * as THREE from 'three';
import { ExtSplats, PackedSplats, SparkRenderer, SplatFileType, SplatMesh } from '@sparkjsdev/spark';
import { GROUND_ORDER, type Stage3D } from '../volume/scene3d';
import { ScanError, type CheckedScan, type CropPack, type Loaded, type Look, type SplatEngine } from './engine';
import { withCrops } from './shader';

/** Below this, the file is drawn as it is. */
const TREE_ABOVE = 150_000;
/** Splats read back to know size and ground. */
const SAMPLE = 60_000;
/** Still for this long (ms): the fine image is made. */
const STILL = 170;
/** A 4K table has four times this screen's pixels; past this the image is made smaller, then enlarged. */
const MAX_PIXELS = 2_600_000;
/** IGN's ground is within a few tens of cm of the scan's: it only hides splats this far (m) under it. */
const UNDER = 1;
const PART = 4_000_000;

const aborted = () => new DOMException('cancelled', 'AbortError');

export function createSparkEngine(stage: Stage3D): SplatEngine {
  const { scene, camera, canvas } = stage;
  const own = new THREE.Scene();
  const blank = new THREE.DataTexture(new Float32Array(12), 3, 1, THREE.RGBAFormat, THREE.FloatType);
  blank.needsUpdate = true;
  const uniforms = {
    uCrops: { value: blank }, uCropRows: { value: 0 }, uSection: { value: new THREE.Vector4() },
    uPolisCamera: { value: new THREE.Matrix4() }, uPolisPick: { value: false },
  };
  let spark: SparkRenderer | null = null;
  let mesh: SplatMesh | null = null;
  /** It has levels of detail. */
  let tree = false;
  let renderer: THREE.WebGLRenderer | null = null;
  let at = new THREE.Matrix4();
  let looks: { moving: Look; still: Look } = { moving: { splats: 5e5, scale: 0.5 }, still: { splats: 1.5e6, scale: 1 } };
  let gone = false;

  // --- the image laid over the view ------------------------------------------
  const image = new THREE.WebGLRenderTarget(1, 1, { type: THREE.UnsignedByteType, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, stencilBuffer: false });
  const glass = new THREE.ShaderMaterial({
    uniforms: { t: { value: image.texture }, opacity: { value: 1 }, linear: { value: false } },
    transparent: true, depthTest: false, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: `varying vec2 u; uniform sampler2D t; uniform float opacity; uniform bool linear;
      void main() { vec4 c = texture2D(t, u);
        if (linear && c.a > 0.0) c.rgb = pow(c.rgb / c.a, vec3(2.2)) * c.a;
        gl_FragColor = c * opacity; }`,
  });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), glass);
  sheet.name = 'scan';
  sheet.frustumCulled = false;
  sheet.renderOrder = 1;
  sheet.visible = false;
  sheet.raycast = () => {};
  scene.add(sheet);
  let shown = true;

  // --- when a new image is needed ---------------------------------------------
  let stale = true;
  let settled = false;
  let timer = 0;
  let lastView = '';
  let lastScene = '';
  let passes = 0;
  let lastScale = 1;
  let lastMs = 0;
  let ratio = Infinity;
  const redraw = () => { if (!gone) stage.render(); };
  const changed = () => { stale = true; settled = false; redraw(); };
  /** The library has something new: a sort finished, finer splats chosen. */
  const dirty = () => { stale = true; redraw(); };

  const depth = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const size = new THREE.Vector2();
  const clear = new THREE.Color();
  const mask: THREE.Object3D[] = [];
  /** Marks raised above the scan for one image; put back right after it. */
  let raised: (() => void)[] = [];
  const lower = () => { for (const f of raised) f(); raised = []; };
  /** Objects that hide splats; `text` changes when one of them moves or is replaced. */
  function solids(): { grounds: THREE.Object3D[]; text: string } {
    mask.length = 0;
    const grounds: THREE.Object3D[] = [];
    let text = '';
    scene.traverseVisible((o) => {
      const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
      if (!m || o === sheet) return;
      const all = Array.isArray(m) ? m : [m];
      // Marks drawn over everything must come after the scan's image too.
      if (all.every((x) => !x.depthTest)) {
        for (const x of all) {
          if (!x.transparent) raised.push(() => { x.transparent = false; });
          x.transparent = true;
        }
        const { renderOrder } = o;
        if (renderOrder < 10) raised.push(() => { o.renderOrder = renderOrder; });
        o.renderOrder = Math.max(renderOrder, 10);
      }
      if (all.some((x) => x.transparent || !x.depthWrite || !x.colorWrite)) return void mask.push(o);
      if (o.renderOrder === GROUND_ORDER) grounds.push(o);
      const e = o.matrixWorld.elements;
      text += `${(o as THREE.Mesh).geometry.id}:${e[0]},${e[5]},${e[12]},${e[13]},${e[14]};`;
    });
    return { grounds, text };
  }

  function pass(r: THREE.WebGLRenderer): void {
    r.getDrawingBufferSize(size);
    const view = `${camera.matrixWorld.elements.join()},${camera.fov},${camera.aspect}`;
    const { grounds, text } = solids();
    const cut = r.clippingPlanes[0];
    const section = cut ? [cut.normal.x, cut.normal.y, cut.normal.z, cut.constant] : [0, 0, 0, 0];
    const moved = view !== lastView || text !== lastScene || section.some((v, i) => v !== uniforms.uSection.value.getComponent(i));
    if (moved && passes) settled = false;
    // A picture to keep is being made (scene3d.ts, picture): it deserves the fine image.
    if (r.getPixelRatio() > ratio) settled = stale = true;
    ratio = r.getPixelRatio();
    if (!stale && !moved && image.width === widthFor(size.x) && image.height === widthFor(size.y)) return;
    if (!settled) {
      clearTimeout(timer);
      timer = window.setTimeout(() => { settled = stale = true; redraw(); }, STILL);
    }
    lastView = view;
    lastScene = text;
    uniforms.uSection.value.fromArray(section);
    stale = false;
    const look = settled ? looks.still : looks.moving;
    spark!.lodSplatCount = look.splats;
    const [w, h] = [widthFor(size.x), widthFor(size.y)];
    if (image.width !== w || image.height !== h) image.setSize(w, h);
    lastScale = w / size.x;

    const [target, auto, shadows, alpha, background, over] = [r.getRenderTarget(), r.autoClear, r.shadowMap.needsUpdate, r.getClearAlpha(), scene.background, scene.overrideMaterial];
    r.getClearColor(clear);
    const hook = scene.onBeforeRender;
    const end = scene.onAfterRender;
    const time = settled ? null : clock(r);
    scene.onBeforeRender = scene.onAfterRender = () => {};
    r.shadowMap.needsUpdate = false;
    try {
      r.setRenderTarget(image);
      r.setClearColor(0, 0);
      r.autoClear = true;
      scene.background = null;
      scene.overrideMaterial = depth;
      sheet.visible = false;
      for (const o of mask) o.layers.disable(0);
      for (const g of grounds) g.position.y -= UNDER;
      r.render(scene, camera);
      r.autoClear = false;
      uniforms.uPolisCamera.value.copy(camera.matrixWorld);
      r.render(own, camera);
      passes++;
    } finally {
      for (const g of grounds) {
        g.position.y += UNDER;
        g.updateMatrixWorld();
      }
      for (const o of mask) o.layers.enable(0);
      time?.();
      scene.overrideMaterial = over;
      scene.background = background;
      scene.onBeforeRender = hook;
      scene.onAfterRender = end;
      r.setRenderTarget(target);
      r.setClearColor(clear, alpha);
      r.autoClear = auto;
      r.shadowMap.needsUpdate = shadows;
    }
  }
  function widthFor(pixels: number): number {
    const look = settled ? looks.still : looks.moving;
    return Math.max(1, Math.round(pixels * Math.min(look.scale, Math.sqrt(MAX_PIXELS / Math.max(1, size.x * size.y)))));
  }

  // --- time spent by the graphics card ----------------------------------------
  type Timer = { TIME_ELAPSED_EXT: number; GPU_DISJOINT_EXT: number };
  let ext: Timer | null | undefined;
  let asked: WebGLQuery | null = null;
  /** Starts a measure; returns how to end it. One at a time, read when it is ready. */
  function clock(r: THREE.WebGLRenderer): (() => void) | null {
    const gl = r.getContext() as WebGL2RenderingContext;
    if (ext === undefined) ext = gl.getExtension('EXT_disjoint_timer_query_webgl2') as Timer | null;
    if (!ext) {
      const from = performance.now();
      return () => {
        // Without a timer: how late the next image can start.
        requestAnimationFrame(() => setTimeout(() => { lastMs = performance.now() - from; engine.onTime(lastMs); }));
      };
    }
    if (asked) {
      if (!gl.getQueryParameter(asked, gl.QUERY_RESULT_AVAILABLE)) return null;
      const ok = !gl.getParameter(ext.GPU_DISJOINT_EXT);
      const ms = (gl.getQueryParameter(asked, gl.QUERY_RESULT) as number) / 1e6;
      gl.deleteQuery(asked);
      asked = null;
      if (ok) engine.onTime(lastMs = ms);
    }
    const query = gl.createQuery();
    if (!query) return null;
    gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
    return () => {
      gl.endQuery(ext!.TIME_ELAPSED_EXT);
      asked = query;
    };
  }

  function start(r: THREE.WebGLRenderer): void {
    renderer = r;
    spark = new SparkRenderer({ renderer: r, onDirty: dirty, extraUniforms: uniforms, lodRaycast: 0, lodCleanupTimeoutMs: Infinity });
    const code = withCrops(spark.material.vertexShader, spark.material.fragmentShader);
    spark.material.vertexShader = code.vertex;
    spark.material.fragmentShader = code.fragment;
    spark.material.needsUpdate = true;
    // Into an image of our own the library would mix colours as light; scans are trained on screen colours.
    const before = spark.onBeforeRender;
    spark.onBeforeRender = function (this: SparkRenderer, ...a: Parameters<typeof before>) {
      before.apply(this, a);
      this.uniforms.encodeLinear.value = false;
    };
    own.add(spark);
  }

  const hook = scene.onBeforeRender;
  scene.onBeforeRender = (r, s, c, ...rest) => {
    hook.call(scene, r, s, c, ...rest);
    // Another pass of the view (depth alone, marks): the image has nothing to do there.
    if (scene.overrideMaterial || c !== camera || !mesh || !shown || gone) {
      sheet.visible = false;
      return;
    }
    if (!spark) start(r);
    pass(r);
    sheet.visible = true;
    glass.uniforms.linear.value = r.getRenderTarget() !== null;
  };

  const after = scene.onAfterRender;
  scene.onAfterRender = (...a) => {
    lower();
    after.apply(scene, a);
  };

  // --- reading ------------------------------------------------------------------
  /** The file by pieces, so that it is never whole in this page's memory, and can be left at any time. */
  function pieces(data: Blob, onStep: (done: number) => void, signal: AbortSignal): ReadableStream<Uint8Array> {
    let from = 0;
    return new ReadableStream({
      async pull(c) {
        // Ending early makes the decoder stop and free its memory; an error here would leave it waiting.
        if (signal.aborted || from >= data.size) return c.close();
        const part = data.slice(from, from + PART);
        from += PART;
        try { c.enqueue(new Uint8Array(await part.arrayBuffer())); } catch { from = Infinity; return c.close(); }
        onStep(Math.min(1, from / data.size));
      },
    }, { highWaterMark: 0 });
  }

  async function load({ kind, count, data, wide }: CheckedScan, onStep: (step: 'read' | 'detail', done: number) => void, signal: AbortSignal): Promise<Loaded> {
    const options = {
      stream: pieces(data, (d) => onStep(d < 1 ? 'read' : 'detail', d), signal), streamLength: data.size,
      fileType: kind === 'ply' ? SplatFileType.PLY : SplatFileType.PCSOGSZIP, lod: true, lodAbove: TREE_ABOVE,
    };
    const splats = wide ? new ExtSplats(options) : new PackedSplats(options);
    const stop = new Promise<never>((_, no) => {
      if (signal.aborted) no(aborted());
      signal.addEventListener('abort', () => no(aborted()), { once: true });
    });
    const free = () => { splats.lodSplats?.dispose(); splats.dispose(); };
    try {
      await Promise.race([splats.initialized, stop]);
    } catch (e) {
      // Cancelled while the decoder works: what it brings later is freed then.
      void splats.initialized.then(free, () => {});
      if (signal.aborted || gone) throw aborted();
      console.warn('scan:', e);
      // A damaged file and a full memory stop the decoder in the same way: the message names both.
      throw new ScanError('Ce scan n’a pas pu être décodé : fichier abîmé ou trop lourd pour cet ordinateur. S’il est grand, réduisez-le (moins de splats, ou 0 ou 1 bande d’harmoniques).');
    }
    const levels = splats.lodSplats ?? null;
    const shownSplats = levels ?? splats;
    const nodes = shownSplats.numSplats;
    if (!nodes) {
      free();
      throw new ScanError('Ce scan est vide.');
    }
    const some = Math.min(SAMPLE, nodes);
    const sample = new Float32Array(some * 3);
    let kept = 0;
    for (let i = 0; i < some; i++) {
      const { center: c, opacity } = shownSplats.getSplat(Math.floor(((i + 0.5) * nodes) / some));
      if (opacity < 0.1 || !Number.isFinite(c.x + c.y + c.z)) continue;
      sample.set([c.x, c.y, c.z], kept++ * 3);
    }
    if (kept < 10) {
      free();
      throw new ScanError('Ce scan n’a pas de splats visibles : fichier abîmé.');
    }
    unload();
    mesh = new SplatMesh(splats instanceof ExtSplats ? { extSplats: splats } : { packedSplats: splats });
    tree = !!levels;
    mesh.matrixAutoUpdate = false;
    apply();
    own.add(mesh);
    await mesh.initialized;
    changed();
    return { splats: count, nodes: levels ? nodes : 0, sample: sample.slice(0, kept * 3) };
  }

  function unload(): void {
    if (!mesh) return;
    own.remove(mesh);
    mesh.packedSplats?.lodSplats?.dispose();
    mesh.extSplats?.lodSplats?.dispose();
    mesh.dispose();
    mesh = null;
    // Its detail tree and buffers belong to the scan that leaves.
    if (spark) {
      own.remove(spark);
      spark.dispose();
      spark = null;
    }
  }

  function apply(): void {
    if (!mesh) return;
    mesh.matrix.copy(at);
    // The library reads position, turn and size apart; ours are always a turn and one size.
    mesh.matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.updateMatrixWorld(true);
  }

  const engine: SplatEngine = {
    load,
    place(m) { at = m.clone(); apply(); changed(); },
    crop({ data, width, rows }: CropPack) {
      if (uniforms.uCrops.value !== blank) uniforms.uCrops.value.dispose();
      const t = new THREE.DataTexture(data, width, Math.max(1, rows), THREE.RGBAFormat, THREE.FloatType);
      t.needsUpdate = true;
      uniforms.uCrops.value = t;
      uniforms.uCropRows.value = rows;
      changed();
    },
    opacity(v) { glass.uniforms.opacity.value = v; redraw(); },
    show(on) { shown = on; changed(); },
    looks(moving, still) {
      looks = { moving, still };
      if (settled) dirty();
    },
    async finest() {
      const until = performance.now() + 10_000;
      // Twice in a row: between choosing the splats and sorting them, everything looks finished for a moment.
      for (let calm = 0; calm < 2 && performance.now() < until && !gone && mesh;) {
        const s = spark;
        const chosen = !tree || (!!s?.currentLod && s.currentLod.maxSplats === looks.still.splats && !s.lodDirty);
        calm = s && settled && !stale && !s.dirty && !s.sorting && !s.sortDirty && chosen ? calm + 1 : 0;
        if (calm < 2) await new Promise((r) => setTimeout(r, 120));
      }
    },
    pick(clientX, clientY) {
      if (!renderer || !spark || !mesh || !shown) return null;
      const box = canvas.getBoundingClientRect();
      const [w, h] = [Math.round(box.width), Math.round(box.height)];
      const [x, y] = [Math.round(clientX - box.left), Math.round(h - (clientY - box.top))];
      const R = 6;
      if (x < 0 || y < 0 || x >= w || y >= h) return null;
      const gl = renderer.getContext();
      const map = new THREE.WebGLRenderTarget(w, h, { type: gl.getExtension('EXT_color_buffer_float') ? THREE.FloatType : THREE.HalfFloatType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
      const [x0, y0] = [Math.max(0, x - R), Math.max(0, y - R)];
      const [pw, ph] = [Math.min(w, x + R + 1) - x0, Math.min(h, y + R + 1) - y0];
      map.scissor.set(x0, y0, pw, ph);
      map.scissorTest = true;
      const px = new Float32Array(pw * ph * 4);
      const [target, auto, alpha] = [renderer.getRenderTarget(), renderer.autoClear, renderer.getClearAlpha()];
      renderer.getClearColor(clear);
      const { material } = spark;
      try {
        spark.autoUpdate = false;
        uniforms.uPolisPick.value = true;
        uniforms.uPolisCamera.value.copy(camera.matrixWorld);
        material.blending = THREE.NoBlending;
        renderer.setRenderTarget(map);
        renderer.setClearColor(0, 0);
        renderer.autoClear = true;
        renderer.render(own, camera);
        renderer.readRenderTargetPixels(map, x0, y0, pw, ph, px);
      } finally {
        spark.autoUpdate = true;
        uniforms.uPolisPick.value = false;
        material.blending = THREE.NormalBlending;
        renderer.setRenderTarget(target);
        renderer.setClearColor(clear, alpha);
        renderer.autoClear = auto;
        map.dispose();
      }
      let best: THREE.Vector3 | null = null;
      let near = Infinity;
      for (let j = 0; j < ph; j++) {
        for (let i = 0; i < pw; i++) {
          const o = (j * pw + i) * 4;
          const d = (x0 + i - x) ** 2 + (y0 + j - y) ** 2;
          if (px[o + 3] > 0.5 && d < near) [best, near] = [new THREE.Vector3(px[o], px[o + 1], px[o + 2]), d];
        }
      }
      return best;
    },
    onTime: () => {},
    state: () => ({ drawn: spark?.activeSplats ?? 0, passes, scale: lastScale, ms: lastMs }),
    dispose() {
      gone = true;
      clearTimeout(timer);
      scene.onBeforeRender = hook;
      scene.onAfterRender = after;
      lower();
      scene.remove(sheet);
      unload();
      image.dispose();
      glass.dispose();
      depth.dispose();
      sheet.geometry.dispose();
      if (uniforms.uCrops.value !== blank) uniforms.uCrops.value.dispose();
      blank.dispose();
    },
  };
  return engine;
}
