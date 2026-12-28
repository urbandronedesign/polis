/** What the wider views of the 3D share: how far the camera sees, and how it goes there. */

import * as THREE from 'three';
import type { Stage3D } from '../volume/scene3d';

const FAR = 7000;
const MOST = 3200;
const wide = new WeakMap<Stage3D, { n: number; far: number; most: number }>();

/** Lets the view step back to a whole district. Several layers may ask at once: the last to leave puts it back. */
export function widen(stage: Stage3D): () => void {
  const { camera, orbit } = stage;
  const w = wide.get(stage) ?? { n: 0, far: camera.far, most: orbit.maxDistance };
  wide.set(stage, w);
  const set = (far: number, most: number) => { camera.far = far; orbit.maxDistance = most; camera.updateProjectionMatrix(); };
  if (!w.n++) set(FAR, MOST);
  let left = false;
  return () => {
    if (left) return;
    left = true;
    if (!--w.n) { set(w.far, w.most); wide.delete(stage); }
  };
}

/** Moves the view in 300 ms, at once for those who asked for less motion. Returns how to stop. */
export function fly(stage: Stage3D, position: THREE.Vector3, to: THREE.Vector3): () => void {
  const { camera, orbit } = stage;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const [p0, t0, start] = [camera.position.clone(), orbit.target.clone(), performance.now()];
  let frame = 0;
  const step = (now: number) => {
    const k = calm ? 1 : Math.min(1, Math.max(0, (now - start) / 300));
    const s = 1 - (1 - k) ** 3;
    camera.position.lerpVectors(p0, position, s);
    orbit.target.lerpVectors(t0, to, s);
    orbit.update();
    stage.render();
    if (k < 1) frame = requestAnimationFrame(step);
  };
  const stop = () => { cancelAnimationFrame(frame); orbit.removeEventListener('start', stop); };
  orbit.addEventListener('start', stop);
  if (calm) step(start);
  else frame = requestAnimationFrame(step);
  return stop;
}

/** Where to stand to have a square of half side `half` in view, from the side one looks from now. `steep`: to see the ground between buildings. */
export function overlook(stage: Stage3D, half: number, steep = false): [THREE.Vector3, THREE.Vector3] {
  const { camera, orbit } = stage;
  const flat = new THREE.Vector3().subVectors(camera.position, orbit.target).setY(0);
  if (flat.lengthSq() < 1) flat.set(0, 0, 1);
  flat.normalize();
  const t = Math.tan((camera.fov * Math.PI) / 360);
  const far = half * 1.18 * Math.max(1 / t, 1.2 / (t * camera.aspect));
  const tilt = ((steep ? 66 : 52) * Math.PI) / 180;
  // Aimed a little beyond the site: the tool bar covers the top of the view.
  const to = flat.clone().multiplyScalar(-half * 0.05);
  return [to.clone().addScaledVector(flat, far * Math.cos(tilt)).setY(far * Math.sin(tilt)), to];
}
