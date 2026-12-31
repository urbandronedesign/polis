/**
 * Where this tab stands: the point chosen, the step shown and the address typed. A reload comes back to it.
 * Kept for the tab only: on a shared computer, the next person starts from nothing.
 */
export const STEPS = ['site', 'rules', 'brief', 'studies', 'study', 'volume'] as const;
export type Step = (typeof STEPS)[number];
export interface Place { lon: number; lat: number; step: Step; address: string }

const KEY = 'polis.place';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export function readPlace(store: Store = sessionStorage): Place | null {
  try {
    const p = JSON.parse(store.getItem(KEY) ?? 'null') as Partial<Place> | null;
    if (!p || !(Math.abs(p.lon!) <= 180) || !(Math.abs(p.lat!) <= 90)) return null;
    return { lon: Number(p.lon), lat: Number(p.lat), step: STEPS.includes(p.step!) ? p.step! : 'site', address: String(p.address ?? '').slice(0, 200) };
  } catch {
    return null;
  }
}

export function keepPlace(p: Place, store: Store = sessionStorage): void {
  try { store.setItem(KEY, JSON.stringify(p)); } catch { /* this time only */ }
}
