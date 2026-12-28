import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { gzipSync, zstdCompressSync } from 'node:zlib';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { blenderArguments, blenderRoute, discard, findBlender, sweep, type BlenderOptions } from './blender';
import { scanBlend } from './blendScan';
import { onlyPolisPage } from './guard';
import { createSession } from './session';
import { canBox, quoted } from './sandbox';
import { serve, serveLab, type Serving } from './serve';

/** Not the waiting kind: this very process answers the pipes that Blender opens. */
const run = promisify(execFile);
let dir = '';
const open: { close: () => void }[] = [];
/** A .blend's outside: header, then blocks (Blender 5 writes 32-byte block headers, before that 24). */
function blend(blocks: [string, Buffer][], five = true): Buffer {
  const out: Buffer[] = [Buffer.from(five ? 'BLENDER17-01v0502' : 'BLENDER-v405')];
  for (const [code, body] of [...blocks, ['ENDB', Buffer.alloc(0)] as [string, Buffer]]) {
    const h = Buffer.alloc(five ? 32 : 24);
    h.write(code, 'latin1');
    if (five) h.writeBigInt64LE(BigInt(body.length), 16);
    else h.writeInt32LE(body.length, 4);
    out.push(h, body);
  }
  return Buffer.concat(out);
}
const BLEND = blend([['GLOB', Buffer.alloc(300)]]);
const HEAD = { 'sec-fetch-site': 'same-origin', 'content-type': 'application/octet-stream' };

