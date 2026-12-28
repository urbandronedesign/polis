/**
 * The field sheet: an upright A4 page to draw on, on site, then a page of questions. Real millimetres. Pure.
 * The corner marks and the code are those of src/fielddata/sheet, which finds the sheet again on a photo.
 */

import { scaleBar, type Poly } from '../context/geo';
import { esc, glue, text, wrap } from '../context/sheet';
import { sheetMarks } from '../fielddata/sheet/marks';
import { makeFrame } from '../volume/frame';
import { OFFSET, type Ground } from './ground';
import { boundsOf, drawPlan, FAINT, fitScale, gridStep, n, northArrow, streetNames, viewOf, type Window } from './plan';

export const PAPER = { w: 210, h: 297 } as const;
export const SHEET_SCALES = [200, 500, 1000, 2000, 5000] as const;
export type SheetScale = (typeof SHEET_SCALES)[number];
/** Clear of the marks, of the two strips of code and of the rails down each side. */
export const WINDOW: Window = { x: 16, y: 46, w: 180, h: 202 };
const FONT = "'Segoe UI', Inter, Arial, sans-serif";
const INK = '#000';
const GREY = '#555';
const RULE = '#999';

/** One sheet per subject if wanted. The place in this list goes into the code: add at the end only. */
export const TOPICS = [
  { id: 'tout', title: 'Tout sur une feuille', draw: 'Écrivez une lettre (A, B, C…) à chaque endroit, et expliquez-la au dos.' },
  { id: 'soleil', title: 'Soleil et ombre', draw: 'Entourez les zones au soleil et hachurez les ombres. Notez l’heure à côté.' },
  { id: 'sons', title: 'Sons et bruits', draw: 'Un point là où vous écoutez, une flèche vers le bruit. Agréable ou gênant ?' },
  { id: 'usages', title: 'Usages selon l’heure', draw: 'Qui est là, et que font les gens ? Tracez leurs trajets, entourez là où ils s’arrêtent.' },
  { id: 'vues', title: 'Vues', draw: 'Un point là où vous êtes, une flèche vers ce que vous voyez. Vue ouverte ou bouchée ?' },
  { id: 'matieres', title: 'Matières et sols', draw: 'Pierre, brique, enduit, bois, métal, goudron, terre, herbe : écrivez-les à leur place.' },
  { id: 'odeurs', title: 'Odeurs et air', draw: 'Un point là où vous sentez quelque chose. D’où vient l’air ?' },
  { id: 'entrees', title: 'Entrées et accès', draw: 'Une flèche par entrée : piétons, vélos, voitures, livraisons. Marches ou sol plat ?' },
  { id: 'prevision', title: 'Ma prévision', draw: 'Avant d’ouvrir les cartes : d’où viendront le soleil de midi, le vent et le bruit ? Où passeront les gens ?' },
] as const;
export type TopicId = (typeof TOPICS)[number]['id'];

export interface FieldSheet {
  parcelId: string;
  /** Under the title: address, commune. */
  place: string;
  /** In metres around `centre`. */
  parcel: Poly[];
  centre: [number, number];
  scale: SheetScale;
  topic: TopicId;
  sheet: number;
  data: Ground | null;
  /** Day the ground was read at IGN. */
  readOn: string;
}

