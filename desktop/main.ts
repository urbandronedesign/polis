/**
 * The desktop window. Nothing of Polis lives here: it starts the local server,
 * shows the page it serves, and keeps that page away from the rest of the computer.
 */

import { app, BrowserWindow, dialog, Menu, session, shell, type WebContents } from 'electron';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { labAddresses, newCode, readLab, writeLab } from '../server/lab';
import { folders } from '../server/library/backup';
import { libraryDir } from '../server/library/folder';
import { placeOf } from '../server/library/place';
import { PORT, serve, serveLab, type Serving } from '../server/serve';
import { createSession } from '../server/session';
import { updates } from './updates';

// Drawings and the PLU knowledge base are in this folder. Not Electron's default,
// %APPDATA%\Polis: the encrypted Cesium key already lives there (server/secrets.ts).
// Only the automatic test sets POLIS_USER_DATA; it alone may use another port.
const testFolder = process.env.POLIS_USER_DATA;
const folder = testFolder ?? path.join(process.env.LOCALAPPDATA ?? app.getPath('appData'), 'Polis', 'app');
const port = (testFolder && Number(process.env.POLIS_PORT)) || PORT;
app.setPath('userData', folder);

let server: Serving | null = null;
/** Only this window may use the local server: other programs of the computer do not know its secret. */
const access = createSession();
let main: BrowserWindow | null = null;
folders.pick = async (title, buttonLabel) => {
  if (!main) return null;
  const { canceled, filePaths } = await dialog.showOpenDialog(main, { title, buttonLabel, properties: ['openDirectory', 'createDirectory'] });
  return canceled ? null : filePaths[0] ?? null;
};
/** With the code it was started with: the file may have changed since. */
let shared: (Serving & { code: string }) | null = null;

const newVersions = updates(() => main, () => shared !== null);

/** A project opened from the desktop: a double click gives its path. It waits here until the page is ready. */
const projectIn = (args: string[]) => args.slice(1).find((a) => /\.polis$/i.test(a) && !a.startsWith('-'));
let asked = projectIn(process.argv);
let ready = false;
async function openAsked(): Promise<void> {
  if (!asked || !ready || !main) return;
  const file = asked;
  asked = undefined;
  try {
    // Handed over as text: beyond this it no longer fits in one message. Polis itself opens bigger ones, from its own menu.
    if ((await stat(file)).size > 100_000_000) throw new Error('Ce projet est lourd (plus de 100 Mo) : ouvrez-le depuis Polis, bouton « Projets », « Ouvrir un fichier .polis… ».');
    const detail = JSON.stringify({ name: path.basename(file), data: (await readFile(file)).toString('base64') });
    // Not awaited: the page may ask a question before it answers. It checks the file as it does any other.
    void main.webContents.executeJavaScript(`document.dispatchEvent(new CustomEvent('polis:project', { detail: ${detail} })); 0`, true).catch(() => {});
  } catch (e) {
    dialog.showMessageBoxSync(main, { type: 'warning', title: 'Polis', buttons: ['Fermer'], noLink: true, message: `Projet non ouvert : ${path.basename(file)}`, detail: (e as Error).message });
  }
}

const isPolis = (url: string) => server !== null && URL.canParse(url) && new URL(url).origin === server.url;
const openOutside = (url: string) => {
  if (URL.canParse(url) && /^https?:$/.test(new URL(url).protocol) && !isPolis(url)) void shell.openExternal(url);
};

/** What the page's own menus may ask for (src/ui/desktop.ts). Anything else is refused. */
const actions: Record<string, (win: BrowserWindow) => void> = {
  data: aboutData,
  share: () => void share(),
  update: () => void newVersions.ask(),
  'update-download': () => void newVersions.download(),
  'update-restart': () => newVersions.restart(),
  'update-page': () => newVersions.page(),
  'update-later': () => newVersions.later(),
  quit: () => app.quit(),
  fullscreen: (win) => win.setFullScreen(!win.isFullScreen()),
  'zoom-in': ({ webContents: w }) => { w.zoomLevel = Math.min(5, w.zoomLevel + 0.5); },
  'zoom-out': ({ webContents: w }) => { w.zoomLevel = Math.max(-3, w.zoomLevel - 0.5); },
  'zoom-reset': ({ webContents: w }) => { w.zoomLevel = 0; },
};

