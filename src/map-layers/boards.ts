/**
 * Layers of the live map as printed sheets (src/context): the same data, colours, limits and legend, drawn again in
 * millimetres. What only makes sense on a screen ("cliquez", "zoom") is taken out. Pure but for `load`.
 */

import { fieldBoard } from '../fielddata/board';
import { INK, PALE, PAPER } from '../context/classes';
import { fetchContext, type MapBuilding } from '../context/data';
import { areaIn, type Box, type Poly } from '../context/geo';
import { esc, NAME } from '../context/sheet';
import { theme, type ThemeDrawing, type ThemeMap, type ThemeTools } from '../context/theme';
import { boxOf } from '../context/themes/risques/shapes';
import type { ParcelDossier } from '../plu/fetch';
import type { Pt } from '../volume/frame';
import { DISCLAIMER, onlyWhere, type PluRule } from '../plu/rules';
import { rulesOf, typedMark } from '../plu/typed';
import { givesFigures } from '../plu/unchecked';
import { fmtRuleValue } from '../ui/render';
import { onPaper, PX } from './capture';
import { ruleState } from './facts';
import type { Drawing, LegendRow, Loaded, MapLayer, Mark } from './model';
import { COLOR, filets, heights, parisProtections, prescriptions, servitudes, TO_CHECK, zones } from './plu';
import { platePicture } from './pictures';
import { plain } from '../context/themes/risques/brgm';
import { relief } from './relief';
import { VEIL } from './render';
import { trees } from './tree-source';

const n = (v: number) => String(+v.toFixed(2));

/** Zoom of the live map that shows as much as this scale; one step more, since print is finer than a screen. */
export const zoomOf = (scale: number): number => Math.log2(2e8 / scale) + 1;

/** Words that only suit a screen. Checked in the tests on every board. */
export const forPaper = (s: string): string => s
  .replace(' (cliquez son nom dans le panneau)', '').replace(', voir « Source et limites »', ', voir les notes').replace(' (de près seulement)', '')
  .replace('Le point est la place du tronc.', 'Point : le tronc.').replace(/^Le nom, abrégé.*$/, 'Noms abrégés sur la carte : la légende les donne en entier.')
  .replace(/^(Sous les bâtiments, le sol est déduit de ce qui l’entoure[^.]*)\..*$/, '$1. Les plus petites courbes ne sont pas dessinées. Ce n’est pas un relevé de géomètre.')
  .replace(/\s*Cliquez une ligne pour ne garder qu’elle\./, '').replace(/ Couronnes à partir du zoom 17, codes des essences de plus près : /, ' Codes des essences : ');

/** Said elsewhere on the sheet: by the legend, the title or the advice line. */
const TWICE = /^(Limites dessinées|Très étendus|Citation du plan|Tous les filets|Demandé pour la parcelle)/;

