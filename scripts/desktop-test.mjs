// Opens the built app (release/win-unpacked) and uses it as a student would:
//   npm run app:build, then npm run app:test
// Own data folder, key folder and port, all deleted at the end: the real ones are not touched.
// Needs internet (IGN). Speaks to the window through Chromium's debugging protocol.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import net from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';

const exe = path.resolve('release/win-unpacked/Polis.exe');
if (!existsSync(exe)) throw new Error('Build the app first: npm run app:build');
const shots = process.argv[2]; // optional folder for screenshots
const address = process.argv[3] ?? '93 rue Sedaine 75011 Paris';
const dir = mkdtempSync(path.join(tmpdir(), 'polis-app-'));
const PORT = 41739;
const env = { ...process.env, POLIS_USER_DATA: path.join(dir, 'user'), POLIS_DATA_DIR: path.join(dir, 'key'), POLIS_PORT: String(PORT) };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (what, test, ms = 30_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(100)) {
    const v = await Promise.resolve().then(test).catch(() => null);
    if (v) return v;
  }
  throw new Error(`timeout: ${what}`);
};
let failed = 0;
const check = (name, ok, detail = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${detail === '' ? '' : ` — ${detail}`}`); };
const running = new Set();

function run() {
  const p = spawn(exe, ['--remote-debugging-port=0'], { env, stdio: 'ignore' });
  running.add(p);
  p.gone = new Promise((r) => p.on('exit', () => { running.delete(p); r(true); }));
  return p;
}

async function launch() {
  const t0 = Date.now();
  const portFile = path.join(env.POLIS_USER_DATA, 'DevToolsActivePort');
  rmSync(portFile, { force: true });
  const p = run();
  const debug = await until('the app starts', () => readFileSync(portFile, 'utf8').split('\n')[0]);
  const page = await until('the page opens', async () =>
    (await (await fetch(`http://127.0.0.1:${debug}/json`)).json()).find((t) => t.type === 'page' && t.url.startsWith(`http://127.0.0.1:${PORT}`)));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  let id = 0;
  const waiting = new Map();
  const errors = [];
  ws.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) waiting.get(m.id)?.(m);
    if (m.method === 'Log.entryAdded' && /Content Security Policy/.test(m.params.entry.text)) errors.push(m.params.entry.text);
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => {
    const { result } = await Promise.race([
      send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true, userGesture: true }),
      wait(30_000).then(() => { throw new Error(`no answer from the page: ${expression.slice(0, 80)}`); }),
    ]);
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.exception?.description);
    return result.result.value;
  };
  await send('Runtime.enable');
  await send('Log.enable');
  await until('the map', () => js(`!!document.querySelector('#map canvas')`));
  return {
    p, js, errors, ms: Date.now() - t0,
    mouse: (type, x, y, buttons = 1) => send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons, clickCount: 1 }),
    shot: async (name) => shots && writeFileSync(path.join(shots, `${name}.png`), Buffer.from((await send('Page.captureScreenshot')).result.data, 'base64')),
    /** As the window's × does. */
    close: async () => { execFileSync('taskkill', ['/PID', String(p.pid)]); return Promise.race([p.gone, wait(10_000)]); },
  };
}
const drawing = `Object.entries(localStorage).filter(([k]) => k.startsWith('polis.volume.')).map(([k, v]) => k + v).join()`;

async function openWorkshop(a) {
  await a.js(`(() => { const i = document.getElementById('search-input'); i.value = ${JSON.stringify(address)}; i.dispatchEvent(new Event('input', { bubbles: true })); })()`);
  await until('search results', () => a.js(`document.querySelectorAll('#search-results li').length > 0`));
  await a.js(`document.querySelector('#search-results li').click()`);
  // Polis asks which project this is, and nobody gets past it without an answer: the one already here, or a new one.
  await until('the parcel and its project', async () => {
    await a.js(`[...document.querySelectorAll('dialog[open] button')].find((b) => /^(Continuer|Commencer)/.test(b.textContent.trim()))?.click()`);
    return a.js(`!!document.querySelector('#dock .kv') && !document.querySelector('dialog[open]')`);
  }, 60_000);
  const text = await a.js(`document.getElementById('dock').innerText.replace(/\\s+/g, ' ').slice(0, 110)`);
  await a.js(`document.querySelector('[data-step=volume]').click()`);
  await until('the workshop', () => a.js(`!!document.querySelector('.vw-view canvas') && !!document.querySelector('.p-grab')`));
  return text;
}

