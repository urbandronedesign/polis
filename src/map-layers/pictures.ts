/** Texts and symbols of the map, as small SVG pictures. Fixed ink on a white halo: the map behind is light in both themes, or a photo. Pure. */

import { INK, PAPER } from '../context/classes';
import { esc } from '../context/sheet';
import { badgeRows, badges, drawBadges, marker, wide } from '../context/themes/transports/draw';
import type { Mode, Network, Stop } from '../context/themes/transports/network';
import type { Picture } from './model';

export const FONT = "'Segoe UI', system-ui, Arial, sans-serif";
const PAD = 3;
const n = (v: number) => String(+v.toFixed(1));

export const shortened = (s: string, most: number): string => (s.length <= most ? s : `${s.slice(0, most - 1).replace(/[\s,;:(]+\S*$/, '') || s.slice(0, most - 1)}…`);

const line = (text: string, y: number, size: number, bold: boolean, color: string) => {
  const at = `x="${PAD}" y="${n(y)}" font-size="${size}" font-weight="${bold ? 600 : 400}"`;
  return `<text ${at} fill="${PAPER}" stroke="${PAPER}" stroke-width="3.6" stroke-linejoin="round">${esc(text)}</text><text ${at} fill="${color}">${esc(text)}</text>`;
};

export interface TextStyle { size?: number; bold?: boolean; color?: string; under?: string }
export function textPicture(text: string, { size = 12, bold = false, color = INK, under }: TextStyle = {}): Picture {
  const small = Math.max(11, size - 1);
  const w = Math.max(wide(text, size) * (bold ? 1.1 : 1.04), under ? wide(under, small) * 1.04 : 0) + 2 * PAD;
  return {
    text: { text, size, bold, color, under },
    id: `t|${size}|${bold}|${color}|${text}|${under ?? ''}`, w: Math.ceil(w), h: Math.ceil(size * 1.4 + (under ? small * 1.25 : 0) + 2),
    body: line(text, size * 1.12, size, bold, color) + (under ? line(under, size * 1.12 + small * 1.22, small, false, INK) : ''),
  };
}

/** A name on a plain plate: for what must be found at once, such as the code of a zone. */
export function platePicture(text: string, color: string, dashed = false): Picture {
  const w = Math.ceil(wide(text, 12) * 1.12) + 12;
  return {
    id: `p|${color}|${dashed}|${text}`, w: w + 2, h: 22,
    body: `<rect x="1" y="1" width="${w}" height="20" rx="4" fill="${PAPER}" stroke="${color}" stroke-width="1.5"${dashed ? ' stroke-dasharray="4 3"' : ''}/><text x="${n(1 + w / 2)}" y="15.4" font-size="12" font-weight="600" text-anchor="middle" fill="${INK}">${esc(text)}</text>`,
  };
}

/** Same symbols as the transport sheets: letter, shape and colour tell the mode. */
const K = 4.4;
export const modePicture = (m: Mode, off = false): Picture => ({ id: `m|${m}|${off}`, w: 22, h: 22, body: marker([11, 11], m, m === 'bus' ? 6.5 : K, off) });
export const modeShift = (m: Mode): number => (m === 'bus' ? 7 : m === 'autre' ? 9 : 12);

/** Name of a stop with the badges of its lines. */
export function stopPicture(net: Network, s: Stop, under?: string): Picture {
  const bus = s.mode === 'bus';
  const size = bus ? 11 : 13;
  const all = badges(net.lines, s.lines.filter((i) => net.lines[i] && (!bus || !net.lines[i].night)));
  // A big hub has sixty bus lines: the card gives them all.
  const shown = all.slice(0, 8);
  const rows = badgeRows(shown, 10, 118);
  const name = shortened(s.name, 34);
  const text = textPicture(name, { size, bold: !bus, under });
  const top = text.h;
  const more = all.length - shown.length;
  return {
    id: `s|${s.mode}|${s.zones.join()}|${name}|${under ?? ''}|${shown.map((b) => b.name).join()}`,
    w: Math.max(text.w, rows.length ? 126 : 0), h: Math.ceil(top + rows.length * 15.5 + (more ? 14 : 0) + 1),
    body: text.body + drawBadges(rows, PAD, top, 10) + (more ? line(`et ${more} autres`, top + rows.length * 15.5 + 10, 11, false, INK) : ''),
  };
}

export const svgOf = (p: Picture): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${p.w * 2}" height="${p.h * 2}" viewBox="0 0 ${p.w} ${p.h}" font-family="${FONT}">${p.body}</svg>`;

/** The same name over the dark map: pale letters on a dark halo. A name in a colour of its own keeps its white halo. */
export function atNight(p: Picture): Picture {
  const halo = `fill="${PAPER}" stroke="${PAPER}"`;
  const inks = [...p.body.matchAll(/<text[^>]* fill="([^"]+)"/g)].map((m) => m[1]);
  if (!p.body.includes(halo) || inks.some((c) => c !== PAPER && c !== INK)) return p;
  return { ...p, body: p.body.replace(/<text[^>]*>/g, (t) => (t.includes(halo) ? t.replace(halo, 'fill="#111110" stroke="#111110"') : t.replace(`fill="${INK}"`, 'fill="#ebe9e2"'))) };
}
