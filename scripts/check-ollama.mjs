#!/usr/bin/env node
/**
 * Pre-flight check for the local LLM used by Polis (rule extraction + brief
 * review). Detects whether Ollama is INSTALLED on this machine, whether the
 * server is RUNNING, and whether the target model is PULLED.
 *
 *   npm run check:ollama             # checks gemma3:4b (Polis default)
 *   npm run check:ollama gemma3:12b  # checks another tag
 *
 * Exit code 0 = ready, 1 = something to fix (with instructions).
 */

import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { join } from 'node:path';

const HOST = process.env.OLLAMA_URL?.replace(/\/$/, '') || 'http://127.0.0.1:11434';
const target = process.argv[2] || 'gemma3:4b';
const line = (s = '') => process.stdout.write(s + '\n');

/** Is the `ollama` binary installed on this machine (even if not running)? */
function detectInstall() {
  // 1. On PATH?
  const v = spawnSync('ollama', ['--version'], { encoding: 'utf-8', shell: true });
  if (v.status === 0) return { installed: true, how: (v.stdout || v.stderr || '').trim().split('\n')[0] };
  // 2. Known install locations (Ollama is often installed off-PATH on Windows/macOS).
  const home = homedir();
  const candidates =
    platform() === 'win32'
      ? [
          join(home, 'AppData', 'Local', 'Programs', 'Ollama', 'ollama.exe'),
          'C:\\Program Files\\Ollama\\ollama.exe',
        ]
      : platform() === 'darwin'
        ? ['/Applications/Ollama.app/Contents/Resources/ollama', '/usr/local/bin/ollama']
        : ['/usr/local/bin/ollama', '/usr/bin/ollama', join(home, '.ollama')];
  const found = candidates.find((p) => existsSync(p));
  return { installed: !!found, how: found ? `found at ${found}` : '' };
}

const res = await fetch(`${HOST}/api/tags`, { signal: AbortSignal.timeout(4000) }).catch(() => null);

// --- server not reachable: is it installed but stopped, or not installed? ---
if (!res || !res.ok) {
  const { installed, how } = detectInstall();
  if (installed) {
    line(`⚠  Ollama is INSTALLED (${how}) but the server is not responding at ${HOST}.`);
    line('');
    line('  Start it: launch the Ollama app (tray icon), or run:  ollama serve');
    line('  ("address already in use" just means it is already up.)');
    line(`  Then pull the model:  ollama pull ${target}`);
  } else {
    line('❌ Ollama is NOT installed on this machine.');
    line('');
    line('  1. Install:  https://ollama.com/download   (the app runs the server for you)');
    line(`  2. Pull the model:  ollama pull ${target}`);
    line('  3. Re-run:  npm run check:ollama');
  }
  process.exit(1);
}

// --- server running: check the model ---
const json = await res.json();
const models = (json.models ?? []).map((m) => m.name);
line('✅ Ollama is installed and running at ' + HOST);
line(`   models: ${models.length ? models.join(', ') : '(none pulled yet)'}`);
line('');

const has = models.some((m) => m === target || m === `${target}:latest` || m.startsWith(target + ':'));
if (has) {
  line(`✅ Target model "${target}" is available — Polis extraction is ready.`);
  process.exit(0);
}

line(`⚠  Target model "${target}" is NOT pulled.`);
line(`   Pull it:  ollama pull ${target}`);
if (models.length) line('   …or set one of the installed tags in Polis → ⚙ Réglages → Modèle.');
process.exit(1);
