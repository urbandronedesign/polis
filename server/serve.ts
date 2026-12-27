/** The built Polis (page, CesiumJS and /api) on this computer only: no other machine can reach it. */

import http from 'node:http';
import path from 'node:path';
import { createApi } from './api';
import { sendFile } from './files';
import { isLocalHost } from './guard';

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

export interface Serving {
  url: string;
  close: () => void;
}

/** Rejects when the port is taken (EADDRINUSE) or reserved by Windows (EACCES): never moves to another one. */
export function serve(root: string, port = PORT, api = createApi()): Promise<Serving> {
  const dir = path.resolve(root);
  const server = http.createServer((req, res) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    api(req, res, () => {
      if (!isLocalHost(req.headers.host) || (req.method !== 'GET' && req.method !== 'HEAD')) {
        res.statusCode = 403;
        return void res.end();
      }
      const url = (req.url ?? '/').replace(/^\/(?=\?|$)/, '/index.html');
      if (url.startsWith('/index.html')) res.setHeader('Content-Security-Policy', CSP);
      // Names under /assets change with their content; the others keep theirs from one version to the next.
      void sendFile(dir, url, res, url.startsWith('/assets/') ? 'max-age=31536000, immutable' : 'no-cache');
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen({ port, host: '127.0.0.1', exclusive: true }, () => {
      server.off('error', reject);
      const at = server.address() as { port: number };
      resolve({
        url: `http://127.0.0.1:${at.port}`,
        close: () => {
          server.close();
          server.closeAllConnections();
        },
      });
    });
  });
}
