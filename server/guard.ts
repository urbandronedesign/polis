/**
 * The local server answers the Polis page only. Without this, any web page open
 * in the same browser could use its routes to read documents or the local network.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';

const LOCAL = /^(?:localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i;

export const isLocalHost = (host = ''): boolean => LOCAL.test(host);

/** Browsers set Sec-Fetch-Site themselves; a page cannot forge it. Host stops DNS rebinding. */
export function fromPolisPage(headers: IncomingMessage['headers']): boolean {
  const host = headers.host ?? '';
  if (!isLocalHost(host) || headers['sec-fetch-site'] !== 'same-origin') return false;
  return headers.origin === undefined || headers.origin === `http://${host}` || headers.origin === `https://${host}`;
}

export function onlyPolisPage(req: IncomingMessage, res: ServerResponse, next: () => void): void {
  if (fromPolisPage(req.headers)) return next();
  res.statusCode = 403;
  res.setHeader('Content-Type', 'text/plain; charset=utf-8');
  res.end('Réservé à la page Polis ouverte sur cet ordinateur.');
}
