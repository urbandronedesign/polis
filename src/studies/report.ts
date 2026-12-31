/**
 * « Études formelles » of the document: every proposal, those that were not kept too, in the order they were made, with the criteria,
 * the critique, the choice and its reasons. Drawn from the drawings themselves, never from a view of Google's. Pure.
 */

import { isRule } from '../chat/guard';
import { centroid } from '../data/geometry';
import { esc } from '../context/sheet';
import type { DocBlock } from '../document/model';
import type { ParcelDossier } from '../plu/fetch';
import type { Pt } from '../volume/frame';
import { makeFrame, outerRings, polygons, signedArea } from '../volume/frame';
import type { Project } from '../volume/model';
import type { Cut } from '../volume/section';
import { readStudies, SAYS, studiesSlot, type Proposal, type Studies } from './part';
import { frameOf, planPictures, sectionPictures, type Around, type Shown } from './pictures';
import { called, originOf, type Drawn } from './shelf';
import { figuresOf, type Moved } from './table';
import { signOf, type Told } from './suns';

export interface StudyInput {
  studies: Studies;
  base: Project;
  land: Pt[][];
  moved: Moved;
  /** Null: not worked out, or for another drawing. */
  sun: ((p: Proposal) => Told | null) | null;
  /** Of the shadows and of the sun. */
  day: string;
  when: string;
  around: Around;
  shown(d: Drawn): Shown;
  cut: Cut | null;
  /** The neighbours are drawn: the workshop is open. */
  sited: boolean;
  /** What did not come of the site: the plans lack it. */
  missing: string[];
  credit: string;
}
export interface StudyPart { blocks: DocBlock[]; plu: boolean; credit: string }

const n = (v: number, d = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Names inside a drawing are its own: many drawings share one page. */
const apart = (svg: string, key: string): string => svg.replace(/\bid="([^"]+)"/g, `id="$1-${key}"`).replace(/url\(#([^)]+)\)/g, `url(#$1-${key})`).replace(/href="#([^"]+)"/g, `href="#$1-${key}"`);