/** Holds for every page, the print window included. */
function confine(contents: WebContents): void {
  contents.on('will-navigate', (e) => {
    if (isPolis(e.url) && contents === main?.webContents) return;
    e.preventDefault();
    openOutside(e.url);
  });
  contents.on('will-redirect', (e) => { if (!isPolis(e.url)) e.preventDefault(); });
  contents.on('will-attach-webview', (e) => e.preventDefault());
  contents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('polis-app:')) {
      const name = url.slice('polis-app:'.length);
      // Later: a message box opened here would freeze the page that is asking.
      if (contents === main?.webContents && isPolis(contents.getURL()) && Object.hasOwn(actions, name)) setImmediate(() => { if (main) actions[name](main); });
      return { action: 'deny' };
    }
    // The dossier to print is written by Polis into an empty window (src/report/export.ts).
    if ((url === '' || url === 'about:blank') && contents === main?.webContents) {
      return { action: 'allow', overrideBrowserWindowOptions: { autoHideMenuBar: true, width: 900, height: 1000 } };
    }
    openOutside(url);
    return { action: 'deny' };
  });
}

/** The page needs none of the camera, microphone, position, notifications… */
const GRANTED = new Set([
  'fullscreen', 'clipboard-sanitized-write', 'persistent-storage',
  'local-network-access', 'local-network', 'loopback-network', // the assistant's server, on the school's network
]);
function limitPermissions(): void {
  const s = session.defaultSession;
  s.setPermissionRequestHandler((contents, permission, done) => done(contents === main?.webContents && isPolis(contents.getURL()) && GRANTED.has(permission)));
  s.setPermissionCheckHandler((_contents, permission, origin) => isPolis(origin) && GRANTED.has(permission));
}

async function start(): Promise<Serving | null> {
  for (;;) {
    try {
      return await serve(path.join(app.getAppPath(), 'dist'), port, access);
    } catch (e) {
      const { code, message } = e as NodeJS.ErrnoException;
      const taken = code === 'EADDRINUSE' || code === 'EACCES';
      const choice = dialog.showMessageBoxSync({
        type: 'warning', title: 'Polis', buttons: ['Réessayer', 'Quitter'], defaultId: 0, cancelId: 1, noLink: true,
        message: taken ? `Polis ne peut pas s’ouvrir : le port ${port} est pris par un autre programme.` : 'Polis ne peut pas s’ouvrir.',
        detail: taken
          ? 'Vos dessins sont intacts. Ils sont liés à ce port : Polis n’en utilise pas un autre, car il s’ouvrirait vide.\n\nFermez l’autre programme (peut-être Polis lancé avec « npm start »), ou redémarrez l’ordinateur, puis réessayez.'
          : message,
      });
      if (choice === 1) return null;
    }
  }
}

function aboutData(): void {
  let projects = 'dossier choisi illisible, voir « Projets »';
  try { projects = placeOf(libraryDir()); } catch { /* said above */ }
  const choice = dialog.showMessageBoxSync(main!, {
    type: 'info', title: 'Mes données', buttons: ['Fermer', 'Ouvrir le dossier'], defaultId: 0, cancelId: 0, noLink: true,
    message: 'Vos projets, vos dessins et vos lectures de PLU restent sur cet ordinateur.',
    detail:
      `Dossier : ${folder}\nBibliothèque des projets : ${projects}\n\nCe que vous aviez fait dans un navigateur (Chrome, Edge…) n’est pas repris ici. ` +
      'La base de connaissances PLU se transfère : dans les Réglages (⚙), exportez-la depuis le navigateur, puis importez-la ici. ' +
      'Les dessins et les briefs se transfèrent parcelle par parcelle : « Enregistrer le projet », puis « Ouvrir un projet… ». Les réglages et les conversations ne se transfèrent pas.\n\nLa clé Cesium, elle, est commune aux deux.',
  });
  if (choice === 1) void shell.openPath(folder);
}

/** Lets the other computers of the lab use this Polis in their browser, until this window closes. */
async function share(): Promise<void> {
  const box = (o: Omit<Electron.MessageBoxSyncOptions, 'title' | 'noLink'>) => dialog.showMessageBoxSync(main!, { title: 'Partager sur le réseau du labo', noLink: true, ...o });
  try {
    if (!shared) {
      const saved = await readLab();
      const all = labAddresses();
      if (!all.length) return void box({ type: 'warning', buttons: ['Fermer'], message: 'Cet ordinateur n’est relié à aucun réseau privé.' });
      const choice = box({
        type: 'question', buttons: [...all.map((a) => `${a.address} (${a.name})`), 'Annuler'], cancelId: all.length, defaultId: Math.max(0, all.findIndex((a) => a.address === saved.address)),
        message: 'Sur quel réseau partager Polis ?',
        detail: 'Les ordinateurs de ce réseau pourront ouvrir Polis avec un code. Vos dessins et votre clé Cesium ne sont pas partagés.\n\nWindows peut demander une autorisation : ne cochez que « Réseaux privés ».',
      });
      if (choice >= all.length) return;
      const config = { ...saved, address: all[choice].address, code: saved.code ?? newCode() };
      await writeLab(config);
      shared = { ...(await serveLab(path.join(app.getAppPath(), 'dist'), config, port)), code: config.code };
    }
    const stop = box({
      type: 'info', buttons: ['Garder le partage', 'Arrêter le partage'], defaultId: 0, cancelId: 0,
      message: `Adresse : ${shared.url}\nCode : ${shared.code}`,
      detail: 'À ouvrir dans Edge ou Chrome sur les autres ordinateurs. Le partage s’arrête quand vous fermez Polis. Un code modifié dans le fichier de réglages ne vaut qu’au partage suivant.',
    });
    if (stop === 1) {
      shared.close();
      shared = null;
    }
  } catch (e) {
    const { code, message } = e as NodeJS.ErrnoException;
    box({ type: 'warning', buttons: ['Fermer'], message: code === 'EADDRINUSE' ? 'Polis est déjà partagé depuis cet ordinateur (« npm run lab » ?).' : message });
  }
}

