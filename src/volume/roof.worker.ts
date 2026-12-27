/** Works out roof shapes away from the page, a few buildings at a time. */
import { alignRoofs, reconstruct, type Footprint, type Heights } from './lod2';
import type { Ground } from './site3d';

export interface RoofJob { list: Footprint[]; field: Heights; ground: Ground | null }

self.onmessage = ({ data }: MessageEvent<RoofJob>) => {
  // The whole district at once: attached buildings share their ridges and eaves.
  self.postMessage(alignRoofs(data.list.map((b) => {
    // One odd outline must not cost the whole district its roofs.
    try { return reconstruct(b, data.field, data.ground); } catch { return null; }
  })));
};
