/**
 * What flats sell for around the site: median per cadastral section, from the sales the tax office publishes (DVF), prepared by
 * scripts/city-extracts.mjs. Never a land price, never one sale, never one building; under 11 sales no price at all.
 */

import type { Frame, Pt } from '../../volume/frame';
import { INK, PALE, PAPER, type Klass } from '../classes';
import { beyondShapes, extract, meets, prepared, unpack, type Prices } from '../extracts';
import { type Box, type Poly } from '../geo';
import { NotCovered, theme, type ThemeDrawing, type ThemeMap, type ThemeRequest, type ThemeTools } from '../theme';
import { inAny, middle } from './risques/shapes';

export interface SectionPrice { id: string; price: number | null; /** -1: from 1 to 10. */ sales: number; polys: Poly[] }
export interface PriceData { paris: boolean; from: string; to: string; sections: SectionPrice[]; out: Poly[] }

const RAMP = ['#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96', '#0a2a57'];
/** Two cities, two scales: Paris sells three times dearer, on one scale each city would be of one colour. */
export const PRICE_LIMITS = { paris: [8000, 9000, 10_000, 11_000, 12_500], nantes: [2500, 3000, 3500, 4000] };
const FEW: Klass = { id: 'peu', label: 'Moins de 11 ventes : prix non donné', fill: PALE, unknown: true, hatch: { color: '#928b79', kind: 'diagonal' } };
const OUT: Klass = { id: 'hors', label: 'Hors de Paris et de Nantes Métropole : non préparé', fill: PALE, unknown: true, hatch: { color: '#928b79', kind: 'dots' } };

const fr = (v: number) => v.toLocaleString('fr-FR');
const euros = (v: number) => `${fr(v)} €/m²`;
/** 75111000AB: section AB. The prefix is kept when it is not zero: in some towns two sections have the same letters. */
export const sectionName = (id: string): string => `${id.slice(5, 8) === '000' ? '' : `${id.slice(5, 8)} `}${id.slice(8).replace(/^0/, '')}`;
const month = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export function priceClasses(paris: boolean): { limits: number[]; classes: Klass[] } {
  const limits = PRICE_LIMITS[paris ? 'paris' : 'nantes'];
  const labels = [`Moins de ${euros(limits[0])}`, ...limits.slice(1).map((l, i) => `${fr(limits[i])} à ${fr(l)}`), `${euros(limits[limits.length - 1])} et plus`];
  return { limits, classes: labels.map((label, i) => ({ id: `c${i}`, label, fill: RAMP[labels.length === 5 && i === 4 ? 5 : i] })) };
}

export function pricesIn(e: Prices, frame: Frame, view: Box, codeInsee: string): PriceData {
  const sections = e.sections.filter(([, , , shapes]) => shapes.some((p) => meets(p[0], frame, view)))
    .map(([id, price, sales, shapes]): SectionPrice => ({ id, price: sales >= 11 ? price : null, sales: sales > 0 && sales < 11 ? -1 : sales, polys: shapes.map(([ring, ...holes]) => ({ ring: unpack(ring, frame), holes: holes.map((h) => unpack(h, frame)) })) }));
  return { paris: codeInsee.startsWith('75'), from: e.from, to: e.to, sections, out: beyondShapes(sections.flatMap((s) => s.polys), view) };
}

async function load(r: ThemeRequest): Promise<PriceData> {
  if (!prepared(r.codeInsee)) throw new NotCovered('Les prix ne sont préparés que pour Paris et les 24 communes de Nantes Métropole.');
  return pricesIn(await extract('prix'), r.frame, r.view, r.codeInsee!);
}

const said = (s: SectionPrice): string => (s.price === null
  ? `${s.sales ? 'de 1 à 10 ventes' : 'aucune vente'}, prix non donné`
  : `${euros(s.price)}, médiane de ${fr(s.sales)} ventes d’appartements`);

