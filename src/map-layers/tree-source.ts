/** Trees of the main map: the city's register where there is one, and OpenStreetMap (`src/data/trees`). */

import { crownOf, girthText, heightText, loadTrees, registerOf, sourcesOf, sourceText, type TreeRecord } from '../data/trees';
import { habitOf } from './tree-style';
import { treeLayer, type TreeItem } from './trees';

const OSM = '© contributeurs OpenStreetMap, ODbL';

export const fromRecord = (t: TreeRecord): TreeItem => ({
  id: t.id, at: t.at, name: t.name, latin: t.latin, habit: habitOf(t.latin, t.cycle?.value ?? null, t.leaf?.value ?? null), crown: crownOf(t), remarkable: t.remarkable, doubtful: t.doubtful,
  height: t.height && heightText(t.height.value), girth: girthText(t),
  more: [...(t.form ? [`taille : ${t.form.label}`] : []), ...(t.stage ? [`stade : ${t.stage}`] : []), ...(t.honour?.why ? [t.honour.why] : []), ...(t.note ? [t.note] : []), ...(t.planted ? [`planté en ${t.planted.value}`] : []), ...(t.osmSays ? [`OpenStreetMap indique ${t.osmSays} : à vérifier sur place`] : [])],
  source: [registerOf(t.register)?.owner, t.osm && 'OpenStreetMap'].filter(Boolean).join(' et '),
});

export const trees = treeLayer(`Registre des arbres de la ville, s’il existe. ${OSM}.`, async ({ frame }, v) => {
  const [[w, s], [e, n]] = [frame.toLonLat([v.x0, v.y0]), frame.toLonLat([v.x1, v.y1])];
  const got = await loadTrees(frame, { w, s, e, n });
  const lost = [...new Set(got.missing)].join(', ');
  // An empty map would then read as "no tree here".
  if (!got.trees.length && lost) throw new Error(lost);
  return {
    trees: got.trees.map(fromRecord),
    lost: lost && `${lost.charAt(0).toUpperCase()}${lost.slice(1)} : non récupéré, des arbres peuvent manquer`,
    source: sourcesOf(got.trees).map((s) => `${s.replace(/\.$/, '')}.`).join(' ') || `${OSM}.`,
    lead: got.register.state === 'uncovered' ? 'Aucun registre public connu ici : seuls les arbres notés dans OpenStreetMap.' : undefined,
    notes: [sourceText(got)],
  };
});
