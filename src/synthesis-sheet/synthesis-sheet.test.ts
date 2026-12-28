import type { Item } from '../fielddata/model';
import { facts, NOTES } from '../document/fixture';
import { rawParts, readParts } from '../project/parts';
import { BOARD, comparedBoard, lettered, lines, synthesisBoard, written, type BoardOptions } from './board';
import { blankSynthesis, COLUMNS, isBlank, loadSynthesis, MAX_TEXT, readSynthesis, saveSynthesis, sentencesFor, SUBJECTS, synthesisKey, unproven, unreadable, type Link, type Synthesis } from './model';
import { toObservations } from './observations';
import { synthesisPart } from './part';

const link = (o: Partial<Link> = {}): Link => ({ kind: 'fait', id: 'soleil-hiver', label: 'Soleil d’hiver', text: 'Le 21 décembre, le soleil de midi est à 18° de hauteur.', source: 'Calcul de Polis', date: '', ...o });
function full(text = 'La cour au sud reçoit le soleil toute l’année.', links = [link()]): Synthesis {
  const s = blankSynthesis();
  s.author = 'Camille';
  for (const { id } of COLUMNS) for (const e of s.entries[id]) { e.text = text; e.links = structuredClone(links); }
  for (const { id } of SUBJECTS) s.compared[id] = { before: text, shownAt: '2026-12-27T10:00:00.000Z', after: text, links: structuredClone(links) };
  return s;
}
const store = (room = Infinity) => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { if (v.length > room) throw new DOMException('full', 'QuotaExceededError'); m.set(k, v); }, removeItem: (k: string) => void m.delete(k), key: (i: number) => [...m.keys()][i] ?? null, get length() { return m.size; }, clear: () => m.clear() } as Storage;
};
const board = (s: Synthesis, o: Partial<BoardOptions> = {}): BoardOptions => ({ synthesis: s, parcelId: '75111000CV0042', place: '93 rue Sedaine', parcel: [{ ring: [[-10, -20], [10, -20], [10, 20], [-10, 20]], holes: [] }], scale: 500, data: null, where: new Map(), facts: {}, day: '27/12/2026', ...o });
const texts = (svg: string) => [...svg.matchAll(/<text x="([\d.-]+)" y="([\d.-]+)" font-size="([\d.]+)"([^>]*)>([^<]*)</g)].map((m) => ({ x: +m[1], y: +m[2], s: +m[3], t: m[5] }));

describe('synthesis file', () => {
  it('comes back the same through the project file', () => {
    const s = full();
    expect(readSynthesis(JSON.parse(JSON.stringify(s)))).toEqual(s);
    const read = readParts([{ name: 'synthese', version: 1, data: s }], [synthesisPart]);
    expect(read.parts[0].data).toEqual(s);
    expect(JSON.parse(rawParts('P', read.parts, [synthesisPart])[synthesisKey('P')]!)).toEqual(s);
  });
  it('keeps only known, checked fields of a hostile file, and reads its own result to the same', () => {
    for (const v of [null, 3, 'x', [], {}, { version: 2 }, { version: '1' }]) expect(readSynthesis(v)).toBeNull();
    const evil = JSON.parse(`{"version":1,"author":"a\\u202eb\\u0000c${'x'.repeat(300)}","__proto__":{"polluted":1},"extra":1,"entries":{"__proto__":{"x":1},"forces":[{"text":"${'é'.repeat(9000)}\\ud83d","links":[{"kind":"regle","id":"a","text":"t","source":"s"},{"kind":"fait","id":"a","text":"sans source"},${Array(200).fill('{"kind":"fait","id":"b","text":"<img src=x onerror=alert(1)>","source":"s","label":7}').join()}]},7,null,{"text":"quatrième"}],"contraintes":"x"},"compared":{"soleil":{"before":{},"shownAt":"hier","after":5,"links":"x"},"vent":{"shownAt":"9999-99-99T99:99:99Z"}}}`);
    const s = readSynthesis(evil)!;
    expect(Object.keys(s).sort()).toEqual(['author', 'compared', 'entries', 'version']);
    expect(s.author).toHaveLength(40);
    expect(s.author).not.toMatch(/[\u0000\u202e]/);
    expect(s.entries.forces).toHaveLength(3);
    expect(s.entries.forces[0].text).toHaveLength(MAX_TEXT);
    expect(s.entries.forces[0].links).toHaveLength(1);
    expect(s.entries.contraintes.every((e) => !e.text)).toBe(true);
    expect([s.compared.soleil.shownAt, s.compared.vent.shownAt]).toEqual([null, null]);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(readSynthesis(JSON.parse(JSON.stringify(s)))).toEqual(s);
    expect(synthesisBoard(board(s))).not.toContain('<img');
  });
  it('fits in the room kept for it even at its fullest', () => {
    const s = full('"'.repeat(MAX_TEXT), ['a', 'b', 'c'].map((id) => link({ id, text: 'x'.repeat(9000), source: '"'.repeat(900) })));
    expect(JSON.stringify(readSynthesis(s)).length).toBeLessThan(synthesisPart.maxText);
  });
  it('stores, says when the browser is full, and says when what is there cannot be read', () => {
    const at = store();
    expect(loadSynthesis('P', at)).toBeNull();
    expect(saveSynthesis('P', full(), at)).toBe(true);
    expect(loadSynthesis('P', at)).toEqual(full());
    expect(unreadable('P', at)).toBe(false);
    saveSynthesis('P', blankSynthesis(), at);
    expect(at.getItem(synthesisKey('P'))).toBeNull();
    at.setItem(synthesisKey('P'), '{"version":1,');
    expect(loadSynthesis('P', at)).toBeNull();
    expect(unreadable('P', at)).toBe(true);
    expect(saveSynthesis('P', full(), store(10))).toBe(false);
  });
  it('gives the brief the student’s own words and nothing else', () => {
    expect(sentencesFor(blankSynthesis())).toBe('');
    const s = blankSynthesis();
    s.entries.forces[1] = { text: 'Cour\ncalme', links: [link()] };
    s.entries.questions[0].text = 'Qui passe le soir ?';
    expect(sentencesFor(s)).toBe('Forces :\n- Cour calme\n\nQuestions :\n- Qui passe le soir ?');
    expect(isBlank(s)).toBe(false);
  });
});

