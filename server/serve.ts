/**
 * The built Polis (page, CesiumJS and /api). `serve`: on this computer only, no other machine
 * can reach it. `serveLab`: shared with a private network, see lab.ts.
 */

import http from 'node:http';
import path from 'node:path';
import { createApi } from './api';
import { sendFile } from './files';
import { isLocalHost } from './guard';
import { createLab, isLabAddress, type LabConfig } from './lab';
import { SERVICES } from './proxy';
import { KeyStore } from './secrets';
import { createSession } from './session';

/**
 * Fixed on purpose: the browser engine files the user's drawings under the page's
 * address, port included. On another port Polis would open empty.
 */
export const PORT = 41730;

/** Only Polis's own scripts run. blob: and 'unsafe-eval' are for the workers of the maps and CesiumJS's widgets. */
const CSP = [
  "default-src 'self'", "script-src 'self' blob: 'unsafe-eval'", "worker-src 'self' blob:", "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: http: https:", "font-src 'self' data:", "connect-src 'self' data: blob: http: https:",
  "object-src 'none'", "frame-src 'none'", "frame-ancestors 'none'", "base-uri 'none'", "form-action 'self'",
].join('; ');

const decoded = (url: string): string => {
  try {
    return decodeURIComponent(url);
  } catch {
    return url; // refused by sendFile
  }
};

export interface Serving {
  url: string;
  close: () => void;
}

/** Rejects when the port is taken (EADDRINUSE) or reserved by Windows (EACCES): never moves to another one. */
export const serve = (root: string, port = PORT, session = createSession(), api = createApi(SERVICES, new KeyStore(), undefined, { session })): Promise<Serving> =>
  listen(root, port, '127.0.0.1', api, (req) => isLocalHost(req.headers.host));

/** `listenOn` and `services` are for tests, which must not open a port on the network. */
export async function serveLab(root: string, config: LabConfig, port = PORT, { listenOn = config.address, services = SERVICES } = {}): Promise<Serving> {
  if (listenOn !== '127.0.0.1' && !isLabAddress(listenOn)) throw new Error(`${listenOn} n’est pas une adresse de réseau privé : Polis ne se partage pas sur internet.`);
  const lab = createLab(config);
  const api = createApi(services, new KeyStore(null), lab);
  const at = await listen(root, port, listenOn, (req, res, next) => lab.gate(req, res, () => api(req, res, next)), () => true);
  return { ...at, url: at.url.replace(listenOn, config.address) };
}

type Handler = (req: http.IncomingMessage, res: http.ServerResponse, next: () => void) => void;

function listen(root: string, port: number, host: string, api: Handler, allowed: (req: http.IncomingMessage) => boolean): Promise<Serving> {
  const dir = path.resolve(root);
  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    api(req, res, () => {
      if (!allowed(req) || (req.method !== 'GET' && req.method !== 'HEAD')) {
        res.statusCode = 403;
        return void res.end();
      }
      const url = (req.url ?? '/').replace(/^\/(?=\?|$)/, '/index.html');
      if (/\.html?(?:$|[?.\s])/i.test(decoded(url))) res.setHeader('Content-Security-Policy', CSP);
      // Names under /assets change with their content; the others keep theirs from one version to the next.
      void sendFile(dir, url, res, url.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache');
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ port, host, exclusive: true }, () => {
      server.off('error', reject);
      const at = server.address() as { port: number };
      resolve({
        url: `http://${host}:${at.port}`,
        close: () => {
          server.close();
          server.closeAllConnections();
        },
      });
    });
  });
}