/** Words and signs in sheet millimetres, the most important first; one that finds no room is counted, never dropped in silence. */
export function placeMarks(marks: Mark[], t: ThemeTools, taken: Box[] = [], around?: Box): { body: string; missed: number; boxes: Box[] } {
  const [[x0, y1], [x1, y0]] = [t.put([t.view.x0, t.view.y0]), t.put([t.view.x1, t.view.y1])];
  const boxes = [...taken];
  let [body, missed] = ['', 0];
  const said: { text: string; at: Pt }[] = [];
  for (const m of [...marks].sort((a, b) => a.rank - b.rank)) {
    // Names at the size of the sheet; the codes of the trees stay small, or no two would fit.
    const f = (m.from ?? 0) > 18 ? 0.6 * (t.k / PX) : (NAME * t.k) / (m.svg.text?.size ?? 12);
    const [w, h] = [m.svg.w * f, m.svg.h * f];
    const [px, py] = t.put(m.at);
    if (px < x0 || px > x1 || py < y0 || py > y1) continue;
    // The same height again close by: the weight of the line and the ticks already say it.
    if (m.key === 'hauteur' && said.some((o) => o.text === m.svg.text?.text && Math.hypot(o.at[0] - px, o.at[1] - py) < 22 * t.k)) continue;
    const [sx, sy] = (m.shift ?? [0, 0]).map((v) => v * f);
    const left = m.anchor === 'left' ? px : px - w / 2;
    const top = m.anchor === 'top' ? py : m.anchor === 'bottom' ? py - h : py - h / 2;
    const spots = m.key === BESIDE && around ? [[around.x1 + 1, around.y0], [around.x0 - w - 1, around.y0], [around.x1 + 1, around.y1 - h], [around.x0 - w - 1, around.y1 - h], [px - w / 2, around.y0 - h - 1], [px - w / 2, around.y1 + 1]] : [...[1, 1.4, 1.9, 2.5].map((v) => [left + sx * v, top + sy * v]), [left - sx, top - sy], [px - w / 2, py - 1.35 * h], [px - w / 2, py + 0.35 * h], [px + 1, py - h / 2], [px - w - 1, py - h / 2],
      // Two limits that run together have the same middle: their numbers stand side by side.
      ...(/^\d+$/.test(m.svg.id.split('|')[3] ?? '') ? [1.15, 2.3, 3.45].flatMap((v) => [[left + v * w, top], [left - v * w, top]]) : [])];
    const at = spots.find(([x, y]) => x > x0 + 0.5 && x + w < x1 - 0.5 && y > y0 + 0.5 && y + h < y1 - 0.5 && !boxes.some((b) => x < b.x1 && x + w > b.x0 && y < b.y1 && y + h > b.y0));
    if (!at) { missed++; continue; }
    if (m.key === 'hauteur') said.push({ text: m.svg.text?.text ?? '', at: [px, py] });
    boxes.push({ x0: at[0], y0: at[1], x1: at[0] + w, y1: at[1] + h });
    body += `<g transform="translate(${n(at[0])} ${n(at[1])}) scale(${+f.toFixed(4)})">${m.svg.body}</g>`;
  }
  return { body, missed, boxes };
}

