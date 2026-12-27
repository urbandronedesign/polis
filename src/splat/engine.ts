/** What Polis asks of a Gaussian splat library. Only spark.ts knows which one it is. */

import type { Matrix4, Vector3 } from 'three';

export type ScanKind = 'ply' | 'sog';

/** A file already checked (check.ts), ready to be decoded. */
export interface CheckedScan {
  kind: ScanKind;
  /** Splats announced by the file. */
  count: number;
  /** Bytes to decode; a SOG is packed again with only the files we know. */
  data: Blob;
  /** Coordinates too far from the file's origin for 16-bit positions. */
  wide: boolean;
}

export interface Loaded {
  splats: number;
  /** Splats of the detail tree, the file's own included; 0 when the file is too small to need one. */
  nodes: number;
  /** Centres of some splats, x y z, in the file's own axes and units. */
  sample: Float32Array;
}

/** Crops packed for the graphics card (crops.ts). */
export interface CropPack { data: Float32Array; width: number; rows: number }

/** One way of drawing. `scale`: image size of the scan, 1 = the view's own. */
export interface Look { splats: number; scale: number }

export interface SplatEngine {
  /** Replaces the scan shown. Throws ScanError, or AbortError when cancelled. */
  load(scan: CheckedScan, onStep: (step: 'read' | 'detail', done: number) => void, signal: AbortSignal): Promise<Loaded>;
  /** From the file's axes to the 3D scene. */
  place(m: Matrix4): void;
  crop(pack: CropPack): void;
  opacity(v: number): void;
  show(on: boolean): void;
  /** `moving` while the view changes, `still` once it has stopped. */
  looks(moving: Look, still: Look): void;
  /** Resolves once the finest image is drawn, or after 10 s. */
  finest(): Promise<void>;
  /** Point of the scan under a pixel of the page, in the 3D scene. */
  pick(clientX: number, clientY: number): Vector3 | null;
  /** Called with the graphics card's time (ms) for each image made while moving. */
  onTime: (ms: number) => void;
  /** Splats drawn last, images made since the start (tests and panel). */
  state(): { drawn: number; passes: number; scale: number; ms: number };
  dispose(): void;
}

/** A message for the person, in French. */
export class ScanError extends Error {}
