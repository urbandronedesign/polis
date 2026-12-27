/**
 * The desktop window. Nothing of Polis lives here: it starts the local server,
 * shows the page it serves, and keeps that page away from the rest of the computer.
 */

import { app, BrowserWindow, dialog, Menu, session, shell, type WebContents } from 'electron';
import path from 'node:path';
import { PORT, serve, type Serving } from '../server/serve';

// Drawings and the PLU knowledge base are in this folder. Not Electron's default,
// %APPDATA%\Polis: the encrypted Cesium key already lives there (server/secrets.ts).
// Only the automatic test sets POLIS_USER_DATA; it alone may use another port.
const testFolder = process.env.POLIS_USER_DATA;
const folder = testFolder ?? path.join(process.env.LOCALAPPDATA ?? app.getPath('appData'), 'Polis', 'app');
const port = (testFolder && Number(process.env.POLIS_PORT)) || PORT;
app.setPath('userData', folder);

let server: Serving | null = null;
let main: BrowserWindow | null = null;

const isPolis = (url: string) => server !== null && URL.canParse(url) && new URL(url).origin === server.url;
const openOutside = (url: string) => {
  if (URL.canParse(url) && /^https?:$/.test(new URL(url).protocol) && !isPolis(url)) void shell.openExternal(url);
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
      return await serve(path.join(app.getAppPath(), 'dist'), port);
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
  const choice = dialog.showMessageBoxSync(main!, {
    type: 'info', title: 'Mes données', buttons: ['Fermer', 'Ouvrir le dossier'], defaultId: 0, cancelId: 0, noLink: true,
    message: 'Vos dessins et vos lectures de PLU restent sur cet ordinateur.',
    detail:
      `Dossier : ${folder}\n\nCe que vous aviez fait dans un navigateur (Chrome, Edge…) n’est pas repris ici. ` +
      'La base de connaissances PLU se transfère : dans les Réglages (⚙), exportez-la depuis le navigateur, puis importez-la ici. ' +
      'Les dessins et les briefs se transfèrent parcelle par parcelle : « Enregistrer le projet », puis « Ouvrir un projet… ». Les réglages et les conversations ne se transfèrent pas.\n\nLa clé Cesium, elle, est commune aux deux.',
  });
  if (choice === 1) void shell.openPath(folder);
}

function menu(): Menu {
  return Menu.buildFromTemplate([
    { label: 'Fichier', submenu: [{ label: 'Mes données…', click: aboutData }, { type: 'separator' }, { role: 'quit', label: 'Quitter' }] },
    {
      label: 'Affichage',
      submenu: [
        { role: 'reload', label: 'Recharger' }, { type: 'separator' },
        { role: 'zoomIn', label: 'Agrandir', accelerator: 'CmdOrCtrl+=' }, { role: 'zoomOut', label: 'Réduire' }, { role: 'resetZoom', label: 'Taille normale' },
        { type: 'separator' }, { role: 'togglefullscreen', label: 'Plein écran' }, { role: 'toggleDevTools', label: 'Outils de développement' },
      ],
    },
  ]);
}

async function open(): Promise<void> {
  server = await start();
  if (!server) return app.quit();
  limitPermissions();
  nameDownloads();
  Menu.setApplicationMenu(menu());

  const win = (main = new BrowserWindow({
    width: 1440, height: 900, minWidth: 900, minHeight: 600, show: false, title: 'Polis', backgroundColor: '#F4F1E9',
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false, webviewTag: false, spellcheck: false }, // spelling would download dictionaries
  }));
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
  await win.loadURL(server.url);
  // Otherwise Chromium may erase the knowledge base by itself when the disk is nearly full.
  await win.webContents.executeJavaScript('navigator.storage.persist()').catch(() => {});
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
app.on('will-quit', () => server?.close());

// Two Polis at once would write over each other's drawings.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!main) return;
    if (main.isMinimized()) main.restore();
    main.focus();
  });
  app.whenReady().then(open).catch((e: Error) => {
    dialog.showErrorBox('Polis', e.message);
    app.quit();
  });
}
