/** What the legend says, apart from how a panel shows it: the strip under the view and the exported picture read the same rows. */

import { PAPER, type Klass } from '../context/classes';
import type { ThemeRow } from '../context/theme';
import { onPaper } from '../map-layers/capture';
import { hatchPicture } from '../map-layers/render';

export interface LegendLine { label: string; value: string; /** 28 × 16, complete. */ swatch: string }
export interface Legend {
  title: string;
  /** What the colour and the figure of each row are, with the unit. */
  sub: string;
  rows: LegendLine[];
  /** The one sentence against a wrong reading, beside the title. */
  warn?: string;
  /** How the colour reads on the model. */
  colour?: string;
  /** What it says of the parcel. */
  total?: string;
  /** The figures speak of the surroundings, nothing falls on the ground shown. */
  nothing?: string;
  advice?: string;
  grain: string;
  /** Producer, dataset, year, licence. */
  source: string;
  /** When Polis received it. */
  at: Date;
  /** Ground its figures are counted on. */
  counted: string;
  notes: string[];
}

const W = 28;
const H = 16;
const svg = (body: string, box = `0 0 ${W} ${H}`) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box}" width="${W}" height="${H}">${body}</svg>`;
/** Missing is grey strokes on a pale ground with a dashed edge, never a plain colour: it is not a low value. */
export const LOST: NonNullable<Klass['hatch']> = { color: '#928b79', kind: 'diagonal' };
export const hatchOf = (c: Pick<Klass, 'hatch' | 'unknown'>): Klass['hatch'] => c.hatch ?? (c.unknown ? LOST : undefined);

let made = 0;
/** `veil`: strength of the colour on the model, so that the legend shows what is seen. `k`: size of the symbols of a sheet. */
export function swatchOf({ c, mark, swatch }: ThemeRow, veil: number, k = 1): string {
  if (swatch) return svg(swatch(0.2 * k, 0.2 * k, 6.6 * k, 3.6 * k), `0 0 ${7 * k} ${4 * k}`);
  if (mark === 'line') return svg(`<path d="M1 8h26" stroke="${c.fill}" stroke-width="4"${c.unknown ? ' stroke-dasharray="5 3"' : ''}/>`);
  if (mark === 'dot') return svg(`<circle cx="14" cy="8" r="5" fill="${c.fill}" stroke="${PAPER}"/>`);
  const hatch = hatchOf(c);
  const id = `dv${made++}`;
  const tile = hatch && hatchPicture(hatch);
  const rect = (fill: string, more = '') => `<rect x=".5" y=".5" width="${W - 1}" height="${H - 1}" fill="${fill}"${more}/>`;
  return svg(`${tile ? `<defs><pattern id="${id}" width="${tile.w}" height="${tile.h}" patternUnits="userSpaceOnUse">${tile.body}</pattern></defs>` : ''}`
    + `${rect(c.fill === 'none' ? PAPER : onPaper(c.fill, c.unknown ? 1 : veil))}${tile ? rect(`url(#${id})`) : ''}${rect('none', ` stroke="#928b79"${c.unknown ? ' stroke-dasharray="3 2"' : ''}`)}`);
}

/** Rows without anything are left out, but not on an ordered scale, where a hole would hide a class. */
export function countRows(classes: Klass[], counts: Map<string, number>, veil = 1): LegendLine[] {
  const ordered = classes.some((c) => c.id === 'c0');
  return classes.filter((c) => counts.get(c.id) || (ordered && !c.unknown))
    .map((c) => ({ label: c.label, value: (counts.get(c.id) ?? 0).toLocaleString('fr-FR'), swatch: swatchOf({ c, value: '' }, veil) }));
}

/** Words cut into lines no wider than `room`. */
export function wrapped(text: string, room: number, wide: (s: string) => number): string[] {
  return text.split(' ').reduce<string[]>((lines, word) => {
    const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
    if (lines.length && wide(longer) <= room) lines[lines.length - 1] = longer; else lines.push(word);
    return lines;
  }, []);
}

const day = (d: Date) => d.toLocaleDateString('fr-FR');
/** "…, situation de 2015": the year goes with the subtitle, where it is read. */
export const dated = (sub: string, year: string | undefined, at: Date): string => `${sub.replace(/\.$/, '')}${sub ? ' · ' : ''}${year ?? `données servies en ${at.getFullYear()}`}`;
export const sourceLine = (l: Legend): string => `Source : ${l.source.replace(/\.?$/, '')}. Reçu le ${day(l.at)}.`;
