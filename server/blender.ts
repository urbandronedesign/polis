/**
 * Turns a .blend file into a .glb in metres with the Blender installed on this computer.
 * A .blend comes from anyone: Blender runs without the scripts it may hold, without the user's own
 * settings and add-ons, on a copy in a temporary folder deleted afterwards, one file at a time.
 */

import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { mkdtemp, open, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const MAX_BLEND = 100 * 1024 * 1024;
const MAX_GLB = 200 * 1024 * 1024;
const MAX_SECONDS = 120;

const NO_BLENDER = 'Blender n’est pas installé sur cet ordinateur : Polis ne peut pas lire un fichier .blend. Dans Blender, faites Fichier › Exporter › glTF 2.0 (.glb), puis importez le .glb.';
const OTHER_COMPUTER = 'Les fichiers .blend se convertissent seulement dans Polis ouvert sur son propre ordinateur, pas par le réseau du labo. Dans Blender, faites Fichier › Exporter › glTF 2.0 (.glb), puis importez le .glb.';

class Stop extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

const isFile = (f: string) => stat(f).then((s) => s.isFile(), () => false);

/** Newest Blender of Program Files, else Steam's, else the one of PATH. */
export async function findBlender(env: NodeJS.ProcessEnv = process.env): Promise<string | null> {
  const list: string[] = [];
  for (const root of [env.ProgramFiles, env.ProgramW6432]) {
    if (!root) continue;
    const dir = path.join(root, 'Blender Foundation');
    const found = await readdir(dir).catch(() => []);
    list.push(...found.sort((a, b) => b.localeCompare(a, 'en', { numeric: true })).map((d) => path.join(dir, d, 'blender.exe')));
  }
  if (env['ProgramFiles(x86)']) list.push(path.join(env['ProgramFiles(x86)'], 'Steam', 'steamapps', 'common', 'Blender', 'blender.exe'));
  if (process.platform === 'darwin') list.push('/Applications/Blender.app/Contents/MacOS/Blender');
  const name = process.platform === 'win32' ? 'blender.exe' : 'blender';
  // A relative entry of PATH would depend on the folder Polis was started from.
  for (const d of (env.PATH ?? env.Path ?? '').split(path.delimiter)) if (path.isAbsolute(d)) list.push(path.join(d, name));
  for (const f of list) if (await isFile(f)) return f;
  return null;
}

/** Runs inside Blender. Paths come as arguments, never inside the code. */
const SCRIPT = `
import bpy, json, struct, sys

src, out = sys.argv[sys.argv.index('--') + 1:]
try:
    bpy.ops.wm.open_mainfile(filepath=src, load_ui=False, use_scripts=False)
except RuntimeError as e:
    print(e)
    print('POLIS:UNREADABLE')
    sys.stdout.flush()
    sys.exit(4)

missing = len(bpy.data.libraries)
# Only the .blend was sent: an image kept outside it must not be looked for on this disk.
for image in list(bpy.data.images):
    if image.source != 'GENERATED' and not image.packed_file and len(image.packed_files) == 0:
        if image.users and image.type not in ('RENDER_RESULT', 'COMPOSITING'):
            missing += 1
        bpy.data.images.remove(image)

options = dict(export_format='GLB', use_visible=True, export_apply=True, export_yup=True, export_animations=False,
               export_skins=False, export_morph=False, export_cameras=False, export_lights=False, export_extras=False)
known = bpy.ops.export_scene.gltf.get_rna_type().properties.keys()
bpy.ops.export_scene.gltf(filepath=out, **{k: v for k, v in options.items() if k in known})

# The exporter writes Blender units as metres, whatever the scene's unit scale.
scale = float('%.7g' % bpy.context.scene.unit_settings.scale_length)
if abs(scale - 1) > 1e-9:
    with open(out, 'rb') as f:
        data = f.read()
    size = struct.unpack_from('<I', data, 12)[0]
    doc = json.loads(data[20:20 + size])
    for scene in doc.get('scenes', []):
        if scene.get('nodes'):
            doc['nodes'].append({'name': 'unites', 'scale': [scale] * 3, 'children': scene['nodes']})
            scene['nodes'] = [len(doc['nodes']) - 1]
    text = json.dumps(doc).encode()
    text += b' ' * (-len(text) % 4)
    rest = data[20 + size:]
    with open(out, 'wb') as f:
        f.write(struct.pack('<4sIIII', b'glTF', 2, 20 + len(text) + len(rest), len(text), 0x4E4F534A) + text + rest)
print('POLIS:MISSING=%d' % missing)
`;

/** What Blender needs from the environment, and nothing private. */
function environment(dir: string): NodeJS.ProcessEnv {
  const kept = ['SystemRoot', 'SystemDrive', 'windir', 'ProgramData', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE', 'LANG'];
  return {
    ...Object.fromEntries(kept.flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))),
    TEMP: dir, TMP: dir, TMPDIR: dir, HOME: dir, USERPROFILE: dir, APPDATA: dir, LOCALAPPDATA: dir,
    // Start-up scripts of the user's own Blender would run even with factory settings.
    BLENDER_USER_RESOURCES: dir,
  } as NodeJS.ProcessEnv;
}

/** Exported for the tests: a fixed list, no shell. */
export const blenderArguments = (script: string, input: string, output: string): string[] =>
  ['--background', '--factory-startup', '--disable-autoexec', '-noaudio', '--python-exit-code', '3', '--python', script, '--', input, output];

