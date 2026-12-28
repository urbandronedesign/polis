/**
 * Between the pages and the public services: gives what is kept while it is valid, asks once for everybody otherwise,
 * without hurrying anyone.
 *
 * - A failure is never kept as an answer. What was kept before is then given with its date, marked "old".
 * - An answer that is not whole, or not of the expected kind, is a failure too: a closed service often says 200.
 * - A service that asks to wait is left alone for as long as it says.
 */

import { createGunzip, gzipSync } from 'node:zlib';
import { Readable } from 'node:stream';
import { firstAnswer } from '../../src/data/hedge';
import { goodPart, serviceOf, type Service } from '../../src/data/sources';
import type { Net, Received } from './net';
import { NEAR, widen, type Question, type Wider } from './squares';
import { hash, type Answer, type Store } from './store';

/** `kept`: no call was needed. `new`: just received. `old`: the service fails, this is from `at`. `passed`: given as it came, not kept. */
export type State = 'kept' | 'new' | 'old' | 'passed';
export interface Reply { status: number; type: string; body: Buffer; state: State; at?: number; contentRange?: string }
export interface Ask { url: string; body?: string; range?: string }
export interface How {
  signal?: AbortSignal;
  /** Asked again if last looked at before this moment. */
  fresh?: number;
}

/** Not one of the services of the list, or not asked as it should be. */
export class NotListed extends Error {}
/** The service did not give a usable answer. */
export class Down extends Error {}

const WAITS = [2, 6];
/** Longer than this, the person is told instead of waiting. */
const PATIENCE = 20;
const LONGEST_PAUSE = 15 * 60;
/** The same failing question is not put again at once by ten parts of the page. */
const HUSH = 15_000;
/** Even when asked for again, an answer this young is given: a button cannot be used to flood a service. */
const YOUNG = 10 * 60_000;
/** No answer after this from a service's other entrance: it is left alone for a while, and the question asked as it was. */
const STALL = 6000;
const STALLED = 5 * 60_000;

const text = (r: { body: Buffer }): string => r.body.toString('utf8');

/** Whole, and what this service answers when it works. */
export function isWhole(s: Service, q: Question, r: Received): boolean {
  if (r.status !== (s.parts ? 206 : 200) || !s.types.test(r.type) || !r.body.length) return false;
  if (s.parts) return !!r.contentRange;
  const p = q.url.searchParams;
  const kind = r.type.split(';')[0].trim();
  if (/json$/.test(kind)) {
    let j: unknown;
    try { j = JSON.parse(text(r)); } catch { return false; }
    if (typeof j !== 'object' || j === null) return false;
    const o = j as Record<string, unknown>;
    switch (s.id) {
      // Overpass says 200 when it gave up half-way: the reason is in `remark`.
      case 'osm': return Array.isArray(o.elements) && !o.remark;
      case 'georisques': return Array.isArray(o.data);
      case 'cadastre': case 'parcellaire': case 'gpu': case 'adresse': case 'bdtopo': case 'sup': case 'carreaux': case 'brgm': return Array.isArray(o.features);
      case 'era5': return !!(o.hourly || o.daily) && !o.error;
      case 'air': return !!(o.current || o.hourly) && !o.error;
      case 'paris': case 'nantes': case 'idfm':
        return /\/exports\/json$/.test(q.url.pathname) ? Array.isArray(j) : /\/exports\/geojson$/.test(q.url.pathname) ? Array.isArray(o.features) : /\/records$/.test(q.url.pathname) ? Array.isArray(o.results) : !!o.dataset_id;
      case 'meteo-liste': return Array.isArray(o.data) && o.data.length > 0;
      default: return !o.error;
    }
  }
  if (/xml$/.test(kind)) {
    const t = text(r);
    return !/<(?:\w+:)?(?:ServiceException|ExceptionReport|Exception)\b/.test(t.slice(0, 4000)) && (/<\/(?:\w+:)?FeatureCollection>\s*$/.test(t) || /<\/svg>\s*$/.test(t));
  }
  if (kind === 'image/png') return r.body.subarray(1, 4).toString() === 'PNG' && r.body.subarray(-8, -4).toString() === 'IEND';
  if (kind === 'image/x-bil') return r.body.length === Number(p.get('WIDTH')) * Number(p.get('HEIGHT')) * 4;
  if (s.id === 'airparif') return /^\s*NCOLS\s/i.test(text(r).slice(0, 40));
  if (/\.gz$/.test(q.url.pathname)) return r.body[0] === 0x1f && r.body[1] === 0x8b;
  return !/^\s*<(?:!doctype|html)/i.test(r.body.subarray(0, 200).toString('latin1'));
}

