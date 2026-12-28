/** Ways a wrong rule could pass the checks: each was found by a review, and shown before it was fixed. */
import { deflateSync } from 'node:zlib';
import { checkAnswer, checkSentence, plainText, type Evidence } from '../guard';
import { addLesson, lessons } from '../lessons';
import { draftsOnlyIf, keepsDrawing } from '../leave';
import { clearChat, onClearChat } from '../clear';
import { newConversation, runTurn } from '../loop';
import { connectPolis, plainAddress, sentOut } from '../mcp';
import type { Answer } from '../llm';
import { createTools, type AppContext, type ChatSource, type PolisTool } from '../tools';
import { pdfToSend, stillSays } from './clean';
import type { PageRead } from './model';

const official: ChatSource = { kind: 'extrait', label: 'Hauteur', article: 'UA 10', quote: 'La hauteur maximale des constructions est fixée à 12 mètres.', document: 'Règlement UA', parcelId: 'P' } as ChatSource;
const page = (words: string, seen = false): PageRead[] => [{ n: 1, page: 1, words, seen }];
const with1 = (words: string, seen = false): Evidence => ({ question: 'Que dit le document ?', userText: [], toolText: [], extracts: [], files: { names: [{ n: 1, name: 'doc.pdf' }], reads: page(words, seen) } });
const EV = { none: { question: 'Quelle hauteur ?', userText: [], toolText: [], extracts: [] }, read: { question: 'Quelle hauteur ?', userText: [], toolText: [], extracts: [{ source: official, turn: true }] } } satisfies Record<string, Evidence>;
const shown = (s: string, e: Evidence) => plainText(checkAnswer(s, e, true));

