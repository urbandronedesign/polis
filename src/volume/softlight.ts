/**
 * Soft light of a photographed model. Once the view is still, the scene is drawn many times with the sky's light
 * coming from another direction each time, and the images are averaged: corners, courtyards and narrow streets darken.
 */

import * as THREE from 'three';

const IMAGES = 48;
/** Two a frame: under a second, and the first frame after a move is never late. */
const PER_FRAME = 2;
/** Light of the sky on flat ground, and what bounces everywhere: a white model never has black corners. */
const SKY = 1.7;
const AMBIENT = 1;
/** Half width (m) that casts and receives the sky's shadows: the whole board, seen at any angle. */
const REACH = 290;

const quadScene = (m: THREE.ShaderMaterial) => {
  const s = new THREE.Scene();
  const q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m);
  q.frustumCulled = false;
  s.add(q);
  return s;
};
const VERTEX = 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

/** `sun` is moved a little for each image: real shadows have a soft edge. */
export function createSoftLight(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera, sun: THREE.DirectionalLight, ambient: THREE.Light) {
  const sky = new THREE.DirectionalLight(0xffffff, 0);
  sky.castShadow = true;
  sky.shadow.mapSize.set(2048, 2048);
  sky.shadow.bias = -0.0006;
  sky.shadow.normalBias = 0.25;
  Object.assign(sky.shadow.camera, { left: -REACH, right: REACH, top: REACH, bottom: -REACH, near: 50, far: 1300 });
  sky.visible = false;
  scene.add(sky, sky.target);

  const one = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true });
  const sum = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  const blend = new THREE.ShaderMaterial({
    uniforms: { t: { value: one.texture }, a: { value: 1 } }, transparent: true, depthTest: false, depthWrite: false, vertexShader: VERTEX,
    fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float a; void main() { gl_FragColor = vec4(texture2D(t, u).rgb, a); }',
  });
  const show = new THREE.ShaderMaterial({
    uniforms: { t: { value: sum.texture } }, depthTest: false, depthWrite: false, vertexShader: VERTEX,
    fragmentShader: 'varying vec2 u; uniform sampler2D t; void main() { gl_FragColor = vec4(texture2D(t, u).rgb, 1.0);\n#include <colorspace_fragment>\n}',
  });
  const [blendScene, showScene] = [quadScene(blend), quadScene(show)];
  const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
  const size = new THREE.Vector2();
  let count = 0;

  const onto = (target: THREE.WebGLRenderTarget | null, s: THREE.Scene, c: THREE.Camera, clear: boolean) => {
    renderer.setRenderTarget(target);
    renderer.autoClear = clear;
    renderer.render(s, c);
    renderer.autoClear = true;
    renderer.setRenderTarget(null);
  };

  function image(i: number): void {
    const [plain, at] = [ambient.intensity, sun.position.clone()];
    // Evenly spread over the sky, then a small spiral around the sun and inside the pixel.
    const turn = i * 2.399963;
    const up = ((i * 0.618034 + 0.5) % 1) * 0.96 + 0.04;
    const flatPart = Math.sqrt(1 - up * up);
    sky.position.set(Math.cos(turn) * flatPart, up, Math.sin(turn) * flatPart).multiplyScalar(650);
    sky.intensity = SKY * 2;
    sky.visible = true;
    ambient.intensity = AMBIENT;
    const r = Math.sqrt((i + 0.5) / IMAGES);
    const side = new THREE.Vector3(-at.z, 0, at.x).normalize();
    const other = side.clone().cross(at).normalize();
    sun.position.addScaledVector(side, Math.cos(turn) * r * at.length() * 0.006).addScaledVector(other, Math.sin(turn) * r * at.length() * 0.006);
    camera.setViewOffset(size.x, size.y, Math.cos(turn) * r * 0.6, Math.sin(turn) * r * 0.6, size.x, size.y);
    renderer.shadowMap.needsUpdate = true;
    onto(one, scene, camera, true);
    camera.clearViewOffset();
    sun.position.copy(at);
    ambient.intensity = plain;
    sky.visible = false;
    blend.uniforms.a.value = 1 / (i + 1);
    onto(sum, blendScene, flat, i === 0);
  }

  return {
    restart(): void { count = 0; },
    get ready() { return count === IMAGES; },
    /** Adds a few images and shows the mean so far; true when finished. */
    step(): boolean {
      renderer.getDrawingBufferSize(size);
      if (sum.width !== size.x || sum.height !== size.y) {
        one.setSize(size.x, size.y);
        sum.setSize(size.x, size.y);
        count = 0;
      }
      for (let k = 0; k < PER_FRAME && count < IMAGES; k++) image(count++);
      onto(null, showScene, flat, true);
      return count === IMAGES;
    },
    /** The finished image again, with `extra` (marks under the pointer) hidden by what stands before it. */
    under(extra: THREE.Object3D): void {
      onto(null, showScene, flat, true);
      const back = scene.background;
      const parent = extra.parent!;
      scene.background = null;
      scene.overrideMaterial = depthOnly;
      extra.visible = false;
      onto(null, scene, camera, false);
      scene.overrideMaterial = null;
      extra.visible = true;
      const alone = new THREE.Scene();
      alone.add(extra);
      onto(null, alone, camera, false);
      parent.add(extra);
      scene.background = back;
    },
    dispose(): void {
      scene.remove(sky, sky.target);
      sky.dispose();
      one.dispose();
      sum.dispose();
      for (const s of [blendScene, showScene]) (s.children[0] as THREE.Mesh).geometry.dispose();
      for (const m of [blend, show, depthOnly]) m.dispose();
    },
  };
}
