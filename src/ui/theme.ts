/**
 * Light or dark interface, chosen in « Réglages » and kept on this computer. Dark unless the person says otherwise.
 * index.html starts dark and public/theme.js puts light back before the first drawing.
 * The plan and the 3D model stay on light paper in both (`.paper`, tokens.css), as do prints and pictures.
 */
export type Theme = 'dark' | 'light';
const KEY = 'polis.theme';

export function theme(): Theme {
  return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}
/** Takes effect at once. */
export function setTheme(t: Theme): void {
  document.documentElement.dataset.theme = t;
  try { if (t === 'light') localStorage.setItem(KEY, t); else localStorage.removeItem(KEY); } catch { /* no storage: until the page closes */ }
}
