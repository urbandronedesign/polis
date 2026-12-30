/** The imported models of a parcel (src/import/store.ts), into a project and out of it. */

import { getFile, putFile, savedList, saveList, type Saved } from '../import/store';
import type { ProjectFile } from '../project/file';
import { partFiles, storedParts } from '../project/parts';
import type { Asset } from './asset';
import { openPolis, packProject, sha256Of, writeProject, type PlacedModel, type Progress, type Project, type ReadProject } from './container';

export interface ModelsOf {
  models: PlacedModel[];
  assets: Asset[];
  /** Models this browser has lost and nobody can find again: their names, for the person. */
  missing: string[];
  bytes(sha256: string): Promise<Blob | null>;
}

/** Each file is read once in its life here: its SHA-256 is then kept beside its place. */
export async function modelsOf(parcelId: string, progress?: Progress): Promise<ModelsOf> {
  const models: PlacedModel[] = [];
  const missing: string[] = [];
  const assets = new Map<string, Asset>();
  const kept = new Map<string, Blob>();
  const at = new Map<string, string>();
  const read = async (id: string) => {
    // An error is not a lost file: the page may be closing. Saving without the model would then drop it.
    const bytes = await getFile(parcelId, id).catch(() => { throw new Error('Un modèle importé n’a pas pu être lu dans ce navigateur. Réessayez.'); });
    return bytes?.length ? new Blob([bytes as Uint8Array<ArrayBuffer>]) : null;
  };
  const list = savedList(parcelId);
  for (const [i, s] of list.entries()) {
    let { sha256, size } = s;
    if (!sha256 || !size) {
      const b = await read(s.id);
      if (!b) { missing.push(s.name); continue; }
      sha256 = await sha256Of(b, (p) => progress?.((i + p) / list.length));
      size = b.size;
      kept.set(sha256, b);
      saveList(parcelId, savedList(parcelId).map((x) => (x.id === s.id ? { ...x, sha256, size } : x)));
    }
    at.set(sha256, s.id);
    models.push({ sha256, kind: s.kind, placement: s.placement });
    // The same file placed twice is carried once. Its source is not asked for yet: left blank, never guessed.
    assets.set(sha256, { sha256, size, name: s.name, kind: 'model', source: '', licence: '', author: '', date: '', frame: { crs: 'local', unit: s.placement.unit, up: s.placement.axis } });
  }
  // Files of the parts of the project (project/parts.ts): under their SHA-256 already.
  for (const a of partFiles(storedParts(parcelId))) if (!assets.has(a.sha256)) { assets.set(a.sha256, a); at.set(a.sha256, a.sha256); }
  return {
    models, assets: [...assets.values()], missing,
    async bytes(sha) {
      const id = at.get(sha);
      return kept.get(sha) ?? (id === undefined ? null : read(id));
    },
  };
}

/** Said to be saved only once read again: what this Polis writes, it must be able to open. */
async function readsBack(blob: Blob, wanted: Project): Promise<boolean> {
  try {
    const back = await openPolis(blob);
    return !back.lost && !back.project.scanLost && !back.project.shapesLost && back.models.length === wanted.models.length;
  } catch {
    return false;
  }
}

/**
 * The .polis file to save: with the parcel's models when it has some, otherwise version 1, which older Polis open.
 * `missing`: models without their file. The rest is saved all the same, and the person is told.
 */
export async function polisFile(project: ProjectFile, progress?: Progress): Promise<{ blob: Blob; missing: string[] }> {
  const { models, assets, missing, bytes } = await modelsOf(project.parcel.id, progress);
  const files = new Map<string, Blob>();
  for (const a of assets) {
    const b = await bytes(a.sha256);
    if (b) files.set(a.sha256, b);
    else missing.push(a.name);
  }
  const all = { project, models, assets };
  const blob = models.length ? await packProject(all, files) : new Blob([writeProject(all)], { type: 'application/json;charset=utf-8' });
  if (!(await readsBack(blob, all))) throw new Error('Ce projet est trop gros ou contient une valeur que Polis ne saurait pas relire : le fichier n’a pas été enregistré. Votre travail reste dans ce navigateur.');
  return { blob, missing };
}

/**
 * Brings the files of a project into this browser, under new numbers. Shows nothing yet: the list is given back, to be put
 * in place with the rest of the project (src/project/work.ts). A model whose file cannot be had keeps its name and place.
 */
export async function storeModels(p: ReadProject & { file(sha256: string): Promise<Blob> }, parcelId: string, progress?: Progress): Promise<{ list: Saved[]; missing: string[] }> {
  const list: Saved[] = [];
  const missing: string[] = [];
  const stamp = Date.now().toString(36);
  for (const [i, m] of p.models.entries()) {
    const a = p.assets.find((x) => x.sha256 === m.sha256);
    const name = a?.name ?? 'modèle sans nom';
    const id = `${stamp}-p${i.toString(36)}`;
    list.push({ id, name, kind: m.kind, placement: m.placement, ...(a ? { sha256: a.sha256, size: a.size } : {}) });
    const b = await p.file(m.sha256).catch((e: Error) => { if (e.name === 'Unreachable') throw e; return null; });
    if (!b) missing.push(name);
    else await putFile(parcelId, id, new Uint8Array(await b.arrayBuffer())).catch(() => { throw new Error('Mémoire du navigateur pleine : les modèles du projet n’ont pas pu être ajoutés. Rien n’a été changé.'); });
    progress?.((i + 1) / p.models.length);
  }
  for (const a of partFiles(p.project.parts ?? [])) {
    const b = await p.file(a.sha256).catch((e: Error) => { if (e.name === 'Unreachable') throw e; return null; });
    if (!b) missing.push(a.name);
    else await putFile(parcelId, a.sha256, new Uint8Array(await b.arrayBuffer())).catch(() => { throw new Error('Mémoire du navigateur pleine : les fichiers du projet n’ont pas pu être ajoutés. Rien n’a été changé.'); });
  }
  return { list, missing };
}