function draw(d: PriceData, t: ThemeTools): ThemeDrawing {
  const { limits, classes } = priceClasses(d.paris);
  const of = (s: SectionPrice) => (s.price === null ? FEW.id : `c${limits.filter((l) => s.price! >= l).length}`);
  const seen = d.sections.flatMap((s) => { const m = middle(s.polys, t.view); return m ? [{ s, m }] : []; });
  const body: string[] = d.out.length ? [t.areas(OUT, d.out)] : [];
  const rows: ThemeDrawing['rows'] = [];
  for (const c of [...classes, FEW]) {
    const own = seen.filter(({ s }) => of(s) === c.id);
    if (own.length) body.push(t.areas(c, own.flatMap(({ s }) => s.polys)));
    if (own.length || !c.unknown) rows.push({ c, value: String(own.length) });
  }
  if (d.out.length) rows.push({ c: OUT, value: '' });
  // Two neighbours of one class stay two sections.
  if (seen.length) body.push(`<path id="limites" d="${t.path(seen.flatMap(({ s }) => s.polys))}" fill="none" stroke="${PAPER}" stroke-width="${(0.3 * t.k).toFixed(2)}"/>`);
  const here = d.sections.find((s) => inAny([0, 0], s.polys));
  if (here) {
    const line = t.path(here.polys);
    body.push(`<g id="section-du-lieu" fill="none" stroke-linejoin="round"><path d="${line}" stroke="${PAPER}" stroke-width="${(1.1 * t.k).toFixed(2)}"/><path d="${line}" stroke="${INK}" stroke-width="${(0.5 * t.k).toFixed(2)}"/></g>`);
    rows.push({ c: { id: 'section-du-lieu', label: `Section de la parcelle (${sectionName(here.id)})`, fill: PAPER }, value: here.price === null ? 'non donné' : euros(here.price),
      swatch: (x, y, w, h) => { const o = 0.5 * t.k; return `<rect x="${(x + o / 2).toFixed(2)}" y="${(y + o / 2).toFixed(2)}" width="${(w - o).toFixed(2)}" height="${(h - o).toFixed(2)}" fill="${PAPER}" stroke="${INK}" stroke-width="${o.toFixed(2)}"/>`; } });
  }
  // The nearest first: they keep their place when room is short.
  const named = seen.filter(({ s, m }) => s.price !== null && m.width * t.mm > 14 * t.k).sort((a, b) => Math.hypot(...a.m.at) - Math.hypot(...b.m.at));
  body.push(...named.map(({ s, m }) => t.label(t.put(m.at), 2.6 * t.k, `${fr(s.price!)} €`)));
  return {
    body: body.join(''), rows,
    total: here && `Section ${sectionName(here.id)}, celle de la parcelle : ${said(here)}`,
    period: `ventes de ${month(d.from)} à ${month(d.to)}`,
    notes: [
      'Médiane : la moitié des appartements s’est vendue plus cher au mètre carré, l’autre moitié moins cher. Elle ne dit rien d’un immeuble, d’un étage ni d’un état.',
      'Ce n’est ni un prix du terrain, ni un loyer, ni une estimation. Surface du fichier des impôts, qui n’est pas la surface « Carrez » d’une annonce.',
      'Comptées : ventes d’un seul appartement à la fois, de 9 m² ou plus, entre 1 000 et 30 000 €/m². Non comptés : immeubles entiers, ventes avec un local, logements vendus sur plan.',
      `Une section est un découpage du cadastre, pas un quartier. Les couleurs de ${d.paris ? 'Paris ne se comparent pas à celles de Nantes' : 'Nantes ne se comparent pas à celles de Paris'} : les limites sont autres.`,
      'Données des impôts : il est interdit de s’en servir pour retrouver des personnes.',
    ],
  };
}

function read(d: PriceData, p: Pt): string {
  const s = d.sections.find((x) => inAny(p, x.polys));
  return s ? `Section cadastrale ${sectionName(s.id)} · ${said(s)}` : 'Hors du territoire préparé';
}

export const prices: ThemeMap = theme<PriceData>({
  id: 'prix-appartements', title: 'Prix de vente des appartements', legend: 'Médiane par section cadastrale, en €/m² · nombre de sections sur la carte', scale: 5000,
  source: 'DGFiP, Demandes de valeurs foncières géolocalisées (data.gouv.fr), livraison d’octobre 2026 ; sections : cadastre Etalab, septembre 2026. Licence Ouverte 2.0. Calcul Polis.',
  missing: 'Prix des appartements : non récupérés', load, draw, read,
});
export const maps: ThemeMap[] = [prices];
