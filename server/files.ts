/** Sends one file of a folder, and nothing outside it. */

import { readFile, stat } from 'node:fs/promises';
import type { ServerResponse } from 'node:http';
import path from 'node:path';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.wasm': 'application/wasm',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml', '.xml': 'text/xml', '.ktx2': 'image/ktx2',
  '.woff2': 'font/woff2', '.glb': 'model/gltf-binary',
};

/** `url` is the path asked for, below `root`. */
export async function sendFile(root: string, url: string, res: ServerResponse, cacheControl: string): Promise<void> {
  try {
    const file = path.join(root, decodeURIComponent(new URL(url, 'http://localhost').pathname));
    if (!file.startsWith(root + path.sep) || !(await stat(file)).isFile()) throw new Error('refused');
    const body = await readFile(file);
    res.setHeader('Content-Type', TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream');
    res.setHeader('Cache-Control', cacheControl);
    res.end(body);
  } catch {
    res.statusCode = 404;
    res.end();
  }
}
