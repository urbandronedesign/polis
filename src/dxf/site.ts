/**
 * The site and the student's volume as a DXF file for Rhino and AutoCAD.
 *
 * Placing. CAD programs lose precision millions of metres from the origin, so the
 * drawing stays near (0, 0, 0) and the file says how to move it to Lambert-93. Its
 * axes are Lambert-93's: that one move is enough, with no rotation. Lengths are real
 * metres, not Lambert-93's slightly shorter or longer ones, so a 12.00 m wall
 * measures 12.00. Flat layers are at Z = 0, the level of the project's lowest floor.
 */

import { allRings, areaOf, grounded, ringsOf, signedLevel, topOf } from '../volume/blocks';
import { volumeOf } from '../volume/forme/solid';
import { floorRings, shapeOf } from '../volume/shaped';
import { pitchTriangles } from '../volume/pitch-geo';
import type { Frame, Pt } from '../volume/frame';
import { plantsOf, sizeOf, standing } from '../volume/plant';
import { floorAreaOf, footprintOf, heightOf, type Project } from '../volume/model';
import { subtract } from '../volume/shape';
import { groundAt, type Neighbour, type Patch, type Site3D } from '../volume/site3d';
import { cubic, groundWith, type Finished } from '../volume/terrain/grade';
import { clipLines, contourStep, contours, labelPoint, samplePoint, solid } from './geometry';
import { placing } from './lambert';
import { createDxf, type Layer, type P3 } from './writer';

export interface DxfSite {
  parcelId: string;
  frame: Frame;
  /** Every piece of the parcel, courtyards included: `polygons(geometry, frame)`. */
  parcel: { ring: Pt[]; holes: Pt[][] }[];
  site: Site3D;
  project: Project;
  /** The ground once the project is built, when it is worked (terrain/). */
  finished?: Finished | null;
  /** Day the data was read. */
  date: Date;
}

export const LAYERS = {
  parcel: { name: 'Parcelle (cadastre indicatif)', color: 1 },
  footprint: { name: 'Voisins - emprise 2D', color: 8 },
  yard: { name: 'Voisins - cours 2D', color: 4 },
  volume: { name: 'Voisins - volume 3D', color: 9 },
  label: { name: 'Voisins - hauteurs (texte)', color: 8 },
  noHeight: { name: 'Voisins - hauteur inconnue', color: 6 },
  noGround: { name: 'Voisins - altitude inconnue', color: 6 },
  ownFootprint: { name: 'Existant sur la parcelle ou enlevé - emprise 2D', color: 30 },
  ownYard: { name: 'Existant sur la parcelle ou enlevé - cours 2D', color: 4 },
  // In the same place as the project: off at first, like in the workshop.
  ownVolume: { name: 'Existant sur la parcelle ou enlevé - volume 3D', color: 30, off: true },
  terrain: { name: 'Terrain - maillage 3D', color: 34 },
  terrainFine: { name: 'Terrain - parcelle, maillage fin 3D', color: 34 },
  contour: { name: 'Terrain - courbes de niveau', color: 34 },
  contourText: { name: 'Terrain - altitudes NGF (texte)', color: 34 },
  projectFootprint: { name: 'Projet - emprise 2D', color: 5 },
  projectYard: { name: 'Projet - cours 2D', color: 4 },
  projectVolume: { name: 'Projet - volume 3D', color: 5 },
  projectFloors: { name: 'Projet - planchers 3D', color: 5 },
  plants: { name: 'Projet - arbres plantés 2D', color: 3 },
  plantVolumes: { name: 'Projet - arbres plantés 3D', color: 3 },
  finished: { name: 'Projet - terrain fini, maillage 3D', color: 40 },
  finishedContour: { name: 'Projet - terrain fini, courbes de niveau', color: 40 },
  marks: { name: 'Repères - origine et nord', color: 7 },
  info: { name: 'Informations et sources', color: 7 },
} satisfies Record<string, Layer>;

const n = (v: number, d = 2) => v.toFixed(d).replace('.', ',');
/** BD TOPO's request stops there: more buildings may exist. */
const MAX_NEIGHBOURS = 3000;