describe('boards', () => {
  const longest = 'Une phrase assez longue pour remplir la case, avec des mots de toutes les tailles et quelques accents. '.repeat(3).slice(0, MAX_TEXT);
  const heavy = full(longest, ['a', 'b', 'c'].map((id) => link({ kind: 'observation', id, text: longest + longest, date: '27/12/2026 à 10:30' })));
  it('keeps every word of the student and stays in the page at its fullest', () => {
    for (const s of [full(), heavy, blankSynthesis()]) for (const svg of [synthesisBoard(board(s)), comparedBoard(board(s, { facts: { soleil: [{ text: longest, source: 'x' }, { text: longest, source: 'x' }, { text: longest, source: 'x' }] } }))]) {
      for (const t of texts(svg)) expect(t.x >= 10 && t.x < BOARD.w && t.y > 5 && t.y <= BOARD.h - 8, `${t.t} ${t.x} ${t.y}`).toBe(true);
      const joined = texts(svg).map((t) => t.t).join(' ').replace(/[\u00a0\u202f]/g, ' ').replace(/\s+/g, ' ');
      if (!isBlank(s)) expect(joined).toContain(s.entries.forces[0].text.trim());
    }
    // Three cards, each inside its own height (their numbers, not the letters, are 5 mm high).
    const ys = texts(synthesisBoard(board(heavy))).filter((t) => t.x > 204 && t.x < 215);
    const starts = texts(synthesisBoard(board(heavy))).filter((t) => t.s === 5 && /^[123]$/.test(t.t)).map((t) => t.y).slice(0, 3);
    expect(starts).toHaveLength(3);
    expect(Math.max(...ys.filter((t) => t.y < starts[1] - 4).map((t) => t.y))).toBeLessThan(starts[1] - 5.4);
    // Can still be read on an A3.
    expect(Math.min(...texts(synthesisBoard(board(heavy))).map((t) => t.s))).toBeGreaterThanOrEqual(1.5);
  });
  it('quotes a rule whole, or sends to the document', () => {
    const f = facts({}, undefined, null).find((x) => x.kind === 'regle')!;
    const l = link({ id: f.id, label: f.label, text: f.text, source: f.source });
    const read = (s: Synthesis) => texts(synthesisBoard(board(s))).map((t) => t.t).join(' ').replace(/[\u00a0\u202f]/g, ' ');
    expect(read(full('Hauteur limitée.', [l]))).toContain('sauf en secteur UGb où elle est de 12 mètres. »');
    const long = read(full(longest, ['regle-a', 'regle-b', 'regle-c'].map((id) => ({ ...l, id, text: f.text.replace('Citation : «', `Citation : « ${'mot '.repeat(500)}`) }))));
    expect(long).toContain('Citation à lire en entier dans le document officiel');
    expect(long).not.toMatch(/mot mot[^»]*…/);
  });
  it('names observations by letters on the plan and beside their sentence, and says which have no place', () => {
    const s = blankSynthesis();
    s.entries.forces[0].links = [link({ kind: 'observation', id: 'a' }), link({ kind: 'observation', id: 'b' })];
    s.entries.forces[1].links = [link({ kind: 'observation', id: 'a' }), link({ kind: 'observation', id: 'c' })];
    expect([...lettered(s)]).toEqual([['a', 'A'], ['b', 'B'], ['c', 'C']]);
    const svg = synthesisBoard(board(s, { where: new Map([['a', [0, 0]], ['b', [1, 0]]]) }));
    const said = texts(svg).map((t) => t.t).join(' ').replace(/\u00a0/g, ' ');
    expect(said).toContain('Hors du plan ou sans lieu : C.');
    expect(said).toContain('Fond non récupéré : bâtiments, rues, eau');
    expect((svg.match(/fill-opacity="0.85"/g) ?? [])).toHaveLength(6);
  });
  it('cuts a word longer than the line instead of letting it out', () => {
    expect(lines('W'.repeat(50), 4, 40).every((l) => l.length <= 10)).toBe(true);
    expect(lines('a'.repeat(50), 4, 40).join('')).toBe('a'.repeat(50));
  });
  it('never gives Polis’s answer before the box is opened', () => {
    const s = blankSynthesis();
    s.compared.soleil.before = 'Au sud';
    const svg = comparedBoard(board(s, { facts: { soleil: [{ text: 'REPONSE', source: 'x' }] } }));
    expect(svg).not.toContain('REPONSE');
    s.compared.soleil.shownAt = '2026-12-27T10:00:00.000Z';
    expect(comparedBoard(board(s, { facts: { soleil: [{ text: 'REPONSE', source: 'x' }] } }))).toContain('REPONSE');
  });
});