function run(exe: string, dir: string, args: string[], signal: AbortSignal): Promise<{ code: number | null; log: string }> {
  return new Promise((resolve, reject) => {
    const p = spawn(exe, args, { cwd: dir, env: environment(dir), shell: false, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let log = '';
    const add = (c: Buffer) => { log = (log + c.toString('utf8')).slice(-20_000); };
    p.stdout.on('data', add);
    p.stderr.on('data', add);
    const kill = () => p.kill('SIGKILL');
    signal.addEventListener('abort', kill, { once: true });
    if (signal.aborted) kill();
    p.on('error', reject);
    // "close" and not "exit": its files are released by then.
    p.on('close', (code) => {
      signal.removeEventListener('abort', kill);
      resolve({ code, log });
    });
  });
}

/** BLENDER, or the same compressed (Zstandard since 3.0, gzip before). */
const isBlend = (b: Buffer): boolean => b.subarray(0, 7).toString('latin1') === 'BLENDER' || b.readUInt32BE(0) === 0x28b52ffd || b.readUInt16BE(0) === 0x1f8b;

async function receive(req: IncomingMessage, file: string, max: number, signal: AbortSignal): Promise<void> {
  let size = 0;
  const count = new Transform({
    transform(chunk: Buffer, _enc, done) {
      size += chunk.length;
      done(size > max ? tooBig(max) : null, chunk);
    },
  });
  await pipeline(req, count, createWriteStream(file, { flags: 'wx' }), { signal });
  const head = Buffer.alloc(8);
  const f = await open(file);
  try {
    await f.read(head, 0, 8, 0);
  } finally {
    await f.close();
  }
  if (size < 100 || !isBlend(head)) throw new Stop(400, 'Ce fichier n’est pas un fichier Blender (.blend).');
}

const tooBig = (max: number) => new Stop(413, `Fichier trop gros : ${Math.round(max / 1024 / 1024)} Mo au plus.`);
const isLoopback = (ip = '') => /^(?:::ffff:)?127\./i.test(ip) || ip === '::1';

export interface BlenderOptions {
  /** Shared on the lab's network: refused to all, as only this computer's own Polis may start a program here. */
  shared?: boolean;
  find?: () => Promise<string | null>;
  maxBytes?: number;
  seconds?: number;
}

/** POST /api/blender, body: the .blend file. Answers the .glb, or a sentence to show. */
export function blenderRoute({ shared = false, find = findBlender, maxBytes = MAX_BLEND, seconds = MAX_SECONDS }: BlenderOptions = {}) {
  let busy = false;

  async function convert(req: IncomingMessage, res: ServerResponse): Promise<{ glb: Buffer; missing: string }> {
    const exe = await find();
    if (!exe) throw new Stop(501, NO_BLENDER);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(new Stop(504, `Conversion arrêtée après ${seconds} s : fichier trop lourd. Dans Blender, exportez le bâtiment seul en glTF (.glb).`)), seconds * 1000);
    res.on('close', () => { if (!res.writableEnded) stop.abort(new Stop(499, 'Import annulé.')); });
    const dir = await mkdtemp(path.join(tmpdir(), 'polis-blender-'));
    try {
      const [input, output, script] = ['modele.blend', 'modele.glb', 'convertir.py'].map((f) => path.join(dir, f));
      await receive(req, input, maxBytes, stop.signal);
      await writeFile(script, SCRIPT);
      const { code, log } = await run(exe, dir, blenderArguments(script, input, output), stop.signal);
      stop.signal.throwIfAborted();
      if (log.includes('POLIS:UNREADABLE')) throw new Stop(422, 'Blender n’a pas pu ouvrir ce fichier : il est abîmé, ou fait avec une version de Blender plus récente que celle de cet ordinateur.');
      const missing = /POLIS:MISSING=(\d+)/.exec(log)?.[1];
      const size = await stat(output).then((s) => s.size, () => 0);
      if (code !== 0 || missing === undefined || !size) throw new Stop(502, 'La conversion par Blender a échoué. Dans Blender, faites Fichier › Exporter › glTF 2.0 (.glb), puis importez le .glb.');
      if (size > MAX_GLB) throw new Stop(413, 'Modèle trop lourd une fois converti. Simplifiez-le ou exportez le bâtiment seul.');
      return { glb: await readFile(output), missing };
    } catch (e) {
      throw stop.signal.aborted ? stop.signal.reason : e;
    } finally {
      clearTimeout(timer);
      await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }).catch(() => {});
    }
  }

  return async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    try {
      if (shared || !isLoopback(req.socket.remoteAddress)) throw new Stop(403, OTHER_COMPUTER);
      if (req.method !== 'POST') throw new Stop(405, 'Envoyez un fichier .blend.');
      if (req.headers['content-type'] !== 'application/octet-stream') throw new Stop(415, 'Envoyez un fichier .blend.');
      if (Number(req.headers['content-length'] ?? 0) > maxBytes) throw tooBig(maxBytes);
      if (busy) throw new Stop(409, 'Une conversion Blender est déjà en cours : attendez qu’elle finisse.');
      busy = true;
      try {
        // Answered once the copy is deleted.
        const { glb, missing } = await convert(req, res);
        res.setHeader('Content-Type', 'model/gltf-binary');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Polis-Missing', missing);
        res.end(glb);
      } finally {
        busy = false;
      }
    } catch (e) {
      if (res.headersSent || res.destroyed) return void res.destroy();
      if (!(e instanceof Stop)) console.error('blender:', e);
      res.statusCode = e instanceof Stop ? e.status : 500;
      res.setHeader('Content-Type', 'text/plain; charset=utf-8');
      // What is still being sent is not read.
      if (!req.complete) res.setHeader('Connection', 'close');
      res.end(e instanceof Stop ? e.message : 'La conversion Blender n’a pas pu démarrer.');
      req.resume();
    }
  };
}
