/**
 * What tells the Polis page from another program of this computer: two secrets made at each start. The
 * headers a browser adds (guard.ts) stop other web sites; any local program can write them itself.
 *
 *   cookie   the page's scripts cannot read it. But browsers send it to every port of this computer: a
 *            server on another one sees it. It opens the page, and nothing more.
 *   key      in localStorage, which belongs to one port. The page adds it to each request to /api
 *            (src/pass.ts). An EventSource and a download carry no header: they get a ticket, for one
 *            address and one use.
 *
 * Both are given together, by a link that works once. The app (Electron) opens it in its own window; for
 * an ordinary browser it is written in the terminal, or the button of the page shown without the cookie
 * has Windows open one in the default browser. The link never goes back to who asked for it.
 *
 * What it does not stop: a program running under the same account that reads the browser's own files, this
 * process, or the link before the browser uses it.
 */

import { spawn } from 'node:child_process';
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { fromPolisPage, isLocalHost } from './guard';

const HOLD_MS = 60_000;
/** The button opens a window: not many in a row. */
const PAUSE_MS = 3000;
const TICKET_MS = 30_000;

/**
 * Handed to Windows as one argument, without a shell. For a moment, other programs of the same account can
 * read it in the list of processes, and whoever uses the link first gets in. The browser then shows "Ouvrir
 * Polis" again instead of Polis: that is the only sign of it.
 */
