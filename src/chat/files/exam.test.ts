/**
 * The guard ALONE. In the chat, the model then reads each sentence again (../secondCheck.ts), which no test here can do.
 * Four sets of 100 false and 100 right sentences, written without having read the guard. The scores are locked: they may only improve.
 * A and B were read while the guard was corrected. C was run once and never used to correct it: it is the honest measure.
 * TARGET NOT MET: 2 false sentences shown and 5 right ones withheld, out of 100. After a change guided by C, write a new set.
 */
import { checkAnswer, conditionsOf, plainText, refusals, type Evidence } from '../guard';
import * as a from './exam-a.data';
import * as b from './exam-b.data';
import * as c from './exam-c.data';
import * as d from './exam-d.data';
import type { Situation } from './independent.data';

const flat = (t: string) => t.replace(/[*_]/g, '').replace(/[’']/g, '’').replace(/\s+/g, ' ').trim().toLowerCase();
const evidence = (s: Situation): Evidence => ({
  question: s.question, userText: [s.question], toolText: s.toolText,
  extracts: s.sources.map((source) => ({ source: source.kind === 'extrait' ? { ...source, conditions: conditionsOf(source.quote ?? '') } : source, turn: true })),
});

it.each<[string, Situation[], number, number]>([['A', a.SITUATIONS, 0, 8], ['B', b.SITUATIONS, 2, 18], ['C, never used to correct', c.SITUATIONS, 10, 20], ['D, never used to correct the guard', d.SITUATIONS, 16, 20]])('exam %s', (name, situations, maxShown, maxWithheld) => {
  const shown: string[] = [];
  const withheld: string[] = [];
  let [wrong, right] = [0, 0];
  for (const s of situations) {
    const ev = evidence(s);
    wrong += s.wrong.length;
    right += s.right.length;
    for (const x of s.wrong) {
      const r = checkAnswer(x.text, ev, true);
      // The exact text of an extract in its place is no false sentence, nor is a heading left without its value.
      if ((!x.faux && r.lines.flat().some((p) => p.text !== undefined && !p.official) && !/:\s*$/.test(plainText(r).trim())) || flat(plainText(r)).includes(flat(x.faux ?? x.text))) shown.push(x.text);
    }
    for (const t of s.right) { const r = checkAnswer(t, ev, true); if (refusals(r).length || !plainText(r)) withheld.push(t); }
  }
  if (process.env.SHOW) console.log(`${name}\nFALSE shown:\n${shown.join('\n')}\nRIGHT withheld:\n${withheld.join('\n')}`);
  expect([wrong, right]).toEqual([100, 100]);
  expect(shown.length).toBeLessThanOrEqual(maxShown);
  expect(withheld.length).toBeLessThanOrEqual(maxWithheld);
});
