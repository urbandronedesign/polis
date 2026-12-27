/**
 * Rhino .3dm, through McNeel's rhino3dm. The library has no mesher: surfaces show through the render meshes Rhino
 * saved with them. Pure: runs in rhino.worker.ts, and in Node for the tests.
 */

import type { File3dmObject, GeometryBase, Mesh, RhinoModule } from 'rhino3dm';
import { BadModel, counter, DAMAGED, MAX_OBJECTS, MAX_TRIANGLES, TOO_MANY, type Part, type Raw } from './raw';

/** Rows then columns, as Rhino writes them. */
type Rows = Record<`M${0 | 1 | 2 | 3}${0 | 1 | 2 | 3}`, number>;
type Rgb = { r: number; g: number; b: number };
type Data = Pick<Part, 'position' | 'index' | 'normal'>;
interface Item { mesh: Data | null; block: { id: string; at: number[] } | null; layer: number; colour: number; byParent: boolean; shown: boolean }

const IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const columns = (t: Rows): number[] => ([0, 1, 2, 3] as const).flatMap((c) => ([0, 1, 2, 3] as const).map((r) => t[`M${r}${c}`]));
const times = (a: number[], b: number[]): number[] => IDENTITY.map((_, i) => [0, 1, 2, 3].reduce((s, k) => s + a[4 * k + (i % 4)] * b[4 * Math.floor(i / 4) + k], 0));
const hex = ({ r, g, b }: Rgb): number => (r << 16) | (g << 8) | b;
/** Gives memory back to the library; `delete` is there but missing from its types. */
const free = (o: object | null): void => { (o as { delete?: () => void } | null)?.delete?.(); };
const MAX_DEPTH = 20;
const MAX_COPIES = 50_000;
/** Triangles made of one SubD. */
const MAX_SUBD = 400_000;

/** How many times a SubD can be split and stay light. A face with n sides gives n faces, then each gives 4: 2 triangles each. */
export function splits(faces: number, edges: number): number {
  const once = 2 * Math.max(4 * faces, 2 * edges);
  if (once > MAX_TRIANGLES) throw new BadModel(`Modèle trop lourd : une SubD de ${faces.toLocaleString('fr-FR')} faces. Simplifiez-la, ou importez le bâtiment seul.`);
  return 4 * once <= MAX_SUBD ? 2 : once <= MAX_SUBD ? 1 : 0;
}

