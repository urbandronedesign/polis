/**
 * The PLU on the map: only shapes the Géoportail de l'urbanisme (or the City of Paris) publishes, with the text it
 * publishes. Nothing is computed from them, and nothing drawn here is a confirmed rule: the règlement decides.
 */

import { INK, PALE, PAPER, type Klass } from '../context/classes';
import { joinLines, type Box, type Poly } from '../context/geo';
import { NotCovered, type ThemeRow } from '../context/theme';
import { pieces } from '../context/themes/transports/draw';
import { plain } from '../context/themes/risques/brgm';
import { city } from '../context/themes/risques/others';
import { gapTo, inAny, middle } from '../context/themes/risques/shapes';
import { gpuFeatures, prescriptionLabel, servitudeLabel, type Feature, type Geometry, type GpuZoneProps, type PrescriptionProps, type ServitudeProps } from '../data/apicarto';
import { cityOf } from '../data/cities';
import { coveredShare, lengthBeside } from '../data/geometry';
import { FRONTAGE_M, LINE_REACH_M } from '../data/nantesPlan';
import type { ParcelDossier } from '../plu/fetch';
import { filetText } from '../plu/parisRules';
import { HEIGHT_TYPE } from '../plu/trust';
import { polygons, type Frame, type Pt } from '../volume/frame';
import { flattened, onceEach, outline, shareOf } from './geometry';
import { PARIS_SETS, planFactRef } from './links';
import { blankDrawing, type Drawing, type MapLayer, type Place, type Reading } from './model';
import { platePicture, shortened, textPicture } from './pictures';
import { toLine } from './themes';

export const TO_CHECK = 'À vérifier dans le document officiel : ni avis juridique, ni règle confirmée.';
const GPU = 'Géoportail de l’urbanisme (GPU), par l’API Carto de l’IGN, Licence Ouverte 2.0.';
const PARIS = 'Ville de Paris, open data PLU bioclimatique, ODbL, sans valeur réglementaire.';
const num = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 1 });

const inParis = (code: string) => code.startsWith('75');

export const COLOR = { zone: INK, prescription: '#a8003c', servitude: INK };

/** Lines too, which `polygons` leaves out. */
export function linesOf(g: Geometry | { type: string; coordinates: unknown }, f: Frame): Pt[][] {
  const all = g.type === 'LineString' ? [g.coordinates as number[][]] : g.type === 'MultiLineString' ? (g.coordinates as number[][][]) : [];
  return all.map((l) => l.map((c) => f.toLocal(c)));
}
const pointsOf = (g: { type: string; coordinates: unknown }, f: Frame): Pt[] =>
  (g.type === 'Point' ? [g.coordinates as number[]] : g.type === 'MultiPoint' ? (g.coordinates as number[][]) : []).map((c) => f.toLocal(c));

const boxGeometry = (f: Frame, b: Box): Geometry =>
  ({ type: 'Polygon', coordinates: [[[b.x0, b.y0], [b.x1, b.y0], [b.x1, b.y1], [b.x0, b.y1], [b.x0, b.y0]].map((p) => f.toLonLat(p as Pt))] });

const kept = new Map<string, Promise<unknown>>();
/** In memory while Polis runs (too heavy for the browser's storage); a failure is forgotten. */
function once<T>(key: string, get: () => Promise<T>): Promise<T> {
  const p = (kept.get(key) as Promise<T> | undefined) ?? get();
  kept.set(key, p);
  p.catch(() => kept.delete(key));
  return p;
}
/** A printed sheet asks for its own rectangle: never the answer kept for the map's square. */
const spot = ({ frame }: Place, v: Box) => `${frame.lon0},${frame.lat0} ${v.x1.toFixed(1)},${v.y1.toFixed(1)}`;
const inBox = <P>(layer: string, place: Place, view: Box) =>
  once(`${layer} ${spot(place, view)}`, () => gpuFeatures<P>(layer, boxGeometry(place.frame, view)));
/** Same question as the right panel, so both name the same things. */
const onParcel = <P>(layer: string, place: Place) =>
  once(`${layer} ${place.dossier.parcel.idu ?? place.dossier.parcel.id}`, () => gpuFeatures<P>(layer, place.dossier.parcel.geometry));

interface DocProps { idurba?: string | null; datappro?: string | null; partition?: string | null }
const TYPES: Record<string, string> = { PLU: 'PLU', PLUI: 'PLUi', POS: 'POS', CC: 'carte communale', PSMV: 'PSMV' };
/**
 * The act one published shape belongs to: a square may hold a PLUi and a PSMV. The date inside `idurba` is that of the
 * last procedure, not of an approval: it is a "version". Public-utility servitudes have no `idurba`: they are other acts.
 */
