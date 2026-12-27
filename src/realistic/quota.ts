/**
 * Openings of Google's city asked for here: the Windows app and each browser count
 * apart, each with its own limit. Each one is a request counted by
 * Cesium (1,000 a month on the free plan). The true total is in the Cesium account.
 */

const USED = 'polis.cesium.ouvertures';
const LIMIT = 'polis.cesium.limite';
export const DEFAULT_LIMIT = 100;
/** Google serves tiles for about three hours after an opening. */
export const LASTS_MS = 3 * 3600_000;

const month = (now: Date) => now.toLocaleDateString('sv').slice(0, 7);

export function opened(now = new Date()): number {
  const [m, n] = (localStorage.getItem(USED) ?? '').split(':');
  return m === month(now) ? Number(n) || 0 : 0;
}
/** Before asking, so that a lost answer counts too. False when it could not be saved: then nothing may be asked, or the limit would never stop it. */
export function countOpening(now = new Date()): boolean {
  const next = opened(now) + 1;
  try {
    localStorage.setItem(USED, `${month(now)}:${next}`);
  } catch { /* storage full or closed */ }
  return opened(now) === next;
}

export function limit(): number {
  const raw = localStorage.getItem(LIMIT);
  const n = Number(raw);
  return raw !== null && Number.isInteger(n) && n >= 0 ? n : DEFAULT_LIMIT;
}
export const setLimit = (n: number): void => localStorage.setItem(LIMIT, String(Math.max(0, Math.round(n) || 0)));

export const usageText = (): string => `${opened()} ouverture${opened() > 1 ? 's' : ''} de Google ce mois-ci, limite ${limit()} (l’application et chaque navigateur comptent à part)`;
