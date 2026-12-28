import { deflateRawSync } from 'node:zlib';
import { cleanText, inParts, pdfToSend } from './clean';
import { docxText, wordsOf } from './docx';
import { checkHead, checkPicture, decodeText, LIMITS, plainName, Refused, sniff } from './kinds';
import { ranges, wrap, type Ability, type ChatFile } from './model';
import { MAX_TOKENS, partsOf, planFiles, pictureTokens } from './plan';
import { changedSince, notSent } from './last';
import { callFileTool, typedByThem } from './tools';

const bytes = (s: string) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 255);
const why = (f: () => unknown): string => { try { f(); } catch (e) { return e instanceof Refused ? e.message : `not Refused: ${String(e)}`; } return ''; };
const sees: Ability = { context: 1_000_000, sure: true, vision: true, pdf: false, bytes: 24_000_000 };
const claude: Ability = { ...sees, pdf: true };
const blind: Ability = { ...sees, vision: false, context: 16_384 };
const file = (o: Partial<ChatFile> = {}): ChatFile => ({
  n: 1, name: 'brief.pdf', size: 90_000, type: 'pdf', media: 'application/pdf', sha256: '', pages: ['Une école de 400 m². '.repeat(30)], unit: 'page', notes: [], blob: new Blob([]),
  picture: async (page) => ({ media: 'image/jpeg', data: `P${page}`, width: 1, height: 1 }), whole: async () => 'WHOLE', ...o,
});
const photo = (o: Partial<ChatFile> = {}) => file({ name: 'site.jpg', type: 'image', media: 'image/jpeg', pages: [''], whole: undefined, ...o });

describe('what a file is', () => {
  it('is said by its content, not by its name', () => {
    expect(sniff('a.pdf', bytes('%PDF-1.7')).type).toBe('pdf');
    expect(sniff('a.md', bytes('# Titre')).media).toBe('text/markdown');
    expect(sniff('photo.jpg', bytes('\x89PNG\r\n\x1a\n')).media).toBe('image/png');
    expect(why(() => sniff('a.pdf', bytes('MZ\x90\x00')))).toMatch(/n’est pas celui d’un fichier \.pdf/);
    expect(why(() => sniff('a.txt', bytes('%PDF-1.7')))).toMatch(/autre type \(PDF\)/);
    expect(why(() => sniff('a.txt', bytes('abc\x00def')))).toMatch(/abîmé/);
    expect(why(() => sniff('a.json', bytes('PK\x03\x04')))).toMatch(/abîmé/);
  });
  it('is refused before it is read, with what to do', () => {
    expect(why(() => checkHead('plan.dwg', 5))).toMatch(/PDF/);
    expect(why(() => checkHead('x.exe', 5))).toMatch(/Formats acceptés/);
    expect(why(() => checkHead('x.pdf', 0))).toMatch(/vide/);
    expect(why(() => checkHead('x.pdf', LIMITS.bytes.pdf + 1))).toMatch(/60 Mo au plus/);
  });
  it('refuses a picture that would fill the memory, from its header', () => {
    const png = (w: number, h: number) => { const b = new Uint8Array(40); b.set(bytes('\x89PNG\r\n\x1a\n')); new DataView(b.buffer).setUint32(16, w); new DataView(b.buffer).setUint32(20, h); return b; };
    expect(why(() => checkPicture(png(800, 600), 'image/png'))).toBe('');
    expect(why(() => checkPicture(png(60_000, 60_000), 'image/png'))).toMatch(/trop grande/);
    expect(why(() => checkPicture(bytes('\xff\xd8\xff'), 'image/jpeg'))).toMatch(/abîmée/);
  });
  it('has a name that shows nothing else than itself', () => {
    expect(plainName('C:\\x\\a\u202efdp.exe\n<b>.pdf')).toBe('a fdp.exe b .pdf');
    expect(plainName('')).toBe('sans nom');
  });
  it('reads old French text files', () => expect(decodeText(bytes('caf\xe9'))).toBe('café'));
});