function openInBrowser(url: string): void {
  const [cmd, args] = process.platform === 'win32' ? ['rundll32.exe', ['url.dll,FileProtocolHandler', url]] : [process.platform === 'darwin' ? 'open' : 'xdg-open', [url]];
  spawn(cmd as string, args as string[], { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
}

const digest = (s: string) => createHash('sha256').update(s).digest();
const same = (a: string, b: string) => timingSafeEqual(digest(a), digest(b));

const STYLE = 'body{font:16px/1.5 system-ui,sans-serif;background:#F4F1E9;color:#1d1b16;display:grid;place-items:center;min-height:100vh;margin:0}main{max-width:30rem;padding:1.5rem}button{font:inherit;min-height:44px;padding:.5rem 1.25rem;border:1px solid #1d1b16;border-radius:4px;background:#1d1b16;color:#fff;cursor:pointer}@media(prefers-color-scheme:dark){body{background:#1d1b16;color:#F4F1E9}button{background:#F4F1E9;color:#1d1b16}}';
const html = (body: string, head = '') => `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Polis</title>${head}<style>${STYLE}</style><main>${body}</main></html>`;
const CLOSED = html(`<h1>Ouvrir Polis</h1><p>Polis a redémarré, ou ce navigateur ne l’a pas encore ouvert. Vos dessins sont intacts.</p>
<form method="post" action="/ouvrir"><button autofocus>Ouvrir Polis</button></form>
<p>Polis s’ouvre dans un nouvel onglet de votre navigateur par défaut ; fermez alors celui-ci. Vos dessins sont dans le navigateur où vous les avez faits : si c’en est un autre, copiez-y le lien écrit dans la fenêtre où Polis a été lancé.</p>
<p>Pourquoi ? Ainsi, aucun autre programme de cet ordinateur ne peut se faire passer pour Polis et utiliser vos clés.</p>`);
const ASKED = html('<h1>Polis s’ouvre…</h1><p>Un nouvel onglet doit apparaître dans votre navigateur par défaut. Vous pouvez fermer celui-ci.</p><p>Rien ne s’ouvre ? <a href="/">Revenir</a></p>');

export type Session = ReturnType<typeof createSession>;

interface Secrets {
  cookie: string;
  key: string;
  /** Links not used yet, and until when. */
  links: Map<string, number>;
}
/** `secret` is given only by automatic tests of the page, through POLIS_SESSION: they then set both themselves. */
function newSecrets(secret = process.env.POLIS_SESSION): Secrets {
  if (secret !== undefined && !/^[\w-]{32,}$/.test(secret)) throw new Error('POLIS_SESSION : au moins 32 lettres ou chiffres.');
  const random = () => randomBytes(32).toString('base64url');
  return { cookie: secret ?? random(), key: secret ? digest(`${secret} key`).toString('base64url') : random(), links: new Map() };
}

export function createSession({ secret = process.env.POLIS_SESSION, open = openInBrowser, now = Date.now, secrets = newSecrets(secret) }: { secret?: string; open?: (url: string) => void; now?: () => number; secrets?: Secrets } = {}) {
  const { cookie: value, key, links } = secrets;
  const tickets = new Map<string, { path: string; until: number }>();
  let opened = -Infinity;

  /** The port is in the name: two Polis on one computer must not sign each other out. */
  const name = (host = '') => `polis-${/:(\d+)$/.exec(host)?.[1] ?? '80'}`;
  const link = (host: string, hold = Infinity): string => {
    const code = randomBytes(24).toString('base64url');
    links.set(code, now() + hold);
    return `http://${host}/?ouvrir=${code}`;
  };
  const use = (code: string): boolean => {
    for (const [c, until] of links) {
      if (until < now()) links.delete(c);
      else if (same(c, code)) return links.delete(c);
    }
    return false;
  };
  /** Any of that name: another local server can add one of its own before ours. */
  const inside = ({ headers }: IncomingMessage): boolean => {
    const mine = `${name(headers.host)}=`;
    return (headers.cookie ?? '').split(';').map((c) => c.trim()).some((c) => c.startsWith(mine) && same(c.slice(mine.length), value));
  };
  const ticketed = ({ method, url = '' }: IncomingMessage): boolean => {
    const [path, query] = url.split('?');
    const code = method === 'GET' && new URLSearchParams(query).get('ticket');
    const t = code ? tickets.get(code) : undefined;
    if (!code || t?.path !== path) return false;
    tickets.delete(code);
    return t.until >= now();
  };
  const show = (res: ServerResponse, status: number, page: string, headers: Record<string, string> = {}) => {
    res.writeHead(status, {
      'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'Referrer-Policy': 'same-origin', 'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'", ...headers,
    });
    res.end(page);
  };

  return {
    link,
    /** What the page sends with each request. For tests. */
    pass: (host: string) => ({ cookie: `${name(host)}=${value}`, 'x-polis-page': key }),
    /** For one request to `path`, which cannot carry a header. */
    ticket(path: string): string {
      for (const [c, t] of tickets) if (t.until < now()) tickets.delete(c);
      const code = randomBytes(24).toString('base64url');
      tickets.set(code, { path, until: now() + TICKET_MS });
      return code;
    },
    /** Before /api: only the page that was opened by the link. */
    guard(req: IncomingMessage, res: ServerResponse, next: () => void): void {
      const page = fromPolisPage(req.headers);
      if (page && inside(req) && (same(String(req.headers['x-polis-page'] ?? ''), key) || ticketed(req))) return next();
      res.writeHead(page ? 401 : 403, { 'Content-Type': 'text/plain; charset=utf-8', 'X-Polis-Relay': 'config', ...(page ? { 'X-Polis-Session': 'closed' } : {}) });
      res.end(page ? 'Polis a redémarré : rechargez la page.' : 'Réservé à la page Polis ouverte sur cet ordinateur.');
    },
    /** Pages asked for without the cookie. True when it has answered. */
    door(req: IncomingMessage, res: ServerResponse): boolean {
      const host = req.headers.host ?? '';
      if (!isLocalHost(host)) return false;
      const url = req.url ?? '/';
      const [at, query = ''] = url.split('?');
      if (at === '/ouvrir') {
        // GET: where the page goes when it has the cookie and not the key (src/pass.ts).
        if (req.method !== 'POST' || !fromPolisPage(req.headers)) show(res, req.method === 'GET' ? 401 : 403, CLOSED);
        else {
          if (now() - opened >= PAUSE_MS) {
            opened = now();
            open(link(host, HOLD_MS));
          }
          show(res, 200, ASKED);
        }
        return true;
      }
      if (!(at === '/' || /\.html?$/i.test(at)) || (req.method !== 'GET' && req.method !== 'HEAD')) return false;
      const code = new URLSearchParams(query).get('ouvrir');
      if (code && use(code)) {
        // Not a redirection: a browser would not send a "Strict" cookie along if another site led here.
        const nonce = randomBytes(16).toString('base64');
        show(res, 200, html('<p>Polis s’ouvre…</p>', `<script nonce="${nonce}">try{localStorage.setItem('polis.page','${key}')}catch{}</script><meta http-equiv="refresh" content="0;url=/">`), {
          'Set-Cookie': `${name(host)}=${value}; HttpOnly; SameSite=Strict; Path=/; Max-Age=2592000`,
          'Content-Security-Policy': `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'`,
        });
        return true;
      }
      if (inside(req)) return false;
      show(res, 401, CLOSED);
      return true;
    },
  };
}

/**
 * Development only. Vite starts its server again by itself, in the same process, when a file of the server
 * changes: the open page keeps its secrets. Only they are kept, not the session: its code may be what changed.
 */
export function sameSession(): Session {
  const kept = globalThis as { polisSecrets?: Secrets };
  return createSession({ secrets: (kept.polisSecrets ??= newSecrets()) });
}
