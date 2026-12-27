/** Reads .glb, .gltf and .obj away from the page: it stays usable, and can be cancelled. */

import { readGltf } from './gltf';
import { serve } from './job';
import { readObj } from './obj';

serve(async ({ kind, bytes }) => (kind === 'obj' ? readObj(new TextDecoder().decode(bytes)) : readGltf(bytes)));
