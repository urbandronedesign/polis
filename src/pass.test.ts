import { withKey } from './pass';

const PAGE = 'http://localhost:5173/';
function make(answers: ('ok' | 'closed')[]) {
  const sent: [string, string | null][] = [];
  let left = 0;
  const real = (async (input: RequestInfo | URL, init?: RequestInit) => {
    sent.push([input instanceof Request ? input.url : String(input), new Headers(init?.headers).get('X-Polis-Page')]);
    return new Response(null, { headers: answers.shift() === 'closed' ? { 'X-Polis-Session': 'closed' } : {} });
  }) as typeof fetch;
  return { fetch: withKey(real, PAGE, () => 'KEY', () => left++), sent, left: () => left };
}

it('goes to /api of this page, and nowhere else', async () => {
  const t = make([]);
  const urls: (string | URL | Request)[] = ['/api/lab', '/api/geocode/x?q=1', `${PAGE}api/lab`, new Request(`${PAGE}api/lab`), new URL('/api/lab', PAGE), '/api?x', '/apis', '/plan.md', 'http://localhost:5174/api/lab', 'http://127.0.0.1:5173/api/lab', 'https://opendata.paris.fr/api/explore', '//evil.example/api/x', 'blob:http://localhost:5173/api/x', 'data:,x'];
  for (const u of urls) await t.fetch(u);
  expect(t.sent.map(([, k]) => k)).toEqual([...Array<string>(6).fill('KEY'), ...Array<null>(8).fill(null)]);
});

it('keeps the headers and the body of the request', async () => {
  let got: RequestInit | undefined;
  await withKey((async (_u: unknown, i?: RequestInit) => { got = i; return new Response(); }) as typeof fetch, PAGE, () => 'KEY', () => {})('/api/x', { method: 'POST', body: 'b', headers: { 'Content-Type': 'text/plain' } });
  expect([got?.method, got?.body, (got?.headers as Headers).get('content-type')]).toEqual(['POST', 'b', 'text/plain']);
});

it('leads to the opening page only when the first answer is a refusal', async () => {
  const a = make(['closed']);
  await a.fetch('/api/lab');
  expect(a.left()).toBe(1);
  const b = make(['ok', 'closed']); // Polis started again while someone was working
  await b.fetch('/api/lab');
  await b.fetch('/api/lab');
  expect(b.left()).toBe(0);
});