/** Everything of a drawing but its words. `edges`: buildings drawn over a coloured surface, which would hide them. */
function shapes(d: Drawing, t: ThemeTools, edges: Poly[]): string {
  const zoom = zoomOf(t.scale);
  const near = (x: { from?: number }) => (x.from ?? 0) <= zoom;
  const px = t.k / PX;
  const dash = (all: number[] | undefined, w: number) => (all ? ` stroke-dasharray="${all.map((v) => n(v * w)).join(' ')}"` : '');
  const surface = d.fills.filter((f) => !f.over);
  return surface.map((f, i) => (f.color || f.dashed ? t.areas({ id: `aplat-${i}`, label: '', fill: f.color ?? PALE, hatch: f.hatch, unknown: f.dashed }, f.polys) : '')).join('')
    + (surface.length && edges.length ? `<path d="${t.path(edges)}" fill="none" stroke="${INK}" stroke-width="${n(0.08 * t.k)}" stroke-opacity="0.6"/>` : '')
    // Pale halos are for photos; the rest is mixed with paper rather than see-through: some printers flatten transparency badly.
    + d.fills.filter((f) => f.over && f.color && near(f)).map((f) => `<path d="${t.path(f.polys)}" fill="${onPaper(f.color!, f.opacity ?? VEIL)}"/>`).join('')
    + d.strokes.filter((s) => s.width && s.opacity && s.color !== PAPER && near(s)).map((s) => { const w = s.width * px * 0.8; return `<path d="${s.lines.map(t.line).join('')}" fill="none" stroke="${onPaper(s.color, Math.max(0.7, s.opacity))}" stroke-width="${n(w)}" stroke-linejoin="round"${dash(s.dash, w)}/>`; }).join('')
    + d.dots.map((o) => { const [x, y] = t.put(o.at); return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(o.r * px * 0.65)}" fill="${o.color}" stroke="${o.ring}" stroke-width="${n(0.12 * t.k)}"/>`; }).join('');
}

/** Key of a plate set against the outline of the parcel. */
const BESIDE = 'a-cote-de-la-parcelle';

/** The rules of the parcel. Only a confirmed one is written with its value; the others are named, with "?". */
export function rulesText(d: ParcelDossier): string[] {
  if (d.tierA.isRnu) return ['Pas de document local : le Règlement National d’Urbanisme s’applique.'];
  if (d.tierA.documentType === 'CC') return ['Carte communale : pas de règlement écrit.'];
  const all = rulesOf(d).filter((r) => r.tier === 'B');
  const by = (...of: ReturnType<typeof ruleState>[]) => all.filter((r) => of.includes(ruleState(r)));
  const proof = (r: PluRule) => [r.citation?.article && `art. ${r.citation.article}`, r.citation?.page && `p. ${r.citation.page}`, r.special && 'cas particulier, déclaré applicable par le lecteur', r.atTable && 'à la table', typedMark(r)].filter(Boolean).join(', ');
  /** Not read by Polis: its words, its link and what is left to check go with it. */
  const typed = (r: PluRule) => (r.typed ? [`« ${r.citation?.quote.replace(/\s+/g, ' ')} »`, r.citation?.url, r.note && `À vérifier : ${r.note}`].filter(Boolean).map((x) => ` ${x}`).join('') : '');
  const [kept, wait, none] = [by('retenue'), by('a-confirmer', 'a-revoir', 'lue'), by('non-determinee')];
  // Twelve times "not determined" would say that the document was read and is silent.
  if (none.length === all.length && d.readerVersion === undefined) return ['Règlement non lu : aucune règle lue ni confirmée. Ouvrez « Règles » dans Polis.'];
  const names = (rs: PluRule[]) => rs.map((r) => r.label).join(', ');
  return [
    kept.length ? 'Règles confirmées par le lecteur :' : 'Aucune règle confirmée par le lecteur.',
    ...kept.map((r) => `✓ ${r.label} : ${fmtRuleValue(r)}${onlyWhere(r)} (${proof(r) || 'article non précisé'})${typed(r)}`),
    ...(wait.length ? [`? ${givesFigures(d) ? 'À confirmer' : 'À lire dans le règlement'} : ${names(wait)}`] : []),
    ...(none.length ? [`— Non déterminé : ${names(none)}`] : []),
  ];
}

/** Which code is which species: on a sheet there is no list to open. */
function speciesText(d: Drawing, codes: boolean): string[] {
  const all = d.rows.flatMap((r) => r.under ?? []).sort((a, b) => Number(b.value.replace(/\D/g, '')) - Number(a.value.replace(/\D/g, '')));
  if (!all.length) return [];
  const shown = all.slice(0, 10);
  return [`Essences : ${shown.map((u) => `${codes ? `${u.code} ` : ''}${u.name} (${u.value})`).join(' ; ')}${all.length > shown.length ? ` ; et ${all.length - shown.length} autres` : ''}.`];
}

const unsure = (m: Mark): Mark => (m.svg.text ? { ...m, svg: { ...m.svg, body: m.svg.body.split(`>${esc(m.svg.text.text)}<`).join(`>${esc(m.svg.text.text)} ?<`), w: m.svg.w + m.svg.text.size } } : m);

interface Part { layer: MapLayer; got: Loaded | null }
interface Board { parts: Part[]; houses: MapBuilding[]; parcel: Poly[] }
interface Spec { id: string; title: string; layers: MapLayer[]; scale: ThemeMap['scale']; rules?: boolean; /** Names go to the legend, a number on the map. */ numbered?: boolean; /** Values quoted from the plan: written with "?". */ quoted?: (m: Mark) => boolean; legend?: string }

export function board(dossier: ParcelDossier, spec: Spec): ThemeMap {
  const { id, title, layers, scale, quoted } = spec;
  const plu = id.startsWith('plu-');
  const map: ThemeMap<Board> = {
    id, title, legend: spec.legend ?? 'Légende', source: layers.map((l) => l.source).join(' '), scale, missing: layers[0].missing.replace(/\.$/, ''),
    streetNames: true,
    ...(plu && { advice: `${DISCLAIMER} Le tracé cite le plan : ce n’est pas une règle confirmée.` }),
    async load({ frame, parcel, codeInsee, view }) {
      const place = { frame, parcel, codeInsee: codeInsee ?? dossier.parcel.codeInsee, dossier, site: null };
      const all = await Promise.allSettled(layers.map((l) => l.load(place, view)));
      // Without the first there is no board; without another, the board says what is missing.
      if (all[0].status === 'rejected') throw all[0].reason;
      const got = all[0].value;
      const surface = got.drawing.fills.some((f) => !f.over);
      const { buildings } = surface ? await fetchContext(frame, view, 0) : { buildings: null };
      return { parcel, houses: buildings?.ok ? buildings.items : [], parts: layers.map((layer, i) => { const o = all[i]; return { layer, got: o.status === 'fulfilled' ? o.value : null }; }) };
    },
    draw({ parts, houses, parcel }, t): ThemeDrawing {
      const ready = parts.flatMap(({ layer, got }) => (got ? [{ layer, got, d: got.drawing }] : []));
      const zoom = zoomOf(t.scale);
      const edges = houses.flatMap((b) => b.polys).filter((p) => areaIn(p, t.view) > 0);
      const top = (l: MapLayer) => (l.over ?? 0) > 1;
      const marks = ready.flatMap(({ d }, i) => d.marks.filter((m) => (m.from ?? 0) <= zoom).map((m) => ({ ...(quoted?.(m) ? unsure(m) : m), rank: m.rank - 1e6 * i })));
      // Names keep off the parcel.
      const plot = parcel.length ? boxOf(parcel.map((p) => ({ ring: p.ring.map(t.put), holes: [] }))) : undefined;
      const { zoneCode } = dossier.tierA;
      if (spec.rules && zoneCode && plot) marks.push({ at: [0, 0], svg: platePicture(zoneCode, COLOR.zone), rank: -1e9, key: BESIDE });
      const list = spec.numbered ? [...marks].sort((a, b) => a.rank - b.rank) : [];
      const plates = list.map((m, i): Mark => ({ ...m, svg: platePicture(String(i + 1), COLOR.prescription), ...(m.shift && { shift: [18, 0] }) }));
      const { body: words, missed, boxes } = placeMarks(spec.numbered ? plates : marks, t, plot ? [plot] : [], plot);
      const label = (r: LegendRow) => {
        const wide = r.c.id === 'partout' && ready.flatMap(({ d }) => d.notes).find((x) => x.startsWith('Très étendus'));
        return wide ? `Sur presque toute la carte, non tracé : ${wide.replace(/^Très étendus : |\.$/g, '')}` : `${forPaper(r.c.label)}${quoted && r.c.label.includes('«') ? ' ?' : ''}`;
      };
      const codes = marks.some((m) => (m.from ?? 0) > 18);
      return {
        body: ready.filter((x) => !top(x.layer)).map(({ d }) => shapes(d, t, edges)).join(''),
        over: ready.filter((x) => top(x.layer)).map(({ d }) => shapes(d, t, [])).join('') + words,
        taken: boxes,
        rows: [
          ...list.map((m, i): LegendRow => ({ c: { id: `n${i + 1}`, label: `${m.rank < -9e4 ? 'Sur la parcelle : ' : ''}${plain(m.key ?? '')}${quoted?.(m) ? ' ?' : ''}`, fill: COLOR.prescription }, value: '', swatch: (x, y, w, h) => `<rect x="${n(x + w / 2 - h * 0.62)}" y="${n(y)}" width="${n(h * 1.24)}" height="${n(h)}" rx="${n(h / 5)}" fill="${PAPER}" stroke="${COLOR.prescription}" stroke-width="${n(h / 14)}"/><text x="${n(x + w / 2)}" y="${n(y + h * 0.76)}" font-size="${n(h * 0.72)}" font-weight="600" text-anchor="middle" fill="${INK}">${i + 1}</text>` })),
          ...ready.flatMap(({ d }) => d.rows.filter((r) => !spec.numbered || r.c.id === 'partout').map((r) => ({ ...r, c: { ...r.c, label: label(r) } }))),
        ],
        legend: spec.legend ?? ready.map(({ d }) => forPaper(d.legend ?? '')).filter(Boolean).join(' · '),
        total: ready.flatMap(({ d }) => d.total ?? []).join(' · ') || undefined,
        facts: [...(spec.rules ? rulesText(dossier) : []), ...ready.flatMap(({ d }) => speciesText(d, codes))],
        notes: [
          ...parts.flatMap(({ layer, got }) => [...(got ? [] : [`${layer.missing.replace(/\.$/, '')} : non dessiné.`]), ...(got?.drawing.lost ? [`${got.drawing.lost}.`] : [])]),
          ...(missed ? [`${missed} nom${missed > 1 ? 's' : ''} sans place sur la feuille, non écrit${missed > 1 ? 's' : ''}.`] : []),
          ...(id === 'arbres' ? ['Imprimé en gris, les couleurs se confondent : lisez les codes, au 1:1000.'] : []),
          ...new Set(ready.flatMap(({ d }) => d.notes).filter((x) => x !== TO_CHECK && !TWICE.test(x)).map(forPaper)),
        ],
        source: [...new Set(ready.map(({ got, layer }) => got.source ?? layer.source))].join(' '),
      };
    },
    read: ({ parts }, p) => parts.flatMap(({ got }) => { const r = got?.read?.(p, 4); return r ? [`${r.text}${r.date ? ` · ${r.date}` : ''}`] : []; }).join(' — '),
  };
  return theme(map);
}

/** The colour lines are printed with the zones: alone on a sheet they would be one stroke. */
export const sheetOf = (layer: string): string => (layer === 'plu-filets' ? 'plu-zones' : layer);

/** Boards of the live map's own layers, by theme, for the place studied. */
export function boardsOf(dossier: ParcelDossier): { plu: ThemeMap[]; environment: ThemeMap[] } {
  const paris = dossier.parcel.codeInsee.startsWith('75');
  const quoted = (m: Mark) => !!m.svg.text;
  return {
    plu: [
      board(dossier, { id: 'plu-zones', title: 'Zonage du PLU', layers: paris ? [zones, filets] : [zones], scale: 2000, rules: true }),
      board(dossier, { id: 'plu-hauteurs', title: 'Hauteurs inscrites au plan', layers: paris ? [heights, filets] : [heights], scale: 2000, quoted: (m) => quoted(m) && m.key !== 'filet' }),
      board(dossier, { id: 'plu-prescriptions', title: 'Prescriptions sur la parcelle', layers: [prescriptions], scale: 2000, numbered: true, quoted: (m) => /hauteur|\(R\+/i.test(m.key ?? '') }),
      board(dossier, { id: 'plu-servitudes', title: 'Servitudes sur la parcelle', layers: [servitudes], scale: 2000, numbered: true }),
      ...(paris ? [board(dossier, { id: 'plu-paris', title: 'Protections et secteurs', layers: [parisProtections], scale: 1000, quoted: (m) => /: [\d,]+ m/.test(m.svg.text?.text ?? '') })] : []),
    ],
    environment: [
      board(dossier, { id: 'arbres', title: 'Arbres et essences', layers: [trees], scale: 1000 }),
      board(dossier, { id: 'relief-courbes', title: 'Relief : courbes de niveau', layers: [relief], scale: 2000 }),
      ...[fieldBoard(dossier)].filter((b) => b !== null),
    ],
  };
}