export function actOf(p: DocProps): string {
  const day = (v?: string | null) => { const m = /^(\d{4})(\d\d)(\d\d)$/.exec(v ?? ''); return m && `${m[3]}/${m[2]}/${m[1]}`; };
  const [, type, version] = /^\w+?_([A-Za-z]+)_(\d{8})/.exec(p.idurba ?? '') ?? [];
  if (type) {
    const [approved, dated] = [day(p.datappro), day(version)];
    return `${TYPES[type.toUpperCase()] ?? type}${approved ? `, approuvé le ${approved}` : dated ? `, version du ${dated}` : ''}`;
  }
  return /_SUP_/.test(p.partition ?? '') ? `acte de servitude, publié sous « ${p.partition} », date non donnée` : 'document non précisé par le GPU';
}
const listed = (acts: Iterable<string>) => [...new Set(acts)].join(' ; ');
const sample = (color: string, width: number, dash = '') => (x: number, y: number, w: number, h: number) =>
  `<path d="M${x} ${y + h / 2}h${w}" fill="none" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>`;

/** The thing whose limit is nearest, or that holds the point, smallest first. */
interface Item { label: string; key: string; acts: Set<string>; polys: Poly[]; lines: Pt[][]; points: Pt[] }
export function readItems(items: Item[], p: Pt, reach: number): Reading | null {
  const hit = items.filter((i) => inAny(p, i.polys) || i.lines.some((l) => toLine(l, p) <= reach) || i.points.some((q) => Math.hypot(q[0] - p[0], q[1] - p[1]) <= reach));
  if (!hit.length) return null;
  const all = hit.map((i) => i.label);
  return { ...(hit.some((i) => i.acts.size) && { date: `Document : ${listed(hit.flatMap((i) => [...i.acts]))}` }), text: `${all.slice(0, 6).join(' + ')}${all.length > 6 ? ` + ${all.length - 6} autre${all.length > 7 ? 's' : ''}` : ''}`, key: hit[0].key };
}

/** Asked for the studied parcel only: next door, silence would read as "nothing else applies here". */
const ELSEWHERE = (what: string): Reading => ({ text: `${what} connues pour la parcelle étudiée seulement.`, aside: true });
export const onlyOn = (parcel: Poly[], what: string, read: (p: Pt) => Reading | null) => (p: Pt): Reading | null => (inAny(p, parcel) ? read(p) : ELSEWHERE(what));

export function group<P extends object>(features: Feature<P>[], label: (p: P) => string, f: Frame): Item[] {
  const by = new Map<string, Item>();
  for (const x of features) {
    if (!x.geometry) continue;
    const key = label(x.properties);
    const it = by.get(key) ?? { key, label: plain(key), acts: new Set<string>(), polys: [], lines: [], points: [] };
    it.acts.add(actOf(x.properties as DocProps));
    it.polys.push(...polygons(x.geometry, f));
    it.lines.push(...linesOf(x.geometry, f));
    it.points.push(...pointsOf(x.geometry, f));
    by.set(key, it);
  }
  return [...by.values()];
}

/** Over this share of the square, a limit follows every street and hides the plan: it is named, and drawn only when pointed at. */
const EVERYWHERE = 0.2;

