/** Saving and opening a project file from the app. */

import { loadBrief, saveBrief, type Brief } from '../brief/brief';
import { keep } from '../data/keep';
import type { ParcelDossier } from '../plu/fetch';
import { fromFile, loadTyped, saveTyped, toFile } from '../plu/typed';
import { cutKey, storedCut } from '../realistic/cut';
import { putAside, scanKey, storedScan } from '../splat/saved';
import { downloadJson } from '../report/export';
import { openWorkshopHandle } from '../volume/handle';
import { upgrade } from '../volume/model';
import { fileName, pointInside, readDrawing, readProjectFile, type Drawing, type ProjectFile } from './file';

const drawingKey = (id: string) => `polis.volume.${id}`;
const streetKey = (id: string) => `polis.voie.${id}`;

function storedDrawing(id: string): Drawing | null {
  try {
    const s = JSON.parse(localStorage.getItem(drawingKey(id)) ?? 'null') as Drawing | null;
    return s && readDrawing({ corners: s.corners, project: upgrade(s.project) });
  } catch {
    return null;
  }
}

export function saveProject(d: ParcelDossier, brief: Brief | null): void {
  const { id, geometry } = d.parcel;
  const open = openWorkshopHandle();
  const cut = storedCut(id);
  const scan = storedScan(id);
  const file: ProjectFile = {
    format: 'polis', version: 1, savedAt: new Date().toISOString(),
    parcel: { id, at: pointInside(geometry) },
    // The open workshop first: it is right even when the browser's storage is full.
    drawing: open?.parcelId === id ? open.drawing() : storedDrawing(id),
    brief: brief ?? loadBrief(id),
    streetWidthM: d.streetWidthM ?? null,
    ...(cut ? { cut } : {}),
    ...(scan ? { scan } : {}),
    ...(d.typed?.length ? { typedRules: toFile(d.typed) } : {}),
  };
  downloadJson(file, fileName(id, new Date().toLocaleDateString('sv')));
}

/** Null when the user gave up. `openParcel` shows the parcel and answers its dossier. */
export async function openProject(text: string, openParcel: (lon: number, lat: number) => Promise<ParcelDossier | null>): Promise<{ dossier: ParcelDossier; drawing: boolean; typed: boolean } | null> {
  const file = readProjectFile(text);
  const dossier = await openParcel(...file.parcel.at);
  if (!dossier) throw new Error('La parcelle de ce projet n’a pas pu être chargée. Vérifiez la connexion internet, puis rouvrez le fichier. Rien n’a été changé.');
  const { id } = dossier.parcel;
  if (id !== file.parcel.id && !confirm(`Ce projet a été fait sur la parcelle ${file.parcel.id}. Le cadastre indique maintenant ${id} à cet endroit. L’ouvrir quand même ?`)) return null;

  const mine = storedDrawing(id);
  const myBrief = loadBrief(id);
  const myCut = storedCut(id);
  const myScan = storedScan(id);
  const myTyped = loadTyped(id);
  const typed = file.typedRules && fromFile(file.typedRules, myTyped);
  const brief = file.brief && { ...file.brief, parcelId: id };
  const lost = [
    file.drawing && mine && JSON.stringify(mine.project) !== JSON.stringify(file.drawing.project) && 'le dessin',
    brief && myBrief && Object.entries(brief).some(([k, v]) => myBrief[k as keyof Brief] !== v) && 'le brief',
    file.cut && myCut?.cut.start === 'drawn' && JSON.stringify(myCut.cut) !== JSON.stringify(file.cut.cut) && 'la découpe de la vue Google',
    file.scan && myScan && JSON.stringify(myScan) !== JSON.stringify(file.scan) && 'le placement du scan 3D',
    typed && myTyped.some((m) => !typed.includes(m)) && 'les règles saisies',
  ].filter(Boolean).join(' et ');
  if (lost && !confirm(`Cet ordinateur a déjà un autre travail sur la parcelle ${id}. Ouvrir le fichier remplacera ${lost}. Pour les garder, annulez et enregistrez d’abord votre projet. Remplacer ?`)) return null;

  if (file.drawing && !keep(drawingKey(id), JSON.stringify(file.drawing))) throw new Error('Mémoire du navigateur pleine : le projet n’a pas pu être ouvert. Rien n’a été changé.');
  if (typed && !saveTyped(id, typed)) throw new Error('Mémoire du navigateur pleine : les règles saisies du projet n’ont pas pu être ouvertes.');
  if (file.cut) keep(cutKey(id), JSON.stringify(file.cut));
  if (file.scan) keep(scanKey(id), JSON.stringify(file.scan));
  else if (myScan && !putAside(id)) throw new Error(`Mémoire du navigateur pleine : le scan 3D placé sur cet ordinateur (« ${myScan.file.name} ») n’a pas pu être mis de côté. Il n’est pas dans ce fichier : retirez-le dans l’atelier volume avant d’enregistrer.`);
  if (brief) saveBrief(brief);
  if (file.streetWidthM) {
    keep(streetKey(id), String(file.streetWidthM));
    dossier.streetWidthM = file.streetWidthM;
  }
  const said = [
    file.scanLost === 'all' && 'Le placement du scan 3D enregistré dans ce fichier est abîmé : il a été ignoré. Le reste du projet est ouvert.',
    file.scanLost === 'crops' && 'Une partie des découpes du scan 3D enregistrées dans ce fichier est abîmée : elles ont été ignorées.',
    !file.scan && myScan && `${file.scanLost ? 'Votre scan' : 'Ce projet ne contient pas de scan 3D. Votre scan'} « ${myScan.file.name} », placé sur cet ordinateur, a été mis de côté : il ne sera pas enregistré dans ce projet. Pour le reprendre : atelier volume, section « Scan 3D », « Remettre ce scan ».`,
  ].filter(Boolean).join('\n\n');
  if (said) alert(said);
  return { dossier, drawing: !!file.drawing, typed: !!typed };
}
