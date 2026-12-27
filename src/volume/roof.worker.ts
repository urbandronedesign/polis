/** Works out roof shapes away from the page. */
import { reconstruct, type Footprint, type Heights } from './lod2';
import { nationalRoof, type National } from './national';
import type { Ground } from './site3d';

/** `national`: heights on the national grid; without them, `field`, read around the parcel, is used. */
export interface RoofJob { list: Footprint[]; field: Heights; ground: Ground | null; national: National | null }

self.onmessage = ({ data: { list, field, ground, national } }: MessageEvent<RoofJob>) => {
  self.postMessage(list.map((b) => {
    // One odd outline must not cost the whole district its roofs.
    try { return national ? nationalRoof(b, national) : reconstruct(b, field, ground); } catch { return null; }
  }));
};