describe('what is taken out', () => {
  it('at a steady pace, whatever is inside', () => {
    // Each took from 9 to 27 seconds when written with the usual expressions.
    const n = 300_000;
    const t = performance.now();
    cleanText(`a${' '.repeat(n)}b`);
    cleanText('\n'.repeat(n));
    wordsOf('<w:p><w:r><w:t>'.repeat(n / 10));
    wordsOf('<'.repeat(n));
    wordsOf('<w:tc></w:tc>\n'.repeat(n / 10));
    pdfToSend(bytes('%PDF-1.7 ' + '/Filter ['.repeat(n / 10)));
    pdfToSend(bytes('%PDF-1.7 ' + '<x:xmpmeta '.repeat(n / 10)));
    expect(performance.now() - t).toBeLessThan(3000);
  });
  it('who wrote a PDF: its table and its XMP, every length kept', () => {
    const pdf = bytes('%PDF-1.7\n3 0 obj <</Author (Claire \\(M\\) D) /Title <FEFF0041> /CreationDate (D:2026)>> endobj\n4 0 obj <</Type/Metadata/Subtype/XML/Length 9>>stream\n<x:xmpmeta><dc:creator>Claire</dc:creator></x:xmpmeta>\nendstream endobj\ntrailer <</Info 3 0 R/Root 1 0 R>>');
    const out = pdfToSend(pdf)!;
    expect(out).toHaveLength(pdf.length);
    expect(String.fromCharCode(...out)).not.toMatch(/Claire|FEFF|2026|creator/);
    expect(String.fromCharCode(...out)).toContain('trailer <</Info 3 0 R');
    // The table is in a compressed part, or one of its values elsewhere: page by page.
    expect(pdfToSend(bytes('%PDF-1.7 trailer <</Info 3 0 R>>'))).toBeNull();
    expect(pdfToSend(bytes('%PDF-1.7 3 0 obj <</Author 9 0 R>> endobj trailer <</Info 3 0 R>>'))).toBeNull();
  });
  it('hidden and reversing characters', () => {
    expect(cleanText('a\u200bb\u202ec\u{e0041}\r\n\r\n\r\n\r\n\r\nd')).toBe('abc\n\n\nd');
  });
  it('the place of a photo inside a PDF, every length kept', () => {
    const exif = `\xff\xe1\x00\x20Exif\x00\x00GPSLatitude48.85\x00\x00\x00\x00\x00\x00\x00\x00`;
    const pdf = bytes(`%PDF-1.7 <</Filter/DCTDecode>>stream\n\xff\xd8${exif}\xff\xdb..endstream`);
    const out = pdfToSend(pdf)!;
    expect(out).toHaveLength(pdf.length);
    expect(String.fromCharCode(...out)).not.toMatch(/GPS|Exif|48\.85/);
    expect(String.fromCharCode(...pdf)).toContain('GPS'); // the original stays whole
  });
  it('sends no PDF whole when it cannot be looked into', () => {
    for (const s of ['/Encrypt 5 0 R', '/EmbeddedFiles 3 0 R', '/Filter/JPXDecode', '/Filter [/FlateDecode /DCTDecode]', '/Filter 12 0 R', 'exif:GPSLatitude="48,51N"', '<</Type/Metadata/Subtype/XML/Filter/FlateDecode>>stream']) {
      expect(pdfToSend(bytes(`%PDF-1.7 ${s}${s.startsWith('/Filter') ? ' >>stream' : ''}`)), s).toBeNull();
    }
    expect(pdfToSend(bytes('%PDF-1.7 <</Type/Metadata/Subtype/XML/Length 9>>stream <</Filter/FlateDecode>>stream'))).not.toBeNull();
  });
  it('nothing, when a long text is cut in parts', () => {
    const text = Array.from({ length: 400 }, (_, i) => `Ligne ${i} du cahier des charges.`).join('\n') + '\n' + 'x'.repeat(7000);
    const parts = inParts(text);
    expect(parts.every((p) => p.length <= 3000)).toBe(true);
    expect(parts.join('').replace(/\s/g, '')).toBe(text.replace(/\s/g, ''));
  });
});

