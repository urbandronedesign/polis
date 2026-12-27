/** Addresses of model servers. Used by the page and by the local server, so no browser code here. */

/** "http://pc:8000", ".../v1" or ".../v1/chat/completions" → the base ending in the version. Null when unusable. */
export function baseUrl(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  const text = /^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`;
  if (!URL.canParse(text)) return null;
  const u = new URL(text);
  if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password || u.search || u.hash) return null;
  const path = u.pathname.replace(/\/+$/, '').replace(/\/(?:chat\/completions|models)$/, '');
  return u.origin + (/\/v\d+[a-z]*(?:\/|$)/.test(path) ? path : `${path}/v1`);
}

/** This PC or a private network. Anything else receives the parcel and the questions over the internet. */
export function isPrivateAddress(base: string): boolean {
  const h = new URL(base).hostname;
  return isThisComputer(base) || /^(?:10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(?:1[6-9]|2\d|3[01])\.\d+\.\d+)$/.test(h)
    || /^\[f(?:[cd]|e80)/i.test(h) || /\.(?:local|lan|home|internal)$/i.test(h) || !/[.:]/.test(h);
}

export function isThisComputer(base: string): boolean {
  return /^(?:localhost|127\.\d+\.\d+\.\d+|\[::1\])$/i.test(new URL(base).hostname);
}

/** Where a conversation goes. 'host' = the computer that shares Polis with the lab. */
export type Where = 'here' | 'host' | 'school' | 'internet';
export const whereOf = (base: string): Where => (isThisComputer(base) ? 'here' : isPrivateAddress(base) ? 'school' : 'internet');

/** A name, not a number: that it stays on the local network is a guess, the network decides where it leads. */
export const isAssumedLocal = (base: string): boolean => whereOf(base) === 'school' && /[a-z]/i.test(new URL(base).hostname.replace(/^\[.*\]$/, ''));

/**
 * Whether a model listed by Ollama runs on Ollama's own servers. A copy may be given any name, so the name
 * alone says nothing; the size does too: what is on this computer weighs far more than a megabyte.
 * `undefined` = Ollama did not say enough. To be treated as "on the internet".
 */
export function isRemoteModel(m: { name: string; remote_host?: unknown; remote_model?: unknown; size?: unknown }): boolean | undefined {
  if (m.remote_host || m.remote_model || /[:-]cloud$/i.test(m.name)) return true;
  return typeof m.size === 'number' ? m.size < 1_000_000 : undefined;
}
