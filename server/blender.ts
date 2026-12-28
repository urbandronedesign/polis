/**
 * Turns a .blend file into a .glb in metres with the Blender installed on this computer.
 * A .blend comes from anyone. Blender works on a copy, in a box without network, without the user's files and with a
 * memory limit (sandbox.ts), without the scripts the file may hold and without the user's own settings and add-ons.
 */

import { createWriteStream } from 'node:fs';
import { lstat, mkdtemp, readdir, readFile, rm, rmdir, stat, writeFile } from 'node:fs/promises';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { scanBlend, type Finding } from './blendScan';
import { runBoxed } from './sandbox';

export const MAX_BLEND = 100 * 1024 * 1024;
const MAX_GLB = 200 * 1024 * 1024;
const MAX_SECONDS = 240;
/** Enough for a detailed building; a school laptop has 8 to 16 GB. */
export const MAX_MEMORY = 3 * 1024 ** 3;

const NO_BLENDER = 'Blender n’est pas installé sur cet ordinateur : Polis ne peut pas lire un fichier .blend. Dans Blender, faites Fichier › Exporter › glTF 2.0 (.glb), puis importez le .glb.';
const OTHER_COMPUTER = 'Les fichiers .blend se convertissent seulement dans Polis ouvert sur son propre ordinateur, pas par le réseau du labo. Dans Blender, faites Fichier › Exporter › glTF 2.0 (.glb), puis importez le .glb.';

const NO_BOX = 'Blender n’a pas pu être lancé dans l’espace isolé qui protège cet ordinateur (il doit être installé dans Program Files). Dans Blender, faites Fichier › Exporter › glTF 2.0 (.glb), puis importez le .glb.';
const FOUND: Record<Finding, [number, string]> = {
  'not-blend': [400, 'Ce fichier n’est pas un fichier Blender (.blend), ou il est abîmé.'],
  'too-big': [413, 'Fichier trop lourd une fois décompressé. Dans Blender, exportez le bâtiment seul en glTF (.glb).'],
  library: [422, 'Ce .blend utilise des fichiers liés, qui ne sont pas dedans. Dans Blender : Objet › Relations › Rendre local › Tout, puis enregistrez ; ou exportez en glTF 2.0 (.glb).'],
  network: [422, 'Ce .blend cite un dossier réseau (\\\\serveur\\…) : il est refusé par sécurité. Dans Blender, exportez-le en glTF 2.0 (.glb), qui contient tout, puis importez le .glb.'],
};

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

# Copies laid out by geometry nodes exist only when Blender works them out.
copies = sum(1 for i in bpy.context.evaluated_depsgraph_get().object_instances
             if i.is_instance and i.parent and i.parent.type != 'EMPTY' and i.parent.instance_type == 'NONE')
