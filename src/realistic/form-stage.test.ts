import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { follow } from './form-stage';

describe('the camera of « Forme » over Google’s view', () => {
  const [w, h] = [1200, 700];
  const at = new THREE.Vector3(60, 45, 80);
  const ahead = new THREE.Vector3(3, 6, -2).sub(at).normalize();
  const right = ahead.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
  const up = right.clone().cross(ahead);
  const fovy = 0.7;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 5000);
  follow(camera, { at, right, up, ahead, fovy }, w, h);
  /** The same point by plain perspective, without three. */
  const plain = (p: THREE.Vector3) => {
    const d = p.clone().sub(at);
    const k = h / 2 / Math.tan(fovy / 2) / d.dot(ahead);
    return [w / 2 + d.dot(right) * k, h / 2 - d.dot(up) * k];
  };
  it('puts a point where Cesium does', () => {
    for (const p of [[0, 0, 0], [18, 9, -12], [-20, 30, 5]] as const) {
      const v = new THREE.Vector3(...p).project(camera);
      const [x, y] = plain(new THREE.Vector3(...p));
      expect(((v.x + 1) / 2) * w).toBeCloseTo(x, 3);
      expect(((1 - v.y) / 2) * h).toBeCloseTo(y, 3);
    }
  });
  it('points the hand back at the same point', () => {
    const p = new THREE.Vector3(18, 9, -12);
    const [x, y] = plain(p);
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2((x / w) * 2 - 1, 1 - (y / h) * 2), camera);
    expect(ray.ray.distanceToPoint(p)).toBeLessThan(1e-3);
  });
});
