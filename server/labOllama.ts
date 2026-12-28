/**
 * On a shared Polis (lab.ts), visitors may ask the models that run on the host computer, not those that
 * Ollama passes on to its own servers: these are paid for, and signed for, by the host's account.
 */

import type { IncomingMessage, ServerResponse } from 'node:http';
import { isRemoteModel } from '../src/chat/address';
import { readBody } from './assistant';
import { forward } from './proxy';

/** Joined files travel in base64 inside the request, as in assistant.ts. */
const MAX_BODY = 32_000_000;
interface Tags { models?: { name: string; size?: number; remote_host?: string; remote_model?: string }[] }

/** `path` is what follows /api/ollama; the gate has already limited it to a few. */
export async function labOllama(target: string, path: string, req: IncomingMessage, res: ServerResponse): Promise<void> {
  const say = (status: number, error: string) => {
    if (res.headersSent) return void res.destroy();
    res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Polis-Relay': status === 502 ? 'unreachable' : 'config' });
    res.end(JSON.stringify({ error }));
  };
  try {
    const at = path.split('?')[0];
    if (at === '/api/version') return forward(target, path, req, res);
    const list = (await (await fetch(`${target}/api/tags`, { signal: AbortSignal.timeout(10_000), redirect: 'error' })).json()) as Tags;
    const here = (list.models ?? []).filter((m) => isRemoteModel(m) === false);
    if (at === '/api/tags') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return void res.end(JSON.stringify({ models: here }));
    }
    const raw = await readBody(req, MAX_BODY);
    if (!raw) {
      res.setHeader('Connection', 'close'); // the rest was not read
      return say(413, 'Envoi trop lourd : joignez moins de fichiers, ou commencez une nouvelle conversation.');
    }
    let asked: Record<string, unknown> | null = null;
    try {
      asked = raw && (JSON.parse(raw.toString()) as Record<string, unknown>);
    } catch { /* refused below */ }
    // Ollama reads names of fields whatever their case: "MODEL" beside "model" would be another request than the one checked.
    if (!asked || typeof asked !== 'object' || Array.isArray(asked) || typeof asked.model !== 'string' || Object.keys(asked).some((k) => k !== 'model' && /^(?:model|name)$/i.test(k))) return say(400, 'Demande illisible.');
    const model = here.find((m) => m.name === asked.model || m.name === `${asked.model as string}:latest`);
    if (!model) return say(403, 'Ce modèle n’est pas offert ici : il n’est pas installé sur l’ordinateur qui partage Polis, ou il répond sur internet avec le compte de son propriétaire.');
    forward(target, at, req, res, false, Buffer.from(JSON.stringify({ ...asked, model: model.name })));
  } catch {
    say(502, 'Ollama ne répond pas sur l’ordinateur qui partage Polis.');
  }
}
