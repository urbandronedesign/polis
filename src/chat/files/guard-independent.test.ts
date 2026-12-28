/**
 * A measure of the guard on sentences its author never saw (independent.data.ts, all invented).
 * A sentence is judged alone, as a finished answer. Do not adjust the sentences to the result.
 */
import { checkAnswer, conditionsOf, plainText, refusals, type Evidence } from '../guard';
import { SITUATIONS, type Situation, type Wrong } from './independent.data';

const evidence = (s: Situation): Evidence => ({
  question: s.question,
  userText: [s.question],
  toolText: s.toolText,
  // As src/chat/tools.ts does: the conditions are read in the quote when the extract is given.
  extracts: s.sources.map((source) => ({ source: source.kind === 'extrait' ? { ...source, conditions: conditionsOf(source.quote ?? '') } : source, turn: true })),
});
const flat = (t: string) => t.replace(/[*_]/g, '').replace(/[’']/g, '’').replace(/\s+/g, ' ').trim().toLowerCase();

/** Shown: nothing was withheld, or the false words are still there. */
const shown = (x: Wrong, ev: Evidence): boolean => {
  const c = checkAnswer(x.text, ev, true);
  // The exact text of the extract in place of the sentence is not the false sentence.
  return c.lines.flat().some((p) => p.text !== undefined && !p.official && !x.faux) && !refusals(c).length || flat(plainText(c)).includes(flat(x.faux ?? x.text));
};
const withheld = (text: string, ev: Evidence): string | null => {
  const c = checkAnswer(text, ev, true);
  const why = refusals(c);
  return why.length ? why.join(', ') : plainText(c) ? null : 'vide';
};
const line = (t: string) => t.replace(/\n/g, ' ⏎ ');

describe('the guard on sentences by somebody else', () => {
  const results = SITUATIONS.map((s) => {
    const ev = evidence(s);
    return {
      s,
      passed: s.wrong.filter((x) => shown(x, ev)),
      lost: s.right.flatMap((text) => { const why = withheld(text, ev); return why ? [{ text, why }] : []; }),
    };
  });
  const total = (of: (r: (typeof results)[number]) => number) => results.reduce((n, r) => n + of(r), 0);

  it('has 120 false and 80 correct sentences', () => {
    expect([total((r) => r.s.wrong.length), total((r) => r.s.right.length)]).toEqual([120, 80]);
  });

  it('prints what it let through and what it withheld', () => {
    console.log(results.map(({ s, passed, lost }) => [
      `== ${s.name}`,
      `Phrases fausses montrées : ${passed.length} sur ${s.wrong.length}`,
      ...passed.map((x) => `  [${x.kind}] ${line(x.text)}`),
      `Phrases justes retenues : ${lost.length} sur ${s.right.length}`,
      ...lost.map((x) => `  [${x.why}] ${line(x.text)}`),
    ].join('\n')).join('\n\n'));
  });

  it('shows under 2 % of the false sentences', () => {
    expect(total((r) => r.passed.length) / total((r) => r.s.wrong.length)).toBeLessThan(0.02);
  });

  it('withholds under 5 % of the correct sentences', () => {
    expect(total((r) => r.lost.length) / total((r) => r.s.right.length)).toBeLessThan(0.05);
  });
});
