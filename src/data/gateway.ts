/**
 * Sends the page's questions to the public services through this computer's store (server/sources), which gives what it
 * knows and asks each thing once for every page, project and computer of the lab. Nothing else in the app has to know:
 * `fetch` is wrapped, for the addresses of data/sources.ts only. Without a store, the questions go out as before.
 */

import { realAddress, serviceOf, type CallsAnswer, type Head, type Service } from './sources';

/** What the services were asked by this page, when there is no store to count for everybody. */
const own = new Map<string, { name: string; calls: number; failures: number; bytes: number }>();
/** Services that failed, and the date of what was shown instead. */
const old = new Map<string, { name: string; at: number }>();
let served = 0;
export const oldAnswers = (): { name: string; at: number }[] => [...old.values()];
/** Moves each time an older answer is used: what is built from it must not be kept as fresh (cache.ts). */
export const oldServed = (): number => served;

const PAGE_KEY = 'polis.page';
/** For a worker, which cannot read it: given with its job, then `useGateway(key)` there. */
export function gatewayKey(): string | null {
  try { return localStorage.getItem(PAGE_KEY); } catch { return null; }
}

interface Waiting { url: string; body?: string; range?: string; service: Service; signal?: AbortSignal | null; done: (r: Response) => void; fail: (e: unknown) => void; direct: () => Promise<Response>; over: boolean }

/** Batches open at once for what can wait; the browser allows six connections in all to one address. */
const OPEN = 3;
const BODYLESS = new Set([204, 205, 304]);

export interface Options { real: typeof fetch; page?: string; now?: () => number }
export function createGateway({ real, page = 'http://localhost/', now = Date.now }: Options) {
  let line: Waiting[] = [];
  let timer = false;
  let open = 0;
  /** Null until the first answer tells. */
  let present: boolean | null = null;
  let fresh: number | undefined;
  let parcel = new AbortController();

  const finish = (w: Waiting, how: () => void) => { if (!w.over) { w.over = true; how(); } };

  /** Not through the store: this page's own request, as it was written. */
  async function straight(w: Waiting): Promise<void> {
    const c = own.get(w.service.id) ?? { name: w.service.name, calls: 0, failures: 0, bytes: 0 };
    own.set(w.service.id, c);
    c.calls++;
    try {
      const r = await w.direct();
      if (!r.ok) c.failures++;
      finish(w, () => w.done(r));
    } catch (e) {
      if (!w.over) c.failures++;
      finish(w, () => w.fail(e));
    }
  }

  function answer(w: Waiting, h: Head, body: Uint8Array): void {
    if (h.state === 'old') {
      served++;
      old.set(w.service.id, { name: w.service.name, at: h.at ?? 0 });
    } else if (h.state === 'new') old.delete(w.service.id);
    finish(w, () => w.done(new Response(BODYLESS.has(h.status) ? null : (body as BodyInit), {
      status: h.status,
      headers: { 'Content-Type': h.type, 'X-Polis-Source': h.state, ...(h.at ? { 'X-Polis-Date': new Date(h.at).toISOString() } : {}), ...(h.part ? { 'Content-Range': h.part } : {}) },
    })));
  }

  async function send(all: Waiting[]): Promise<void> {
    const stop = new AbortController();
    const list = all.filter((w) => !w.over);
    if (!list.length) return;
    // Cut only when something nobody wants any more is still being fetched: a stream read to its end keeps its connection.
    let given = false;
    const over = () => { if (given && list.every((w) => w.over)) stop.abort(); };
    for (const w of list) w.signal?.addEventListener('abort', () => {
      if (w.over) return;
      finish(w, () => w.fail(w.signal!.reason));
      given = true;
      over();
    }, { once: true });
    try {
      const res = await real('/api/sources/ask', { method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: stop.signal, body: JSON.stringify({ fresh, asks: list.map(({ url, body, range }) => ({ url, body, range })) }) });
      if (!res.ok || !res.body || !res.headers.get('content-type')?.startsWith('application/octet-stream')) {
        void res.body?.cancel();
        // 404: this Polis has no store. Anything else may pass.
        if (res.status === 404 || res.ok) present = false;
        await Promise.all(list.filter((w) => !w.over).map(straight));
        return;
      }
      present = true;
      const read = reader(res.body);
      for (;;) {
        const four = await read(4);
        if (!four) break;
        const head = await read(new DataView(four.buffer, four.byteOffset).getUint32(0));
        const h = head && (JSON.parse(new TextDecoder().decode(head)) as Head);
        const body = h && await read(h.size);
        if (!h || !body || !list[h.i]) break;
        const w = list[h.i];
        if (!w.over) { answer(w, h, body); over(); }
      }
    } catch { /* cut: said below */ }
    // The local server stopped in the middle: never an empty answer.
    for (const w of list) finish(w, () => w.fail(new TypeError('Polis ne répond plus')));
  }

  function go(): void {
    timer = false;
    const first = line.filter((w) => w.service.first);
    const rest = line.filter((w) => !w.service.first);
    line = [];
    if (first.length) void send(first);
    if (!rest.length) return;
    if (open >= OPEN) { line = rest; return; }
    for (let i = 0; i < rest.length; i += 60) {
      open++;
      void send(rest.slice(i, i + 60)).finally(() => { open--; if (line.length) go(); });
    }
  }

  const wrapped: typeof fetch = (input, init) => {
    if (typeof input !== 'string' && !(input instanceof URL)) return real(input, init);
    const url = realAddress(String(input), page);
    const method = (init?.method ?? 'GET').toUpperCase();
    const service = url && serviceOf(url, method);
    const body = init?.body;
    if (!url || !service || present === false || (body !== undefined && body !== null && typeof body !== 'string')) return real(input, init);
    const range = new Headers(init?.headers).get('range') ?? undefined;
    if (!!service.parts !== !!range) return real(input, init);
    // What concerns one parcel stops when another is chosen.
    const signal = service.common ? init?.signal : init?.signal ? AbortSignal.any([init.signal, parcel.signal]) : parcel.signal;
    if (signal?.aborted) return Promise.reject(signal.reason);
    return new Promise<Response>((done, fail) => {
      line.push({ url: url.href, body: body ?? undefined, range, service, signal, done, fail, over: false, direct: () => real(input, { ...init, signal }) });
      if (!timer) { timer = true; setTimeout(go, 4); }
    });
  };

  return {
    fetch: wrapped,
    /** Another parcel is chosen: what was still being asked for the last one is dropped. */
    leave(): void {
      parcel.abort(new DOMException('une autre parcelle est choisie', 'AbortError'));
      parcel = new AbortController();
    },
    /** From now on, ask the services again for what was looked at before. */
    refresh(): void { fresh = now(); old.clear(); },
    async calls(): Promise<CallsAnswer | null> {
      if (present === false) return null;
      const r = await real('/api/sources/calls').catch(() => null);
      return r?.ok && r.headers.get('content-type')?.includes('json') ? (await r.json()) as CallsAnswer : null;
    },
    own: () => own,
  };
}
export type Gateway = ReturnType<typeof createGateway>;