function post(url: string, { headers = {}, body = BLEND, method = 'POST' }: { headers?: http.OutgoingHttpHeaders; body?: Buffer; method?: string } = {}) {
  const u = new URL(url);
  return new Promise<{ status: number; text: string }>((resolve, reject) => {
    http.request({ host: '127.0.0.1', port: u.port, path: '/api/blender', method, headers: { host: u.host, 'content-length': body.length, ...HEAD, ...headers } }, (r) => {
      let text = '';
      r.on('data', (c) => (text += c)).on('end', () => resolve({ status: r.statusCode!, text }));
    }).on('error', reject).end(body);
  });
}
/** The real route behind the real guard, with another program in Blender's place. */
async function start(options: BlenderOptions): Promise<string> {
  const route = blenderRoute(options);
  const server = http.createServer((q, r) => onlyPolisPage(q, r, () => void route(q, r)));
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  open.push({ close: () => { server.close(); server.closeAllConnections(); } });
  return `http://127.0.0.1:${(server.address() as { port: number }).port}`;
}
const leftovers = () => readdirSync(tmpdir()).filter((f) => f.startsWith('polis-blender-'));

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'polis-test-blend-'));
  mkdirSync(path.join(dir, 'dist'));
  // Its own: another test run on this computer has folders of the same name.
  mkdirSync(path.join(dir, 'tmp'));
  for (const k of ['TEMP', 'TMP', 'TMPDIR']) vi.stubEnv(k, path.join(dir, 'tmp'));
  writeFileSync(path.join(dir, 'dist', 'index.html'), 'x');
});
afterAll(() => {
  open.forEach((s) => s.close());
  vi.unstubAllEnvs();
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('converting a .blend', () => {
  it('answers the Polis page of this computer only', async () => {
    const session = createSession();
    const polis: Serving = await serve(path.join(dir, 'dist'), 0, session);
    open.push(polis);
    for (const headers of [{ 'sec-fetch-site': 'cross-site' }, { host: 'evil.example' }, { origin: 'https://evil.example' }]) expect((await post(polis.url, { headers })).status).toBe(403);
    expect((await post(polis.url, { method: 'GET', body: Buffer.alloc(0), headers: session.pass(new URL(polis.url).host) })).status).toBe(405);
  });
  it('is refused through the lab, code given or not, with what to do instead', async () => {
    const lab = await serveLab(path.join(dir, 'dist'), { address: '192.168.7.7', code: 'ABCD-2345' }, 0, { listenOn: '127.0.0.1', services: {} });
    open.push(lab);
    const { host } = new URL(lab.url);
    expect((await post(lab.url)).status).toBe(401);
    const cookie = await new Promise<string>((done) => {
      http.request({ host: '127.0.0.1', port: new URL(lab.url).port, path: '/login', method: 'POST', headers: { host, origin: `http://${host}` } }, (r) => {
        r.resume();
        done(r.headers['set-cookie']![0].split(';')[0]);
      }).end('code=ABCD-2345');
    });
    const r = await post(lab.url, { headers: { cookie, origin: `http://${host}` } });
    expect(r.status).toBe(403);
    expect(r.text).toMatch(/pas par le réseau du labo.*glTF 2\.0 \(\.glb\)/);
  });
  it('says how to do without Blender', async () => {
    const r = await post(await start({ find: async () => null }));
    expect(r.status).toBe(501);
    expect(r.text).toMatch(/Blender n’est pas installé.*glTF 2\.0 \(\.glb\)/);
    expect(await findBlender({ ProgramFiles: dir, PATH: `relative${path.delimiter}${dir}` })).toBeNull();
  });
  it('takes the newest Blender', async () => {
    for (const v of ['Blender 4.5', 'Blender 5.2', 'Blender 5.10']) {
      mkdirSync(path.join(dir, 'Blender Foundation', v), { recursive: true });
      writeFileSync(path.join(dir, 'Blender Foundation', v, 'blender.exe'), '');
    }
    expect(await findBlender({ ProgramFiles: dir })).toContain('Blender 5.10');
  });
  it('refuses what is too big or not a .blend, before starting anything', async () => {
    const url = await start({ find: async () => 'never-started', maxBytes: 1000 });
    expect((await post(url, { body: Buffer.alloc(2000) })).status).toBe(413);
    // Size not told: counted while it comes.
    const status = await new Promise<number>((done) => {
      const q = http.request(`${url}/api/blender`, { method: 'POST', headers: { ...HEAD, 'transfer-encoding': 'chunked' } }, (r) => { r.resume(); done(r.statusCode!); });
      q.on('error', () => {});
      q.write(BLEND);
      q.end(Buffer.alloc(2000));
    });
    expect(status).toBe(413);
    expect((await post(url, { body: Buffer.alloc(500, 'a') })).text).toMatch(/pas un fichier Blender/);
    expect((await post(url, { headers: { 'content-type': 'text/plain' } })).status).toBe(415);
    expect(leftovers()).toEqual([]);
  });
  it.runIf(canBox)('stops a conversion that lasts, runs one at a time, and cleans up', async () => {
    // A program that is not Blender, in Blender's place: it stops at once.
    const other = path.join(process.env.SystemRoot!, 'System32', 'where.exe');
    const slow = await start({ find: async () => new Promise((r) => { setTimeout(() => r(other), 400); }) });
    const [a, b] = await Promise.all([post(slow), new Promise((r) => { setTimeout(r, 100); }).then(() => post(slow))]);
    expect(a.status).toBe(502);
    expect(a.text).toMatch(/a échoué/);
    expect(b.status).toBe(409);
    expect((await post(slow)).status).toBe(502); // free again
    expect((await post(await start({ find: async () => other, seconds: 0 }))).status).toBe(504);
    expect(leftovers()).toEqual([]);
  }, 180_000);
  it('starts nothing when the box cannot be made', async () => {
    const r = await post(await start({ find: async () => path.join(dir, 'missing.exe') }));
    expect(r.status).toBe(501);
    expect(r.text).toMatch(/espace isolé.*glTF 2\.0 \(\.glb\)/);
    expect(leftovers()).toEqual([]);
  }, 120_000);
  it.runIf(canBox)('answers soon when Windows refuses to delete the working folder', async () => {
    const kept = path.join(dir, 'kept', 'a');
    mkdirSync(kept, { recursive: true });
    const system = (exe: string, ...args: string[]) => run(path.join(process.env.SystemRoot!, 'System32', exe), args);
    const me = `*${/S-1-[\d-]+/.exec((await system('whoami.exe', '/user', '/fo', 'csv', '/nh')).stdout)![0]}`;
    writeFileSync(path.join(kept, 'f'), 'x');
    await system('icacls.exe', path.join(kept, 'f'), '/deny', `${me}:(D)`);
    await system('icacls.exe', kept, '/deny', `${me}:(DC)`);
    try {
      const t = Date.now();
      expect(await discard(path.dirname(kept))).toBe(false);
      expect(Date.now() - t).toBeLessThan(10_000);
    } finally {
      await system('icacls.exe', path.dirname(kept), '/reset', '/t');
    }
    expect(await discard(path.dirname(kept))).toBe(true);
  });
  it('refuses linked files and network paths, plain or compressed, cut anywhere', async () => {
    const file = path.join(dir, 'scan.blend');
    const scan = (b: Buffer) => { writeFileSync(file, b); return scanBlend(file); };
    const text = (s: string, pad = 0) => Buffer.concat([Buffer.alloc(pad), Buffer.from(s, 'latin1'), Buffer.alloc(40)]);
    for (const five of [true, false]) {
      for (const pack of [(b: Buffer) => b, (b: Buffer) => gzipSync(b), (b: Buffer) => zstdCompressSync(b), (b: Buffer) => Buffer.concat([zstdCompressSync(b.subarray(0, 40)), zstdCompressSync(b.subarray(40))])]) {
        const of = async (...blocks: [string, Buffer][]) => scan(pack(blend(blocks, five)));
        expect(await of(['GLOB', text('LI\0\0 as plain data')])).toBeNull();
        expect(await of(['DATA', Buffer.alloc(200_000)], ['LI\0\0', Buffer.alloc(100)])).toBe('library');
        for (const p of ['\\\\serveur\\ecole\\t.png', '\\\\127.0.0.1@8899\\x', '\\/serveur/ecole', '/\\serveur/ecole', '\\\\?\\UNC\\serveur\\a', '\\\\.\\pipe\\x1']) expect(await of(['IM\0\0', text(p)]), p).toBe('network');
        // Across two pieces of the file as it is read.
        for (const at of [65_530, 65_500, 65_535]) expect(await of(['DATA', text('\\\\serveur\\ecole', at - (five ? 49 : 36))])).toBe('network');
        // Blender's own "next to this file", an address in a note, a local path.
        for (const p of ['//textures/brique.png', 'https://example.com/a', 'C:\\Users\\a\\b.png', "open('C:\\\\Users\\\\someone\\\\file.txt')"]) expect(await of(['IM\0\0', text(p)]), p).toBeNull();
      }
    }
    expect(await scan(Buffer.concat([Buffer.from([0x28, 0xb5, 0x2f, 0xfd]), Buffer.alloc(200, 7)]))).toBe('not-blend');
    expect(await scan(blend([['DATA', Buffer.alloc(500)]]).subarray(0, 300))).toBe('not-blend');
    // A small file that unfolds without end.
    expect(await scan(gzipSync(Buffer.concat([blend([]).subarray(0, 17), Buffer.from('DATA'), Buffer.alloc(12), Buffer.from([0, 0, 0, 0, 1, 0, 0, 0])])))).toBe('not-blend');
  }, 30_000);
  it('deletes only its own old copies', async () => {
    const root = path.join(dir, 'temp');
    const make = (name: string, files: string[], days: number) => {
      mkdirSync(path.join(root, name), { recursive: true });
      for (const f of files) writeFileSync(path.join(root, name, f), 'x');
      utimesSync(path.join(root, name), new Date(), new Date(Date.now() - days * 86_400_000));
    };
    make('polis-blender-aaaaaa', ['.polis', 'modele.blend'], 2);
    make('polis-blender-bbbbbb', ['.polis'], 2);
    make('polis-blender-cccccc', ['someone-elses.txt'], 2);
    make('polis-blender-dddddd', [], 2);
    make('polis-blender-notes', ['.polis'], 2);
    make('other', ['.polis'], 2);
    // Their creation is today: too young now, old enough in two days.
    expect(await sweep(root)).toBe(0);
    expect(await sweep(root, Date.now() + 2 * 86_400_000)).toBe(3);
    expect(readdirSync(root).sort()).toEqual(['other', 'polis-blender-cccccc', 'polis-blender-notes']);
  });
  it('hands arguments over whole', () => {
    expect(['a b', 'C:\\x\\', 'C:\\a b\\', 'say "hi"'].map(quoted)).toEqual(['"a b"', 'C:\\x\\', '"C:\\a b\\\\"', '"say \\"hi\\""']);
  });
  it('never lets the file run its scripts', () => {
    const a = blenderArguments('s.py', 'in.blend', 'out.glb');
    expect(a.indexOf('--disable-autoexec')).toBeLessThan(a.indexOf('--python'));
    expect(a).toEqual(expect.arrayContaining(['--background', '--factory-startup']));
    expect(a.slice(-3)).toEqual(['--', 'in.blend', 'out.glb']);
  });
});

// POLIS_TEST_BLENDER=1: the whole way, with the Blender of this computer (about a minute).
describe.runIf(process.env.POLIS_TEST_BLENDER)('with the real Blender', () => {
  const opened: string[] = [];
  const PATHS = ['image', 'font', 'volume', 'nodes', 'joined', 'library'];
  let exe = '';
  beforeAll(async () => {
    exe = (await findBlender())!;
    for (const k of PATHS) {
      const s = net.createServer((c) => { opened.push(k); c.on('error', () => {}); c.destroy(); }).listen(`\\\\.\\pipe\\polis-test-${k}`);
      open.push(s);
    }
    writeFileSync(path.join(dir, 'make.py'), MAKE);
    await run(exe, ['--background', '--factory-startup', '--python-exit-code', '3', '--python', path.join(dir, 'make.py'), '--', dir], { timeout: 100_000 });
    opened.length = 0;
  }, 120_000);
  async function convert(name: string, options: BlenderOptions = {}) {
    const url = await start(options);
    return new Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }>((done) => {
      http.request(`${url}/api/blender`, { method: 'POST', headers: HEAD }, (r) => {
        const all: Buffer[] = [];
        r.on('data', (c) => all.push(c)).on('end', () => done({ status: r.statusCode!, headers: r.headers, body: Buffer.concat(all) }));
      }).end(readFileSync(path.join(dir, `${name}.blend`)));
    });
  }
  const docOf = (b: Buffer) => JSON.parse(b.toString('utf8', 20, 20 + b.readUInt32LE(12))) as { nodes: { name: string; mesh?: number; scale?: number[] }[] };

  it('gives metres, keeps the copies made by geometry nodes, and does not run the script in the file', async () => {
    const r = await convert('plain', { seconds: 600 });
    expect(r.status, r.body.toString('utf8', 0, 300)).toBe(200);
    const { nodes } = docOf(r.body);
    expect(nodes[nodes.length - 1].scale).toEqual([0.001, 0.001, 0.001]);
    expect(nodes.filter((n) => n.mesh !== undefined)).toHaveLength(1 + 5);
    expect(r.headers['x-polis-copies']).toBe('0');
    expect(existsSync(path.join(dir, 'EXECUTED'))).toBe(false);
    expect(leftovers()).toEqual([]);
  }, 620_000);
  it('opens no network path, even one the search cannot see, even without the search', async () => {
    // Without the box Blender does open them: otherwise this test would prove nothing.
    for (const k of PATHS) await run(exe, ['--background', '--factory-startup', path.join(dir, `${k}.blend`), '--python-expr', EVALUATE], { timeout: 60_000 });
    expect([...new Set(opened)].sort()).toEqual(['font', 'joined', 'library', 'nodes', 'volume']);
    opened.length = 0;
    for (const k of PATHS) expect((await convert(k, { seconds: 600 })).status, k).toBe(k === 'joined' ? 200 : 422);
    for (const k of PATHS) expect((await convert(k, { scan: async () => null, seconds: 600 })).status, k).toBe(200);
    expect(opened).toEqual([]);
  }, 2_400_000);
  it('does not let geometry nodes read a file of this computer', async () => {
    const corners = (b: Buffer) => (docOf(b) as unknown as { accessors?: { max?: number[] }[] }).accessors?.some((a) => a.max?.includes(77)) ?? false;
    // The same conversion without the box does read it: the file is there, and its triangle comes out in the model.
    const box: BlenderOptions['box'] = async ({ args, dir: cwd, env }) => run(exe, args, { cwd, env, timeout: 600_000 }).then(({ stdout }) => ({ code: 0, log: stdout, peak: 0 }));
    const without = await convert('local', { seconds: 600, box });
    expect([without.status, corners(without.body)]).toEqual([200, true]);
    const inside = await convert('local', { seconds: 600 });
    expect([inside.status, corners(inside.body)]).toEqual([200, false]);
  }, 1_300_000);
  it('stops at its memory limit', async () => {
    const r = await convert('memory', { memory: 1024 ** 3, seconds: 280 });
    expect(r.status).toBe(413);
    expect(r.body.toString()).toMatch(/plus de 1 Go de mémoire/);
  }, 300_000);
});

const EVALUATE = 'import bpy; bpy.context.evaluated_depsgraph_get().update(); [o.evaluated_get(bpy.context.evaluated_depsgraph_get()).to_mesh() for o in bpy.context.scene.objects if o.type in ("MESH", "FONT")]; [v.grids.load() for v in bpy.data.volumes]';
/** Files a stranger could send. */
const MAKE = String.raw`
import bpy, os, sys
D = sys.argv[sys.argv.index('--') + 1]
def new():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.mesh.primitive_cube_add(size=5)
    return bpy.context.object
def save(n): bpy.ops.wm.save_as_mainfile(filepath=os.path.join(D, n + '.blend'), relative_remap=False, compress=True)
def pipe(n): return '\\\\127.0.0.1\\pipe\\polis-test-' + n
def nodes(o):
    g = bpy.data.node_groups.new('g', 'GeometryNodeTree')
    g.interface.new_socket('G', in_out='OUTPUT', socket_type='NodeSocketGeometry')
    o.modifiers.new('g', 'NODES').node_group = g
    return g, g.nodes.new('NodeGroupOutput')

o = new()
g, q = nodes(o)
line = g.nodes.new('GeometryNodeMeshLine'); line.inputs['Count'].default_value = 5; line.inputs['Offset'].default_value = (4, 0, 0)
cube = g.nodes.new('GeometryNodeMeshCube'); put = g.nodes.new('GeometryNodeInstanceOnPoints')
g.links.new(line.outputs[0], put.inputs['Points']); g.links.new(cube.outputs[0], put.inputs['Instance']); g.links.new(put.outputs[0], q.inputs[0])
bpy.ops.mesh.primitive_cube_add(size=2)
bpy.context.scene.unit_settings.scale_length = 0.001
t = bpy.data.texts.new('evil.py'); t.use_module = True
t.write("open(%r, 'w').write('x')" % os.path.join(D, 'EXECUTED'))
save('plain')

o = new(); save('lib')
o = new()
with bpy.data.libraries.load(os.path.join(D, 'lib.blend'), link=True) as (a, b): b.objects = a.objects
bpy.context.collection.objects.link(b.objects[0])
bpy.data.libraries[0].filepath = pipe('library'); save('library')
o = new(); i = bpy.data.images.new('i', 4, 4); i.source = 'FILE'; i.filepath = pipe('image')
m = bpy.data.materials.new('m'); m.use_nodes = True; n = m.node_tree.nodes.new('ShaderNodeTexImage'); n.image = i
m.node_tree.links.new(n.outputs[0], m.node_tree.nodes['Principled BSDF'].inputs[0]); o.data.materials.append(m); save('image')
new(); bpy.ops.object.text_add(); f = bpy.data.fonts.load('C:/Windows/Fonts/arial.ttf'); f.filepath = pipe('font'); bpy.context.object.data.font = f; save('font')
new(); v = bpy.data.volumes.new('v'); v.filepath = pipe('volume'); bpy.context.collection.objects.link(bpy.data.objects.new('v', v)); save('volume')
o = new(); g, q = nodes(o); n = g.nodes.new('GeometryNodeImportOBJ'); n.inputs[0].default_value = pipe('nodes'); g.links.new(n.outputs[0], q.inputs[0]); save('nodes')
os.makedirs(os.path.join(D, 'private'))
with open(os.path.join(D, 'private', 'secret.obj'), 'w') as f: f.write('v 77 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n')
o = new(); g, q = nodes(o); n = g.nodes.new('GeometryNodeImportOBJ'); n.inputs[0].default_value = os.path.join(D, 'private', 'secret.obj'); r = g.nodes.new('GeometryNodeRealizeInstances')
g.links.new(n.outputs[0], r.inputs[0]); g.links.new(r.outputs[0], q.inputs[0]); save('local')
# The same path, put together by nodes: "X" becomes a backslash. No search of the file can see it.
o = new(); g, q = nodes(o); n = g.nodes.new('GeometryNodeImportOBJ'); r = g.nodes.new('FunctionNodeReplaceString')
for k, w in zip(range(3), (pipe('joined').replace('\\', 'X'), 'X', '\\')): r.inputs[k].default_value = w
g.links.new(r.outputs[0], n.inputs[0]); g.links.new(n.outputs[0], q.inputs[0]); save('joined')
o = new()
for k, c in enumerate((200, 200, 20)):
    a = o.modifiers.new('a', 'ARRAY'); a.show_viewport = False; a.count = c; a.relative_offset_displace = [1.2 if j == k else 0 for j in range(3)]
for a in o.modifiers: a.show_viewport = True
save('memory')
`;
