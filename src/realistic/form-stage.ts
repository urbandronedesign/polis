/**
 * What « Forme » needs of a 3D view, given by Cesium's: a camera that three can read, kept where Cesium's own is, and a
 * switch that holds it still. The mode is the workshop's own code; only this file knows there are two views.
 */

import type * as CesiumNS from 'cesium';
import * as THREE from 'three';
import type { FormStage } from '../volume/forme/session';

/** Cesium's camera in the parcel's own axes, in metres: x east, y up, z south. */
export interface Eye {
  at: THREE.Vector3;
  right: THREE.Vector3;
  up: THREE.Vector3;
  ahead: THREE.Vector3;
  /** Height of the picture, seen from the eye (radians). */
  fovy: number;
}

export function follow(camera: THREE.PerspectiveCamera, eye: Eye, width: number, height: number): void {
  camera.position.copy(eye.at);
  camera.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(eye.right, eye.up, eye.ahead.clone().negate()));
  camera.fov = THREE.MathUtils.radToDeg(eye.fovy);
  camera.aspect = width / Math.max(1, height);
  camera.updateProjectionMatrix();
  camera.updateMatrixWorld();
}

export function formStage(viewer: CesiumNS.Viewer, host: HTMLElement, eye: () => Eye, datum: () => number): FormStage {
  const { scene } = viewer;
  const { canvas } = scene;
  const control = scene.screenSpaceCameraController;
  const camera = new THREE.PerspectiveCamera(60, 1, 0.5, 5000);
  const sync = () => follow(camera, eye(), canvas.clientWidth, canvas.clientHeight);
  sync();
  return {
    host, canvas, camera, datum,
    orbit: { get enabled() { return control.enableInputs; }, set enabled(on: boolean) { control.enableInputs = on; } },
    // Cesium moves its camera only as it makes an image: what is drawn over it follows at that moment.
    onDraw: (f) => scene.postRender.addEventListener(() => { sync(); f(); }),
  };
}
