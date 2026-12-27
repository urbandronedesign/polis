/** `npm start`: the built Polis in an ordinary browser, without the desktop window. */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PORT, serve } from './serve';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
if (!existsSync(dist)) {
  console.error('Polis n’est pas construit. Lancez d’abord : npm run build');
  process.exit(1);
}
const port = Number(process.env.POLIS_PORT) || PORT;
try {
  console.log(`Polis : ${(await serve(dist, port)).url}`);
} catch (e) {
  const { code, message } = e as NodeJS.ErrnoException;
  console.error(code === 'EADDRINUSE' ? `Le port ${port} est déjà utilisé : Polis est peut-être déjà ouvert.` : message);
  process.exit(1);
}