let a;
try {
  a = await launch();
  check('opens', true, `${a.ms} ms to the map, first launch`);
  check('page cut off from Node', await a.js(`typeof require + typeof process + typeof module`) === 'undefinedundefinedundefined');
  const asked = await a.js(`(async () => {
    const soon = (p) => Promise.race([p, new Promise((r) => setTimeout(r, 4000, 'no answer'))]);
    return [
      await soon(new Promise((r) => navigator.geolocation.getCurrentPosition(() => r('given'), () => r('refused')))),
      await soon(navigator.mediaDevices.getUserMedia({ video: true }).then(() => 'given', () => 'refused')),
      await soon(Notification.requestPermission()),
    ].join(' '); })()`);
  check('position, camera and notifications refused', !/given|granted/.test(asked), asked);
  check('other programs’ addresses not opened', await a.js(`window.open('file:///c:/') === null && window.open('ms-settings:') === null`));
  check('print window opens', await a.js(`(() => { const w = window.open('', '_blank'); w.document.write('<p>x</p>'); const ok = w.document.body.textContent === 'x'; w.close(); return ok; })()`));

  check('stored data protected from automatic cleaning', await a.js(`navigator.storage.persisted()`));

  const second = run();
  check('a second launch gives way to the first', await Promise.race([second.gone, wait(10_000)]) === true);

  check('address search loads a parcel', true, await openWorkshop(a));
  const gl = await a.js(`(() => { const g = document.querySelector('.vw-view canvas').getContext('webgl2'); const x = g?.getExtension('WEBGL_debug_renderer_info'); return g ? g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER) : ''; })()`);
  check('3D workshop has WebGL2 on the graphics card', gl && !/SwiftShader|Basic Render/i.test(gl), gl);

  // Ground levels and neighbours arrive on their own and change the stored drawing: wait for them.
  await wait(4000);
  const walls = `[...document.querySelectorAll('.vw-panel input')].map((i) => i.value).join(' ')`;
  const before = await a.js(walls);
  const at = await a.js(`(() => { const s = document.querySelector('.p-grab').getBoundingClientRect(), v = document.querySelector('.p-building').getBoundingClientRect();
    const x = s.x + s.width / 2, y = s.y + s.height / 2; return { x, y, dx: Math.sign(v.x + v.width / 2 - x) * 40, dy: 0 }; })()`);
  await a.mouse('mouseMoved', at.x, at.y, 0);
  await a.mouse('mousePressed', at.x, at.y);
  for (let i = 1; i <= 5; i++) await a.mouse('mouseMoved', at.x + (at.dx * i) / 5, at.y + (at.dy * i) / 5);
  await a.mouse('mouseReleased', at.x + at.dx, at.y + at.dy, 0);
  await wait(500);
  const after = await a.js(walls);
  check('pushing a wall with the mouse changes the building', after !== before, `${before} → ${after}`);
  await a.shot('workshop');

  const c = await a.js(`(() => { const r = document.querySelector('.vw-view canvas').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await a.js(`(() => { window.__t = []; const f = (t) => { window.__t.push(t); window.__on !== false && requestAnimationFrame(f); }; requestAnimationFrame(f); })()`);
  await a.mouse('mousePressed', c.x, c.y); // may take hold of the building: just as well, it must follow the hand
  for (let i = 0; i < 120; i++) { await a.mouse('mouseMoved', c.x + 100 * Math.sin(i / 10), c.y + i / 4); await wait(12); }
  await a.mouse('mouseReleased', c.x, c.y, 0);
  const speed = await a.js(`(() => { window.__on = false; const d = window.__t.slice(1).map((t, i) => t - window.__t[i]).sort((x, y) => x - y); return Math.round(1000 / d[d.length >> 1]) + ' images/s, slowest 5% ' + Math.round(d[Math.floor(d.length * 0.95)]) + ' ms'; })()`);
  console.log(`info dragging in the 3D view: ${speed}`);

  // CesiumJS without any key: no Google tiles here, only that the engine runs in this window.
  const cesium = await a.js(`(async () => {
    window.CESIUM_BASE_URL = '/cesium/';
    await new Promise((ok, no) => { const s = document.createElement('script'); s.src = '/cesium/Cesium.js'; s.onload = ok; s.onerror = no; document.head.append(s); });
    const box = document.createElement('div'); box.style.cssText = 'position:fixed;inset:0;z-index:9999'; document.body.append(box);
    const v = new Cesium.Viewer(box, { globe: false, baseLayer: false, skyBox: false, skyAtmosphere: false, geocoder: false, baseLayerPicker: false, animation: false, timeline: false });
    const at = Cesium.Cartesian3.fromDegrees(2.38, 48.86, 60);
    v.entities.add({ polygon: { hierarchy: Cesium.Cartesian3.fromDegreesArray([2.38,48.86, 2.3805,48.86, 2.3805,48.8604, 2.38,48.8604]), height: 40, extrudedHeight: 70, material: Cesium.Color.ORANGE } });
    v.camera.lookAt(at, new Cesium.HeadingPitchRange(0.3, -0.6, 200));
    let n = 0; v.scene.postRender.addEventListener(() => n++); await new Promise((r) => setTimeout(r, 2500));
    let lit = false; v.render(); { const g = v.scene.context._gl, p = new Uint8Array(4), k = v.scene.canvas; for (let i = 0; i < 40 && !lit; i++) { g.readPixels(k.width * (0.3 + i / 100) | 0, k.height / 2 | 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, p); lit = p[0] > 60; } }
    return { webgl2: v.scene.context.webgl2, clip: Cesium.ClippingPolygonCollection.isSupported(v.scene), frames: n, lit };
  })()`);
  check('CesiumJS draws a volume with WebGL2, and can clear the parcel', cesium.webgl2 && cesium.clip && cesium.lit, JSON.stringify(cesium));
  await a.shot('cesium');
  const memory = execFileSync('powershell', ['-NoProfile', '-Command', `$t=0; $all=Get-CimInstance Win32_Process -Filter "Name='Polis.exe'" | Where-Object { $_.ProcessId -eq ${a.p.pid} -or $_.ParentProcessId -eq ${a.p.pid} }; $all | ForEach-Object { $t += (Get-Process -Id $_.ProcessId).PrivateMemorySize64 }; "$([math]::Round($t/1MB)) MB, $(@($all).Count) processes"`]).toString().trim();
  console.log(`info private memory with map, workshop and CesiumJS open: ${memory}`);
  check('no script error, nothing blocked by the page’s policy', a.errors.length === 0, [...new Set(a.errors)].join(' | ').slice(0, 600));
  const drawn = await a.js(drawing);
  check('closes', drawn && await a.close() === true);

  a = await launch();
  check('opens again', true, `${a.ms} ms to the map`);
  const kept = await a.js(drawing);
  check('the drawing is still stored', kept === drawn, kept === drawn ? '' : `${drawn.slice(0, 300)} → ${kept.slice(0, 300) || 'nothing'}`);
  await openWorkshop(a);
  await wait(1000);
  check('and the workshop shows it', await a.js(drawing) === drawn);
  await a.shot('reopened');
  await a.close();

  const other = net.createServer().listen(PORT, '127.0.0.1');
  await wait(300);
  const blocked = run();
  const title = await until('the port message', () => execFileSync('powershell', ['-NoProfile', '-Command', `(Get-Process -Id ${blocked.pid}).MainWindowTitle`]).toString().trim(), 15_000);
  check('port taken: says so instead of opening empty', title === 'Polis' && running.has(blocked));
  other.close();
  blocked.kill();
  await blocked.gone;
} catch (e) {
  check('test ran to its end', false, e.message);
  // What the window showed at that moment.
  await Promise.race([a?.shot('failed'), wait(5000)]).catch(() => {});
  console.log(await Promise.race([a?.js(`[...document.querySelectorAll('dialog[open]')].map((d) => d.className + ': ' + [...d.querySelectorAll('button')].map((b) => b.textContent.trim()).join(' / ')).join(' || ')`), wait(5000)]).catch(() => ''));
} finally {
  for (const p of running) { p.kill(); await p.gone; }
  await wait(500);
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 300 });
}
console.log(failed ? `${failed} failed` : 'all passed');
process.exit(failed ? 1 : 0);
