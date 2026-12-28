/**
 * What only the installed app can do, asked from the page's own menus: the window has no second menu above them.
 * The page can only name one of these; desktop/main.ts decides, and refuses any other name.
 */

export type AppAction = 'data' | 'share' | 'update' | 'update-download' | 'update-restart' | 'update-page' | 'update-later' | 'quit' | 'fullscreen' | 'zoom-in' | 'zoom-out' | 'zoom-reset';

/** The step of an update, sent by the app for the card (update.ts). */
export type UpdateState =
  | { step: 'unpackaged' | 'checking' }
  | { step: 'none'; current: string }
  | { step: 'offer'; version: string; current: string; byHand: boolean }
  | { step: 'loading'; version: string; percent: number }
  | { step: 'ready'; version: string; sharing: boolean }
  | { step: 'installing'; version: string }
  | { step: 'failed'; what: 'check' | 'download' | 'install' };

/** The version of the installed app, or null in a browser (`npm start`, or a computer of the lab). */
export const appVersion = (agent = navigator.userAgent): string | null =>
  (/\bElectron\//.test(agent) && /\bPolis\/(\d[\w.-]*)/i.exec(agent)?.[1]) || null;

export const askApp = (action: AppAction): void => { window.open(`polis-app:${action}`); };
