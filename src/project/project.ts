/** Saving and opening a project file from the app. */

import { loadBrief, type Brief } from '../brief/brief';
import { savedList } from '../import/store';
import { openPolis, undated, writeProject, type Progress } from '../library/container';
import type { Desk } from '../library/desk';
import { modelsOf, polisFile } from '../library/models';
import type { ParcelDossier } from '../plu/fetch';
import { loadTyped } from '../plu/typed';
import { downloadBlob } from '../report/export';
import { storedCut } from '../realistic/cut';
import { storeAside, storedAside, storedScan } from '../splat/saved';
import { fileName } from './file';
import { gather, hasWork, storedDrawing, storedStreet } from './work';

/** Returns what to tell the person; empty when all is in the file. */
export async function saveProject(d: ParcelDossier, brief: Brief | null, progress?: Progress): Promise<string> {
  const { blob, missing } = await polisFile(gather(d, brief), progress);
  downloadBlob(blob, fileName(d.parcel.id, new Date().toLocaleDateString('sv')));
  return missing.length ? `Le fichier est enregistré sans ${missing.map((n) => `« ${n} »`).join(', ')} : ce navigateur n’a plus ${missing.length > 1 ? 'ces modèles' : 'ce modèle'}. Importez-${missing.length > 1 ? 'les' : 'le'} de nouveau, puis enregistrez.` : '';
}

/**
 * Null when the user gave up. `openParcel` shows the parcel and answers its dossier. The file becomes a project of its own;
 * what was open goes in the library, or without one is set aside whole.
 */
export async function openProject(from: Blob, name: string, openParcel: (lon: number, lat: number) => Promise<ParcelDossier | null>, desk: Pick<Desk, 'refresh' | 'openFile' | 'mine'>, brief: () => Brief | null = () => null): Promise<{ dossier: ParcelDossier; drawing: boolean; said: string } | null> {
  const file = await openPolis(from);
  const { project } = file;
  const dossier = await openParcel(...project.parcel.at);
  if (!dossier) throw new Error('La parcelle de ce projet n’a pas pu être chargée. Vérifiez la connexion internet, puis rouvrez le fichier. Rien n’a été changé.');
  const { id } = dossier.parcel;
  if (id !== project.parcel.id && !confirm(`Ce projet a été fait sur la parcelle ${project.parcel.id}. Le cadastre indique maintenant ${id} à cet endroit. L’ouvrir quand même ?`)) return null;
  const done = (said: (string | false)[]) => ({ dossier, drawing: !!project.drawing, said: said.filter(Boolean).join('\n\n') });
  const notes = [
    project.scanLost === 'all' && 'Le placement du scan 3D enregistré dans ce fichier est abîmé : il a été ignoré. Le reste du projet est ouvert.',
    !!project.shapesLost && 'Une forme libre enregistrée dans ce fichier est abîmée : son volume est redevenu simple. Le reste du projet est ouvert.',
    project.scanLost === 'crops' && 'Une partie des découpes du scan 3D enregistrées dans ce fichier est abîmée : elles ont été ignorées.',
  ];
  // The same file opened twice by the same person: nothing to replace. By another, it is another project: what the first one
  // confirmed is not theirs.
  if (desk.mine(id) && hasWork(id)) {
    const m = await modelsOf(id);
    if (undated(writeProject(file)) === undated(writeProject({ project: { ...gather(dossier, brief()), parcel: project.parcel }, models: m.models, assets: m.assets }))) return done([...notes, 'Ce projet est déjà ouvert.']);
  }
  if ((await desk.refresh()).is === 'open') return done([...notes, await desk.openFile(file, name)]);

  const differs = (mine: unknown, theirs: unknown) => !!mine && JSON.stringify(mine) !== JSON.stringify(theirs);
  const models = savedList(id);
  const scan = storedScan(id);
  const cut = storedCut(id);
  const typed = loadTyped(id);
  const lost = [
    differs(storedDrawing(id)?.project, project.drawing?.project) && 'le dessin',
    differs(brief() ?? loadBrief(id), project.brief && { ...project.brief, parcelId: id }) && 'le brief',
    differs(storedStreet(id), project.streetWidthM) && 'la largeur de voie',
    models.length > 0 && `les modèles importés (${models.map((s) => `« ${s.name} »`).join(', ')})`,
    cut?.cut.start === 'drawn' && differs(cut.cut, project.cut?.cut) && 'la découpe de la vue Google',
    differs(scan, project.scan) && 'le placement du scan 3D',
    typed.length > 0 && 'les règles saisies et leurs confirmations',
  ].filter(Boolean).join(', ');
  if (lost && !confirm(`Cet ordinateur a déjà un autre travail sur la parcelle ${id}. Ouvrir le fichier remplacera ${lost}. L’ancien travail sera mis de côté en entier : pour le reprendre, bouton « Projets », « Travail mis de côté ». Ouvrir ?`)) return null;

  const told = await desk.openFile(file, name);
  if (scan && !project.scan) storeAside(id, [scan, ...storedAside(id).filter((s) => JSON.stringify(s) !== JSON.stringify(scan))]);
  return done([
    ...notes,
    !project.scan && !!scan && `${project.scanLost ? 'Votre scan' : 'Ce projet ne contient pas de scan 3D. Votre scan'} « ${scan.file.name} », placé sur cet ordinateur, a été mis de côté : il ne sera pas enregistré dans ce projet. Pour le reprendre : atelier volume, section « Scan 3D », « Remettre ce scan ».`,
    told,
  ]);
}