/** The page's own centre, as the reader of the photo wants it: the window is not exactly in the middle of the page. */
export function pageCentre([lon, lat]: [number, number], scale: number): [number, number] {
  const dx = ((PAPER.w / 2 - (WINDOW.x + WINDOW.w / 2)) * scale) / 1000;
  const dy = ((WINDOW.y + WINDOW.h / 2 - PAPER.h / 2) * scale) / 1000;
  return makeFrame(lon, lat).toLonLat([dx, dy]);
}
export const suitedScale = (parcel: Poly[]): SheetScale => fitScale(WINDOW, parcel, SHEET_SCALES);
/** Middle of the parcel's box, in local metres: a long parcel then fits at a larger scale than around its centroid. */
export const middle = (parcel: Poly[]): [number, number] => { const b = boundsOf(parcel); return [(b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2]; };

const svg = (label: string, body: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${PAPER.w}mm" height="${PAPER.h}mm" viewBox="0 0 ${PAPER.w} ${PAPER.h}" font-family="${FONT}" role="img" aria-label="${esc(label)}"><rect width="${PAPER.w}" height="${PAPER.h}" fill="#fff"/>${body}</svg>`;
const blank = (x: number, y: number, label: string, w: number): string => {
  const from = x + label.length * 2.9 * 0.54 + 1.5;
  return text(x, y, 2.9, label) + `<path d="M${n(from)} ${n(y + 0.6)}H${n(x + w)}" stroke="${RULE}" stroke-width="0.2" stroke-dasharray="0.4 0.8"/>`;
};

export function planPage(s: FieldSheet): string {
  const topic = TOPICS.findIndex((t) => t.id === s.topic);
  const { title, draw } = TOPICS[topic];
  const { x, y, h } = WINDOW;
  const view = viewOf(WINDOW, s.scale);
  const step = gridStep(s.scale);
  const out: string[] = [];
  // Between the marks and the strip of code: two narrow columns.
  out.push(text(26, 13, 4.6, s.topic === 'prevision' ? 'Avant la visite' : 'Relevé de terrain', 'font-weight="600"'));
  wrap(glue(s.place), 2.5, 42).slice(0, 3).forEach((l, i) => out.push(text(26, 17 + i * 3.2, 2.5, l, `fill="${GREY}"`)));
  out.push(text(144, 13, 3.4, `Feuille ${s.sheet}`, 'font-weight="600"'), text(144, 17, 2.5, `Parcelle ${s.parcelId}`, `fill="${GREY}"`));
  out.push(text(x, 30.5, 4.2, title, 'font-weight="600"'), text(x, 35, 2.9, glue(draw)));
  out.push(blank(x, 41.5, 'Prénom (facultatif)', 62), blank(80, 41.5, 'Date', 28), blank(112, 41.5, 'Heure', 26), blank(142, 41.5, 'Temps, ciel', 54));
  out.push(drawPlan({ win: WINDOW, view, scale: s.scale, data: s.data, parcel: s.parcel, tones: FAINT, id: `plan-${s.sheet}`, houses: s.data?.houses.ok ? s.data.houses.items : [] }));
  const missing = [!s.data?.buildings.ok && 'bâtiments', !s.data?.streets.ok && 'rues', !s.data?.water.ok && 'eau', s.data && !s.data.houses.ok && 'numéros des maisons'].filter(Boolean);
  // Outside the plan: what is dark inside it would come back from the photo as pen.
  if (missing.length) out.push(text(x, y + h + 3.6, 2.9, `Fond non récupéré : ${missing.join(', ')}. À dessiner sur place.`, 'font-weight="600"'));
  else if (s.data?.from === 'topo') out.push(text(x, y + h + 3.6, 2.5, OFFSET, `fill="${GREY}"`));

  const by = y + h + 6;
  const bar = scaleBar(s.scale, 44);
  out.push(`<g id="echelle"><rect x="${x}" y="${by}" width="${n(bar.mm)}" height="1.4" fill="#fff" stroke="${INK}" stroke-width="0.2"/><rect x="${x}" y="${by}" width="${n(bar.mm / 2)}" height="1.4" fill="${INK}"/></g>`);
  out.push(text(x, by + 4.6, 2.5, '0'), text(x + bar.mm, by + 4.6, 2.5, `${bar.metres.toLocaleString('fr-FR')} m`, 'text-anchor="middle"'));
  out.push(text(x, by + 8.6, 2.9, `Échelle 1:${s.scale} · 1 cm = ${(s.scale / 100).toLocaleString('fr-FR')} m`, 'font-weight="600"'));
  out.push(text(x, by + 11.6, 2.2, `Carreaux de ${step.toLocaleString('fr-FR')} m. Cette barre mesure ${bar.mm.toLocaleString('fr-FR')} mm si l’impression est à 100 %.`, `fill="${GREY}"`));
  out.push(northArrow(190, by - 0.5, 0.95));
  out.push(text(180, by + 3, 2.9, 'Stylo foncé ou feutre de couleur, pas de crayon pâle.', 'text-anchor="end" font-weight="600"'));
  out.push(text(180, by + 6.6, 2.5, 'Au retour, photographiez la feuille entière, avec ses 4 coins.', 'text-anchor="end"'));
  // The names on the plan are pale for the same reason: here they can be read.
  const streets = streetNames(s.data, view);
  const list = wrap(glue(`Rues du plan : ${streets.join(', ')}.`), 2.3, 178);
  if (streets.length) list.slice(0, 2).forEach((l, i) => out.push(text(x, 269.2 + i * 3, 2.3, i === 1 && list.length > 2 ? l.replace(/,?[^,]*$/, '…') : l)));
  // The strip of code takes the middle of the foot: what stands beside it stays narrow.
  wrap(glue(`Fond : IGN, cadastre et BD TOPO ; numéros : Base Adresse Nationale ; ${s.readOn}. Licence Ouverte 2.0. Dessin : Polis.`), 2, 40).slice(0, 4).forEach((l, i) => out.push(text(144, 278 + i * 2.8, 2, l, `fill="${GREY}"`)));
  wrap('Le cadastre n’est pas un bornage. Repères et damiers : ne rien dessiner dessus.', 2, 40).slice(0, 4).forEach((l, i) => out.push(text(26, 278 + i * 2.8, 2, l, `fill="${GREY}"`)));
  out.push(sheetMarks({ format: 'A4P', parcelId: s.parcelId, sheet: s.sheet, scale: s.scale, centre: pageCentre(s.centre, s.scale), map: WINDOW, topic }));
  return svg(`Relevé de terrain, ${title}, parcelle ${s.parcelId}, échelle 1:${s.scale}`, out.join(''));
}

/** Rows of the counting table. */
const COUNTS = 3;
/** Room for bundles of five strokes. */
const COUNT = 13;
const HOURS = ['Matin', 'Midi', 'Fin d’après-midi', 'Soir'];
const ASKED: [string, string, number][] = [
  ['Soleil', 'Où est-on au soleil maintenant ? Où est l’ombre, et qui la fait ?', 2],
  ['Sons et bruits', 'Fermez les yeux une minute. Qu’entendez-vous, d’où, est-ce continu ?', 2],
  ['Vues', 'Que voit-on depuis la parcelle ? Et la parcelle, d’où la voit-on ?', 2],
  ['Matières', 'De quoi sont faits les murs, les sols, les clôtures ? En quel état ?', 2],
  ['Vent et odeurs', 'D’où vient le vent, où est-on à l’abri ? Que sentez-vous ?', 2],
  ['Entrées', 'Par où entre-t-on ? À pied, à vélo, en fauteuil, pour livrer ?', 2],
  ['Une chose que la carte ne montre pas', 'Ce qui vous a surpris.', 2],
];

/** Behind the plan: questions, never answers. No mark and no code: it has no place on the ground. */
export function questionsPage(s: Pick<FieldSheet, 'parcelId' | 'place'> & Partial<Pick<FieldSheet, 'topic' | 'sheet'>>): string {
  const topic = TOPICS.find((t) => t.id === s.topic);
  const [x, w] = [14, 182];
  const out: string[] = [];
  out.push(text(x, 18, 4.6, `Questions à se poser sur place${s.sheet ? ` · dos de la feuille ${s.sheet}` : ''}`, 'font-weight="600"'));
  out.push(text(x, 22.6, 2.7, glue(wrap(`${topic ? `${topic.title} · ` : ''}parcelle ${s.parcelId} · ${s.place}`, 2.7, w)[0]), `fill="${GREY}"`));
  out.push(blank(x, 29.5, 'Prénom (facultatif)', 62), blank(80, 29.5, 'Date', 40), blank(124, 29.5, 'Heure', 34));
  out.push(text(x, 35.5, 2.7, 'Écrivez devant chaque note la lettre de l’endroit sur le plan (A, B, C…).', `fill="${GREY}"`));
  let y = 43;
  // Uses by hour: the only table, since the same place changes in a day.
  out.push(text(x, y, 3.4, 'Usages selon l’heure', 'font-weight="600"'), text(x + 38, y, 2.7, glue('Revenez à une autre heure si vous le pouvez, et notez laquelle.'), `fill="${GREY}"`));
  y += 2.5;
  const [head, row] = [31, (w - 31) / 4];
  const rows = ['Qui s’arrête ?', 'Pour faire quoi ?'];
  let d = `M${x} ${y}h${w}`;
  for (let i = 0; i <= rows.length; i++) d += `M${x} ${n(y + 6 + i * 11)}h${w}`;
  for (let i = 0; i < 4; i++) d += `M${n(x + head + i * row)} ${y}v${6 + rows.length * 11}`;
  out.push(`<path d="${d}" fill="none" stroke="${RULE}" stroke-width="0.2"/>`);
  HOURS.forEach((t, i) => out.push(text(x + head + i * row + 1.5, y + 4.2, 2.7, `${t} :      h`, 'xml:space="preserve"')));
  rows.forEach((t, i) => out.push(text(x, y + 12 + i * 11, 2.7, glue(t))));
  y += 6 + rows.length * 11 + 8;
  // The columns of the « Compter » form: figures are typed in, never read from the photo.
  out.push(text(x, y, 3.4, 'Compter', 'font-weight="600"'), text(x + 38, y, 2.7, glue('5 ou 10 minutes au même endroit. Une barre par passant, en paquets de 5. Écrivez 0 si personne.'), `fill="${GREY}"`));
  y += 2.5;
  const cols = ['Lieu (lettre)', 'Début', 'Minutes', 'À pied', 'À vélo', 'Voitures', 'Assis', 'Autres'];
  const col = w / cols.length;
  let c = '';
  for (let i = 0; i <= COUNTS + 1; i++) c += `M${x} ${n(y + (i ? 6 + (i - 1) * COUNT : 0))}h${w}`;
  for (let i = 1; i < cols.length; i++) c += `M${n(x + i * col)} ${n(y)}v${6 + COUNTS * COUNT}`;
  out.push(`<path d="${c}" fill="none" stroke="${RULE}" stroke-width="0.2"/>`);
  cols.forEach((t, i) => out.push(text(x + i * col + 1.5, y + 4.2, 2.7, t)));
  y += 6 + COUNTS * COUNT + 7;
  out.push(blank(x, y, 'Température (°C)', 48), blank(x + 52, y, 'Son (dB, indicatif)', 50), blank(x + 106, y, 'Heure', 30), blank(x + 140, y, 'Lieu (lettre)', 42));
  y += 9;
  for (const [title, ask, lines] of ASKED) {
    out.push(text(x, y, 3.4, title, 'font-weight="600"'), text(x + Math.max(38, title.length * 2), y, 2.7, glue(ask), `fill="${GREY}"`));
    for (let i = 1; i <= lines; i++) out.push(`<path d="M${x} ${n(y + i * 6.6)}h${w}" stroke="${RULE}" stroke-width="0.2" stroke-dasharray="0.4 0.8"/>`);
    y += lines * 6.6 + 5.2;
  }
  const foot = ['Photos : pas de visage ni de plaque d’immatriculation lisible. Demandez avant d’entrer dans une cour ou de photographier quelqu’un.',
    'Pour une interview, demandez l’accord de la personne avant d’écrire ce qu’elle dit. Pas de nom de famille ni d’adresse.'];
  let fy = PAPER.h - 22;
  out.push(`<path d="M${x} ${fy - 5}h${w}" stroke="${INK}" stroke-width="0.4"/>`);
  for (const f of foot) for (const l of wrap(glue(f), 2.8, w)) { out.push(text(x, fy, 2.8, l)); fy += 3.9; }
  return svg('Questions à se poser sur place', out.join(''));
}
