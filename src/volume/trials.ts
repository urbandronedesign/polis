/** « Essais » (Réglages): features shown to the school before they are finished, kept in this browser. On unless switched off, but for those of `OFF`. */

/** `plan`: IGN's plan as vector tiles (src/map/vectorPlan.ts). `recul`: the setback test drawn in another way (recul-layer.ts). */
export type Trial = 'form' | 'terrain' | 'plan' | 'recul';
const OFF: readonly Trial[] = ['plan', 'recul'];
export const TRIAL_EVENT = 'polis:trial';

export function trialOn(name: Trial): boolean {
  const start = !OFF.includes(name);
  try { const said = localStorage.getItem(`polis.trial.${name}`); return said === null ? start : said !== '0'; } catch { return start; }
}
/** Takes effect at once. */
export function setTrial(name: Trial, on: boolean): void {
  try { localStorage.setItem(`polis.trial.${name}`, on ? '1' : '0'); } catch { /* no storage: stays as it starts */ }
  document.dispatchEvent(new CustomEvent(TRIAL_EVENT));
}