/** Outlines with their name, and a list of what covers most of the square. */
function limits(items: Item[], view: Box, color: string, dash: number[] | undefined, place: Place, width = 2): Drawing {
  const d = blankDrawing();
  const wide: string[] = [];
  // Names keep off the parcel and its number.
  const clear = 22 + Math.max(...place.parcel.flatMap((p) => p.ring.map((q) => Math.hypot(...q))));
  const drawn: { i: Item; near: Pt; m: number }[] = [];
  for (const i of items) {
    const lines = [...outline(i.polys, view), ...i.lines];
    if (lines.length && shareOf(i.polys, view) > EVERYWHERE) {
      d.strokes.push({ color, width: 0, opacity: 0, lines, key: i.key });
      wide.push(i.label);
    } else if (lines.length) {
      d.strokes.push({ color: PAPER, width: 4.5, opacity: 0.8, lines, key: i.key }, { color, width, dash, opacity: 1, lines, key: i.key });
      const near = nearest(lines, [0, 0], clear);
      drawn.push({ i, ...near });
    }
    for (const at of i.points) d.dots.push({ at, color, r: 5, ring: PAPER, key: i.key });
    // On the parcel itself: named before anything else.
    if (i.points.length) {
      d.marks.push({ at: i.points[0], svg: textPicture(shortened(i.label, 42), { size: 12, bold: true, color }), shift: [0, 16], always: true, rank: -1e5, key: i.key });
      d.rows.push({ c: { id: `point-${i.key}`, label: `Sur la parcelle : ${i.label}`, fill: color }, value: '', mark: 'dot' });
    }
    if (!lines.length && !i.points.length) wide.push(i.label);
  }
  drawn.sort((a, b) => a.m - b.m).forEach(({ i, near }, rank) => d.marks.push({ at: near, svg: textPicture(shortened(i.label, 42), { size: 11, color }), rank, key: i.key }));
  if (drawn.length) d.notes.push(`Limites dessinées : ${drawn.map((x) => x.i.label).join(' ; ')}.`);
  const shown = drawn.length;
  if (shown) d.rows.push({ c: { id: 'limite', label: 'Limite, avec son nom', fill: color }, value: String(shown), swatch: sample(color, 0.7, dash ? '2.4 .9' : '') });
  if (wide.length) d.rows.push({ c: { id: 'partout', label: `Très étendu, tracé non affiché (cliquez son nom dans le panneau) : ${wide.slice(0, 3).map((x) => shortened(x, 60)).join(' ; ')}${wide.length > 3 ? ` ; et ${wide.length - 3} autres, voir « Source et limites »` : ''}`, fill: color }, value: '', swatch: (x, y, w, h) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${color}" fill-opacity=".18"/>` });
  if (wide.length > 3 || wide.some((x) => x.length > 60)) d.notes.push(`Très étendus : ${wide.join(' ; ')}.`);
  if (!items.length) d.notes.push('Le GPU n’en publie aucune sur cette parcelle.');
  d.notes.push('Demandé pour la parcelle étudiée seulement : les parcelles voisines peuvent en avoir d’autres.', TO_CHECK);
  if (items.length) { const acts = [...new Set(items.flatMap((i) => [...i.acts]))]; d.notes.push(`Document${acts.length > 1 ? 's' : ''} : ${acts.slice(0, 6).join(' ; ')}${acts.length > 6 ? ` ; et ${acts.length - 6} autres` : ''}.`); }
  return d;
}
/** Middle of the nearest segment, at `from` metres or more when there is one. */
function nearest(lines: Pt[][], p: Pt, from = 0): { near: Pt; m: number } {
  let best = { near: lines[0][0], m: Infinity };
  for (const l of lines) for (let i = 1; i < l.length; i++) {
    const at: Pt = [(l[i][0] + l[i - 1][0]) / 2, (l[i][1] + l[i - 1][1]) / 2];
    const m = Math.hypot(at[0] - p[0], at[1] - p[1]);
    if (m >= from && m < best.m) best = { near: at, m };
  }
  return best.m === Infinity && from ? nearest(lines, p) : best;
}

export const zones: MapLayer = {
  id: 'plu-zones', group: 'Règles (PLU)', title: 'Zonage', source: GPU, form: 'ligne', reach: 600, on: true, over: 1,
  missing: 'Zonage autour de la parcelle : non récupéré',
  async load(place, view) {
    let raw = await inBox<GpuZoneProps>('zone-urba', place, view);
    if (!raw.length) raw = await inBox<GpuZoneProps>('secteur-cc', place, view);
    const items = group(raw, (p) => `${p.libelle || 'zone sans nom'}\n${p.libelong ?? ''}`, place.frame)
      .map((i) => { const [code, long] = i.key.split('\n'); return { ...i, key: code, code, label: `Zone ${code}${long ? ` : ${plain(long)}` : ''}` }; });
    const d = blankDrawing();
    // Two zones share their limit: drawn twice, its dashes would close up.
    const lines = onceEach(items.flatMap((i) => outline(i.polys, view)));
    d.strokes.push({ color: PAPER, width: 5, opacity: 0.85, lines }, { color: COLOR.zone, width: 2, dash: [5, 1.4, 1, 1.4], opacity: 1, lines });
    let rank = 0;
    for (const i of items) for (const poly of i.polys) {
      const m = middle([poly], view);
      if (m && m.width > 25 && !(inAny([0, 0], [poly]) && Math.hypot(...m.at) < 60)) d.marks.push({ at: m.at, svg: platePicture(i.code, COLOR.zone), rank: rank++ - m.width, key: i.key });
    }
    const codes = [...new Set(items.map((i) => i.code))];
    d.rows = codes.length ? [{ c: { id: 'zone', label: `Limite de zone. Zones ici : ${codes.join(', ')}`, fill: INK }, value: '', swatch: sample(INK, 0.6, '2.6 .7 .5 .7') }] : [];
    const { tierA } = place.dossier;
    d.total = tierA.isRnu ? 'Parcelle : pas de document local, le RNU s’applique' : `Parcelle : ${tierA.zoneCode ? `zone ${tierA.zoneCode}` : 'zone non déterminée'}`;
    d.notes = [...(items.length ? [] : ['Le GPU ne publie aucune zone ici. Cela ne veut pas dire « pas de règle ».']), TO_CHECK, ...(items.length ? [`Documents dans le cadre : ${listed(items.flatMap((i) => [...i.acts]))}.`] : [])];
    return { drawing: d, at: new Date(), read: (p) => { const i = items.find((x) => inAny(p, x.polys)); return i ? { date: `Document : ${listed(i.acts)}`, text: i.label, key: i.key, url: i.code === tierA.zoneCode ? tierA.citation.url : undefined } : null; } };
  },
};

export const prescriptions: MapLayer = {
  id: 'plu-prescriptions', group: 'Règles (PLU)', title: 'Prescriptions sur la parcelle', source: GPU, form: 'ligne', reach: 600,
  missing: 'Prescriptions : non récupérées. Cela ne veut pas dire « aucune »',
  async load(place, view) {
    const got = (await Promise.all(['prescription-surf', 'prescription-lin', 'prescription-pct'].map((l) => onParcel<PrescriptionProps>(l, place)))).flat();
    // In Nantes the parcel's heights come from the city's data (see `besideRules`): the GPU's list can miss the street line.
    const own = !!cityOf(place.codeInsee) && place.dossier.tierA.documentType !== 'PSMV';
    const items = group(own ? got.filter((f) => f.properties.typepsc !== HEIGHT_TYPE) : got, prescriptionLabel, place.frame);
    const drawing = limits(items, view, COLOR.prescription, undefined, place);
    if (own) drawing.notes.unshift('Les hauteurs sont sur « Hauteurs inscrites au plan ».');
    return { drawing, read: (p, reach) => onlyOn(place.parcel, 'Prescriptions', (q) => readItems(items, q, reach))(p), at: new Date() };
  },
};

export const servitudes: MapLayer = {
  id: 'plu-servitudes', group: 'Règles (PLU)', title: 'Servitudes sur la parcelle (SUP)', source: GPU, form: 'ligne', reach: 600,
  missing: 'Servitudes : non récupérées. Cela ne veut pas dire « aucune »',
  async load(place, view) {
    const got = (await Promise.all(['assiette-sup-s', 'assiette-sup-l', 'assiette-sup-p'].map((l) => onParcel<ServitudeProps>(l, place)))).flat();
    const items = group(got, servitudeLabel, place.frame);
    return { drawing: limits(items, view, COLOR.servitude, [9, 4], place, 1.4), at: new Date(), read: (p, reach) => onlyOn(place.parcel, 'Servitudes', (q) => readItems(items, q, reach))(p) };
  },
};

// ---- Heights written on the plan ----

const RAMP = ['#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96', '#0a2a57'];
/** "16", "20.5", "31 m": a plain number, which only serves to order the colours. */
export const written = (s: string): number | null => (/^\d+([.,]\d+)?( ?m)?$/.test(s.trim()) ? parseFloat(s.replace(',', '.')) : null);
/** Storeys above the ground floor: "R+3+C" gives 3, "R+C" 0. An order for the colours, never turned into metres. */
export const storeys = (s: string): number | null => { const m = /^R(?:\+(\d+))?(?:\+[A-Z]+)?$/.exec(s.trim()); return m ? Number(m[1] ?? 0) : null; };
/** How a height is written: storeys and their top ("R+C"), metres ("m"), metres not to be passed ("<"). Null: a text Polis does not read. */
const notation = (s: string): { kind: string; unit: 'niveaux' | 'm'; v: number } | null => {
  const n = storeys(s);
  if (n !== null) return { kind: `R${/\+[A-Z]+$/.exec(s.trim())?.[0] ?? ''}`, unit: 'niveaux', v: n };
  const most = s.trim().startsWith('<');
  const v = written(s.trim().replace(/^<\s*/, ''));
  return v === null ? null : { kind: most ? '<' : 'm', unit: 'm', v };
};
const MOTIFS: Klass['hatch'][] = [undefined, ...(['horizontal', 'dots', 'diagonal', 'cross'] as const).map((kind) => ({ kind, color: PAPER }))];
/** Pale for the lowest, dark for the highest of those present, as far apart as the ramp allows. */
export function ramp(values: number[]): (v: number) => string {
  const all = [...new Set(values)].sort((a, b) => a - b);
  const last = RAMP.length - 1;
  return (v) => RAMP[all.length > RAMP.length ? Math.floor((all.indexOf(v) * RAMP.length) / all.length) : all.length < 2 ? 1 : Math.round((all.indexOf(v) * last) / (all.length - 1))];
}
/**
 * One class per text of the plan, from pale to dark. Storeys and metres are ordered apart and never compared: each way of
 * writing has its own motif. Only a text that Polis cannot read is grey. `beside`: heights of the lines, on the same scale.
 */
export function heightClasses(texts: string[], beside: string[] = []): Klass[] {
  const all = [...new Set(texts)].map((t) => ({ t, n: notation(t) }));
  const read = all.flatMap(({ t, n }) => (n ? [{ t, n }] : [])).sort((a, b) => (a.n.unit === b.n.unit ? 0 : a.n.unit === 'niveaux' ? -1 : 1) || a.n.v - b.n.v || (a.t < b.t ? -1 : 1));
  const kinds = [...new Set(read.map(({ n }) => n.kind))];
  const lines = beside.map(notation);
  const tone = (['niveaux', 'm'] as const).map((unit) => ({ unit, of: ramp([...read.map(({ n }) => n), ...lines].flatMap((n) => (n?.unit === unit ? [n.v] : []))) }));
  return [
    ...read.map(({ t, n }): Klass => { const hatch = MOTIFS[kinds.indexOf(n.kind) % MOTIFS.length]; return { id: t, label: `« ${t} »`, fill: tone.find((x) => x.unit === n.unit)!.of(n.v), ...(hatch && { hatch }) }; }),
    ...all.filter(({ n }) => !n).map(({ t }) => t).sort().map((t): Klass => ({ id: t, label: `« ${t} »`, fill: PALE, unknown: true })),
  ];
}

interface HeightLine { text: string; act: string; lines: Pt[][] }
/** Town without data of its own: both are said, one alone would look like the answer. `corner`: too short to be a street front. */
export const heightsHere = (zone: string[], line: string[], corner: string[] = []): string | undefined => {
  const said = [zone.length && zone.join(', ') + (line.length ? ' (zone)' : ''), line.length && `${line.join(', ')} (ligne du plan)`].filter(Boolean).join(' et ');
  const near = corner.length ? `Au coin seulement : ${corner.join(', ')} (ligne, peut-être celle du voisin). ` : '';
  return said || near ? `${said ? `Au contact de la parcelle : ${said}. ` : ''}${near}À vérifier.` : undefined;
};
const capital = (t: string) => t[0].toUpperCase() + t.slice(1);
/** The heights of the parcel in the very words of the right panel, from the same data: map, board and panel cannot disagree. */
export function heightsSaid(d: ParcelDossier): { total: string; how?: string } {
  const facts = d.planFacts ?? [];
  const paris = d.parcel.codeInsee.startsWith('75');
  if (d.tierA.documentType === 'PSMV') return { total: 'Parcelle : hauteurs du PSMV, sur ses propres plans, non lues par Polis' };
  const own = facts.filter((f) => (paris ? /^(Plafond des hauteurs|Hauteur maximale des constructions|Filet de couleur|Emprise constructible)/ : /^Hauteur au plan/).test(f.label));
  if (!own.length) return { total: 'Hauteurs de la parcelle : non récupérées' };
  return {
    total: `${own.map((f) => `${capital(f.label.replace(/^Hauteur au plan, /, ''))} : ${f.value}`).join('. ')}. À vérifier.`,
    how: paris ? (d.paris?.filets.length ? 'En zone UG, un filet de couleur fixe le gabarit en bordure de voie, à la place du calcul par la largeur de la voie (UG.3.2.4, p. 72 à 74). Les limites de hauteur se cumulent (UG.3.2, p. 68).' : undefined)
      : facts.filter((f) => f.label === 'Lire la hauteur sur rue').map((f) => `Hauteur sur rue : ${f.value}. Règlement du PLUm, texte du 6 février 2026.`)[0],
  };
}

/** One tone and one weight per level, so that the lines are told apart in black and white. Metres (heritage sectors) are dashed. */
export function lineStyle(text: string, tone?: (storeys: number) => string): { color: string; width: number; dash?: number[]; level: number } {
  const r = storeys(text);
  const metric = r === null ? written(text) : null;
  // Metres only choose a weight for the dashes here: nothing says that three of them are a storey.
  const level = r ?? (metric !== null ? metric / 3 : 1);
  return { color: (r !== null && tone?.(r)) || RAMP[level < 1 ? 1 : level < 2 ? 2 : level < 3 ? 3 : level < 5 ? 4 : 5], width: Math.min(8, 1.2 + 0.75 * level), level, ...(r === null && { dash: [3, 1] }) };
}
/** A tick across the line where one height ends and another begins. */
export function changes(all: { text: string; lines: Pt[][] }[], half = 4): Pt[][] {
  const ends = all.flatMap(({ text, lines }) => lines.filter((l) => l.length > 1).flatMap((l) => [{ text, at: l[0], to: l[1] }, { text, at: l[l.length - 1], to: l[l.length - 2] }]));
  const out: Pt[][] = [];
  ends.forEach((a, i) => {
    if (!ends.some((b, j) => j > i && b.text !== a.text && Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < 1.5)) return;
    const m = Math.hypot(a.to[0] - a.at[0], a.to[1] - a.at[1]) || 1;
    const [ux, uy] = [((a.to[1] - a.at[1]) / m) * half, (-(a.to[0] - a.at[0]) / m) * half];
    out.push([[a.at[0] - ux, a.at[1] - uy], [a.at[0] + ux, a.at[1] + uy]]);
  });
  return out;
}

export const heights: MapLayer = {
  id: 'plu-hauteurs', group: 'Règles (PLU)', title: 'Hauteurs inscrites au plan', source: `${GPU} À Paris : ${PARIS}`, form: 'surface', slot: 'surface', reach: 300,
  missing: 'Hauteurs au plan : non récupérées',
  async load(place, view) {
    const paris = place.codeInsee.startsWith('75');
    const { geometry } = place.dossier.parcel;
    const d = blankDrawing();
    let zonesOf: { text: string; act: string; polys: Poly[] }[];
    let along: HeightLine[] = [];
    let said: ReturnType<typeof heightsSaid> | { total?: string; how?: string } = {};
    const own = paris || !!cityOf(place.codeInsee);
    if (own) said = heightsSaid(place.dossier);
    if (paris) {
      if (place.dossier.tierA.documentType === 'PSMV') d.notes.push('Site patrimonial couvert par un plan de sauvegarde et de mise en valeur (PSMV) : ses hauteurs sont sur ses propres plans, que Polis ne lit pas.');
      zonesOf = (await once(`hauteurs ${spot(place, view)}`, () => city('plub_hauteur', place.frame, view)))
        .flatMap(({ v, polys }) => (typeof v.hauteur === 'number' ? [{ text: `${num(v.hauteur)} m`, act: 'PLU bioclimatique, données de la Ville de Paris', polys }] : []));
    } else {
      // Both or nothing: in Nantes the area says R+1+C and the line on the street R+3+C.
      const [areas, lines] = await Promise.all(['prescription-surf', 'prescription-lin'].map((l) => inBox<PrescriptionProps>(l, place, view)));
      const words = (f: Feature<PrescriptionProps>) => f.properties.txt?.trim() || plain(prescriptionLabel(f.properties));
      along = lines.filter((f) => f.properties.typepsc === '39').map((f) => ({ text: words(f), act: actOf(f.properties as DocProps), lines: linesOf(f.geometry, place.frame) }));
      if (!own) {
        // Same measure as the panel in Nantes: an area counts by its share, a line by the length that runs along the parcel.
        const tall = (all: Feature<PrescriptionProps>[]) => all.filter((f) => f.properties.typepsc === '39' && f.geometry);
        const metres = new Map<string, number>();
        for (const f of tall(lines)) { const m = lengthBeside(geometry, f.geometry, LINE_REACH_M); if (m) metres.set(words(f), (metres.get(words(f)) ?? 0) + m); }
        const by = (front: boolean) => [...metres].filter(([, m]) => (m >= FRONTAGE_M) === front).map(([t]) => t);
        said = { total: heightsHere([...new Set(tall(areas).filter((f) => coveredShare(geometry, [f.geometry]) >= 0.005).map(words))], by(true), by(false)) };
        if (by(true).length) said.how = 'Une hauteur de zone et une hauteur de ligne : lisez dans le règlement laquelle s’applique, et où.';
      }
      zonesOf = areas.filter((f) => f.properties.typepsc === '39')
        .map((f) => ({ text: words(f), act: actOf(f.properties as DocProps), polys: polygons(f.geometry, place.frame) }));
    }
    const classes = heightClasses(zonesOf.map((z) => z.text), along.map((a) => a.text));
    const tone = ramp([...zonesOf, ...along].flatMap(({ text }) => storeys(text) ?? []));
    d.legend = paris ? 'Plafond des hauteurs, en mètres' : 'Texte du plan, tel que publié';
    for (const c of classes) d.fills.push({ color: c.fill, hatch: c.hatch, dashed: c.unknown, polys: zonesOf.filter((z) => z.text === c.id).flatMap((z) => z.polys), key: 'hauteur' });
    d.fills = flattened(d.fills, view);
    d.rows = classes.map((c): ThemeRow => ({ c, value: '' }));
    let rank = 0;
    for (const z of zonesOf) for (const p of z.polys) { const m = middle([p], view); if (m && m.width > 12) d.marks.push({ at: m.at, svg: textPicture(z.text, { size: 12, bold: true }), rank: rank++ - m.width }); }
    const texts = [...new Set(along.map((a) => a.text))].map((text) => ({ text, ...lineStyle(text, tone), lines: joinLines(along.filter((a) => a.text === text).flatMap((a) => a.lines)) })).sort((a, b) => a.level - b.level);
    const clear = 15 + Math.max(0, ...place.parcel.flatMap((p) => p.ring.map((q) => Math.hypot(...q))));
    // The highest last: where two run side by side it stays in sight.
    for (const { text, color, width, dash, lines } of texts) {
      d.strokes.push({ color: PAPER, width: width + 2.5, opacity: 0.85, lines, key: 'hauteur' }, { color, width, dash, opacity: 1, lines, key: 'hauteur' });
      d.rows.push({ c: { id: `ligne-${text}`, label: `Hauteur sur rue « ${text} »`, fill: color }, value: '', swatch: sample(color, width * 0.24, dash?.map((v) => +(v * width * 0.24).toFixed(2)).join(' ')) });
      for (const l of lines) {
        const seen = pieces(l, view).filter((x) => x.length > 1);
        if (seen.reduce((m, x) => m + x.reduce((n, p, i) => (i ? n + Math.hypot(p[0] - x[i - 1][0], p[1] - x[i - 1][1]) : 0), 0), 0) < 12) continue;
        const { near, m } = nearest(seen, [0, 0], clear);
        d.marks.push({ at: near, svg: textPicture(text, { size: 12, bold: true, color: RAMP[4] }), rank: m - 1e5, key: 'hauteur' });
      }
    }
    const ticks = changes(along);
    if (ticks.length) {
      d.strokes.push({ color: INK, width: 1.6, opacity: 1, lines: ticks, key: 'hauteur' });
      d.rows.push({ c: { id: 'change', label: 'La hauteur sur rue change', fill: INK }, value: '', swatch: (x, y, w, h) => `<path d="M${x} ${y + h / 2}h${w}" stroke="${RAMP[4]}" stroke-width=".6"/><path d="M${x + w / 2} ${y}v${h}" stroke="${INK}" stroke-width=".4"/>` });
    }
    d.total = said.total;
    if (said.how) d.notes.push(`${said.how}`);
    if (zonesOf.some((z) => /^[<>]/.test(z.text))) d.notes.push('« <10 » : maximum hors tout, en mètres. La moyenne du projet (hauteur de référence) a sa propre limite, au plan. Règlement du PLUm, p. 82 et 83.');
    if (classes.some((c) => storeys(c.id) !== null) || along.some((a) => storeys(a.text) !== null)) d.notes.push('« R+3+C » : rez-de-chaussée, 3 étages et un couronnement, défini au règlement. Des niveaux, pas des mètres : Polis ne les convertit pas.');
    if (new Set(classes.map((c) => c.hatch?.kind)).size > 1) d.notes.push('Le motif dit la façon d’écrire la hauteur (niveaux, mètres, maximum). À tons égaux, deux motifs ne disent pas la même hauteur.');
    if (!zonesOf.length && !along.length) d.notes.push('Aucune hauteur publiée sous forme de zone ici. Elle peut être écrite dans le règlement : non déterminé par ce plan.');
    d.notes.push('Citation du plan, pas une règle confirmée : d’autres articles peuvent abaisser ou relever cette valeur.', TO_CHECK);
    return { drawing: d, at: new Date(), source: paris ? PARIS : GPU, read: (p, reach) => { const z = [...zonesOf.filter((x) => inAny(p, x.polys)), ...along.filter((x) => x.lines.some((l) => toLine(l, p) <= reach)).map((x) => ({ ...x, text: `${x.text} (ligne)` }))]; return z.length ? { date: `Document : ${listed(z.map((x) => x.act))}`, text: `Inscrit au plan : ${[...new Set(z.map((x) => `« ${x.text} »`))].join(', ')} (à vérifier)`, key: 'hauteur' } : null; } };
  },
};

/** "noir, trait continu : verticale 20 m…" gives "Filet noir"; a code that is not known stays a question. */
export const filetName = (text: string): string => (/^code /.test(text) ? 'Filet ?' : `Filet ${text.split(',')[0]}`);

/** Paris: coloured lines of the plan attached to this parcel, already fetched with it. */
export const filets: MapLayer = {
  id: 'plu-filets', group: 'Règles (PLU)', title: 'Filets de couleur (Paris)', source: PARIS, form: 'ligne', reach: 600, on: true, where: inParis, over: 2,
  missing: 'Filets : non récupérés',
  async load({ dossier, frame, codeInsee }) {
    const d = blankDrawing();
    if (!codeInsee.startsWith('75')) throw new NotCovered('Les filets de couleur n’existent qu’au PLU de Paris.');
    if (!dossier.paris) throw new Error(dossier.tierA.documentType === 'PSMV' ? 'le plan du PSMV n’est pas lu par Polis' : 'la Ville de Paris ne répond pas');
    const all = dossier.paris.filets.filter((f) => f.line.length > 1).map((f) => ({ line: f.line.map((c) => frame.toLocal(c)), text: filetText(f) }));
    for (const { line, text } of all) {
      d.strokes.push({ color: PAPER, width: 7, opacity: 0.9, lines: [line], key: 'filet' }, { color: COLOR.prescription, width: 4, opacity: 1, lines: [line], key: 'filet' });
      const at = nearest([line], [0, 0]).near;
      // On the street side, away from the parcel and its number. The motif and the heights are in the card.
      const svg = textPicture(filetName(text), { size: 12, bold: true });
      const m = Math.hypot(...at) || 1;
      d.marks.push({ at, svg, shift: [Math.round((at[0] / m) * (svg.w / 2 + 5)), Math.round((-at[1] / m) * (svg.h / 2 + 5))], rank: 0, key: 'filet' });
    }
    if (all.length) d.rows = [{ c: { id: 'filet', label: `Filet rattaché à la parcelle : ${[...new Set(all.map((f) => f.text))].join(' ; ')} (à vérifier au plan)`, fill: COLOR.prescription }, value: String(all.length), swatch: sample(COLOR.prescription, 1.1) }];
    d.notes = [...(all.length ? [] : ['Aucun filet rattaché à cette parcelle dans les données de la Ville.']), 'Tous les filets sont tracés du même trait plein : la couleur officielle est écrite à côté, son motif et ses hauteurs dans la légende.', TO_CHECK];
    return { drawing: d, at: new Date(), read: (p, reach) => { const f = all.find((x) => toLine(x.line, p) <= reach); return f ? { text: `Filet de couleur : ${f.text} (à vérifier au plan)`, key: 'filet' } : null; } };
  },
};

/** One ink, told apart by the line in black and white too. Dashes are in widths of the line. */
const LINES: [RegExp, number, number[] | undefined][] = [
  [/evp|ebc/, 2.4, [0.9, 1.1]], [/elpv/, 1.8, [4, 1.6]], [/srv|ceinture/, 1, [1.5, 4]], [/pvp/, 2.8, undefined], [/vec/, 1.4, undefined],
  [/batmodrn/, 1.8, [12, 2]], [/res_/, 2.2, [6, 3]], [/hmc|ecm|eal/, 1.6, [6, 1.6, 1, 1.6]], [/./, 1.4, [10, 4]],
];
export const lineOf = (id: string): { width: number; dash?: number[] } => { const [, width, dash] = LINES.find(([r]) => r.test(id))!; return { width, dash }; };

export const parisProtections: MapLayer = {
  id: 'plu-paris', group: 'Règles (PLU)', title: 'Protections et secteurs (Paris)', source: PARIS, form: 'ligne', reach: 300, where: inParis,
  missing: 'Protections du PLU de Paris : non récupérées',
  async load(place, view) {
    if (!place.codeInsee.startsWith('75')) throw new NotCovered('Ces données ne couvrent que Paris. Ailleurs, voyez « Prescriptions sur la parcelle ».');
    const failed: string[] = [];
    const items = (await Promise.all(PARIS_SETS.map(async ([id, name, title]) => {
      try {
        const got = await once(`${id} ${spot(place, view)}`, () => city(id, place.frame, view));
        return got.map(({ v, polys }): Item & { title: string } => {
          const more = id === 'plub_hmc' && typeof v.ht_hmc === 'number' ? ` : ${num(v.ht_hmc)} m${v.hmc === 'NGF' ? ' NGF' : ''}` : id === 'plub_ecm' && v.hauteur ? ` : ${num(Number(v.hauteur))} m` : id === 'plub_oap_perim' && v.nom_oap ? ` : ${String(v.nom_oap)}` : id === 'plub_fuseau' && v.fuseau ? ` : ${String(v.fuseau)}` : id === 'plub_sectpart' && v.texte_sp ? ` : ${String(v.texte_sp)}` : '';
          return { key: id, label: `${name}${more}`, title: title + (/_(hmc|ecm)$/.test(id) ? more : ''), acts: new Set<string>(), polys, lines: [], points: [] };
        });
      } catch { failed.push(name); return []; }
    }))).flat();
    if (failed.length === PARIS_SETS.length) throw new Error('la Ville de Paris ne répond pas');
    const d = blankDrawing();
    const { planFacts, paris } = place.dossier;
    if (paris) {
      const on = (planFacts ?? []).filter((f) => f.value !== 'hors secteur' && planFactRef(f.label)?.startsWith('plu-paris#')).map((f) => f.label);
      d.total = `Sur la parcelle : ${on.length ? on.join(' ; ') : 'aucune protection ni secteur dans ces données'}`;
    }
    items.sort((a, b) => gapTo(place.parcel, a.polys) - gapTo(place.parcel, b.polys));
    items.forEach((i, rank) => {
      const lines = outline(i.polys, view);
      if (!lines.length) return;
      d.strokes.push({ color: COLOR.prescription, ...lineOf(i.key), opacity: 1, lines, key: i.key });
      const m = middle(i.polys, view);
      // Dozens of plots of one sector: named once.
      if (m && !(i.key.startsWith('plub_srv') && items.findIndex((x) => x.key.startsWith('plub_srv')) < rank)) d.marks.push({ at: m.at, svg: textPicture(i.title, { size: 11, color: COLOR.prescription }), rank, key: i.key });
    });
    d.rows = PARIS_SETS.flatMap(([id, name]) => { const n = items.filter((i) => i.key === id).length; return n ? [{ c: { id, label: name, fill: COLOR.prescription }, value: String(n), swatch: sample(COLOR.prescription, lineOf(id).width * 0.24, lineOf(id).dash?.map((v) => +(v * lineOf(id).width * 0.24).toFixed(2)).join(' ')) }] : []; });
    d.notes = [...(failed.length ? [`Non récupérés, donc non dessinés : ${failed.join(', ')}.`] : []), 'Le nom, abrégé, est écrit dans chaque périmètre ; la légende le donne en entier. Le trait dit la famille : voyez la légende.', TO_CHECK];
    return { drawing: d, at: new Date(), read: (p, reach) => readItems(items, p, reach) };
  },
};
