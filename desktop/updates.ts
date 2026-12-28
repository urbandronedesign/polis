/**
 * New versions, from the project's GitHub releases. Nothing is downloaded or installed without a yes. The installers are not
 * signed: what protects the update is the checksum in latest.yml, which electron-updater compares before it installs.
 */

import { app, dialog, shell, type BrowserWindow } from 'electron';
import electronUpdater from 'electron-updater';

const DOWNLOADS = 'https://github.com/urbandronedesign/polis/releases/latest';
const LAUNCH_WAIT_MS = 8_000;

export interface Updates {
  /** Asked from the menu: always answers something. */
  ask(): Promise<void>;
  /** At launch: silent unless there is a new version. */
  atLaunch(): void;
}

/** `sharing`: other computers are using this Polis now, and closing it would stop them. */
export function updates(window: () => BrowserWindow | null, sharing: () => boolean): Updates {
  let busy = false;
  const box = async (o: Omit<Electron.MessageBoxOptions, 'title' | 'noLink'>): Promise<number> => {
    const win = window();
    return win ? (await dialog.showMessageBox(win, { title: 'Mise à jour de Polis', noLink: true, ...o })).response : -1;
  };

  async function run(asked: boolean): Promise<void> {
    if (busy) return void (asked && await box({ type: 'info', buttons: ['Fermer'], message: 'Une mise à jour est déjà en cours.' }));
    if (!app.isPackaged) return void (asked && await box({ type: 'info', buttons: ['Fermer'], message: 'Seul Polis installé se met à jour.' }));
    busy = true;
    // Read here and not at the top: electron-updater starts as soon as `autoUpdater` is touched.
    const { autoUpdater } = electronUpdater;
    autoUpdater.autoDownload = false;
    autoUpdater.autoInstallOnAppQuit = false;
    const progress = (p: { percent: number }) => window()?.setProgressBar(p.percent / 100);
    const quiet = () => {}; // the same error also rejects the call below; unheard, it would stop the app
    autoUpdater.on('error', quiet);
    autoUpdater.on('download-progress', progress);
    let step = 'La recherche de mise à jour n’a pas abouti.';
    try {
      const found = await autoUpdater.checkForUpdates();
      if (!found?.isUpdateAvailable) {
        if (asked) await box({ type: 'info', buttons: ['Fermer'], message: `Polis est à jour (version ${app.getVersion()}).` });
        return;
      }
      const { version } = found.updateInfo;
      // A Mac refuses to replace an app that has no paid Apple signature: the person installs it by hand.
      if (process.platform === 'darwin') {
        const go = await box({
          type: 'info', buttons: ['Ouvrir la page', 'Plus tard'], defaultId: 0, cancelId: 1,
          message: `Polis ${version} est disponible.`, detail: `Vous avez la version ${app.getVersion()}. Sur Mac, téléchargez la nouvelle version et remplacez l’ancienne dans Applications. Vos dessins et vos réglages sont gardés.`,
        });
        if (go === 0) await shell.openExternal(DOWNLOADS);
        return;
      }
      const wanted = await box({
        type: 'info', buttons: ['Télécharger', 'Plus tard'], defaultId: 0, cancelId: 1,
        message: `Polis ${version} est disponible.`,
        detail: `Vous avez la version ${app.getVersion()}. Le téléchargement fait environ 120 Mo ; vous pouvez continuer à travailler pendant ce temps. Vos dessins et vos réglages sont gardés.`,
      });
      if (wanted !== 0) return;
      asked = true; // from here on, a failure is said
      step = 'Le téléchargement n’a pas abouti. Votre version reste en place.';
      await autoUpdater.downloadUpdate();
      window()?.setProgressBar(-1);
      const now = await box({
        type: 'question', buttons: ['Redémarrer maintenant', 'Plus tard'], defaultId: 1, cancelId: 1,
        message: `Polis ${version} est prêt à être installé.`,
        detail: sharing()
          ? 'Polis est partagé en ce moment : redémarrer coupe les autres ordinateurs. Avec « Plus tard », Polis le proposera de nouveau à la prochaine ouverture.'
          : 'Polis se ferme, s’installe, puis s’ouvre de nouveau. Avec « Plus tard », il le proposera de nouveau à la prochaine ouverture.',
      });
      if (now === 0) autoUpdater.quitAndInstall(true, true);
    } catch (e) {
      console.warn('Update', e);
      if (asked) await box({ type: 'warning', buttons: ['Fermer'], message: step, detail: 'Vérifiez la connexion à internet, puis réessayez avec « Fichier », « Rechercher une mise à jour… ».' });
    } finally {
      window()?.setProgressBar(-1);
      autoUpdater.off('error', quiet);
      autoUpdater.off('download-progress', progress);
      busy = false;
    }
  }
  return { ask: () => run(true), atLaunch: () => { setTimeout(() => void run(false), LAUNCH_WAIT_MS); } };
}
