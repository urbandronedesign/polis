/** « Essais » (Réglages): features shown to the school before they are finished. On unless switched off, kept in this browser. */

export type Trial = 'form' | 'terrain';
export const TRIAL_EVENT = 'polis:trial';

export function trialOn(name: Trial): boolean {
  try { return localStorage.getItem(`polis.trial.${name}`) !== '0'; } catch { return true; }
}
/** Takes effect at once. */
export function setTrial(name: Trial, on: boolean): void {
  try { localStorage.setItem(`polis.trial.${name}`, on ? '1' : '0'); } catch { /* no storage: stays on */ }
  document.dispatchEvent(new CustomEvent(TRIAL_EVENT));
}