export const dxfName = (parcelId: string): string => `polis-${parcelId.replace(/[^\w-]+/g, '-')}.dxf`;

/** Triangles as one object with shared corners. */
function welded(tri: Float32Array, place: (p: Pt) => Pt): { pts: P3[]; faces: number[][] } {
  const [pts, known]: [P3[], Map<string, number>] = [[], new Map()];
  const at = (i: number) => {
    const key = [0, 1, 2].map((k) => tri[i + k].toFixed(3)).join();
    const had = known.get(key);
    if (had !== undefined) return had;
    known.set(key, pts.length);
    return pts.push([...place([tri[i], tri[i + 1]]), tri[i + 2]]) - 1;
  };
  const faces: number[][] = [];
  for (let i = 0; i < tri.length; i += 9) {
    const f = [at(i), at(i + 3), at(i + 6)];
    if (new Set(f).size === 3) faces.push(f);
  }
  return { pts, faces };
}

export function siteDxf({ parcelId, frame, parcel, site, project, finished, date }: DxfSite): string {
  const { neighbours, ground } = site;
  const { blocks, baseZ } = project;
  const put = placing(frame, ground?.half);
  const at = (r: Pt[]) => r.map(put.place);
  const L = LAYERS;
  const day = date.toLocaleDateString('fr-FR');
  const [E, N] = put.origin;
  const levelKnown = !!ground || baseZ !== 0 || neighbours.some((b) => Number.isFinite(b.groundZ));
  const level = levelKnown ? `${n(baseZ)} m NGF` : 'altitude NGF inconnue (terrain non reçu)';
  const known = neighbours.filter((b) => !missing(b));
  const flat = neighbours.filter((b) => missing(b) === 'height').length;
  const adrift = neighbours.filter((b) => missing(b) === 'ground').length;

  const dxf = createDxf([
    ['Parcelle', parcelId], ['Origine Lambert-93 E (m)', String(E)], ['Origine Lambert-93 N (m)', String(N)], ['Z = 0 (m NGF)', levelKnown ? baseZ.toFixed(3) : 'inconnu'],
    ['Convergence des méridiens (degrés)', put.convergence.toFixed(4)], ['Date des données', day], ['Sources', 'IGN BD TOPO, IGN altimétrie, cadastre DGFiP'], ['Licence des données', 'Licence Ouverte 2.0 (Etalab)'],
  ]);

  for (const { ring, holes } of parcel) for (const r of [ring, ...holes]) dxf.polyline(L.parcel, at(r));

  // --- neighbours ------------------------------------------------------------
  /** Altitude the ground volume starts from; null when nobody gives one. */
  function floorOf(b: Neighbour): number | null {
    if (Number.isFinite(b.groundZ)) return b.groundZ;
    return ground ? Math.min(...b.ring.map((p) => groundAt(ground, p))) : null;
  }
  function missing(b: Neighbour): 'height' | 'ground' | null {
    return b.height === null || !(b.height > 0) ? 'height' : floorOf(b) === null ? 'ground' : null;
  }
  for (const b of neighbours) {
    const [ring, ...holes] = [b.ring, ...b.holes].map(at);
    const lack = missing(b);
    const z = floorOf(b);
    dxf.polyline(b.onParcel ? L.ownFootprint : L.footprint, ring);
    for (const h of holes) dxf.polyline(b.onParcel ? L.ownYard : L.yard, h);
    if (!lack) {
      const { pts, faces } = solid(ring, holes, z! - baseZ, z! - baseZ + b.height!);
      dxf.faces(b.onParcel ? L.ownVolume : L.volume, pts, faces);
    } else {
      // No volume: an outline on the ground, on a layer that says what is missing.
      for (const r of [ring, ...holes]) dxf.polyline(lack === 'height' ? L.noHeight : L.noGround, r, z === null ? 0 : z - baseZ);
    }
    dxf.text(lack === 'height' ? L.noHeight : lack === 'ground' ? L.noGround : L.label, labelPoint([ring, ...holes]), 1,
      lack === 'height' ? 'hauteur inconnue' : lack === 'ground' ? `h ${n(b.height!, 1)} m, altitude inconnue` : `h ${n(b.height!, 1)} m`, true);
  }

  // --- terrain ---------------------------------------------------------------
  let step = 0;
  const fine = ground?.patches?.find((p) => !p.on);
  const sheet = (layer: Layer, p: Pick<Patch, 'x0' | 'y1' | 'step' | 'nx' | 'ny'>, z: (i: number) => number) => dxf.grid(layer, p.ny + 1, p.nx + 1, Array.from({ length: (p.nx + 1) * (p.ny + 1) }, (_, i): P3 =>
    [...put.place([p.x0 + (i % (p.nx + 1)) * p.step, p.y1 - Math.floor(i / (p.nx + 1)) * p.step]), z(i) - baseZ]));
  if (ground) {
    dxf.grid(L.terrain, ground.n, ground.n, [...ground.z].map((z, k): P3 => [...put.place(samplePoint(ground, Math.floor(k / ground.n), k % ground.n)), z - baseZ]));
    if (fine) sheet(L.terrainFine, fine, (i) => fine.z[i]);
    step = contourStep(ground);
    for (const c of contours(ground, step)) {
      const pts = at(c.pts);
      dxf.polyline(L.contour, pts, c.z - baseZ, c.closed);
      if (pts.length > 12) dxf.text(L.contourText, pts[Math.floor(pts.length / 2)], 1.5, String(c.z), true);
    }
  }

  // Beside the natural ground, never in its place: both are needed to count the earth moved.
  if (finished) {
    const { plot, f } = finished;
    // On the parcel only. A wall at its limit is a slope over one cell.
    sheet(L.finished, plot, (i) => (plot.where[i] === 1 ? f[i] : plot.n[i]));
    for (const c of clipLines(contours(groundWith(finished), step), plot.land, 'inside')) dxf.polyline(L.finishedContour, at(c.pts), c.z - baseZ, c.closed);
  }

  // --- the student's volume --------------------------------------------------
  // Drawn parts can overlap: the plan shows their common outline.
  for (const { outline, holes } of blocks.length ? subtract(allRings(blocks), []) : []) {
    dxf.polyline(L.projectFootprint, at(outline));
    for (const h of holes) dxf.polyline(L.projectYard, at(h));
  }
  for (const b of blocks) {
    const [ring, ...holes] = ringsOf(b).map(at);
    const { pts, faces } = b.roof || b.shape ? welded(pitchTriangles(b, 0, 0, true), put.place) : solid(ring, holes, b.from, topOf(b));
    dxf.faces(L.projectVolume, pts, faces);
    for (let k = 0; k <= b.levels - (b.shape ? 1 : 0); k++) for (const r of b.shape ? floorRings(b, k).map(at) : [ring, ...holes]) dxf.polyline(L.projectFloors, r, b.from + k * b.floorH);
  }

  // --- the student's trees: crown and trunk on the plan, a simple shape in 3D ------
  const plants = standing(plantsOf(project), blocks);
  for (const p of plants) {
    const { height, crown } = sizeOf(p);
    const z = ground ? groundAt(finished ? groundWith(finished) : ground, p.at) - baseZ : 0;
    const around = (r: number, k = 16): Pt[] => at(Array.from({ length: k }, (_, i): Pt => [p.at[0] + r * Math.cos((2 * Math.PI * i) / k), p.at[1] + r * Math.sin((2 * Math.PI * i) / k)]));
    dxf.polyline(L.plants, around(crown / 2, 32));
    dxf.polyline(L.plants, around(0.2, 8));
    const c = put.place(p.at);
    const low = z + height * 0.28;
    dxf.line(L.plantVolumes, [...c, z], [...c, low]);
    // Two poles and three rings of eight corners.
    const [k, up] = [8, height * 0.72];
    const rows: [number, number][] = [[0.7, 0.15], [1, 0.5], [0.7, 0.85]];
    const pts: P3[] = [[...c, low], ...rows.flatMap(([r, h]) => around((r * crown) / 2, k).map((q): P3 => [...q, low + h * up])), [...c, low + up]];
    const faces: number[][] = [];
    for (let i = 0; i < k; i++) {
      const j = (i + 1) % k;
      faces.push([0, 1 + j, 1 + i], [1 + 3 * k, 1 + 2 * k + i, 1 + 2 * k + j]);
      for (const r of [0, 1]) faces.push([1 + r * k + i, 1 + r * k + j, 1 + (r + 1) * k + j], [1 + r * k + i, 1 + (r + 1) * k + j, 1 + (r + 1) * k + i]);
    }
    dxf.faces(L.plantVolumes, pts, faces);
  }

  // --- origin, norths, notes -------------------------------------------------
  dxf.line(L.marks, [-1, 0, 0], [1, 0, 0]);
  dxf.line(L.marks, [0, -1, 0], [0, 1, 0]);
  const everything = [...parcel.map((p) => p.ring), ...neighbours.map((b) => b.ring), ...blocks.map((b) => b.outline)].flatMap(at)
    .concat(ground ? [[-ground.half, -ground.half], [ground.half, -ground.half], [-ground.half, ground.half]].map((p) => put.place(p as Pt)) : []);
  const west = everything.reduce((m, p) => Math.min(m, p[0]), Infinity);
  const south = everything.reduce((m, p) => Math.min(m, p[1]), Infinity);
  const turn = (put.convergence * Math.PI) / 180;
  const foot: Pt = [west + 12, south - 45];
  const arrow = (angle: number, len: number, name: string) => {
    const tip: Pt = [foot[0] - len * Math.sin(angle), foot[1] + len * Math.cos(angle)];
    dxf.line(L.marks, [...foot, 0], [...tip, 0]);
    for (const s of [-1, 1]) dxf.line(L.marks, [...tip, 0], [tip[0] + 2 * Math.sin(angle + s * 0.4), tip[1] - 2 * Math.cos(angle + s * 0.4), 0]);
    dxf.text(L.marks, [tip[0], tip[1] + 2], 1.5, name, true);
  };
  arrow(0, 20, 'Y = nord Lambert-93');
  arrow(turn, 30, 'Nord géographique');

  const side = Math.abs(put.convergence) < 0.005 ? 'confondu avec Y' : `${n(Math.abs(put.convergence))}° à ${put.convergence < 0 ? 'droite' : 'gauche'} de Y (sens ${put.convergence < 0 ? 'horaire' : 'antihoraire'})`;
  // One mark for each platform.
  const stepped = blocks.some((b) => b.ground);
  const feet = blocks.filter((b) => stepped && grounded(blocks).has(b.id));
  for (const b of feet) dxf.text(L.projectFloors, labelPoint(ringsOf(b).map(at)), 1, `${levelKnown ? `${n(baseZ + b.from)} NGF ` : ''}(${signedLevel(b.from)})`, true);
  const steps = [...new Set(feet.map((b) => b.from))].sort((p, q) => p - q);
  const area = blocks.reduce((s, b) => s + (b.shape ? volumeOf(shapeOf(b)!) : areaOf(b) * (topOf(b) - b.from)), 0);
  const notes = [
    `POLIS - Parcelle ${parcelId} - données lues le ${day}`,
    'Unité : 1 = 1 mètre. Dans Rhino, importer dans un modèle réglé en mètres.',
    'Cadastre indicatif : ce n’est pas un bornage.',
    '',
    `Origine du dessin (0, 0) = Lambert-93 (EPSG:2154) E ${E}  N ${N}`,
    `Z = 0 : ${stepped ? '±0,00' : 'sol fini'} du projet = ${level}. Les calques 2D sont à Z = 0.`,
    `Pour replacer en Lambert-93 / NGF : déplacer tout de (${E}, ${N}, ${levelKnown ? baseZ.toFixed(3) : 'altitude à fixer'}), sans tourner.`,
    `Axe Y = nord du quadrillage Lambert-93. Nord géographique : ${side}. À utiliser pour le soleil.`,
    `Longueurs réelles, non réduites à l’échelle Lambert-93 (ici ${n(put.scale, 6)}) : écart de position au bord du site, ${n(put.error)} m au plus.`,
    '',
    neighbours.length
      ? `Voisins : IGN BD TOPO, ${neighbours.length} emprises, dont ${known.length} avec volume. Hauteurs approximatives (écart de plusieurs mètres possible), toits plats.`
      : 'Voisins : aucun bâtiment reçu de l’IGN. Ne pas en conclure que le site est vide.',
    ...(flat ? [`${flat} sans hauteur connue : emprise seule, calque « ${L.noHeight.name} ». Aucune hauteur n’a été supposée.`] : []),
    ...(adrift ? [`${adrift} sans altitude de sol connue : emprise seule, calque « ${L.noGround.name} ».`] : []),
    ...(neighbours.some((b) => !missing(b) && !Number.isFinite(b.groundZ)) ? ['Certains volumes sans altitude BD TOPO sont posés sur le point le plus bas du terrain sous leur contour.'] : []),
    ...(neighbours.length >= MAX_NEIGHBOURS ? ['Limite de réception atteinte : il manque peut-être des bâtiments.'] : []),
    ...(neighbours.some((b) => b.onParcel) ? ['Existant sur la parcelle ou enlevé dans Polis : calques séparés, volume 3D masqué à l’ouverture.'] : []),
    ground ? `Terrain : IGN ${ground.source}, un point tous les ${n((2 * ground.half) / (ground.n - 1), 0)} m, courbes tous les ${step} m, altitudes NGF.` : 'Terrain : non reçu de l’IGN, absent du fichier.',
    ...(fine ? [`Parcelle : un point tous les ${n(fine.step, 1)} m, calque « ${L.terrainFine.name} ». Il remplace le terrain général à cet endroit : n’en garder qu’un des deux.`] : []),
    ...(finished ? [`Terrain fini (hypothèse d’étude) : calques à part, le terrain naturel reste. Déblai ${cubic(finished.dug)}, remblai ${cubic(finished.brought)}, en place. Un mur de soutènement${stepped ? ', en limite ou entre deux plateformes,' : ''} y est une pente de ${n(finished.plot.step, 1)} m de large.`] : []),
    ...(stepped ? [`Plateformes, une par niveau : ${steps.map((z) => `${levelKnown ? `${n(baseZ + z)} m NGF ` : ''}(${signedLevel(z)})`).join(', ')}.`] : []),
    'Parcelle : plan cadastral (DGFiP), par l’API Carto de l’IGN.',
    'Licence des données IGN et DGFiP : Licence Ouverte / Open Licence 2.0 (Etalab). Citer la source et la date.',
    '',
    blocks.length
      ? `Projet : hauteur ${n(heightOf(project))} m${stepped ? ' depuis la plateforme la plus basse' : ''}, emprise ${n(footprintOf(project), 1)} m², planchers ${n(floorAreaOf(project), 1)} m², volumes ${n(area, 0)} m³. Surfaces brutes du dessin.`
      : 'Projet : aucun volume dessiné.',
    ...(blocks.some((b) => b.shape) ? ['Forme libre : planchers comptés juste au-dessus de chaque niveau ; ce qui dépasse le dernier étage n’est pas compté dans les surfaces.'] : []),
    ...(blocks.some((b) => b.roof) ? ['Toit en pente : hauteur au faîtage ; volume (m³) et planchers comptés jusqu’à l’égout, sans les combles.'] : []),
    ...(plants.length ? [`Arbres plantés par l’auteur du projet : ${plants.length}, forme simplifiée${plants.some((p) => p.h === undefined || p.d === undefined) ? ' ; taille supposée quand elle n’a pas été donnée' : ''}. Les arbres existants ne sont pas dans ce fichier.`] : []),
    'Volume non vérifié au PLU. Document d’étude, sans valeur juridique.',
  ];
  notes.forEach((t, i) => { if (t) dxf.text(L.info, [west + 30, south - 12 - i * 4], 2, t); });

  return dxf.toString();
}
