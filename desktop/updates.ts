/**
 * New versions, from the project's GitHub releases. Nothing is downloaded or installed without a yes. The installers are not
 * signed: what protects the update is the checksum in latest.yml, which electron-updater compares before it installs.
 * Shown by a card in Polis's own page (src/ui/update.ts).
 */

import { app, shell, type BrowserWindow } from 'electron';
import electronUpdater from 'electron-updater';
import { updateSteps } from './updateSteps';

const DOWNLOADS = 'https://github.com/urbandronedesign/polis/releases/latest';
const LAUNCH_WAIT_MS = 8_000;

/** `sharing`: other computers are using this Polis now, and closing it would stop them. */
export function updates(window: () => BrowserWindow | null, sharing: () => boolean) {
  let known: typeof electronUpdater.autoUpdater | null = null;
  // Not at the top: electron-updater starts as soon as `autoUpdater` is touched.
  const updater = () => {
    if (known) return known;
    known = electronUpdater.autoUpdater;
    known.autoDownload = false;
    known.autoInstallOnAppQuit = false;
    known.on('error', (e) => steps.broken(e)); // the same error also rejects the call; unheard, it would stop the app
    return known;
  };
  const steps = updateSteps({
    current: app.getVersion(),
    unpackaged: !app.isPackaged,
    byHand: process.platform === 'darwin',
    sharing,
    feed: {
      async check() {
        const found = await updater().checkForUpdates();
        return found?.isUpdateAvailable ? found.updateInfo.version : null;
      },
      async download(percent) {
        const progress = (p: { percent: number }) => {
          window()?.setProgressBar(p.percent / 100); // on the taskbar, for when Polis is behind another window
          percent(p.percent);
        };
        updater().on('download-progress', progress);
        try {
          await updater().downloadUpdate();
        } finally {
          updater().off('download-progress', progress);
          window()?.setProgressBar(-1);
        }
      },
      install: () => updater().quitAndInstall(true, true),
      page: () => void shell.openExternal(DOWNLOADS),
    },
    show(state, focus) {
      const detail = JSON.stringify({ state, focus });
      void window()?.webContents.executeJavaScript(`document.dispatchEvent(new CustomEvent('polis:update', { detail: ${detail} })); 0`).catch(() => {});
    },
  });
  return { ...steps, atLaunch: () => { setTimeout(() => void steps.quietly(), LAUNCH_WAIT_MS); } };
}
