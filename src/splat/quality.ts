/** How many splats, and how large an image, so that the view follows the hand. Pure. */

import type { Look } from './engine';
import type { Level } from './saved';

/** Fixed levels. All use the same detail tree: fewer splats means larger, merged ones, not holes. */
const FIXED: Record<Exclude<Level, 'auto'>, { moving: Look; still: Look }> = {
  leger: { moving: { splats: 200_000, scale: 0.5 }, still: { splats: 400_000, scale: 0.75 } },
  moyen: { moving: { splats: 500_000, scale: 0.6 }, still: { splats: 1_000_000, scale: 1 } },
  fin: { moving: { splats: 1_200_000, scale: 0.8 }, still: { splats: 2_500_000, scale: 1 } },
};
// Choosing splats takes about 1 s per million for a 4 M scan on an Iris Xe laptop: more would come too late.
const AUTO_STILL: Look = { splats: 1_000_000, scale: 1 };
/** Milliseconds of graphics card for the scan alone, while moving. */
export const [SLOW, QUICK] = [26, 13];
/** From the finest to the lightest: first a smaller image, which costs the least detail. */
export const STEPS: Look[] = [
  { splats: 1_500_000, scale: 1 }, { splats: 1_000_000, scale: 0.8 }, { splats: 700_000, scale: 0.65 }, { splats: 500_000, scale: 0.5 },
  { splats: 300_000, scale: 0.42 }, { splats: 200_000, scale: 0.35 },
];
const START = 3;
const NEED = 5;

export function createQuality(level: Level) {
  let now = level;
  let step = START;
  let times: number[] = [];
  /** After a step down, going up again needs a long quiet time: no pumping. */
  let wait = 0;
  return {
    get level() { return now; },
    get step() { return step; },
    set(l: Level) { now = l; times = []; },
    looks: (): { moving: Look; still: Look } => (now === 'auto' ? { moving: STEPS[step], still: AUTO_STILL } : FIXED[now]),
    /** One measured image; true when the looks have changed. */
    time(ms: number): boolean {
      if (now !== 'auto' || !(ms > 0 && ms < 5000)) return false;
      times.push(ms);
      if (times.length < NEED) return false;
      const mid = times.sort((a, b) => a - b)[Math.floor(NEED / 2)];
      times = [];
      if (wait) wait--;
      if (mid > SLOW && step < STEPS.length - 1) {
        step = Math.min(STEPS.length - 1, step + (mid > SLOW * 2.5 ? 2 : 1));
        wait = 12;
        return true;
      }
      if (mid < QUICK && step > 0 && !wait) {
        step--;
        wait = 3;
        return true;
      }
      return false;
    },
  };
}
