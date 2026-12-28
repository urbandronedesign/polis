/**
 * Types of urban form that weigh on summer heat: Cerema's local climate zones, prepared by scripts/city-extracts.mjs.
 * A class says what the ground is made of and how high it is built. It is not a temperature, and must never read as one.
 */

import type { Frame, Pt } from '../../../volume/frame';
import { INK, PALE, PAPER, type Klass } from '../../classes';
import { beyondShapes, extract, meets, prepared, unpack, type Forms } from '../../extracts';
import { areaIn, type Box, type Poly } from '../../geo';
import { NotCovered, theme, type ThemeDrawing, type ThemeMap, type ThemeRequest, type ThemeTools } from '../../theme';
import { inAny, middle } from '../risques/shapes';

export interface FormZone { code: string; height: number; built: number; sealed: number; green: number; polys: Poly[] }
export interface FormData { zones: FormZone[]; out: Poly[] }

const BRICK = ['#532302', '#873d02', '#b55505'];
const LEAF = '#6eca73';
const BARK = '#026117';
/**
 * Cerema's names, shortened. Built is dark, planted is light: told apart in greyscale and by colour-blind readers too (dataviz
 * validator, all pairs). Inside a family the hatching and above all the code written on the map tell the classes.
 */
export const FORMS: Klass[] = [
  { id: '1', label: '1 · Tours, serrées', fill: BRICK[0] },
  { id: '2', label: '2 · Immeubles, serrés', fill: BRICK[1] },
  { id: '3', label: '3 · Maisons, serrées', fill: BRICK[2] },
  { id: '4', label: '4 · Tours, espacées', fill: BRICK[0], hatch: { color: PAPER, kind: 'diagonal' } },
  { id: '5', label: '5 · Immeubles, espacés', fill: BRICK[1], hatch: { color: PAPER, kind: 'diagonal' } },
  { id: '6', label: '6 · Maisons, espacées', fill: BRICK[2], hatch: { color: PAPER, kind: 'diagonal' } },
  { id: '7', label: '7 · Constructions légères, serrées', fill: BRICK[2], hatch: { color: PAPER, kind: 'cross' } },
  { id: '8', label: '8 · Bâtiments bas de grande emprise', fill: BRICK[1], hatch: { color: PAPER, kind: 'horizontal' } },
  { id: '9', label: '9 · Maisons éparses', fill: BRICK[2], hatch: { color: PAPER, kind: 'dots' } },
  { id: 'A', label: 'A · Arbres, denses', fill: LEAF, hatch: { color: BARK, kind: 'cross' } },
  { id: 'B', label: 'B · Arbres, clairsemés', fill: LEAF, hatch: { color: BARK, kind: 'dots' } },
  { id: 'C', label: 'C · Végétation mélangée', fill: LEAF, hatch: { color: BARK, kind: 'diagonal' } },
  { id: 'D', label: 'D · Végétation basse', fill: LEAF },
  { id: 'E', label: 'E · Sol imperméable', fill: '#8f897c' },
  { id: 'F', label: 'F · Sol nu, perméable', fill: '#8f897c', hatch: { color: PAPER, kind: 'dots' } },
  { id: 'G', label: 'G · Eau', fill: '#519ced', hatch: { color: PAPER, kind: 'horizontal' } },
];
const OUT: Klass = { id: 'hors', label: 'Hors de Paris et de Nantes Métropole, ou non classé', fill: PALE, unknown: true, hatch: { color: '#928b79', kind: 'diagonal' } };

/** Built share (%) in the international definition of each class: Stewart and Oke, 2012. */
const BUILT: Record<string, [number, number]> = { 1: [40, 60], 2: [40, 70], 3: [40, 70], 4: [20, 40], 5: [20, 40], 6: [20, 40], 7: [60, 90], 8: [30, 50], 9: [10, 20], A: [0, 10], B: [0, 10], C: [0, 10], D: [0, 10], E: [0, 10], F: [0, 10], G: [0, 10] };
const SLACK = 15;
/** The figure beside the class contradicts it by a wide margin: neither is believed, both are shown. */
export const doubtfulForm = (z: Pick<FormZone, 'code' | 'built'>): boolean => {
  const b = BUILT[z.code];
  return !!b && (z.built < b[0] - SLACK || z.built > b[1] + SLACK);
};

export function formsIn(e: Forms, frame: Frame, view: Box): FormData {
  const zones = e.items.filter(([, , , , , , rings]) => meets(rings[0], frame, view))
    .map(([code, height, built, sealed, green, , rings]): FormZone => ({ code, height, built, sealed, green, 
      // The street network is one shape as wide as the city: its holes far from here are not needed.
      polys: [{ ring: unpack(rings[0], frame), holes: rings.slice(1).filter((r) => meets(r, frame, view)).map((r) => unpack(r, frame)) }] }));
  return { zones, out: beyondShapes(zones.flatMap((z) => z.polys), view, 12) };
}
async function load(r: ThemeRequest): Promise<FormData> {
  if (!prepared(r.codeInsee)) throw new NotCovered('Cette carte n’est préparée que pour Paris et les 24 communes de Nantes Métropole.');
  return formsIn(await extract('formes'), r.frame, r.view);
}