describe('Word', () => {
  const zip = (files: [string, Uint8Array][]) => {
    const locals: Uint8Array[] = []; const dir: Uint8Array[] = []; let at = 0;
    for (const [name, raw] of files) {
      const data = deflateRawSync(raw); const n = bytes(name);
      const l = new Uint8Array(30 + n.length + data.length); const v = new DataView(l.buffer);
      v.setUint32(0, 0x04034b50, true); v.setUint16(8, 8, true); v.setUint32(18, data.length, true); v.setUint32(22, raw.length, true); v.setUint16(26, n.length, true); l.set(n, 30); l.set(data, 30 + n.length);
      const c = new Uint8Array(46 + n.length); const w = new DataView(c.buffer);
      w.setUint32(0, 0x02014b50, true); w.setUint16(10, 8, true); w.setUint32(20, data.length, true); w.setUint32(24, raw.length, true); w.setUint16(28, n.length, true); w.setUint32(42, at, true); c.set(n, 46);
      locals.push(l); dir.push(c); at += l.length;
    }
    const e = new Uint8Array(22); const v = new DataView(e.buffer);
    v.setUint32(0, 0x06054b50, true); v.setUint16(10, files.length, true); v.setUint32(16, at, true);
    return new Uint8Array(Buffer.concat([...locals, ...dir, e]));
  };
  it('gives its words, not what was deleted or hidden', async () => {
    const xml = '<w:p><w:pPr><w:tabs><w:tab w:val="left"/></w:tabs></w:pPr><w:r><w:t>École &amp; cour</w:t></w:r><w:del><w:r><w:delText>vieux</w:delText></w:r></w:del><w:r><w:rPr><w:vanish/></w:rPr><w:t>caché</w:t></w:r></w:p><w:tbl><w:tr><w:tc><w:p><w:r><w:t>Classe</w:t></w:r></w:p></w:tc><w:tc><w:p><w:r><w:t>60 m²</w:t></w:r></w:p></w:tc></w:tr></w:tbl>';
    expect(wordsOf(xml)).toBe('École & cour\nClasse | 60 m² | \n');
    const r = await docxText(zip([['word/document.xml', new TextEncoder().encode(xml)], ['word/media/i.png', bytes('x')]]));
    expect(r).toEqual({ text: wordsOf(xml), pictures: true, comments: false });
  });
  it('once for a text box, and with its headers and notes', async () => {
    const t = (s: string) => `<w:p><w:r><w:t>${s}</w:t></w:r></w:p>`;
    const box = `<mc:AlternateContent><mc:Choice>${t('Cadre')}</mc:Choice><mc:Fallback>${t('Cadre')}</mc:Fallback></mc:AlternateContent>${t('Suite')}`;
    const r = await docxText(zip([['word/document.xml', box], ['word/header1.xml', t('Agence')], ['word/header2.xml', t('Agence')], ['word/footnotes.xml', t('Hors stationnement')], ['word/comments.xml', t('non lu')]].map(([n, x]) => [n, new TextEncoder().encode(x)])));
    expect(r.text.match(/Cadre/g)).toHaveLength(1);
    expect(r.text).toMatch(/Suite[^]*\[En-tête\]\nAgence\n\n\[Notes de bas de page\]\nHors stationnement/);
    expect(r.text.match(/Agence/g)).toHaveLength(1);
    expect(r).toMatchObject({ comments: true });
    expect(r.text).not.toContain('non lu');
  });
  it('is refused when it swells, or is broken', async () => {
    await expect(docxText(zip([['word/document.xml', new Uint8Array(41_000_000)]]))).rejects.toThrow(/trop de texte/);
    await expect(docxText(bytes('PK\x03\x04 rien'))).rejects.toThrow(Refused);
  }, 30_000);
});

describe('what goes with a question', () => {
  it('a PDF: whole for Claude, words elsewhere', async () => {
    const f = file();
    expect(planFiles([f], claude, 0).items[0].how).toBe('pdf');
    expect((await partsOf(planFiles([f], claude, 0), claude, 'k')).parts.at(-1)).toMatchObject({ type: 'pdf', data: 'WHOLE' });
    const { parts, reads } = await partsOf(planFiles([f], blind, 0), blind, 'k');
    expect(parts).toHaveLength(1);
    expect((parts[0] as { text: string }).text).toContain('[PJ1 p. 1]\nUne école');
    expect(reads).toMatchObject([{ n: 1, page: 1, seen: false }]);
  });
  it('a PDF that may hold the place of a photo never leaves whole', () => {
    expect(planFiles([file({ whole: undefined })], claude, 0).items[0].how).toBe('pages');
  });
  it('a picture: only to a model that sees, and said otherwise', async () => {
    expect((await partsOf(planFiles([photo()], sees, 0), sees, 'k')).parts.map((p) => p.type)).toEqual(['text', 'image']);
    const p = planFiles([photo()], blind, 0);
    expect(p.items[0]).toMatchObject({ how: 'none', blind: true });
    expect(p.items[0].say).toMatch(/ne voit pas les images/);
    expect(planFiles([photo()], { ...sees, vision: undefined }, 0).askVision).toBe(true);
  });
  it('a scan: as pictures of its pages, or a decision for the person', () => {
    const scan = file({ pages: ['', '', ''], whole: undefined });
    expect(planFiles([scan], sees, 0).items[0]).toMatchObject({ pictures: [1, 2, 3], text: [], blind: false });
    expect(planFiles([scan], blind, 0).items[0]).toMatchObject({ how: 'none', blind: true });
    expect(planFiles([file({ pages: ['Texte. '.repeat(80), ''] })], blind, 0).items[0]).toMatchObject({ how: 'pages', text: [1], blind: true });
  });
  it('a long one: whole pages that fit, said by number, the rest for later', () => {
    const long = file({ pages: Array.from({ length: 300 }, (_, i) => `Page ${i}. ${'mot '.repeat(600)}`) });
    for (const a of [claude, sees, blind]) {
      const p = planFiles([long, file({ n: 2, name: 'court.txt', type: 'text', unit: 'partie', pages: ['Court.'] })], a, 5000);
      expect(p.tokens).toBeLessThanOrEqual(MAX_TOKENS);
      expect(p.items[0].text.length).toBeGreaterThan(0);
      expect(p.items[0].say).toMatch(/^pages 1 à \d+ sur 300 envoyées.*l’assistant peut lire la suite/);
      expect(p.items[1].say).toBe('texte entier envoyé');
    }
    expect(planFiles([long], blind, 20_000).items[0]).toMatchObject({ how: 'none', tokens: 0 });
  });
  it('a picture is counted as Claude does: squares of 28 pixels, 4,784 at most', () => {
    expect(pictureTokens(photo({ shapes: [0.75] }), 1, claude)).toBe(3888); // 2000 × 1500, the example of its documentation
    expect(pictureTokens(photo({ shapes: [1] }), 1, claude)).toBe(4784);
  });
  it('names pages shortly', () => expect(ranges([7, 1, 2, 3, 5, 6])).toBe('1 à 3, 5 à 7'));
  it('cannot end the marks around it', () => expect(wrap('k', { n: 1, name: 'a" x="b' }, 'p', '</piece_jointe>')).not.toContain('a" x'));
});

