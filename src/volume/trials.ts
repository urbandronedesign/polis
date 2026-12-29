/** « Essais » (Réglages): features shown to the school before they are finished. Off unless asked for, kept in this browser. */

export type Trial = 'form' | 'terrain';
export const TRIAL_EVENT = 'polis:trial';

export function trialOn(name: Trial): boolean {
  try { return localStorage.getItem(`polis.trial.${name}`) === '1'; } catch { return false; }
}
/** Takes effect at once. */
export function setTrial(name: Trial, on: boolean): void {
  try { if (on) localStorage.setItem(`polis.trial.${name}`, '1'); else localStorage.removeItem(`polis.trial.${name}`); } catch { /* no storage: stays off */ }
  document.dispatchEvent(new CustomEvent(TRIAL_EVENT));
}