options = dict(export_format='GLB', use_visible=True, export_apply=True, export_yup=True, export_animations=False,
               export_skins=False, export_morph=False, export_cameras=False, export_lights=False, export_extras=False, export_gn_mesh=True)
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
# An older Blender cannot export them: say so.
print('POLIS:MISSING=%d,COPIES=%d' % (missing, 0 if 'export_gn_mesh' in known else copies))
`;

/** What Blender needs from the environment, and nothing private. */
function environment(dir: string): Record<string, string> {
  const kept = ['SystemRoot', 'SystemDrive', 'windir', 'ProgramData', 'NUMBER_OF_PROCESSORS', 'PROCESSOR_ARCHITECTURE'];
  return {
    ...Object.fromEntries(kept.flatMap((k) => (process.env[k] ? [[k, process.env[k]]] : []))),
    TEMP: dir, TMP: dir, HOME: dir, USERPROFILE: dir, APPDATA: dir, LOCALAPPDATA: dir,
    // Start-up scripts of the user's own Blender would run even with factory settings.
    BLENDER_USER_RESOURCES: dir,
  };
}

const FOLDER = /^polis-blender-[A-Za-z0-9]{6}$/;
const MARK = '.polis';
const OLD = 24 * 3_600_000;

/** Copies left by a Polis that was stopped in the middle of a conversion. Only folders with our mark, or empty ones, a day old. */
export async function sweep(root = tmpdir(), now = Date.now()): Promise<number> {
  let gone = 0;
  for (const name of (await readdir(root).catch(() => [])).filter((f) => FOLDER.test(f))) {
    const dir = path.join(root, name);
    try {
      const s = await lstat(dir); // a link to somewhere else is not followed
      if (!s.isDirectory() || now - Math.max(s.mtimeMs, s.birthtimeMs) < OLD) continue;
      if (await lstat(path.join(dir, MARK)).then((m) => m.isFile(), () => false)) await rm(dir, { recursive: true, force: true });
      else await rmdir(dir);
      gone++;
    } catch { /* in use, or not empty: left alone */ }
  }
  return gone;
}

/**
 * Deletes the working folder, trying for about two seconds. Not `maxRetries` of `rm`: it starts over at each level of
 * the folder, and a refusal by Windows then holds the answer back for minutes. What is left goes with `sweep`.
 */
export async function discard(dir: string, tries = 10): Promise<boolean> {
  for (let i = 0; i < tries; i++) {
    if (i) await new Promise((r) => { setTimeout(r, 200); });
    if (await rm(dir, { recursive: true, force: true }).then(() => true, () => false)) return true;
  }
  return false;
}

/** Exported for the tests: a fixed list, no shell. */
export const blenderArguments = (script: string, input: string, output: string): string[] =>
  ['--background', '--factory-startup', '--disable-autoexec', '-noaudio', '--python-exit-code', '3', '--python', script, '--', input, output];

async function receive(req: IncomingMessage, file: string, max: number, scan: typeof scanBlend, signal: AbortSignal): Promise<void> {
  let size = 0;
  const count = new Transform({
    transform(chunk: Buffer, _enc, done) {
      size += chunk.length;
      done(size > max ? tooBig(max) : null, chunk);
    },
  });
  await pipeline(req, count, createWriteStream(file, { flags: 'wx' }), { signal });
  const found = await scan(file, signal);
  if (found) throw new Stop(...FOUND[found]);
}

const tooBig = (max: number) => new Stop(413, `Fichier trop gros : ${Math.round(max / 1024 / 1024)} Mo au plus.`);
const isLoopback = (ip = '') => /^(?:::ffff:)?127\./i.test(ip) || ip === '::1';

export interface BlenderOptions {
  /** Shared on the lab's network: refused to all, as only this computer's own Polis may start a program here. */
  shared?: boolean;
  find?: () => Promise<string | null>;
  maxBytes?: number;
  seconds?: number;
  memory?: number;
  /** Tests only: shows that the box holds without the search that comes before it. */
  scan?: typeof scanBlend;
  /** Tests only: the same conversion without the box, to show what the box prevents. */
  box?: typeof runBoxed;
}

const MUCH_MEMORY = 1.5 * 1024 ** 3;

/** POST /api/blender, body: the .blend file. Answers the .glb, or a sentence to show. */
export function blenderRoute({ shared = false, find = findBlender, maxBytes = MAX_BLEND, seconds = MAX_SECONDS, memory = MAX_MEMORY, scan = scanBlend, box = runBoxed }: BlenderOptions = {}) {
  if (!shared) void sweep();
  let busy = false;

  async function convert(req: IncomingMessage, res: ServerResponse): Promise<{ glb: Buffer; missing: string; copies: string }> {
    const exe = await find();
    if (!exe) throw new Stop(501, NO_BLENDER);
    const stop = new AbortController();
    const timer = setTimeout(() => stop.abort(new Stop(504, `Conversion arrêtée après ${seconds} s : fichier trop lourd, ou ordinateur très occupé. Dans Blender, exportez le bâtiment seul en glTF (.glb).`)), seconds * 1000);
    res.on('close', () => { if (!res.writableEnded) stop.abort(new Stop(499, 'Import annulé.')); });
    const dir = await mkdtemp(path.join(tmpdir(), 'polis-blender-'));
    try {
      const [input, output, script] = ['modele.blend', 'modele.glb', 'convertir.py'].map((f) => path.join(dir, f));
      await writeFile(path.join(dir, MARK), '');
      await receive(req, input, maxBytes, scan, stop.signal);
      await writeFile(script, SCRIPT);
      const { code, log, peak } = await box({ exe, args: blenderArguments(script, input, output), dir, env: environment(dir), memory, seconds, signal: stop.signal });
      stop.signal.throwIfAborted();
      if (code === null) {
        console.error('blender:', log.trim().slice(-500));
        throw new Stop(501, NO_BOX);
      }
      // What it asked for counts, also when it was refused.
      if (code !== 0 && peak >= memory * 0.95) throw new Stop(413, `Conversion arrêtée : ce fichier demande plus de ${Math.round(memory / 1024 ** 3)} Go de mémoire. Dans Blender, exportez le bâtiment seul en glTF (.glb).`);
      // Under its limit but far above what an ordinary file takes: the computer itself had no more to give.
      if (code !== 0 && peak >= MUCH_MEMORY) throw new Stop(413, 'La mémoire de cet ordinateur n’a sans doute pas suffi. Fermez d’autres programmes et recommencez, ou exportez le bâtiment seul en glTF (.glb).');
      if (log.includes('POLIS:UNREADABLE')) throw new Stop(422, 'Blender n’a pas pu ouvrir ce fichier : il est abîmé, ou fait avec une version de Blender plus récente que celle de cet ordinateur.');
      const [, missing, copies] = /POLIS:MISSING=(\d+),COPIES=(\d+)/.exec(log) ?? [];
      const size = await lstat(output).then((s) => (s.isFile() ? s.size : 0), () => 0);
      if (code !== 0 || missing === undefined || !size) throw new Stop(502, 'La conversion par Blender a échoué. Dans Blender, faites Fichier › Exporter › glTF 2.0 (.glb), puis importez le .glb.');
      if (size > MAX_GLB) throw new Stop(413, 'Modèle trop lourd une fois converti. Simplifiez-le ou exportez le bâtiment seul.');
      return { glb: await readFile(output), missing, copies };
    } catch (e) {
      throw stop.signal.aborted ? stop.signal.reason : e;
    } finally {
      clearTimeout(timer);
      if (!(await discard(dir))) console.error('blender: working folder not deleted, left for the daily clean-up');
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
        const { glb, missing, copies } = await convert(req, res);
        res.setHeader('Content-Type', 'model/gltf-binary');
        res.setHeader('Cache-Control', 'no-store');
        res.setHeader('X-Polis-Missing', missing);
        res.setHeader('X-Polis-Copies', copies);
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