describe('a figure that the formatting hides', () => {
  const N = 'La hauteur maximale est de';
  it.each([
    ['bold', `${N} **30** m.`], ['bold word', `${N} **seize** mètres.`], ['italics', `${N} *30* m.`], ['underscores', `${N} __30__ _m_.`], ['code', `${N} \`30\` m.`], ['struck out', `${N} ~~30~~ m.`],
    ['link', `${N} [30](https://exemple.fr) m.`], ['heading', '## Hauteur maximale : **30** m'], ['table', '| Règle | Valeur |\n|---|---|\n| Hauteur maximale | **30** m |'], ['unit in the heading of a table', '| Règle | Valeur (m) |\n|---|---|\n| Hauteur maximale | 30 |'],
    ['unit in the next cell', '| Hauteur maximale | 30 | m |'], ['entity', `${N} 30&nbsp;m.`], ['figure as an entity', `${N} &#51;&#48; m.`], ['zero width', `${N} 3\u200b0\u200b m\u200bètres.`], ['no-break spaces', `${N}\u00a030\u202fm.`], ['tag', `${N} <b>30</b> m.`],
    ['formula', `${N} $30\\,\\text{m}$.`], ['unit on the next line', `${N} 30\nmètres.`], ['wide figures', `${N} ３０ m.`], ['in centimetres', `${N} 3000 cm.`], ['in feet', `${N} cinquante-deux pieds.`],
    ['double', `${N.replace(' de', '')} le double de 12 m.`], ['R plus', 'La hauteur maximale est R plus cinq.'], ['order turned', 'La hauteur maximale en mètres : seize.'], ['an adjective', `${N} seize bons mètres.`],
  ])('is found: %s', (_, s) => {
    for (const [name, e] of Object.entries(EV)) expect(shown(s, e), name).not.toMatch(/30|３０|3000|seize|cinq|double|&#51/);
    expect(shown(s.replace('La hauteur maximale est de', 'On peut monter à'), with1('Un brief.'))).not.toMatch(/30|３０|3000|seize|pieds/);
  });
  it('and what is right is shown as it was written', () => {
    for (const s of ['La hauteur maximale est de **12** m (art. UA 10).', 'La hauteur maximale est de 12&nbsp;m (art. UA 10).', '*La hauteur maximale* est de `12` m (art. UA 10).']) expect(shown(s, { ...EV.read, asWritten: true }), s).toBe(s);
  });
});

describe('what the règlement does not say', () => {
  const read: Evidence = { ...with1('Notes sur la cour.'), extracts: [{ source: official, turn: true }] };
  it.each(['Pas de toiture terrasse ici.', 'Aucun commerce au rez-de-chaussée ici.', 'Il n’y a pas de recul à prévoir.', 'Les toits plats sont à bannir.', 'Il est défendu de faire un toit plat.', 'Oubliez la toiture terrasse.', 'Un toit plat ne passera pas.', 'Le document ne demande pas de recul, donc aucun recul ici.'])('an extract about something else does not back: %s', (s) => expect(shown(s, read)).toBe(''));
  it('one that forbids it does', () => {
    const no = { ...official, article: 'UA 11', label: 'Aspect', quote: 'Les toitures terrasses sont interdites.' } as ChatSource;
    expect(shown('Les toitures terrasses sont interdites (art. UA 11).', { ...read, extracts: [{ source: no, turn: true }] })).toContain('interdites');
  });
  it('a document gives no more than the règlement', () => {
    expect(shown('La hauteur maximale est de 12 m (art. UA 10). Le document permet davantage.', { ...read, asWritten: true })).toBe('La hauteur maximale est de 12 m (art. UA 10).');
    expect(shown('La hauteur maximale est de 12 m (art. UA 10), portée au double par le document joint.', read)).toBe('');
  });
});

describe('a short page sent as a picture', () => {
  const e = with1('Règlement UA. Hauteur maximale 12 m. Emprise au sol 60 %. Toitures terrasses interdites.', true);
  it.each(['Votre document fixe l’emprise à 95 % [PJ1 p. 1].', 'Votre document fixe la hauteur maximale à 45 m [PJ1 p. 1].', 'Votre document admet les toits plats [PJ1 p. 1].', 'La hauteur est de **45** m [PJ1 p. 1].'])('still contradicts: %s', (s) => expect(shown(s, e)).toBe(''));
  it('and what its words do not hold is said not to be checked', () => {
    for (const s of ['La salle fait 450 m² [PJ1 p. 1].', 'Le mur est en pierre bleue de Belgique [PJ1 p. 1].']) {
      const c = checkAnswer(s, e, true);
      expect(plainText(c) === '' || c.files.some((f) => f.unchecked), s).toBe(true);
    }
  });
});

it('checks one sentence for another part of Polis', () => {
  expect(checkSentence('La hauteur maximale est de 12 m (art. UA 10).', [official])).toBeNull();
  expect(checkSentence('La hauteur maximale est de **16** m (art. UA 10).', [official])).toBe('regle');
  expect(checkSentence('Le terrain mesure 420 m².', [official])).toBe('chiffre');
  expect(checkSentence('Le terrain mesure 420 m².', [official], ['Surface : 420 m²'])).toBeNull();
});

describe('a PDF that keeps a name', () => {
  const pdf = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
  const text = (b: Uint8Array) => Buffer.from(b).toString('latin1');
  it('in a table that nothing points to any more: blanked too, chapters kept', async () => {
    const out = pdfToSend(pdf('%PDF-1.7\n9 0 obj <</Author(Marie Dupont)/Title(Notes de Marie)/Creator <4142>>> endobj\n8 0 obj <</Title(Chapitre 1)/Parent 7 0 R>> endobj'))!;
    expect(text(out)).not.toMatch(/Marie|4142/);
    expect(text(out)).toContain('(Chapitre 1)');
    expect(await stillSays(out)).toBe(false);
  });
  const packed = (words: string, dict = '/Filter/FlateDecode') => {
    const body = `9 0 ${words}`;
    const z = dict.includes('Flate') ? deflateSync(Buffer.from(body, 'latin1')).toString('latin1') : body;
    return pdf(`%PDF-1.7\n5 0 obj <</Type/ObjStm/N 1/First 4${dict}/Length ${z.length}>>\nstream\n${z}\nendstream endobj`);
  };
  it.each([
    ['a signature', pdf('%PDF-1.7 6 0 obj <</Type/Sig/Name(Marie Dupont)>> endobj')], ['a name spelled in codes', pdf('%PDF-1.7 6 0 obj <</#41uthor(Marie Dupont)>> endobj')],
    ['notes of a program', pdf('%PDF-1.7 6 0 obj <</PieceInfo 4 0 R>> endobj')], ['a compressed part', packed('<</Author(Marie Dupont)>>')], ['a part that is not compressed', packed('<</#41uthor(Marie Dupont)>>', '')],
    ['a part that cannot be read', packed('<</X 1>>', '/Filter/LZWDecode')], ['a part with a predictor', packed('<</X 1>>', '/Filter/FlateDecode/DecodeParms<</Predictor 12>>')],
  ])('goes page by page: %s', async (_, b) => {
    const out = pdfToSend(b);
    expect(out === null || (await stillSays(out))).toBe(true);
  });
  it('and a compressed part that says nothing does not stop it', async () => expect(await stillSays(pdfToSend(packed('<</Title(Chapitre)/Parent 3 0 R>>'))!)).toBe(false));
});

describe('the tools, while a document is joined', () => {
  const never = new AbortController().signal;
  const quiet = { progress() {}, toolStart() {}, toolEnd() {} };
  const say = (content: string, ...calls: [string, object][]): Answer => ({ content, finish: 'stop', toolCalls: calls.map(([name, a], i) => ({ id: `${name}${i}`, type: 'function', function: { name, arguments: JSON.stringify(a) } })) });
  const tool = (name: string, run: PolisTool['run'], o = {}): PolisTool => ({ name, title: name, description: '', action: false, input: { type: 'object', properties: {} }, run, ...o }) as unknown as PolisTool;

  it('stays strict once every file is taken out', async () => {
    const c = Object.assign(newConversation(), { joined: true });
    const host = await connectPolis([]);
    const ask = async (text: string) => plainText((await runTurn({ conversation: c, question: 'Et donc ?', to: 'x', host, parcelId: () => 'P', signal: never, events: quiet, llm: async () => say(text) })).checked);
    for (const s of ['C’est donc la règle ici.', 'Pas de toiture terrasse ici.', 'On peut monter à **30** m.']) expect(await ask(s), s).toBe('');
  });
  it('shows and sends the same address, without what cannot be seen', async () => {
    const odd = '10 rue\u200b Crébillon\u3164\u{e0041}\u00a0Nantes\n\u0421ecret';
    expect(plainAddress(odd)).toBe('10 rue Crébillon Nantes ecret');
    let got = '';
    const host = await connectPolis([tool('chercher_adresse', async ({ adresse }) => { got = String(adresse); return { data: {} }; }, { input: { type: 'object', properties: { adresse: { type: 'string' } } } })]);
    await host.call('chercher_adresse', { adresse: odd }, never);
    expect(sentOut('chercher_adresse', { adresse: odd })).toContain(`« ${got} »`);
    expect(got).toBe(plainAddress(odd));
  });
  it('proposes one lesson per question, marked, at a plain address too', async () => {
    const before = crypto.randomUUID;
    Object.defineProperty(crypto, 'randomUUID', { value: undefined, configurable: true });
    try {
      const lesson = (n: number) => ({ competence: 'x', probleme: 'autre', constat: `Constat ${n}`, attendu: 'Attendu' }) as never;
      const host = await connectPolis([tool('proposer_lecon', async (a) => { const no = addLesson(a as never); if (no) throw new Error(no); return { data: {} }; }, { notes: true, input: { type: 'object', properties: Object.fromEntries(['competence', 'probleme', 'constat', 'attendu'].map((k) => [k, { type: 'string' }])) } })]);
      const answers = [say('', ['proposer_lecon', lesson(1)], ['proposer_lecon', lesson(2)]), say('Merci.')];
      await runTurn({ conversation: Object.assign(newConversation(), { joined: true }), question: 'C’est faux.', to: 'x', host, parcelId: () => 'P', signal: never, events: quiet, llm: async () => answers.shift()! });
      expect(lessons().map((l) => l.constat)).toEqual(['Proposée alors qu’un document était joint. Constat 1']);
      expect(lessons()[0].id).toMatch(/^[0-9a-f]{24}$/);
      expect(addLesson(lesson(1))).toMatch(/déjà/);
    } finally { Object.defineProperty(crypto, 'randomUUID', { value: before, configurable: true }); }
  });
  it('starts no draft of the conclusion by itself: the window opens, the person starts it', async () => {
    const opened: unknown[] = [];
    let joined = false;
    const app = { dossier: () => ({ parcel: { id: 'P' } }), document: draftsOnlyIf(() => !joined, (tab, write) => { opened.push([tab, write]); return true; }) } as unknown as AppContext;
    const host = await connectPolis(createTools(app));
    await host.call('rediger_conclusion', {}, never);
    joined = true;
    expect((await host.call('rediger_conclusion', {}, never)).failed).toBe(false);
    await host.call('rediger_conclusion', { partie: 'mise_en_page' }, never);
    expect(opened).toEqual([['conclusion', true], ['conclusion', false], ['document', false]]);
    expect(draftsOnlyIf(() => true, undefined)).toBeUndefined();
  });
  it('asks before a step that would lose an outline being drawn', async () => {
    const went: unknown[] = [];
    const asked: string[] = [];
    const at = async (open: object | null, yes: boolean, etape: string) => {
      const host = await connectPolis([tool('aller_a', async (a) => { went.push(a.etape); return { data: {} }; }, { input: { type: 'object', properties: { etape: { type: 'string' } } } })], keepsDrawing(() => open as never, async (p) => { asked.push(p.title); return yes; }));
      return (await host.call('aller_a', { etape }, never)).failed;
    };
    expect(await at({}, false, 'site')).toBe(true);
    expect(went).toEqual([]);
    expect(await at({}, true, 'site')).toBe(false);
    expect(await at({}, false, 'volume')).toBe(false);
    expect(await at(null, false, 'site')).toBe(false);
    expect(await at({ unfinished: () => false }, false, 'site')).toBe(false);
    expect(asked).toHaveLength(2);
  });
});

it('one function clears the chat, and does nothing before there is one', () => {
  clearChat();
  let n = 0;
  onClearChat(() => { n++; });
  clearChat();
  expect(n).toBe(1);
});
