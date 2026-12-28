// Opens the packaged app once, on Windows, Mac or Linux: does the window show Polis, without a script error, and does it
// read the project file it is started with?
//   npm run app:build, then npm run app:smoke
// On a Mac with an Apple chip, POLIS_SMOKE_ARCH=x64 opens the version for Intel, through Rosetta.
// Own data folder and port. scripts/desktop-test.mjs goes much further, on Windows only.
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

const arch = process.env.POLIS_SMOKE_ARCH ?? process.arch;
const exe = {
  win32: ['release/win-unpacked/Polis.exe'],
  darwin: [`release/mac${arch === 'arm64' ? '-arm64' : ''}/Polis.app/Contents/MacOS/Polis`],
  linux: ['release/linux-unpacked/polis', 'release/linux-unpacked/Polis'],
}[process.platform].map((f) => path.resolve(f)).find(existsSync);
if (!exe) throw new Error('Build the app first: npm run app:build');
const dir = mkdtempSync(path.join(tmpdir(), 'polis-smoke-'));
const port = 41741;
// A build machine has no graphics card, and its Linux lets no program make its own sandbox. There, the graphics process
// gives up once before it draws in software, and takes the map down with it: software from the start.
const flags = ['--remote-debugging-port=0', '--enable-unsafe-swiftshader', ...(process.platform === 'linux' ? ['--no-sandbox', '--use-gl=angle', '--use-angle=swiftshader'] : [])];
const project = path.join(dir, 'essai é.polis'); // not a real one: Polis must say so
writeFileSync(project, '{}');
const app = spawn(exe, [...flags, project], { stdio: 'inherit', env: { ...process.env, POLIS_USER_DATA: path.join(dir, 'user'), POLIS_DATA_DIR: path.join(dir, 'key'), POLIS_PORT: String(port) } });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Rosetta translates the whole app before its first start.
const patience = arch === process.arch ? 60_000 : 300_000;
const began = Date.now();
async function until(what, test, ms = patience) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(200)) {
    if (app.exitCode !== null) throw new Error(`the app stopped by itself (${app.exitCode})`);
    const v = await Promise.resolve().then(test).catch(() => null);
    if (v) return v;
  }
  throw new Error(`timeout: ${what}`);
}
let failed = null;
try {
  const debug = await until('the app starts', () => readFileSync(path.join(dir, 'user', 'DevToolsActivePort'), 'utf8').split('\n')[0]);
  console.log(`     started after ${Math.round((Date.now() - began) / 1000)} s`);
  const page = await until('the page opens', async () => (await (await fetch(`http://127.0.0.1:${debug}/json`)).json()).find((t) => t.type === 'page' && t.url.startsWith(`http://127.0.0.1:${port}`)));
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r));
  const waiting = new Map();
  const errors = [];
  let answer = '';
  let id = 0;
  ws.addEventListener('message', ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) waiting.get(m.id)?.(m.result);
    if (m.method === 'Page.javascriptDialogOpening') { answer = m.params.message; void send('Page.handleJavaScriptDialog', { accept: true }); }
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
  });
  const send = (method, params = {}) => new Promise((r) => { waiting.set(++id, r); ws.send(JSON.stringify({ id, method, params })); });
  const js = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;
  void send('Page.enable');
  await until('the answer about the project file', () => answer);
  console.log(`ok   reads the project it is started with: "${answer}"`);
  await send('Runtime.enable');
  await until('the address field', () => js(`!!document.getElementById('search-input')`));
  await until('the map', () => js(`!!document.querySelector('#map canvas')`));
  await wait(3000);
  if (process.argv[2]) writeFileSync(process.argv[2], Buffer.from((await send('Page.captureScreenshot')).data, 'base64'));
  if (errors.length) throw new Error(`script errors:\n${errors.join('\n')}`);
  console.log(`ok   Polis opens on ${process.platform} ${arch}`);
} catch (e) {
  failed = e;
  console.error('FAIL', e.message);
}
app.kill();
await Promise.race([new Promise((r) => app.once('exit', r)), wait(8000)]);
try { rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch { /* still held: the system cleans its own temporary folder */ }
process.exit(failed ? 1 : 0);
