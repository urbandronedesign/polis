/** Serves CesiumJS from node_modules at /cesium, and copies it into a build. */

import { cp, readFile } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';

const ROOT = path.resolve('node_modules/cesium/Build/Cesium');
const TYPES: Record<string, string> = {
  '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.xml': 'text/xml', '.ktx2': 'image/ktx2',
};

export function cesiumAssets(): Plugin {
  let outDir = 'dist';
  let building = false;
  return {
    name: 'polis-cesium',
    configResolved(c) {
      outDir = path.resolve(c.root, c.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/cesium', async (req, res) => {
        try {
          const file = path.join(ROOT, decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname));
          if (!file.startsWith(ROOT + path.sep)) throw new Error('outside');
          const body = await readFile(file);
          res.setHeader('Content-Type', TYPES[path.extname(file)] ?? 'application/octet-stream');
          res.setHeader('Cache-Control', 'max-age=86400');
          res.end(body);
        } catch {
          res.statusCode = 404;
          res.end();
        }
      });
    },
    // Only a real build writes a bundle: vitest also calls closeBundle, without this.
    writeBundle() {
      building = true;
    },
    async closeBundle() {
      if (!building) return;
      await cp(ROOT, path.join(outDir, 'cesium'), { recursive: true });
    },
  };
}