/** A survey with places not flown yet: worth asking again within a week, IGN adds some all the time. */
function keepFor(s: Service, r: Received): number {
  if (s.id !== 'relief' || !/x-bil/.test(r.type)) return s.keep;
  for (let i = 0; i + 4 <= r.body.length; i += 4) { const v = r.body.readFloatLE(i); if (!(v > -500 && v < 9000)) return Math.min(s.keep, 7 * 86_400_000); }
  return s.keep;
}

/** Turns at one server: so many at a time, those who open a parcel first. */
class Gate {
  private busy = 0;
  private line: { go: () => void; first: boolean }[] = [];
  until = 0;
  /** Failures one after the other, and whether `until` comes from them. */
  bad = 0;
  resting = false;
  /** Resolves to what gives the turn back. */
  async enter(most: number, first: boolean, signal: AbortSignal): Promise<() => void> {
    signal.throwIfAborted();
    if (this.busy >= most) {
      await new Promise<void>((go, fail) => {
        const me = { go: () => { signal.removeEventListener('abort', leave); go(); }, first };
        const leave = () => { this.line = this.line.filter((x) => x !== me); fail(signal.reason as Error); };
        signal.addEventListener('abort', leave, { once: true });
        const at = first ? this.line.findIndex((x) => !x.first) : -1;
        if (at < 0) this.line.push(me); else this.line.splice(at, 0, me);
      });
    } else this.busy++;
    let given = false;
    return () => {
      if (given) return;
      given = true;
      // The turn passes straight on to the next: nobody can slip in between.
      const next = this.line.shift();
      if (next) next.go(); else this.busy--;
    };
  }
}

interface Flight { answer: Promise<Reply>; people: number; stop: AbortController }

export class Broker {
  private gates = new Map<string, Gate>();
  private flights = new Map<string, Flight>();
  private hushed = new Map<string, { until: number; why: string }>();
  private best = new Map<string, string>();
  /** Entrances that said nothing, and until when they are not used. */
  private stalled = new Map<string, number>();
  constructor(readonly store: Store, private net: Net, private now: () => number = Date.now, private sleep = (ms: number, signal: AbortSignal) => new Promise<void>((done, fail) => {
    const t = setTimeout(done, ms);
    signal.addEventListener('abort', () => { clearTimeout(t); fail(signal.reason as Error); }, { once: true });
  }), private stall = STALL) {}

  /** Answers one question of a page. Throws `NotListed`, `Down`, or the reason of the signal. */
  async ask(a: Ask, how: How = {}): Promise<Reply> {
    const url = URL.canParse(a.url) ? new URL(a.url) : null;
    const s = url && serviceOf(url, a.body === undefined ? 'GET' : 'POST');
    if (!url || !s) throw new NotListed('Cette adresse n’est pas dans la liste des services de Polis.');
    if (s.id === 'osm' && !(a.body && a.body.length < 20_000 && /^\s*\[out:json\]/.test(a.body))) throw new NotListed('Question à OpenStreetMap refusée.');
    if (s.parts ? !a.range || !goodPart(a.range, s.most) : a.range !== undefined) throw new NotListed(s.parts ? `Ce fichier se lit par parties de ${Math.round(s.most / 1048576)} Mo au plus.` : 'Ce service ne se lit pas par parties.');
    const station = url.hash.slice(1);
    url.hash = '';
    const tally = { calls: 0 };
    const reply = await this.reply(s, { url, body: a.body }, a.range, station, how, tally);
    if (!tally.calls) this.count(s, { avoided: 1 });
    return reply;
  }

