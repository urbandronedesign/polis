/**
 * What only the installed app can do, asked from the page's own menus: the window has no second menu above them.
 * The page can only name one of these; desktop/main.ts decides, and refuses any other name.
 */

export type AppAction = 'data' | 'share' | 'update' | 'quit' | 'fullscreen' | 'zoom-in' | 'zoom-out' | 'zoom-reset';

/** The version of the installed app, or null in a browser (`npm start`, or a computer of the lab). */
export const appVersion = (agent = navigator.userAgent): string | null =>
  (/\bElectron\//.test(agent) && /\bPolis\/(\d[\w.-]*)/i.exec(agent)?.[1]) || null;

export const askApp = (action: AppAction): void => { window.open(`polis-app:${action}`); };
