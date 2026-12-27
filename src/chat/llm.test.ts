import { baseUrl, isPrivateAddress } from './address';
import { collector, httpError, splitThinking, sseReader } from './llm';

describe('address', () => {
  it('accepts what people paste and keeps the version path', () => {
    expect(baseUrl('192.168.1.20:8000')).toBe('http://192.168.1.20:8000/v1');
    expect(baseUrl('http://pc:11434/')).toBe('http://pc:11434/v1');
    expect(baseUrl(' http://pc/llm/v1/chat/completions ')).toBe('http://pc/llm/v1');
    expect(baseUrl('localhost:1234/v1')).toBe('http://localhost:1234/v1');
  });
  it('refuses the rest', () => {
    for (const bad of ['', 'file:///etc/passwd', 'http://user:pw@pc', 'http://pc/v1?key=x']) expect(baseUrl(bad)).toBeNull();
  });
  it('tells a private address from a public one', () => {
    for (const a of ['http://localhost:1/v1', 'http://10.0.0.4/v1', 'http://172.20.1.1/v1', 'http://atelier/v1', 'http://gpu.local/v1']) expect(isPrivateAddress(a)).toBe(true);
    for (const a of ['https://api.example.com/v1', 'http://172.40.1.1/v1', 'http://8.8.8.8/v1']) expect(isPrivateAddress(a)).toBe(false);
  });
});

describe('stream', () => {
  it('reads events whatever the slicing', () => {
    const raw = ': ping\r\n\r\ndata: {"a":"é"}\r\n\r\ndata: x\ndata: y\n\ndata: [DONE]\n\n';
    for (const size of [1, 2, 3, 7, 1000]) {
      const read = sseReader();
      const out: string[] = [];
      for (let i = 0; i < raw.length; i += size) out.push(...read(raw.slice(i, i + size)));
      expect(out).toEqual(['{"a":"é"}', 'x\ny', '[DONE]']);
    }
  });

  it('joins the pieces of several tool calls', () => {
    const c = collector();
    c.add({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'a', function: { name: 'regles_plu', arguments: '{"re' } }] } }] });
    c.add({ choices: [{ delta: { tool_calls: [{ index: 1, id: 'b', function: { name: 'donnees_site', arguments: '' } }] } }] });
    c.add({ choices: [{ delta: { tool_calls: [{ index: 0, function: { arguments: 'gle":"ces"}' } }] } }] });
    c.add({ choices: [{ delta: {}, finish_reason: 'tool_calls' }] });
    c.add({ choices: [] });
    expect(c.done().toolCalls.map((t) => [t.id, t.function.name, t.function.arguments])).toEqual([['a', 'regles_plu', '{"regle":"ces"}'], ['b', 'donnees_site', '{}']]);
  });

  it('copes with servers that give no index and no id', () => {
    const c = collector();
    c.add({ choices: [{ delta: { tool_calls: [{ function: { name: 'x', arguments: { n: 1 } } }] } }] });
    c.add({ choices: [{ delta: { tool_calls: [{ function: { name: 'y', arguments: '{}' } }] } }] });
    const calls = c.done().toolCalls;
    expect(calls.map((t) => t.function)).toEqual([{ name: 'x', arguments: '{"n":1}' }, { name: 'y', arguments: '{}' }]);
    expect(new Set(calls.map((t) => t.id)).size).toBe(2);
  });

  it('throws on an error sent inside the stream', () => {
    expect(() => collector().add({ error: { message: 'boom' } })).toThrow(/boom/);
  });
});

describe('thinking', () => {
  it('keeps it out of the answer', () => {
    expect(splitThinking('<think>12 m ?</think>\n\nBonjour')).toEqual({ answer: 'Bonjour', thinking: false });
    expect(splitThinking('je réfléchis</think>Bonjour').answer).toBe('Bonjour');
    expect(splitThinking('<think>encore')).toEqual({ answer: '', thinking: true });
    expect(splitThinking('Oui <thi').answer).toBe('Oui ');
    expect(splitThinking('2 < 3').answer).toBe('2 < 3');
  });
  it('reads both field names used by servers', () => {
    for (const delta of [{ reasoning_content: 'hm' }, { reasoning: 'hm' }]) {
      const c = collector();
      c.add({ choices: [{ delta }] });
      expect(c.progress()).toEqual({ content: '', thinking: true });
      c.add({ choices: [{ delta: { content: 'Oui' } }] });
      expect(c.progress()).toEqual({ content: 'Oui', thinking: false });
    }
  });
});

it('recognises a model or a server without tools', () => {
  expect(httpError(400, 'registry.ollama.ai/library/gemma3:4b does not support tools').kind).toBe('no-tools');
  expect(httpError(400, '"auto" tool choice requires --enable-auto-tool-choice and --tool-call-parser to be set').kind).toBe('no-tools');
  expect(httpError(500, 'tools param requires --jinja flag').kind).toBe('no-tools');
  expect(httpError(401, '').kind).toBe('auth');
  expect(httpError(404, 'The model `x` does not exist.').kind).toBe('model');
  expect(httpError(400, "This model's maximum context length is 4096 tokens").kind).toBe('context');
  expect(httpError(500, 'oops').kind).toBe('server');
});