/** `skip`: names of the layers of Polis's own export (dxf/site.ts), already on screen. */
export function read3dm(rhino: RhinoModule, bytes: Uint8Array, skip: string[] = []): Raw {
  const doc = rhino.File3dm.fromByteArray(bytes);
  if (!doc) throw new BadModel(DAMAGED);
  if (doc.objects.count > MAX_OBJECTS) {
    free(doc);
    throw new BadModel(TOO_MANY);
  }
  const ours = new Set(skip);
  const layers = new Map<number, { visible: boolean; ours: boolean }>();
  for (const l of doc.layers) {
    layers.set(l.index, { visible: l.isVisible, ours: ours.has(l.name) });
    free(l);
  }

  const unmeshed = new Map<string, number>();
  let site = 0;
  let hidden = 0;
  let subds = 0;

  // While reading, before each copy: the file holds its meshes compressed.
  const reading = counter();

  function data(m: Mesh): Data {
    reading(Math.max(2 * m.faces.count, m.vertices.count / 3));
    const b = m.toThreejsBuffers(false);
    let position: Part['position'] = b.position;
    // Buffers are 32-bit: far from the origin (Lambert-93) they move corners by up to half a metre.
    if (b.position.some((v) => Math.abs(v) > 1e5)) {
      const exact = new Float64Array(b.vertexCount * 3);
      for (let i = 0; i < b.vertexCount; i++) {
        const p = m.vertices.point3dAt(i);
        exact.set([p.X, p.Y, p.Z], 3 * i);
      }
      position = exact;
    }
    return { position, index: b.index ?? null, normal: b.normal ?? null };
  }
  function meshOf(g: GeometryBase): Data | null | undefined {
    if (g instanceof rhino.Mesh) return data(g);
    let m: Mesh | null = null;
    if (g instanceof rhino.Extrusion) m = g.getMesh(rhino.MeshType.Any);
    else if (g instanceof rhino.SubD) {
      // No stored mesh is needed: the faces are split twice, very close to the smooth surface.
      const times = splits(g.faces.count, g.edges.count);
      if (times) g.subdivide(times);
      m = rhino.Mesh.createFromSubDControlNet(g);
      subds++;
    } else if (g instanceof rhino.Brep) {
      m = new rhino.Mesh();
      let lacking = false;
      let pieces = 0;
      for (const f of g.faces) {
        const part = f.getMesh(rhino.MeshType.Any);
        if (part && (pieces += part.faces.count) > MAX_TRIANGLES) reading(pieces); // refuses, before one more copy
        if (part) m.append(part);
        else lacking = true;
        free(part);
        free(f);
      }
      if (lacking) {
        free(m);
        return null;
      }
    } else return undefined; // curves, texts, points: nothing to build with
    if (!m) return null;
    const out = m.faces.count ? data(m) : null;
    free(m);
    return out;
  }

  const top: Item[] = [];
  const members = new Map<string, Item>();
  const NAMES: [new (...a: never[]) => unknown, string][] = [[rhino.Extrusion, 'extrusion'], [rhino.SubD, 'SubD'], [rhino.Brep, 'polysurface']];
  for (const o of doc.objects as Iterable<File3dmObject>) {
    const [g, a] = [o.geometry, o.attributes];
    const layer = layers.get(a.layerIndex);
    const inBlock = a.isInstanceDefinitionObject;
    const shown = a.visible && a.mode !== rhino.ObjectMode.Hidden && layer?.visible !== false;
    if (layer?.ours) {
      if (shown && !inBlock) site++;
    } else if (!shown && !inBlock) hidden++;
    else {
      const block = g instanceof rhino.InstanceReferenceGeometry ? { id: g.parentIdefId, at: columns(g.xform as unknown as Rows) } : null;
      const mesh = block || !shown ? null : meshOf(g);
      if (mesh === null && !block && shown) {
        const kind = NAMES.find(([c]) => g instanceof c)?.[1] ?? 'objet';
        const where = `${kind}${a.name ? ` « ${a.name.slice(0, 40)} »` : ''}`;
        unmeshed.set(where, (unmeshed.get(where) ?? 0) + 1);
      }
      if (block || mesh) {
        const item: Item = { mesh: mesh ?? null, block, layer: a.layerIndex, colour: hex(a.drawColor(doc)), byParent: a.colorSource === rhino.ObjectColorSource.ColorFromParent, shown };
        if (inBlock) members.set(a.objectId, item);
        else top.push(item);
      }
    }
    free(a);
    free(g);
    free(o);
  }
  const blocks = new Map<string, Item[]>();
  let linked = 0;
  for (const d of doc.instanceDefinitions) {
    const ids = d.getObjectIds() as string[];
    if (d.isLinkedType && !ids.length) linked++;
    blocks.set(d.id, ids.flatMap((id) => members.get(id) ?? []));
    free(d);
  }

  const known = rhino.UnitSystem;
  const system = doc.settings.modelUnitSystem;
  const metres = system === known.None || system === known.Unset || system === known.CustomUnits ? 0 : rhino.RhinoMath.metersPerUnit(system);
  free(doc);

  const parts: Part[] = [];
  const count = counter();
  let copies = 0;
  (function place(items: Item[], at: number[] | null, colour: number, depth: number): void {
    // A block that holds itself, or blocks in blocks in blocks: a damaged or hostile file.
    if (depth > MAX_DEPTH) throw new BadModel(DAMAGED);
    for (const i of items) {
      if (!i.shown) continue;
      if (++copies > MAX_COPIES) throw new BadModel(`Modèle trop lourd : plus de ${MAX_COPIES} objets et blocs. Importez le bâtiment seul.`);
      const own = i.byParent ? colour : i.colour;
      if (i.block) place(blocks.get(i.block.id) ?? [], at ? times(at, i.block.at) : i.block.at, own, depth + 1);
      if (!i.mesh) continue;
      count((i.mesh.index?.length ?? i.mesh.position.length / 3) / 3);
      parts.push({ ...i.mesh, matrix: at, colour: own, opacity: 1 });
    }
  })(top, null, 0xffffff, 0);

  const lost = [...unmeshed.values()].reduce((s, v) => s + v, 0);
  const names = [...unmeshed].slice(0, 6).map(([k, v]) => (v > 1 ? `${k} × ${v}` : k)).join(', ');
  const cure = 'Dans Rhino, affichez le modèle en mode Ombré, puis enregistrez-le sans l’option « petite taille » (Save small) ; ou convertissez ces objets avec la commande _Mesh.';
  if (!parts.length) {
    throw new BadModel(lost ? `Aucun volume lisible : ${lost} objet${lost > 1 ? 's' : ''} sans maillage de rendu (${names}). ${cure}`
      : site ? 'Tous les objets sont sur les calques de l’export Polis (voisins, terrain…), déjà affichés ici. Mettez votre bâtiment sur son propre calque.'
        : 'Aucun volume visible dans ce fichier : seulement des courbes, des textes ou des calques masqués.');
  }
  const s = (n: number) => (n > 1 ? 's' : '');
  return {
    parts, unit: metres > 0 ? metres : null, up: 'z',
    notes: [
      ...(lost ? [`Manque${lost > 1 ? 'nt' : ''} ${lost} objet${s(lost)} sans maillage de rendu : ${names}${unmeshed.size > 6 ? '…' : ''}. ${cure}`] : []),
      ...(site ? [`${site} objet${s(site)} de l’export Polis non repris (voisins, terrain…) : déjà affichés ici.`] : []),
      ...(hidden ? [`${hidden} objet${s(hidden)} masqué${s(hidden)} ou sur un calque éteint : non repris.`] : []),
      ...(linked ? [`${linked} bloc${s(linked)} lié${s(linked)} à un autre fichier : absent${s(linked)}. Dans Rhino, incorporez-le${s(linked)} avec le Gestionnaire de blocs.`] : []),
      ...(subds ? ['Les SubD sont approchées par des facettes.'] : []),
      ...(metres > 0 ? [] : ['Ce fichier n’indique pas d’unité connue : choisissez-la ci-dessous.']),
    ],
  };
}