/** Seen on a Mac only, at the top of the screen. Elsewhere it is hidden, for its keys: the page has its own menus. */
function menu(): Menu {
  return Menu.buildFromTemplate([
    ...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []),
    { label: 'Fichier', submenu: [{ label: 'Mes données…', click: aboutData }, { label: 'Partager sur le réseau du labo…', click: () => void share() }, { type: 'separator' }, { role: 'quit', label: 'Quitter' }] },
    // On a Mac, copy and paste only work through this menu.
    ...(process.platform === 'darwin' ? [{ role: 'editMenu' as const }] : []),
    {
      label: 'Affichage',
      submenu: [
        { role: 'reload', label: 'Recharger' }, { type: 'separator' },
        { role: 'zoomIn', label: 'Agrandir', accelerator: 'CmdOrCtrl+=' }, { role: 'zoomOut', label: 'Réduire' }, { role: 'resetZoom', label: 'Taille normale' },
        { type: 'separator' }, { role: 'togglefullscreen', label: 'Plein écran' }, { role: 'toggleDevTools', label: 'Outils de développement' },
      ],
    },
    { label: 'Aide', submenu: [{ label: `Rechercher une mise à jour… (version ${app.getVersion()})`, click: () => void newVersions.ask() }] },
  ]);
}

async function open(): Promise<void> {
  server = await start();
  if (!server) return app.quit();
  limitPermissions();
  nameDownloads();
  Menu.setApplicationMenu(menu());

  const win = (main = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600, show: false, title: 'Polis', backgroundColor: '#16150F',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false }, // spelling would download dictionaries
  }));
  if (process.platform !== 'darwin') win.setMenuBarVisibility(false);
  win.once('ready-to-show', () => { win.maximize(); });
  win.on('close', () => session.defaultSession.flushStorageData());
  win.on('closed', () => { main = null; app.quit(); }); // a print window left open must not keep Polis running
  win.webContents.on('render-process-gone', (_e, { reason }) => {
    if (reason === 'clean-exit' || win.isDestroyed()) return;
    const choice = dialog.showMessageBoxSync(win, {
      type: 'error', title: 'Polis', buttons: ['Recharger', 'Quitter'], defaultId: 0, cancelId: 1, noLink: true,
      message: 'L’affichage s’est arrêté.', detail: `Votre dernier dessin enregistré est intact. (${reason})`,
    });
    if (choice === 0) win.reload();
    else app.quit();
  });
  win.webContents.on('did-finish-load', () => newVersions.again());
  await win.loadURL(access.link(new URL(server.url).host)); // gives the window its secrets, then opens Polis
  // Otherwise Chromium may erase the knowledge base by itself when the disk is nearly full.
  await win.webContents.executeJavaScript('navigator.storage.persist()').catch(() => {});
  ready = true;
  void openAsked();
  if (!testFolder || process.env.POLIS_TEST_UPDATE) newVersions.atLaunch();
}

/** Every download asks where to go. */
function nameDownloads(): void {
  session.defaultSession.on('will-download', (_e, item) => {
    const ext = path.extname(item.getFilename()).slice(1);
    item.setSaveDialogOptions({ title: 'Enregistrer sous', defaultPath: path.join(app.getPath('documents'), item.getFilename()), filters: ext ? [{ name: ext === 'polis' ? 'Projet Polis' : ext.toUpperCase(), extensions: [ext] }] : [] });
  });
}

app.on('web-contents-created', (_e, contents) => confine(contents));
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => { server?.close(); shared?.close(); });

// On a Mac, the double click comes this way.
app.on('open-file', (e, file) => { e.preventDefault(); asked = file; void openAsked(); });

// Two Polis at once would write over each other's drawings.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_e, args) => {
    asked = projectIn(args) ?? asked;
    if (!main) return;
    void openAsked();
    if (main.isMinimized()) main.restore();
    main.focus();
  });
  app.whenReady().then(open).catch((e: Error) => {
    dialog.showErrorBox('Polis', e.message);
    app.quit();
  });
}