const nameOf = (code: string) => FORMS.find((c) => c.id === code)?.label ?? `${code} · classe inconnue`;
const figures = (z: FormZone) => `${z.built} % bâti, ${z.sealed} % autre sol imperméable, ${z.green} % végétation${z.height > 0 ? `, hauteur moyenne ${z.height} m` : ''}`;
const DOUBT = 'à vérifier : la classe et la part bâtie ne concordent pas';

function draw(d: FormData, t: ThemeTools): ThemeDrawing {
  const seen = d.zones.map((z) => ({ z, area: z.polys.reduce((s, p) => s + areaIn(p, t.view), 0) })).filter((x) => x.area > 1);
  const all = seen.reduce((s, x) => s + x.area, 0);
  const body = d.out.length ? [t.areas(OUT, d.out)] : [];
  const rows: ThemeDrawing['rows'] = [];
  for (const c of FORMS) {
    const own = seen.filter(({ z }) => z.code === c.id);
    if (!own.length) continue;
    // The streets first: their outline is the coarsest, blocks go over it.
    const shape = t.areas(c, own.flatMap(({ z }) => z.polys));
    if (c.id === 'E') body.splice(d.out.length ? 1 : 0, 0, shape); else body.push(shape);
    const part = own.reduce((s, x) => s + x.area, 0) / all;
    rows.push({ c, value: part < 0.01 ? '< 1 %' : `${Math.round(part * 100)} %` });
  }
  if (d.out.length) rows.push({ c: OUT, value: '' });
  const named = seen.flatMap(({ z }) => { const m = middle(z.polys, t.view); return m && m.width * t.mm > 5 * t.k ? [{ z, m }] : []; }).sort((a, b) => Math.hypot(...a.m.at) - Math.hypot(...b.m.at));
  body.push(...named.map(({ z, m }) => t.label(t.put(m.at), 2.8 * t.k, doubtfulForm(z) ? `${z.code} ?` : z.code)));
  const here = d.zones.find((z) => inAny([0, 0], z.polys));
  const odd = seen.filter(({ z }) => doubtfulForm(z)).length;
  if (odd) {
    rows.push({ c: { id: 'doute', label: '« ? » : à vérifier, la part bâtie contredit la classe', fill: PAPER }, value: String(odd),
      swatch: (x, y, w, h) => `<text x="${(x + w / 2).toFixed(2)}" y="${(y + h * 0.85).toFixed(2)}" text-anchor="middle" font-family="sans-serif" font-weight="700" font-size="${h.toFixed(2)}" fill="${INK}">?</text>` });
  }
  return {
    body: body.join(''), rows, period: 'images de 2022',
    total: here && `Autour de la parcelle : ${nameOf(here.code)}. ${figures(here)}${doubtfulForm(here) ? ` (${DOUBT})` : ''}`,
    notes: [
      'Un type de forme urbaine, déduit d’images satellite et du bâti de l’IGN. Il aide à dire pourquoi un lieu garde la chaleur : peu d’arbres, sol imperméable, rues serrées. Il ne dit pas combien de degrés.',
      ...(odd ? [`« ? » : ${odd} ${odd > 1 ? 'zones dont la part bâtie s’écarte' : 'zone dont la part bâtie s’écarte'} de plus de ${SLACK} points de la définition de la classe (Stewart et Oke, 2012). Croyez les chiffres plutôt que le nom, et regardez sur place.`] : []),
      'Les chiffres sont des moyennes de toute la zone, rues et cours comprises. Les rues d’une ville forment souvent une seule zone E.',
    ],
  };
}

function read(d: FormData, p: Pt): string {
  const z = d.zones.find((x) => inAny(p, x.polys));
  return z ? `Zone ${nameOf(z.code)} · ${figures(z)}${doubtfulForm(z) ? ` · ${DOUBT}` : ''}` : 'Non classé, ou hors du territoire préparé';
}

export const form: ThemeMap = theme<FormData>({
  id: 'formes-chaleur', title: 'Forme urbaine et chaleur', legend: 'Zones climatiques locales : type de forme urbaine, pas une température · part de la surface classée', scale: 10000,
  source: 'Cerema, cartographie des zones climatiques locales (LCZ), images SPOT de 2022, version du 10/12/2024. Licence Ouverte 2.0.',
  missing: 'Forme urbaine et chaleur : non récupéré', load, draw, read,
});
