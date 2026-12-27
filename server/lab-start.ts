/** `npm run lab`: shares the built Polis with the computers of the same private network. */

import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { labAddresses, labFile, newCode, readLab, writeLab } from './lab';
import { serveLab } from './serve';

const dist = fileURLToPath(new URL('../dist', import.meta.url));
try {
  if (!existsSync(dist)) throw new Error('Polis n’est pas construit. Lancez d’abord : npm run build');
  const saved = await readLab();
  const all = labAddresses();
  const asked = process.argv[2] ?? saved.address;
  const address = asked ? all.find((a) => a.address === asked)?.address : all.length === 1 ? all[0].address : undefined;
  if (!address) {
    throw new Error(`${asked ? `${asked} n’est pas (ou plus) une adresse privée de cet ordinateur. ` : ''}${
      all.length ? `Choisissez celle du réseau du labo :\n${all.map((a) => `  npm run lab -- ${a.address}    (${a.name})`).join('\n')}` : 'Cet ordinateur n’est relié à aucun réseau privé.'}`);
  }
  const config = { ...saved, address, code: saved.code ?? newCode() };
  await writeLab(config);
  const { url } = await serveLab(dist, config);
  console.log(`Polis est partagé sur le réseau du labo.\n\n  Adresse : ${url}\n  Code    : ${config.code}\n\nRéglages : ${labFile()}\nCtrl+C pour arrêter.`);
} catch (e) {
  const { code, message } = e as NodeJS.ErrnoException;
  console.error(code === 'EADDRINUSE' ? 'Polis est déjà partagé depuis cet ordinateur.' : message);
  process.exit(1);
}
