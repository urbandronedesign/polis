import { createServer, type Server } from 'node:http';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { openAi } from '../chat/llm';
import { dropSentence } from './conclusion';
import { look, mention, readDraft, readyToAccept, runDraft, SYSTEM, withDraft, withText, type DraftOptions } from './draft';
import { facts, nOf, NOTES } from './fixture';
import { blankConclusion } from './saved';

const options: DraftOptions = { length: 'courte', tone: 'simple', notes: true };
const list = facts();
const n = (id: string) => nOf(list, id);
const area = list.find((f) => /452/.test(f.text))!;

describe('reading the answer', () => {
  it('cuts by titles, however dressed, and leaves the greeting out', () => {
    const d = readDraft('Voici la conclusion :\n\n**Situation**\nLa parcelle mesure 452 m² [2].\n\n## 2. Les atouts\n- Voltaire est à 213 m [5].\n\nPistes pour le brief :\nÉtudier la cour [7].');
    expect(d.situation).toBe('La parcelle mesure 452 m² [2].');
    expect(d.atouts).toContain('Voltaire');
    expect(d.pistes).toContain('Étudier la cour');
    expect(JSON.stringify(d)).not.toContain('Voici');
  });
  it('reads one part alone, with or without its title', () => {
    expect(readDraft('Voltaire est à 213 m [5].', 'atouts')).toEqual({ atouts: 'Voltaire est à 213 m [5].' });
    expect(readDraft('## Atouts\nVoltaire est à 213 m [5].', 'atouts').atouts).toBe('Voltaire est à 213 m [5].');
  });
});

describe('a model server on this computer', () => {
  let server: Server;
  let url = '';
  let reply: string[] = [];
  let hang = false;
  let asked: { messages: { role: string; content: string }[]; tools?: unknown } | null = null;
  beforeAll(async () => {
    server = createServer((req, res) => {
      let body = '';
      req.on('data', (d) => { body += d; });
      req.on('end', () => {
        asked = JSON.parse(body);
        res.writeHead(200, { 'content-type': 'text/event-stream' });
        for (const content of reply) res.write(`data: ${JSON.stringify({ choices: [{ index: 0, delta: { content } }] })}\n\n`);
        if (hang) return;
        res.end(`data: ${JSON.stringify({ choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] })}\n\ndata: [DONE]\n\n`);
      });
    });
    await new Promise<void>((ok) => server.listen(0, '127.0.0.1', ok));
    url = `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`;
  });
  afterAll(() => { server.closeAllConnections(); server.close(); });
  const draft = (only?: 'atouts', signal = new AbortController().signal) => runDraft({ facts: list, options, llm: openAi(url).chat('faux-modele'), signal, only });

  it('gets the facts only, no tool, and its false sentences are refused', async () => {
    reply = [`## Situation\nLa parcelle mesure 452 m² [${area.n}]. `, `La parcelle mesure 520 m² [${area.n}]. Elle se trouve rue de Rivoli [${area.n}].\n## Contraintes\n`, `Le bâtiment peut monter à **25 m** [${area.n}]. Le quartier est agréable.\n`];
    const got = await draft();
    expect(asked!.messages.map((m) => m.role)).toEqual(['system', 'user']);
    expect(asked!.messages[0].content).toBe(SYSTEM);
    expect(asked!.tools ?? []).toEqual([]);
    expect(asked!.messages[1].content).toContain('452');
    const s = got.sections.situation!;
    expect(s.map((x) => x.refused)).toEqual([undefined, 'chiffre', expect.any(String)]);
    expect(got.sections.contraintes!.every((x) => x.refused)).toBe(true);
    const c = withDraft(blankConclusion(), got.sections, list, 'Faux modèle', '2026-12-27T10:00:00Z');
    expect(c.sections.map((x) => x.text).join(' ')).not.toMatch(/520|Rivoli|25 m|agréable/);
    expect(mention(c)).toBe('Brouillon écrit avec une IA (Faux modèle), relu par … (pas encore relu)');
  });
  it('stops a model that repeats itself, and still reads the beginning', async () => {
    reply = [`## Situation\nLa parcelle mesure 452 m² [${area.n}].\n`, ...Array.from({ length: 200 }, () => 'encore et encore. '.repeat(10))];
    const got = await draft();
    expect(got.cut).toBe(true);
    expect(got.sections.situation![0].refused).toBeUndefined();
  });
  it('says so when nothing is written, and can be stopped', async () => {
    reply = [''];
    await expect(draft()).rejects.toThrow(/rien écrit/);
    hang = true;
    const stop = new AbortController();
    setTimeout(() => stop.abort(), 100);
    await expect(draft(undefined, stop.signal)).rejects.toThrow();
    hang = false;
  });
});

describe('what is kept', () => {
  const good = `La parcelle mesure 452 m² [${area.n}].`;
  const start = withDraft(blankConclusion(), { situation: [{ text: good, cites: [area.n], doubts: [] }] }, list, 'M', '2026-12-27T10:00:00Z');
  it('must be read before it is accepted; a new draft takes the agreement away', () => {
    expect(readyToAccept(look(start, list).sections)).toBe(true);
    const done = { ...start, review: { by: 'Lina', at: '2026-12-27T11:00:00Z' } };
    expect(mention(done)).toBe('Écrit avec l’aide d’une IA (M), relu et accepté par Lina le 27/12/2026.');
    expect(withDraft(done, { situation: [{ text: good, cites: [area.n], doubts: [] }] }, list, 'M', '').review).toBeNull();
  });
  it('a person keeps their own words, never a rule without its proof', () => {
    const own = withText(start, 'atouts', 'La lumière du soir est belle ici.', list);
    const s = look(own, list).sections[1].sentences[0];
    expect(s.open).toBe(true);
    expect(look({ ...own, seen: [s.text] }, list).sections[1].sentences[0].open).toBe(false);
    const bad = withText(start, 'contraintes', 'La hauteur maximale est de 25 m.', list);
    const b = look(bad, list).sections[2].sentences[0];
    expect(look({ ...bad, seen: [b.text] }, list).sections[2].sentences[0].open).toBe(true);
  });
  it('a rule that is no longer retained is refused again', () => {
    const rule = list.find((f) => f.rule)!;
    const c = withText(start, 'contraintes', `Vous avez retenu une hauteur maximale de 18 m [${rule.n}].`, list);
    expect(look(c, facts({}, [])).sections[2].sentences[0].refused).toBeTruthy();
  });
  it('without the notes, none of their words leave', () => {
    const bare = facts({}, undefined, null).map((f) => f.text).join(' ');
    for (const x of [...NOTES.notes, ...NOTES.points]) expect(bare).not.toContain(x.text);
    expect(n('zone')).toBeGreaterThan(0);
  });
});

it('takes one sentence out', () => {
  expect(dropSentence('Un fait [1]. Deux faits [2, 3]. Trois.', 'Deux faits [2, 3].')).toBe('Un fait [1]. Trois.');
  expect(dropSentence('- Un  fait [1]\n- Deux faits.', 'Un fait [1].')).toBe('- Deux faits.');
  expect(dropSentence('Un fait.', 'Absente.')).toBe('Un fait.');
});
