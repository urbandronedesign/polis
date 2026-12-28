/** `npm start`: the built Polis in an ordinary browser, without the desktop window. */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { folders } from './library/backup';
import { pickOnWindows } from './library/pick';
import { PORT, serve } from './serve';
import { createSession } from './session';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
if (!existsSync(dist)) {
  console.error('Polis n’est pas construit. Lancez d’abord : npm run build');
  process.exit(1);
}
if (process.platform === 'win32') folders.pick = pickOnWindows;
const port = Number(process.env.POLIS_PORT) || PORT;
try {
  const session = createSession();
  const { url } = await serve(dist, port, session);
  console.log(`Polis est ouvert à cette adresse. Ce lien marche une fois :\n\n  ${session.link(new URL(url).host)}\n\nEnsuite, et pour un autre navigateur : ${url}`);
} catch (e) {
  const { code, message } = e as NodeJS.ErrnoException;
  console.error(code === 'EADDRINUSE' ? `Le port ${port} est déjà utilisé : Polis est peut-être déjà ouvert.` : message);
  process.exit(1);
}