  private async reply(s: Service, q: Question, range: string | undefined, station: string, how: How, tally: { calls: number }): Promise<Reply> {
    if (station) {
      if (!/^\d{8}$/.test(station) || !/\/BASE\/(?:HOR|MENS)\//.test(q.url.pathname)) throw new NotListed('Station inconnue.');
      return this.shared(`${this.key(s, q)}#${station}`, s, how, tally, async (inner) => this.station(s, q, station, inner));
    }
    const wider = range ? null : this.wider(s, q);
    if (wider && wider.ask.url.pathname !== q.url.pathname) return this.otherEntrance(s, q, wider, how, tally);
    if (wider) {
      const got: Reply[] = [];
      let next: Question | null = wider.ask;
      while (next && got.length < 20) {
        let r: Reply;
        try { r = await this.one(s, next, undefined, how, tally); } catch (e) { if (/trop lourde/.test((e as Error).message)) break; throw e; }
        // Refused for the square: the smaller question may do. Out of order: a second one would not help.
        if (r.state === 'passed' && ![400, 404, 413, 414].includes(r.status)) throw new Down(`${s.name} : ${r.status === 200 ? 'réponse inattendue' : `réponse HTTP ${r.status}`}.`);
        if (r.state === 'passed') break;
        got.push(r);
        next = wider.next?.(got.map((x) => x.body)) ?? null;
      }
      const body = got.length && !next ? wider.cut(got.map((x) => x.body)) : null;
      if (body) return { status: 200, type: wider.type, body, state: got.find((r) => r.state === 'old')?.state ?? got[0].state, at: Math.min(...got.map((r) => r.at!)) };
    }
    return this.one(s, q, range, how, tally);
  }

  /**
   * The square comes from another entrance of the service than the question (at the open data portals, the exports). That
   * one can fall silent alone, as in Paris on 28 December 2026: the question is then asked as it was, for its place only.
   */
  private async otherEntrance(s: Service, q: Question, wider: Wider, how: How, tally: { calls: number }): Promise<Reply> {
    const key = this.key(s, wider.ask);
    const cut = (r: Reply): Reply | null => {
      const body = r.state === 'passed' ? null : wider.cut([r.body]);
      return body && { ...r, status: 200, type: wider.type, body };
    };
    if ((this.stalled.get(s.id) ?? 0) <= this.now() || this.known(key)) {
      const slow = new AbortController();
      const timer = setTimeout(() => slow.abort(new Down(`${s.name} ne répond pas.`)), this.stall);
      try {
        const got = cut(await this.one(s, wider.ask, undefined, { ...how, signal: how.signal ? AbortSignal.any([how.signal, slow.signal]) : slow.signal }, tally));
        if (got) return got;
      } catch {
        how.signal?.throwIfAborted();
        if (slow.signal.aborted) {
          this.stalled.set(s.id, this.now() + STALLED);
          this.count(s, { failures: 1 });
        }
      } finally {
        clearTimeout(timer);
      }
    }
    try {
      return await this.one(s, q, undefined, how, tally);
    } catch (e) {
      how.signal?.throwIfAborted();
      // Both silent: what was kept of the square, however old, with its date.
      const old = this.known(key);
      const got = old && cut({ status: 200, type: old.type, body: old.body, state: 'old', at: old.checkedAt });
      if (got) return got;
      throw e;
    }
  }

  /**
   * The square to ask for: the question's own, or another that holds it all and is already here or on its way. Failing
   * that, one whose answer is too old: it is asked again, and if the service is down the old answer still serves, with its date.
   */
  private wider(s: Service, q: Question): Wider | null {
    const own = widen(q);
    if (!own) return null;
    try {
      const all = [own, ...NEAR.flatMap((near) => widen(q, near) ?? [])].map((w) => ({ w, key: this.key(s, w.ask) }));
      return (all.find(({ key }) => this.flights.has(key) || this.store.has(key)) ?? all.find(({ key }) => this.store.has(key, true)))?.w ?? own;
    } catch { return own; } // the store does not answer: asked as usual
  }

  private key(s: Service, { url, body }: Question, range = ''): string {
    // Servers with the same data: one answer.
    return hash([s.id, s.origins.length > 1 ? url.pathname + url.search : url.href, body ?? '', range].join('\n'));
  }
  private count(s: Service, c: Parameters<Store['count']>[1]): void {
    try { this.store.count(s.id, c); } catch { /* the readout may miss one */ }
  }
  private known(key: string): Answer | undefined {
    try { return this.store.get(key); } catch { return undefined; }
  }

  private one(s: Service, q: Question, range: string | undefined, how: How, tally: { calls: number }): Promise<Reply> {
    const key = this.key(s, q, range);
    return this.shared(key, s, how, tally, (inner, old) => this.fetch(key, s, q, range, inner, old));
  }

  /** What is kept if valid; else one run of `work`, however many ask. The last to give up stops it. */
  private async shared(key: string, s: Service, how: How, tally: { calls: number }, work: (signal: AbortSignal, old: Answer | undefined) => Promise<Reply>): Promise<Reply> {
    how.signal?.throwIfAborted();
    let f = this.flights.get(key);
    if (!f) {
      const old = this.known(key);
      const now = this.now();
      const again = how.fresh !== undefined && old && old.checkedAt < how.fresh && now - old.checkedAt > YOUNG;
      if (old && old.expiresAt > now && !again) return { status: old.contentRange ? 206 : 200, type: old.type, body: old.body, state: 'kept', at: old.checkedAt, contentRange: old.contentRange };
      const quiet = this.hushed.get(key);
      const aged = (e: unknown): Reply => {
        if (!old) throw e;
        return { status: old.contentRange ? 206 : 200, type: old.type, body: old.body, state: 'old', at: old.checkedAt, contentRange: old.contentRange };
      };
      if (quiet && quiet.until > now) return aged(new Down(quiet.why));
      this.hushed.delete(key);
      tally.calls++;
      const stop = new AbortController();
      const answer = work(stop.signal, old).catch((e: Error) => {
        if (stop.signal.aborted) throw e;
        const why = e instanceof Down ? e.message : `${s.name} ne répond pas (${e.message}).`;
        if (this.hushed.size > 500) this.hushed.clear();
        this.hushed.set(key, { until: this.now() + HUSH, why });
        return aged(new Down(why));
      }).finally(() => { if (this.flights.get(key) === mine) this.flights.delete(key); });
      const mine: Flight = { answer, people: 0, stop };
      f = mine;
      this.flights.set(key, f);
    }
    const flight = f;
    flight.people++;
    let leave: (() => void) | undefined;
    try {
      return await (how.signal ? Promise.race([flight.answer, new Promise<never>((_, fail) => { leave = () => fail(how.signal!.reason as Error); how.signal!.addEventListener('abort', leave, { once: true }); })]) : flight.answer);
    } finally {
      if (leave) how.signal!.removeEventListener('abort', leave);
      if (!--flight.people && this.flights.get(key) === flight) {
        // Nobody waits any more. Forgotten first: whoever comes now starts anew.
        this.flights.delete(key);
        flight.answer.catch(() => {});
        flight.stop.abort(new DOMException('abandonné', 'AbortError'));
      }
    }
  }

  private async fetch(key: string, s: Service, q: Question, range: string | undefined, signal: AbortSignal, old: Answer | undefined): Promise<Reply> {
    let refused: Received | null = null;
    const from = (origin: string) => async (stop: AbortSignal): Promise<Received> => {
      const url = new URL(q.url.pathname + q.url.search, origin);
      const r = await this.call(s, { url, body: q.body }, range, AbortSignal.any([signal, stop]), old);
      if (r.status === 304 && old) return r;
      if (isWhole(s, { ...q, url }, r)) return r;
      if (s.id === 'brgm' && await this.empty(s, q, r, signal)) return { ...r, type: 'application/json', body: Buffer.from('{"type":"FeatureCollection","features":[]}') };
      this.count(s, { failures: 1 });
      refused = r;
      throw new Down(`${s.name} : ${r.status === 200 ? 'réponse inattendue' : `réponse HTTP ${r.status}`}.`);
    };
    const best = this.best.get(s.id);
    const origins = s.origins.length > 1 ? [...s.origins].sort((a, b) => +(b === best) - +(a === best)) : [q.url.origin];
    let r: Received;
    let winner = origins[0];
    try {
      r = await firstAnswer(origins.map((o) => async (stop: AbortSignal) => { const x = await from(o)(stop); winner = o; return x; }));
    } catch (e) {
      const last = refused as Received | null;
      // The service works and says no, or something the page must read for itself. Without an older answer, given as it came.
      if (last && !signal.aborted && (!old || [400, 404, 414].includes(last.status))) return { status: last.status, type: /json/.test(last.type) ? 'application/json' : 'text/plain; charset=utf-8', body: last.body.subarray(0, 2_000_000), state: 'passed' };
      throw e;
    }
    this.best.set(s.id, winner);
    const until = this.now() + keepFor(s, r);
    if (r.status === 304 && old) {
      try { this.store.confirm(key, until); } catch { /* asked again next time */ }
      return { status: old.contentRange ? 206 : 200, type: old.type, body: old.body, state: 'new', at: this.now(), contentRange: old.contentRange };
    }
    const a = { type: r.type, body: r.body, expiresAt: until, etag: r.etag, modified: r.modified, contentRange: r.contentRange };
    // Disk full, or held by another program: the person still gets the answer.
    try { this.store.put(key, { service: s.id, url: s.discreet ? '' : q.url.href.slice(0, 4000), licence: s.licence }, a); } catch { /* not kept */ }
    return { status: r.status, type: r.type, body: r.body, state: 'new', at: this.now(), contentRange: r.contentRange };
  }

  /** "Nothing here" is an empty text at the BRGM's, as a cut connection would be: asked again in XML, which says so. */
  private async empty(s: Service, q: Question, r: Received, signal: AbortSignal): Promise<boolean> {
    if (r.status !== 200 || text(r).trim() || q.url.searchParams.get('REQUEST') !== 'GetFeature') return false;
    const url = new URL(q.url);
    url.searchParams.delete('OUTPUTFORMAT');
    url.searchParams.set('COUNT', '1');
    const x = await this.call(s, { url }, undefined, signal);
    return isWhole(s, { url }, x) && /<wfs:FeatureCollection[^>]*\snumberReturned="0"/.test(text(x));
  }

  /** OpenStreetMap's servers are lent by volunteers: after two failures in a row one is left alone, a minute, then two, up to fifteen. */
  private rest(s: Service, gate: Gate): void {
    if (s.origins.length < 2 || ++gate.bad < 2) return;
    gate.until = Math.max(gate.until, this.now() + 1000 * Math.min(LONGEST_PAUSE, 60 * 2 ** Math.min(gate.bad - 2, 5)));
    gate.resting = true;
  }

  /** One server, with its turns, its waits and what it asks for. */
  private async call(s: Service, q: Question, range: string | undefined, signal: AbortSignal, old?: Answer): Promise<Received> {
    let gate = this.gates.get(q.url.host);
    if (!gate) this.gates.set(q.url.host, (gate = new Gate()));
    for (let i = 0; ; i++) {
      const pause = (gate.until - this.now()) / 1000;
      if (pause > 0 && gate.resting) throw new Down(`${s.name} ne répond pas bien en ce moment : nouvel essai dans ${Math.ceil(pause / 60)} min.`);
      if (pause > PATIENCE) throw new Down(`${s.name} demande d’attendre encore ${Math.ceil(pause / 60)} min.`);
      if (pause > 0) await this.sleep(pause * 1000, signal);
      const done = await gate.enter(s.together, !!s.first, signal);
      let r: Received;
      try {
        if (gate.until > this.now()) { i--; continue; } // asked to wait while we stood in line
        this.count(s, { calls: 1 });
        r = await this.net({ url: q.url, body: q.body, range, ...(old && !s.parts ? { etag: old.etag, modified: old.modified } : {}) }, { most: s.most, signal, allowed: (u) => serviceOf(u, q.body === undefined ? 'GET' : 'POST')?.id === s.id });
        this.count(s, { bytes: r.body.length });
      } catch (e) {
        if (signal.aborted) throw signal.reason;
        this.count(s, { failures: 1 });
        this.rest(s, gate);
        const { code = '', message } = e as NodeJS.ErrnoException;
        if (gate.resting || i > 0 || !(/^(?:ECONNRESET|EPIPE|EAI_AGAIN)$/.test(code) || message === 'réponse coupée')) throw e;
        await this.sleep(1000, signal);
        continue;
      } finally {
        done();
      }
      if (r.status === 502 || r.status === 504) this.rest(s, gate); else if (r.status === 200) { gate.bad = 0; gate.resting = false; }
      // A slip, seen now and then at API Carto (500) and the DRIEAT (nothing at all): asked once more, no more. BRGM's empty answers have their own check.
      if (i === 0 && !old && s.origins.length === 1 && (r.status === 500 || r.status === 502 || (r.status === 200 && !r.body.length && s.id !== 'brgm'))) {
        this.count(s, { failures: 1 });
        await this.sleep(1000, signal);
        continue;
      }
      if (r.status !== 429 && r.status !== 503) return r;
      const wait = r.wait ?? (WAITS[i] ?? PATIENCE);
      gate.until = Math.max(gate.until, this.now() + 1000 * Math.min(LONGEST_PAUSE, wait));
      gate.resting = false;
      if (i >= WAITS.length || wait > PATIENCE) return r;
      this.count(s, { failures: 1 });
    }
  }

  /** The lines of one station, out of the file of a whole département, which is kept too. */
  private async station(s: Service, q: Question, station: string, signal: AbortSignal): Promise<Reply> {
    const file = await this.one(s, q, undefined, { signal }, { calls: 0 });
    if (file.state === 'passed') return file;
    const parts: string[] = [];
    let [rest, head] = ['', false];
    const take = (l: string) => { if (!head || l.startsWith(`${station};`)) { parts.push(l); head = true; } };
    for await (const c of Readable.from([file.body]).pipe(createGunzip())) {
      signal.throwIfAborted();
      const lines = (rest + (c as Buffer).toString('latin1')).split('\n');
      rest = lines.pop()!;
      for (const l of lines) take(l);
    }
    if (rest) take(rest);
    const body = gzipSync(Buffer.from(`${parts.join('\n')}\n`, 'latin1'));
    const key = `${this.key(s, q)}#${station}`;
    const whole = this.known(this.key(s, q));
    if (file.state !== 'old' && whole) try { this.store.put(key, { service: s.id, url: `${q.url.href}#${station}`, licence: s.licence }, { type: 'application/gzip', body, expiresAt: whole.expiresAt }); } catch { /* not kept */ }
    return { status: 200, type: 'application/gzip', body, state: file.state, at: file.at };
  }
}