/** Gives exactly `n` bytes, or null when the stream ends first. */
function reader(body: ReadableStream<Uint8Array>): (n: number) => Promise<Uint8Array | null> {
  const from = body.getReader();
  let parts: Uint8Array[] = [];
  let have = 0;
  return async (n) => {
    while (have < n) {
      const { value, done } = await from.read();
      if (done) return null;
      parts.push(value);
      have += value.length;
    }
    const out = new Uint8Array(n);
    let at = 0;
    while (at < n) {
      const p = parts[0];
      const take = Math.min(p.length, n - at);
      out.set(p.subarray(0, take), at);
      at += take;
      if (take === p.length) parts.shift(); else parts[0] = p.subarray(take);
    }
    parts = parts.filter((p) => p.length);
    have -= n;
    return out;
  };
}

let here: Gateway | null = null;
export const gateway = (): Gateway | null => here;
/** Called by cache.ts, which every loader of data imports; and by a worker, with the page's key. */
export function useGateway(key?: string | null): void {
  if (here || typeof location === 'undefined' || typeof fetch === 'undefined' || !/^https?:/.test(location.href)) return;
  const scope = globalThis as { fetch: typeof fetch };
  const plain = scope.fetch.bind(globalThis);
  const real: typeof fetch = key ? (input, init) => (String(input).startsWith('/api/') ? plain(input, { ...init, headers: { ...Object.fromEntries(new Headers(init?.headers)), 'X-Polis-Page': key } }) : plain(input, init)) : plain;
  here = createGateway({ real, page: location.href });
  scope.fetch = here.fetch;
}
