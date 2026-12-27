/** Serves CesiumJS from node_modules at /cesium, and copies it into a build. */

import { cp } from 'node:fs/promises';
import path from 'node:path';
import type { Plugin } from 'vite';
import { sendFile } from './files';

const ROOT = path.resolve('node_modules/cesium/Build/Cesium');

export function cesiumAssets(): Plugin {
  let outDir = 'dist';
  let building = false;
  return {
    name: 'polis-cesium',
    configResolved(c) {
      outDir = path.resolve(c.root, c.build.outDir);
    },
    configureServer(server) {
      server.middlewares.use('/cesium', (req, res) => void sendFile(ROOT, req.url ?? '/', res, 'max-age=86400'));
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
