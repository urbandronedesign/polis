/**
 * The page's end of the connection to Claude (server/mcp.ts): runs the tools Claude asks for on the
 * open project and sends the answers back. Nothing is opened while the connection is off.
 */

import type { McpCall, McpState } from '../../server/mcp';
import { LlmError, request } from './llm';
import { sentOut, withSources, type ToolHost } from './mcp';

export { withSources };

export const mcpState = async (): Promise<McpState> => (await request('/api/mcp', {})).json() as Promise<McpState>;
export const setMcp = async (change: { on?: boolean; edit?: boolean }): Promise<McpState> => {
  const s = (await (await request('/api/mcp', { method: 'PUT', body: JSON.stringify(change) })).json()) as McpState;
  window.dispatchEvent(new Event('polis:mcp'));
  return s;
};

/** An EventSource and a download cannot carry the page's key (src/pass.ts): their address gets a ticket, good once. */
export async function withTicket(path: string): Promise<string> {
  const { ticket } = (await (await request(`/api/ticket?for=${encodeURIComponent(path.split('?')[0])}`, {})).json()) as { ticket: string };
  return `${path}${path.includes('?') ? '&' : '?'}ticket=${ticket}`;
}

/** The calls now running, by the signal that stops them: it is all a tool knows of its caller. */
const calls = new WeakMap<AbortSignal, McpCall>();
/** The name the program gives itself. Nothing proves it. */
export const askedBy = (signal: AbortSignal): string => calls.get(signal)?.client ?? '';
/** Asked by a program outside Polis, not by the bar. */
export const fromOutside = (signal: AbortSignal): boolean => calls.has(signal);
/** The person clicked: false when the time was up, and Claude already knows that nothing is done. */
export async function acceptCall(signal: AbortSignal): Promise<boolean> {
  const c = calls.get(signal);
  if (!c || signal.aborted) return false;
  const res = await request('/api/mcp/accept', { method: 'POST', body: JSON.stringify({ id: c.id }) }).then((r) => r.json() as Promise<{ taken?: boolean }>).catch(() => null);
  return res?.taken === true && !signal.aborted;
}

export interface BridgeEvents {
  state(s: McpState | null): void;
  /** A call began, then ended. */
  call(title: string, client: string, done: 'running' | 'ok' | 'failed'): void;
}

export function startBridge(host: ToolHost, events: BridgeEvents): void {
  const page = crypto.randomUUID();
  const running = new Map<string, AbortController>();
  let stream: EventSource | null = null;
  let checking = false;

  const post = (path: string, body: object) => request(`/api/mcp/${path}`, { method: 'POST', body: JSON.stringify(body) }).catch(() => {});
  const run = async (c: McpCall) => {
    const { id, name, args, client } = c;
    const stop = new AbortController();
    running.set(id, stop);
    calls.set(stop.signal, c);
    const out = sentOut(name, args);
    const title = `${host.tools.find((t) => t.spec.function.name === name)?.title ?? name}${out ? ` (${out})` : ''}`;
    events.call(title, client, 'running');
    const r = await host.call(name, args, stop.signal);
    running.delete(id);
    events.call(title, client, r.failed ? 'failed' : 'ok');
    if (!stop.signal.aborted) await post('result', { id, text: withSources(r), failed: r.failed });
  };
  const close = () => {
    stream?.close();
    stream = null;
    for (const c of running.values()) c.abort();
    running.clear();
  };
  const later = (ms: number) => window.setTimeout(() => void check(), ms);
  const check = async () => {
    if (checking) return void later(500);
    checking = true;
    try {
      const s = await mcpState();
      if (!s.on) {
        close();
        return events.state(s);
      }
      if (!stream) listen(await withTicket(`/api/mcp/events?page=${page}`));
    } catch (e) {
      // A shared Polis has no such connection; one that is starting again will answer soon.
      close();
      events.state(null);
      if (e instanceof LlmError && e.kind === 'unreachable') later(3000);
    } finally {
      checking = false;
    }
  };
  const listen = (url: string) => {
    stream = new EventSource(url);
    stream.addEventListener('state', (e) => events.state(JSON.parse(e.data as string) as McpState));
    stream.addEventListener('call', (e) => void run(JSON.parse(e.data as string) as McpCall));
    stream.addEventListener('cancel', (e) => running.get((JSON.parse(e.data as string) as { id: string }).id)?.abort());
    stream.addEventListener('error', () => {
      // Left alone, the browser would try again with the same ticket. Refused: switched off elsewhere.
      const refused = stream?.readyState === EventSource.CLOSED;
      close();
      later(refused ? 5000 : 1000);
    });
  };
  // With two windows open, Claude works in the one last looked at.
  window.addEventListener('focus', () => { if (stream) void post('here', { page }); });
  window.addEventListener('polis:mcp', () => void check());
  void check();
}