describe('what a hand or a file can put in a box', () => {
  const wide = (t: string) => [...t].reduce((w, c) => w + (/[WM@%…]/.test(c) ? 0.95 : /[A-Z]/.test(c) ? 0.66 : /[ .,;:'’ijl|]/.test(c) ? 0.28 : 0.53), 0);
  const nasty: [string, string][] = [['140 breaks', 'a\n'.repeat(140)], ['30 short lines', Array.from({ length: 30 }, (_, i) => `mot ${i}`).join('\n')], ['only breaks and a word', `${'\n'.repeat(200)}fin`], ['280 W', 'W'.repeat(280)], ['W in words', 'WWWWWWWWWWWWWWWW '.repeat(16)], ['emoji', '🌳'.repeat(140)], ['chinese', '建'.repeat(280)]];
  for (const [name, text] of nasty) it(`stays in its own box: ${name}`, () => {
    const s = readSynthesis(JSON.parse(JSON.stringify(full(text.slice(0, MAX_TEXT), ['a', 'b', 'c'].map((id) => link({ kind: 'observation', id, text: text.slice(0, 1000), source: 'W'.repeat(240) }))))))!;
    for (const { id } of COLUMNS) for (const e of s.entries[id]) e.why = text.slice(0, 120);
    const colW = (BOARD.w - 12 - 198 - 12) / 3;
    const first = synthesisBoard(board(s));
    const marks = texts(first).filter((t) => t.s === 5 && /^[123]$/.test(t.t)).slice(0, 3).map((t) => t.y);
    for (const t of texts(first).filter((t) => t.x > 200 && t.y > 45 && t.y < 280)) {
      const c = Math.floor((t.x - 198) / (colW + 6));
      expect(t.x + wide(t.t) * t.s, t.t).toBeLessThanOrEqual(198 + c * (colW + 6) + colW + 3.2);
      const row = marks.filter((y) => y - 6 <= t.y).length;
      if (row < 3) expect(t.y, `${name}: into the next card`).toBeLessThan(marks[row] - 5.4 - 1);
      expect(t.y).toBeLessThan(BOARD.h - 19);
    }
    const second = comparedBoard(board(s));
    const rowH = (BOARD.h - 20 - 34 - 8) / 4;
    for (const t of texts(second).filter((t) => t.x > 60 && t.y > 43 && t.y < 280)) expect(t.y, name).toBeLessThan(42 + Math.ceil((t.y - 42) / rowH) * rowH);
    expect(Math.max(...texts(second).map((t) => t.y))).toBeLessThanOrEqual(BOARD.h - 8);
  });
  it('keeps the line breaks when there is room, and writes large when there is a lot', () => {
    const s = blankSynthesis();
    s.entries.forces[0].text = 'La cour\nest calme';
    const t = texts(synthesisBoard(board(s))).filter((x) => /cour|calme/.test(x.t));
    expect(t.map((x) => x.t)).toEqual(['La cour', 'est calme']);
    expect(t[0].s).toBeCloseTo(6, 1);
    s.entries.forces[1].text = 'mot '.repeat(40).trim();
    const sizes = texts(synthesisBoard(board(s))).filter((x) => /cour|^mot/.test(x.t)).map((x) => x.s);
    expect(new Set(sizes).size).toBe(1);
  });
});

describe('proof and prediction', () => {
  it('leaves a line to prove or to find out, and counts what has no proof', () => {
    const s = blankSynthesis();
    expect(unproven(s)).toBe(0);
    s.entries.forces[0].text = 'Calme';
    s.entries.contraintes[0] = { text: 'Bruyant', links: [link()], why: 'La rue passe devant.' };
    s.entries.questions[0].text = 'Qui passe le soir ?';
    expect(unproven(s)).toBe(1);
    const said = texts(synthesisBoard(board(s))).map((t) => t.t).join(' ').replace(/[\u00a0]/g, ' ');
    expect(said.match(/À prouver/g)).toHaveLength(1);
    expect(said).toContain('Ce que cela montre ici : La rue passe devant.');
    expect(said).toContain('Comment le savoir ?');
    expect(said).not.toContain('Sans source');
  });
  it('says no more than what is known of a prediction', () => {
    const at = '2026-12-27T10:00:00.000Z';
    expect(written({ before: 'Sud', shownAt: at }, true)).toMatch(/^Gardée le 27 décembre à \d\d:00\.$/);
    expect(written({ before: 'Sud', shownAt: at, blind: true }, true)).toContain('chiffres de Polis cachés');
    expect(written({ before: 'Sud', shownAt: at, blind: false }, true)).toContain('étaient visibles');
    expect(written({ before: 'Beaucoup', shownAt: at, blind: false }, false)).not.toContain('chiffres');
    expect(written({ before: ' ', shownAt: at }, true)).toBe('Pas de prévision.');
    expect(comparedBoard(board(full()))).not.toContain('avant d’ouvrir');
  });
  it('reads older files, without the new fields, to the same', () => {
    const old = full();
    const again = readSynthesis(JSON.parse(JSON.stringify(old)))!;
    expect(again).toEqual(old);
    expect('why' in again.entries.forces[0] || 'blind' in again.compared.soleil).toBe(false);
    const s = readSynthesis({ ...old, entries: { forces: [{ text: 'a', links: [], why: 7 }, { text: 'a', links: [], why: 'z'.repeat(900) }] }, compared: { vent: { before: 'x', blind: 'oui' } } })!;
    expect(s.entries.forces[0].why).toBeUndefined();
    expect(s.entries.forces[1].why).toHaveLength(120);
    expect(s.compared.vent.blind).toBeUndefined();
  });
  it('has nothing to open where Polis has no answer', () => {
    const svg = comparedBoard(board(blankSynthesis()));
    expect(svg.match(/Case pas encore ouverte/g)).toHaveLength(2);
  });
});

describe('what is offered', () => {
  it('finds the facts of each subject under the names Polis gives them', () => {
    const ids = facts({}, undefined, NOTES).map((f) => f.id);
    const of = (id: string) => ids.filter((x) => SUBJECTS.find((s) => s.id === id)!.facts.test(x));
    expect(of('soleil')).toEqual(['soleil-hiver', 'soleil-ete', 'ombre', 'jour-hiver', 'jour-ete']);
    expect(of('vent')).toEqual(['vent']);
    expect(of('heures')).toEqual([]);
    expect(SUBJECTS[2].facts.test('vu-bruit-lden')).toBe(true);
  });
  it('leaves out predictions and what must not be shared', () => {
    const item = (o: Partial<Item>): Item => ({ id: 'a', kind: 'note', title: 'Mur', text: 'Brique', where: { at: [2.38, 48.85], how: 'main', error: null }, tags: {}, ...o });
    const got = toObservations([item({ time: '2026-12-27T10:31:05', author: 'Lou' }), item({ id: 'b', before: true }), item({ id: 'c', hidden: true }), item({ id: 'd', kind: 'entretien' }), item({ id: 'e', kind: 'comptage', text: '', where: null, count: { minutes: 5, by: [{ name: 'à pied', n: 12 }, { name: 'à vélo', n: 3 }] } })]);
    expect(got.held).toBe(2);
    expect(got.list).toEqual([
      { id: 'a', label: 'Mur', text: 'Brique', day: '2026-12-27', hour: '10:31', author: 'Lou', lon: 2.38, lat: 48.85 },
      { id: 'e', label: 'Mur', text: 'Compté sur place : 15 en 5 min (à pied 12, à vélo 3)' },
    ]);
  });
});
