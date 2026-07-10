#!/usr/bin/env node
/**
 * Pre-flight check for the local LLM used by Polis (rule extraction + brief
 * review). Verifies the Ollama server is up and the target model is pulled.
 *
 *   npm run check:ollama            # checks gemma3:4b (Polis default)
 *   npm run check:ollama gemma3:1b  # checks another tag
 *
 * Exit code 0 = ready, 1 = something to fix (with instructions).
 */

const HOST = process.env.OLLAMA_URL?.replace(/\/$/, '') || 'http://127.0.0.1:11434';
const target = process.argv[2] || 'gemma3:4b';

function line(s = '') {
  process.stdout.write(s + '\n');
}

const res = await fetch(`${HOST}/api/tags`, { signal: AbortSignal.timeout(4000) }).catch(() => null);

if (!res || !res.ok) {
  line('❌ Ollama is not reachable at ' + HOST);
  line('');
  line('  1. Install it:  https://ollama.com/download/windows');
  line('     (the installer runs the server automatically in the background)');
  line('  2. If installed, make sure it is running (look for the Ollama tray icon),');
  line('     or run:  ollama serve   ("address already in use" means it is up).');
  line(`  3. Then pull the model:  ollama pull ${target}`);
  process.exit(1);
}

const json = await res.json();
const models = (json.models ?? []).map((m) => m.name);

line('✅ Ollama is running at ' + HOST);
line(`   installed models: ${models.length ? models.join(', ') : '(none)'}`);
line('');

const has = models.some((m) => m === target || m === `${target}:latest` || m.startsWith(target + ':'));
if (has) {
  line(`✅ Target model "${target}" is available — Polis extraction is ready.`);
  process.exit(0);
}

line(`⚠  Target model "${target}" is NOT installed.`);
line(`   Pull it:  ollama pull ${target}`);
if (models.length) line(`   …or set one of the installed tags in Polis → Réglages → Modèle.`);
process.exit(1);