export function studyPart(i: StudyInput): StudyPart | null {
  const { studies: s } = i;
  const unread = s.unread?.length ?? 0;
  if (!s.list.length && !unread) return null;
  const lacks = unread ? `${unread > 1 ? `${unread} propositions ne peuvent pas être lues : elles sont gardées dans le projet, mais ne sont pas montrées` : 'Une proposition ne peut pas être lue : elle est gardée dans le projet, mais n’est pas montrée'} ici.` : '';
  if (!s.list.length) return { blocks: [{ kind: 'small', text: lacks }], plu: false, credit: '' };
  const criteria = s.criteria ?? [];
  const { choice } = s;
  const kept = s.list.find((p) => p.id === choice?.id);
  const plan = planPictures(i.around, frameOf(i.around.parcel));
  const cut = i.cut && sectionPictures(i.around, i.cut, s.list.map((p) => i.shown(p)));
  const figure = (svg: string, title: string, key: string): DocBlock => ({ kind: 'figure', html: `<figure>${apart(svg, key)}<figcaption>${esc(title)}</figcaption></figure>` });
  const all = s.list.map((p) => ({ p, f: figuresOf(i.base, p, i.land, i.moved), sun: i.sun?.(p) ?? null }));
  const [earth, sun, out] = [all.some((x) => x.f.dug !== null), all.some((x) => x.sun && !x.sun.old), all.some((x) => x.f.out)];
  const hours = (t: Told | null, v: number | null) => (!t || t.old ? 'non calculé' : v === null ? 'pas de sol' : `${n(v, 1)} h${t.gaps ? ' (incomplet)' : ''}`);

  const blocks: DocBlock[] = [
    { kind: 'small', text: `Formes essayées et jugées par les étudiants. Les mesures sont calculées par Polis sur les dessins ; elles ne disent pas si une proposition respecte une règle. ${i.sited ? `Même cadre et même échelle pour toutes, nord en haut, ombres du ${i.when}.` : 'Sans l’atelier ouvert, il manque les voisins, les ombres, la coupe, le déblai, le remblai et le soleil : ouvrez « Études », puis ce dossier, pour les avoir.'}` },
    ...(i.missing.length ? [{ kind: 'small', text: `Non récupéré : ${i.missing.join(', ')}. Les dessins ci-dessous ne le montrent pas.` } as DocBlock] : []),
    ...(lacks ? [{ kind: 'small', text: lacks } as DocBlock] : []),
  ];
  if (choice) {
    blocks.push({ kind: 'heading', text: `Proposition retenue : ${kept ? called(kept) : `${choice.id} (illisible ici)`}` });
    if (choice.why) blocks.push({ kind: 'text', text: choice.why });
    if (choice.less) blocks.push({ kind: 'kv', label: 'Ce qu’elle fait moins bien', value: choice.less });
    if (choice.take) blocks.push({ kind: 'kv', label: 'À reprendre d’une autre', value: choice.take });
    if (kept && choice.sign !== signOf(kept)) blocks.push({ kind: 'small', text: 'Son dessin a changé depuis ce choix.' });
  }
  blocks.push({ kind: 'heading', text: unread ? 'Mesures des propositions lues' : 'Mesures de toutes les propositions' }, {
    kind: 'table',
    head: ['Proposition', 'Hauteur', 'Emprise', 'Sol laissé libre', 'Planchers bruts', ...(out ? ['Hors parcelle'] : []), ...(earth ? ['Déblai', 'Remblai'] : []), ...(sun ? ['Soleil, parcelle', 'Soleil, autour'] : [])],
    rows: all.map(({ p, f, sun: t }) => [called(p), `${n(f.height, 1)} m`, `${n(f.footprint)} m²`, `${n(f.free)} m²`, `${n(f.floors)} m²`, ...(out ? [f.out ? `${n(f.out, 1)} m²` : ''] : []), ...(earth ? [f.dug, f.brought].map((v) => (v === null ? '' : `${n(v)} m³`)) : []), ...(sun ? [hours(t, t?.parcel ?? null), hours(t, t?.around ?? null)] : [])]),
  }, { kind: 'small', text: `Hauteur : depuis ${all.some((x) => x.f.steps) ? 'la plateforme la plus basse' : 'le sol fini du projet'}, jusqu’au point le plus haut. Sol laissé libre : la parcelle, moins ce que les volumes dessinés touchent au sol ; ce n’est pas de la pleine terre. Les planchers bruts ne sont pas une surface de plancher réglementaire.${sun ? ` Soleil : moyenne sur le sol resté libre, le ${i.day.split('-').reverse().join('/')}, ciel sans nuage ; ce sol change d’une proposition à l’autre.` : ''}` });
  for (const { p } of all) {
    blocks.push({ kind: 'heading', text: `${called(p)}${kept === p ? ', retenue' : ''}` });
    blocks.push(figure(plan(i.shown(p)), `Plan masse, ${called(p)}`, `p${p.id}`));
    if (cut) blocks.push(figure(cut.draw(i.shown(p)), `Coupe, ${called(p)}`, `c${p.id}`));
    const origin = originOf(p);
    if (origin) blocks.push({ kind: 'small', text: `${origin.charAt(0).toUpperCase()}${origin.slice(1)}.` });
    if (p.idea) blocks.push({ kind: 'kv', label: 'Idée', value: p.idea });
    if (p.critique) blocks.push({ kind: 'kv', label: 'Critique', value: p.critique });
    for (const c of criteria) {
      const m = p.marks?.find((x) => x.c === c.id);
      if (m) blocks.push({ kind: 'kv', label: c.text, value: [m.is && SAYS[m.is], m.say].filter(Boolean).join(' : ') });
    }
  }
  if (s.bin.length) blocks.push({ kind: 'small', text: `Écartées, dans la corbeille du projet : ${s.bin.map(called).join(', ')}.` });
  // A rule may be cut in two, « Hauteur » then « 12 m au plus »: with any judgement, the advice goes on these pages.
  const words = [...s.list, ...s.bin].flatMap((p) => [p.name, p.idea, p.critique]);
  return { blocks, plu: !!choice || criteria.length > 0 || words.some((w) => !!w && isRule(w)), credit: i.credit };
}

/** With the workshop closed: what this browser keeps, without the neighbours. */
export function storedStudies(d: ParcelDossier): StudyInput | null {
  let studies: Studies | null = null;
  try { studies = readStudies(JSON.parse(localStorage.getItem(studiesSlot(d.parcel.id)) ?? 'null')); } catch { /* not a list: nothing to show */ }
  if (!studies) return null;
  const frame = makeFrame(...centroid(d.parcel.geometry));
  const parcel = outerRings(d.parcel.geometry, frame).sort((a, b) => signedArea(b) - signedArea(a));
  const base: Project = { blocks: [], baseZ: 0, testRule: false, testSides: [] };
  return {
    studies, base, land: [...parcel, ...polygons(d.parcel.geometry, frame).flatMap((p) => p.holes)], moved: () => null, sun: null, day: '', when: '', cut: null, sited: false, missing: [], credit: '',
    around: { parcel, solids: [], decor: null, ground: null, sun: [0, 0, 1], winter: false, models: [] },
    shown: (p) => ({ project: { ...base, blocks: p.blocks, baseZ: p.z, plants: p.plants }, finished: null, trees: [] }),
  };
}