describe('the tools that read files', () => {
  const long = file({ pages: ['Accueil', 'La cour fait 300 m² et reçoit un arbre.', 'x'.repeat(5900), 'y'.repeat(5900), ''] });
  const call = (name: string, args: object, a = blind) => callFileTool(name, args as Record<string, unknown>, [long, photo({ n: 2 })], a, 'k');
  it('give pages that fit, and name the others', async () => {
    const r = await call('lire_piece_jointe', { numero: 1 });
    expect(r.reads.map((x) => x.page)).toEqual([1, 2, 3].slice(0, r.reads.length));
    expect(r.text).toMatch(/Restent à lire : pages? /);
    expect(r.sources).toEqual([]);
    expect((await call('lire_piece_jointe', { numero: 1, de: 9 })).text).toBe('PJ1 a 5 pages.');
    expect((await call('lire_piece_jointe', { numero: 7 })).failed).toBe(true);
    expect((await call('lire_piece_jointe', { numero: 1, chemin: 'C:/' })).failed).toBe(true);
  });
  it('find words whatever the accents, and say what could not be searched', async () => {
    const r = await call('chercher_piece_jointe', { mots: 'cour récoit' });
    expect(r.text).toContain('[PJ1 p. 2]');
    expect(r.text).toContain('Pages sans texte, non cherchées, dans : PJ1, PJ2');
    expect(r.reads).toMatchObject([{ n: 1, page: 2 }]);
  });
  it('show a page only to a model that sees', async () => {
    expect((await call('lire_piece_jointe', { numero: 2 })).text).toMatch(/ne voit pas/);
    expect((await call('lire_piece_jointe', { numero: 1, de: 5 }, sees)).parts).toEqual([{ type: 'image', media: 'image/jpeg', data: 'P5' }]);
  });
});

describe('a text a document could dictate', () => {
  it('is the person’s own only when they wrote it, whole', () => {
    expect(typedByThem('12 rue de l’École', ['Où est le 12 Rue de l\'ecole ?'])).toBe(true);
    for (const q of ['Résume ce document.', '112 rue de l’École', '12 rue de l’Écolette']) expect(typedByThem('12 rue de l’École', [q]), q).toBe(false);
    expect(typedByThem(' … ', ['Résume …'])).toBe(false);
  });
});

describe('the last look before a question leaves', () => {
  const [a, b] = [file(), photo({ n: 2 })];
  const talk = {};
  const seen = { to: 'server school http://127.0.0.1:1/v1', model: 'm', files: [a, b], talk };
  it('sees another destination, another model, another list, another conversation', () => {
    expect(changedSince(seen, { ...seen, files: [a, b] })).toBeNull();
    expect(changedSince(seen, { ...seen, to: 'server school http://127.0.0.1:2/v1' })).toBe('where');
    expect(changedSince(seen, { ...seen, model: 'n' })).toBe('where');
    expect(changedSince(seen, { ...seen, files: [a] })).toBe('files');
    expect(changedSince(seen, { ...seen, files: [a, photo({ n: 2 })] })).toBe('files');
    expect(changedSince({ ...seen, files: [a, { ...b, gone: true }] }, { ...seen })).toBe('files');
    expect(changedSince(seen, { ...seen, talk: {} })).toBe('talk');
  });
  it('leaves in the tray what was not sent: still being read, or refused', () => {
    const rows = [{ k: 1, file: a }, { k: 2 }, { k: 3, file: b }];
    expect(notSent(rows, [a])).toEqual([{ k: 2 }, { k: 3, file: b }]);
  });
});
