import { mkdirSync, mkdtempSync, readFileSync, realpathSync, renameSync, rmSync, symlinkSync, utimesSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { limitsOf, linkedRoute, mayOpen, MOST_FILES, plainPath, skipped, staysLocal, type Folder } from './linked';

const WINDOWS = process.platform === 'win32';
const top = realpathSync.native(mkdtempSync(path.join(tmpdir(), 'polis-lien-')));
const root = path.join(top, 'Projet');
const outside = path.join(top, 'ailleurs');
const store = path.join(top, 'data', 'dossiers.json');
const put = (p: string, text = 'Programme : 120 m² de surface.') => { mkdirSync(path.dirname(p), { recursive: true }); writeFileSync(p, text); };
const limits = () => ({ home: path.join(top, 'home'), closed: [path.join(top, 'system')] });
let server: Server;
let base = '';
let chosen: string | null = null;

beforeAll(async () => {
  put(path.join(root, 'notes.txt'));
  put(path.join(root, 'Programme', 'surfaces.md'), 'Atelier : 45 m²');
  put(path.join(root, 'Programme', 'plan.dwg'));
  put(path.join(root, 'mots de passe.txt'));
  put(path.join(root, '.env.txt'));
  put(path.join(root, '.git', 'config.txt'));
  put(path.join(root, 'node_modules', 'a.md'));
  put(path.join(root, 'cle.txt'), 'x\n-----BEGIN RSA PRIVATE KEY-----\nabc');
  put(path.join(root, 'faux.pdf'), 'pas un PDF');
  put(path.join(outside, 'prive.txt'), 'PRIVE');
  put(path.join(top, 'system', 'hosts.txt'));
  put(path.join(top, 'home', 'doc.txt'));
  symlinkSync(outside, path.join(root, 'raccourci'), 'junction');
  const route = linkedRoute({ file: () => store, limits, pick: () => async () => chosen });
  server = createServer((req, res) => void route(req.url!, req, res));
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => { server.close(); rmSync(top, { recursive: true, force: true }); });

const q = '?parcel=P1';
const post = (at: string, body = '') => fetch(base + at, { method: 'POST', body });
const link = async (dir = root, place = q): Promise<Folder> => ((await (await post(`/path${place}`, dir)).json()) as { folder: Folder }).folder;
const why = async (r: Response) => [r.status, ((await r.json()) as { error: string }).error] as const;

describe('linked folder', () => {
  it('lists what can be read, subfolders included, and nothing hidden, secret or reached by a link', async () => {
    const f = await link();
    expect(f.files.map((x) => x.path)).toEqual(['cle.txt', 'faux.pdf', 'notes.txt', 'Programme/surfaces.md']);
    expect(f.name).toBe('Projet');
    expect(JSON.stringify(f)).not.toContain(path.basename(top)); // no path leaves
  });
  it('gives a file by its number only', async () => {
    const f = await link();
    const n = f.files.find((x) => x.path === 'Programme/surfaces.md')!.n;
    const r = await fetch(`${base}/file?list=${f.list}&n=${n}`);
    expect([decodeURIComponent(r.headers.get('x-polis-name')!), await r.text()]).toEqual(['surfaces.md', 'Atelier : 45 m²']);
    for (const bad of [`list=${f.list}&n=99`, `list=${f.list}&n=../ailleurs/prive.txt`, `list=${f.list}&n=-1`, 'list=autre&n=1', `list=${f.list}`, 'list=__proto__&n=1', `list=${f.id}&n=1`]) expect((await fetch(`${base}/file?${bad}`)).status).toBe(400);
  });
  it('checks the content, and never gives a private key', async () => {
    const f = await link();
    const of = (p: string) => fetch(`${base}/file?list=${f.list}&n=${f.files.find((x) => x.path === p)!.n}`);
    expect((await why(await of('cle.txt')))[1]).toMatch(/clé privée/);
    expect((await why(await of('faux.pdf')))[1]).toMatch(/contenu/);
    const wide = path.join(top, 'large.txt');
    writeFileSync(wide, Buffer.from('\ufeff-----BEGIN PRIVATE KEY-----', 'utf16le'));
    expect((await why(await post(`/path${q}`, wide)))[1]).toMatch(/clé privée/);
  });
  it('refuses a file whose folder became a link after the list was made', async () => {
    const dir = path.join(top, 'change');
    put(path.join(dir, 'sous', 'prive.txt'), 'à moi');
    const f = await link(dir, '?parcel=P2');
    renameSync(path.join(dir, 'sous'), path.join(dir, 'avant'));
    symlinkSync(outside, path.join(dir, 'sous'), 'junction');
    const r = await fetch(`${base}/file?list=${f.list}&n=1`);
    expect((await why(r))[1]).toMatch(/raccourci/);
  });
  it('says when the folder moved, and forgets it when it is unlinked', async () => {
    const dir = path.join(top, 'parti');
    put(path.join(dir, 'a.txt'));
    await link(dir, '?parcel=P3');
    renameSync(dir, `${dir}2`);
    const s = (await (await fetch(`${base}/?parcel=P3`)).json()) as { folder: null; lost: { name: string } };
    expect([s.folder, s.lost.name]).toEqual([null, 'parti']);
    await post('/unlink?parcel=P3');
    expect(await (await fetch(`${base}/?parcel=P3`)).json()).toEqual({ can: true, folder: null });
    expect(readFileSync(store, 'utf8')).not.toContain('parti');
  });
  it('refuses a folder replaced by a link to another', async () => {
    const dir = path.join(top, 'echange');
    put(path.join(dir, 'a.txt'));
    await link(dir, '?parcel=P4');
    rmSync(dir, { recursive: true });
    symlinkSync(outside, dir, 'junction');
    const s = (await (await fetch(`${base}/?parcel=P4`)).json()) as { folder: null; lost: { why: string } };
    expect([s.folder, /autre endroit/.test(s.lost.why)]).toEqual([null, true]);
  });
  it('is offered to a project on the same parcel, and goes to it only when asked', async () => {
    await link(root, '?parcel=P5');
    const of = async (x: string) => (await (await fetch(`${base}/?${x}`)).json()) as { folder: Folder | null; offer?: { name: string } };
    for (const p of ['A', 'B']) expect(await of(`project=${p}&parcel=P5`)).toMatchObject({ folder: null, offer: { name: 'Projet' } });
    expect((await of('parcel=P5')).folder?.name).toBe('Projet');
    await post('/keep?project=A&parcel=P5');
    expect((await of('project=A&parcel=P5')).folder?.name).toBe('Projet');
    expect(await of('project=B&parcel=P5')).toEqual({ can: true, folder: null });
  });
  it('keeps the numbers of a list, whatever is added since', async () => {
    const dir = path.join(top, 'numeros');
    put(path.join(dir, 'b.txt'), 'B');
    const f = await link(dir, '?parcel=P8');
    put(path.join(dir, 'a.txt'), 'A');
    const again = ((await (await fetch(`${base}/?parcel=P8`)).json()) as { folder: Folder }).folder;
    const n1 = async (x: Folder) => (await fetch(`${base}/file?list=${x.list}&n=1`)).text();
    expect([await n1(f), await n1(again)]).toEqual(['B', 'A']);
  });
  it('asks with the system’s window, and does nothing when the person gives up', async () => {
    chosen = null;
    expect(await (await post('/choose?parcel=P6')).json()).toEqual({});
    chosen = root;
    expect(((await (await post('/choose?parcel=P6')).json()) as { folder: Folder }).folder.name).toBe('Projet');
  });
  it('stops at its limit and says so', async () => {
    const dir = path.join(top, 'gros');
    mkdirSync(dir);
    for (let i = 0; i < MOST_FILES + 3; i++) writeFileSync(path.join(dir, `f${i}.txt`), 'x');
    const f = await link(dir, '?parcel=P7');
    expect([f.files.length, f.more]).toEqual([MOST_FILES, true]);
  }, 20_000);
});

describe('a path given by the person', () => {
  it('opens one file, quotes or not, and changes nothing to it', async () => {
    const at = path.join(root, 'notes.txt');
    utimesSync(at, 1e9, 1e9);
    for (const p of [at, `"${at}"`, ` ${at} `]) expect((await post(`/path${q}`, p)).headers.get('x-polis-name')).toBe('notes.txt');
  });
  it('says plainly why it does not, without repeating the path', async () => {
    const no = async (p: string) => { const [s, t] = await why(await post(`/path${q}`, p)); expect(t).not.toContain(path.basename(top)); return `${s} ${t}`; };
    expect(await no(path.join(root, 'absent.pdf'))).toMatch(/400 Introuvable/);
    expect(await no(path.join(root, 'Programme', 'plan.dwg'))).toMatch(/dwg/);
    expect(await no(path.join(root, 'mots de passe.txt'))).toMatch(/mot de passe/);
    expect(await no(path.join(root, '.git', 'config.txt'))).toMatch(/caché/);
    expect(await no(path.join(top, 'system', 'hosts.txt'))).toMatch(/système/);
    expect(await no(path.join(top, 'home'))).toMatch(/trop large/);
    expect(await no(top)).toMatch(/trop large/);
    expect(await no('notes.txt')).toMatch(/chemin complet/);
    expect(await no('x'.repeat(9000))).toMatch(/pas un chemin/);
  });
  it('follows a link typed by the person, but judges the place it leads to', async () => {
    symlinkSync(path.join(top, 'system'), path.join(top, 'porte'), 'junction');
    expect((await why(await post(`/path${q}`, path.join(top, 'porte', 'hosts.txt'))))[1]).toMatch(/système/);
  });
  it('refuses a link to the network by reading it, and goes round no loop', async () => {
    const loop = path.join(top, 'boucle');
    symlinkSync(loop, loop, 'junction');
    await expect(staysLocal(path.join(loop, 'a.txt'))).rejects.toThrow(/raccourcis/);
    await expect(staysLocal(path.join(root, 'raccourci', 'prive.txt'))).resolves.toBeUndefined();
    if (!WINDOWS) return;
    const far = path.join(top, 'loin');
    // Making such a link needs a right that not every account has.
    try { symlinkSync('\\\\polis-absent.invalid\\p', far, 'dir'); } catch { return; }
    const t0 = Date.now();
    expect((await why(await post(`/path${q}`, path.join(far, 'a.txt'))))[1]).toMatch(/réseau/);
    expect(Date.now() - t0).toBeLessThan(500);
  });
  it.runIf(WINDOWS)('never touches the network, a device or a second stream', () => {
    for (const p of ['\\\\serveur\\partage\\a.pdf', '//serveur/partage/a.pdf', '\\\\.\\PhysicalDrive0', '"\\\\serveur\\a.pdf"']) expect(() => plainPath(p)).toThrow(/réseau/);
    for (const p of ['\\\\?\\C:\\a.pdf', 'C:\\a.txt:cache', 'C:a.txt', '\\a.txt', 'file:///C:/a.txt', 'C:\\a\0.txt', 'C:\\*.txt']) expect(() => plainPath(p)).toThrow();
    expect(plainPath('C:\\Projet\\..\\Windows\\a.txt')).toBe('C:\\Windows\\a.txt');
  });
  it('keeps the real system folders and the whole session closed', () => {
    const l = limitsOf();
    for (const d of l.closed) expect(() => mayOpen(path.join(d, 'a.txt'), false, l)).toThrow();
    expect(() => mayOpen(l.home, true, l)).toThrow(/trop large/);
    expect(() => mayOpen(path.parse(l.home).root, true, l)).toThrow(/trop large/);
    expect(() => mayOpen(path.join(l.home, 'Desktop', 'Projet'), true, l)).not.toThrow();
  });
  it('knows a secret by its name, and leaves ordinary words alone', () => {
    for (const n of ['Mots de passe.txt', 'mdp.txt', 'api_key.json', 'credentials.json', 'id_rsa.txt', '~$plan.docx', '.env', 'token.txt', 'codes recovery-codes.txt', 'identifiants.txt', 'clé privée.txt', 'cle_privee.txt', 'codes d’accès.txt', "codes d'accès.txt", 'codes de secours.txt', 'mdps.txt', 'pwd.txt', 'secrets.json', 'passphrase.txt', 'seed phrase.txt', 'MonMotDePasse.txt', 'WifiPassword.txt', 'accessToken.json']) expect(skipped(n), n).toBe(true);
    for (const n of ['Jardin secret.pdf', 'passage.pdf', 'Clé de sol.pdf', 'Programme.pdf', 'étokène.txt', 'Code du travail.pdf', 'Accès pompiers.pdf', 'Identité visuelle.pdf', 'plan de masse.pdf']) expect(skipped(n), n).toBe(false);
  });
});
