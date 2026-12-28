import { describe, expect, it } from 'vitest';
import { pathsIn } from '../linked';
import type { Answer, Message, StreamChat } from '../llm';
import { newConversation, runTurn } from '../loop';
import type { ToolHost } from '../mcp';
import { callFolderTool, type FolderAccess } from './folder';
import { Refused } from './kinds';
import type { ChatFile } from './model';

const ability = { context: 100_000, sure: true, vision: false, pdf: false, bytes: 1e6 };
const doc = (n: number, text: string, name = 'surfaces.md'): ChatFile => ({ n, name, size: 10, type: 'text', media: 'text/markdown', sha256: String(n), pages: [text], unit: 'partie', notes: [], blob: new Blob([text]) });
const folder = (open: FolderAccess['open'] = async (n) => doc(n, 'Atelier : 45 m².')): FolderAccess => ({
  name: 'Projet', more: false, open,
  files: [{ n: 1, path: 'notes.txt', size: 900 }, { n: 2, path: 'Programme/énoncé.pdf', size: 2e6 }, { n: 3, path: 'Programme/surfaces.md', size: 40 }],
});
const signal = new AbortController().signal;
const call = (name: string, args: object, f = folder()) => callFolderTool(name, args as Record<string, unknown>, f, ability, 'k', signal);

describe('tools for a linked folder', () => {
  it('lists the files by number, and filters by name without accents', async () => {
    expect((await call('lister_dossier', {})).text).toContain('3. Programme/surfaces.md (MD, 1 ko)');
    const one = (await call('lister_dossier', { mots: 'enonce' })).text;
    expect([one.includes('énoncé.pdf'), one.includes('notes.txt')]).toEqual([true, false]);
    expect((await call('lister_dossier', { mots: 'budget' })).text).toMatch(/Aucun nom/);
  });
  it('opens by number only: a path is refused before anything is asked', async () => {
    let asked = 0;
    const f = folder(async (n) => { asked++; return doc(n, 'x'); });
    for (const args of [{ fichier: '../../secret.txt' }, { fichier: 'C:\\a.txt' }, { chemin: 'C:\\a.txt' }, { fichier: 1.5 }, { fichier: 0 }, {}]) expect((await call('ouvrir_fichier_dossier', args, f)).failed).toBe(true);
    expect(asked).toBe(0);
  });
  it('gives the words between marks, counted as read, never as a source of Polis', async () => {
    const r = await call('ouvrir_fichier_dossier', { fichier: 3 });
    expect([r.sources, r.reads.map((x) => x.n), r.opened?.n]).toEqual([[], [3], 3]);
    expect(r.text).toMatch(/<piece_jointe_k [\s\S]*45 m²[\s\S]*pas le règlement officiel/);
  });
  it('gives the reason of a refusal to the model, and nothing of another error', async () => {
    expect((await call('ouvrir_fichier_dossier', { fichier: 1 }, folder(async () => { throw new Refused('Trop gros.'); }))).text).toBe('Pas ouvert : Trop gros.');
    expect((await call('ouvrir_fichier_dossier', { fichier: 1 }, folder(async () => { throw new Error('C:\\Users\\moi'); }))).text).not.toContain('Users');
  });
});

describe('a question with a linked folder', () => {
  const host: ToolHost = { tools: [], call: async () => ({ text: '', failed: false, sources: [] }) };
  const turn = async (answers: Partial<Answer>[], f?: FolderAccess) => {
    const seen: Message[][] = [];
    const names: string[][] = [];
    const llm: StreamChat = async (messages, tools) => {
      seen.push(messages);
      names.push(tools.map((t) => t.function.name));
      return { content: '', toolCalls: [], finish: 'stop', ...answers.shift() } as Answer;
    };
    const conversation = newConversation();
    const files: string[] = [];
    const r = await runTurn({ conversation, question: 'Quelle surface pour l’atelier ?', llm, to: 'ici', host, folder: f, ability, parcelId: () => null, signal, events: { progress() {}, toolStart() {}, toolEnd() {}, fileOpened: (x) => files.push(x.name) } });
    return { r, seen, names, conversation, files };
  };
  const use = (name: string, args: object) => ({ toolCalls: [{ id: name, type: 'function' as const, function: { name, arguments: JSON.stringify(args) } }] });

  it('says the file opened, and keeps it in the conversation', async () => {
    const t = await turn([use('lister_dossier', {}), use('ouvrir_fichier_dossier', { fichier: 3 }), { content: 'L’atelier fait 45 m² [PJ3 p. 1].' }], folder());
    expect(t.files).toEqual(['surfaces.md']);
    expect(t.conversation.files.map((x) => x.n)).toEqual([3]);
    expect(t.conversation.joined).toBe(true);
    expect(JSON.stringify(t.r.checked)).toContain('45 m²');
    expect(t.conversation.messages[0].content).toContain('PJ3');
  });
  it('gives the model no name of a file before it asks, and no tool without a folder', async () => {
    const t = await turn([{ content: 'Bonjour.' }], folder());
    expect(JSON.stringify(t.seen)).not.toMatch(/surfaces\.md|énoncé\.pdf/);
    expect(t.conversation.joined).toBe(false);
    expect((await turn([{ content: 'Bonjour.' }])).names[0]).toEqual([]);
  });
});

describe('a text that is a path', () => {
  it('is known when it is alone, one or several', () => {
    expect(pathsIn('D:\\Projet\\plan masse.pdf')).toHaveLength(1);
    expect(pathsIn('"D:\\Projet\\a.pdf"\r\n"D:\\Projet\\b.pdf"\r\n')).toHaveLength(2);
    expect(pathsIn('/Users/moi/Projet')).toHaveLength(1);
    // Refused by the server, but never sent to a model as a question.
    for (const t of ['\\\\serveur\\Nom\\a.pdf', '\\\\?\\C:\\a.pdf', 'file:///C:/Users/moi/a.pdf']) expect(pathsIn(t), t).toHaveLength(1);
  });
  it('is a question otherwise', () => {
    for (const t of ['Que dit D:\\Projet\\plan.pdf ?', '', 'Bonjour', '/aide', 'D:\\a.pdf\nRésume-le', 'https://a.fr/b.pdf']) expect(pathsIn(t), t).toBeNull();
  });
});
