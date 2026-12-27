/** Reads a .3dm away from the page. Apart from the other reader: the Rhino library weighs 4 MB. */

import rhino3dm from 'rhino3dm';
import wasm from 'rhino3dm/rhino3dm.wasm?url';
import { serve } from './job';
import { BadModel } from './raw';
import { read3dm } from './rhino';

serve(async ({ bytes, skip }) => {
  const rhino = await rhino3dm({ locateFile: () => wasm }).catch(() => { throw new BadModel('Le lecteur de fichiers Rhino n’a pas pu démarrer. Rechargez Polis.'); });
  return read3dm(rhino, bytes, skip);
});
