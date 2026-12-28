import { checkAnswer } from './guard';
import { kept, newTalk, readTalk, titleOf, wordsOf, type SavedTurn, type Talk } from './history';
import { goOn } from './reopen';
import { mayRead, runTurn } from './loop';
import type { ChatSource } from './tools';

const PARCEL = '75111 AB 0012';
const extract: ChatSource = { kind: 'extrait', parcelId: PARCEL, label: 'Hauteur', article: '10', page: 4, quote: 'La hauteur maximale des constructions est de 18 mètres.', before: 'texte du modèle seulement' };
const turn = (more: Partial<SavedTurn> = {}): SavedTurn => ({
  at: '2026-12-27T15:00:00.000Z', parcel: PARCEL, question: 'Quelle hauteur ?', method: '', files: [], by: 'Qwen', steps: ['Règles du PLU'], notes: [],
  checked: { lines: [[{ text: 'La hauteur maximale est de 18 m (article 10).' }, { refused: 'regle' }]], cited: kept([extract]), conditions: [], files: [] }, sources: kept([extract]), rule: { extracts: kept([extract]), missing: [] }, ...more,
});
const talk = (...turns: SavedTurn[]): Talk => ({ ...newTalk(), parcel: PARCEL, readers: ['server|a'], turns });

it('comes back as it was saved, without the text meant for the model', () => {
  const t = talk(turn());
  expect(readTalk(JSON.stringify(t))).toEqual(t);
  expect(JSON.stringify(t)).not.toContain('texte du modèle seulement');
  expect(titleOf(t)).toBe('Quelle hauteur ?');
  expect(wordsOf(t)).toContain('la hauteur maximale est de 18 m');
});
it('takes nothing it does not know', () => {
  const t = JSON.parse(JSON.stringify(talk(turn())));
  t.turns[0].checked.lines[0].push({ text: 5 }, { refused: 'constructor' }, { refused: 'regle', text: 'phrase retirée' });
  t.turns[0].sources.push({ kind: 'autre', label: 'x' }, null);
  t.turns.push({ at: 'hier' });
  t.project = '../../x';
  const r = readTalk(JSON.stringify(t))!;
  expect(r.turns).toHaveLength(1);
  expect(r.turns[0].checked.lines[0]).toEqual([...turn().checked.lines[0], { refused: 'regle' }]);
  expect(r.turns[0].sources).toHaveLength(1);
  expect(r.project).toBeNull();
  for (const bad of ['', 'null', '[]', '{"v":2,"turns":[]}', '{"v":1,"turns":[{}]}']) expect(readTalk(bad)).toBeNull();
});
it('goes on without its old extracts: a rule said again is withheld until it is read again', async () => {
  const c = goOn(talk(turn({ files: ['brief.pdf'] })));
  expect([c.sources, c.toolText, c.files]).toEqual([[], [], []]);
  expect(c.messages[0].content).toContain('27 décembre 2026');
  expect(c.messages[0].content).toContain('numéros PJ ne valent plus');
  const r = await runTurn({
    conversation: c, question: 'Rappelle-moi la hauteur maximale.', to: 'server|a', parcelId: () => PARCEL, signal: new AbortController().signal,
    host: { tools: [], call: async () => { throw new Error('aucun'); } } as never,
    llm: async () => ({ content: 'La hauteur maximale est de 18 m (article 10).', toolCalls: [], finish: 'stop' }) as never,
    events: { progress() {}, toolStart() {}, toolEnd() {} },
  });
  expect(r.checked.lines.flat().every((p) => p.refused)).toBe(true);
  // The very same sentence stood when its extract was read for the question.
  const then = checkAnswer('La hauteur maximale est de 18 m (article 10).', { question: 'Quelle hauteur ?', userText: ['Quelle hauteur ?'], toolText: [], extracts: [{ source: extract, turn: true }] }, true);
  expect(then.lines.flat().some((p) => p.text)).toBe(true);
});
it('asks again before another model gets it, and stays strict after a file or the notes', () => {
  const c = goOn({ ...talk(turn()), joined: true, own: true });
  expect([mayRead(c, 'server|a'), mayRead(c, 'anthropic')]).toEqual([true, false]);
  expect([c.joined, c.ownText.length]).toEqual([true, 1]);
});
