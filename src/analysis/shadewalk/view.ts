/** The drawings: a bar an hour, the plan of the walk, their key. A pattern goes with every colour. Pure SVG. */

import type { Pt } from '../../volume/frame';
import { HALF } from '../../volume/site3d';
import { fr, scale, type Ink } from '../form/draw';
import type { Piece } from './route';
import { CODES, type HourShare } from './shade';

/** Fixed colours, blue and yellow for colour-blind readers; dashes and widths say the same thing. */
export const LOOK: { name: string; colour: string; width: number; dash: boolean }[] = [
  { name: 'ombre d’un immeuble ou du relief', colour: '#2f62a3', width: 3.6, dash: false },
  { name: 'ombre d’un arbre', colour: '#2f62a3', width: 3.6, dash: true },
  { name: 'soleil à travers des branches nues', colour: '#8fb3dc', width: 2.4, dash: true },
  { name: 'soleil', colour: '#f2b632', width: 2.4, dash: false },
  { name: 'non calculé', colour: '#7c7566', width: 1.3, dash: true },
];
export const UNKNOWN = CODES.length - 1;

const n = (v: number): string => String(+v.toFixed(2));
const patterns = (id: string, c: Ink): string => `<defs>${LOOK.map((l, i) => {
  const lines = [
    '', 'M-1 7L7 -1M2 10L10 2', 'M1 4h2', '', 'M0 0L8 8M8 0L0 8',
  ][i];
  return `<pattern id="${id}${i}" width="8" height="8" patternUnits="userSpaceOnUse"><rect width="8" height="8" fill="${lines ? c.ground : l.colour}"/>${lines ? `<path d="${lines}" stroke="${l.colour}" stroke-width="${i === 1 ? 3 : i === 2 ? 2 : 0.8}"/>` : ''}</pattern>`;
}).join('')}</defs>`;

export const BAR = { w: 340, h: 190 };
/** From the bottom: shade, then sun, then what is not calculated. */
export function bars(list: HourShare[], picked: number, id: string, c: Ink): { svg: string; hourAt(x: number): number } {
  const [l, r, t, b] = [36, 4, 14, 24];
  const [w, h] = [BAR.w - l - r, BAR.h - t - b];
  const step = w / Math.max(1, list.length);
  const y = (v: number) => t + h * (1 - v);
  let s = patterns(id, c);
  for (const v of [0, 0.5, 1]) s += `<path d="M${l} ${n(y(v))}H${BAR.w - r}" stroke="${c.line}"/><text x="${l - 5}" y="${n(y(v) + 4)}" font-size="11" text-anchor="end" fill="${c.muted}">${v * 100} %</text>`;
  list.forEach((x, i) => {
    const [x0, wide] = [l + i * step + step * 0.12, step * 0.76];
    let from = 0;
    x.parts.forEach((v, k) => {
      if (v <= 0) return;
      s += `<rect x="${n(x0)}" y="${n(y(from + v))}" width="${n(wide)}" height="${n(h * v)}" fill="url(#${id}${k})" stroke="${c.ink}" stroke-width="0.7"/>`;
      from += v;
    });
    const on = x.hour === picked;
    if (on) s += `<rect x="${n(x0 - 2)}" y="${t - 3}" width="${n(wide + 4)}" height="${h + 6}" fill="none" stroke="${c.accent}" stroke-width="2.4"/><path d="M${n(x0 + wide / 2 - 5)} 2h10l-5 7Z" fill="${c.accent}"/>`;
    s += `<text x="${n(x0 + wide / 2)}" y="${BAR.h - 8}" font-size="11" text-anchor="middle" fill="${on ? c.ink : c.muted}"${on ? ' font-weight="700"' : ''}>${x.hour}</text>`;
  });
  return { svg: s, hourAt: (x) => list[Math.max(0, Math.min(list.length - 1, Math.floor((x - l) / step)))]?.hour ?? picked };
}

/** Neighbouring pieces in the same state, joined. */
export function runs(all: Piece[], row: Uint8Array | null): { code: number; pts: Pt[] }[] {
  const out: { code: number; pts: Pt[] }[] = [];
  all.forEach((p, i) => {
    const code = row ? row[i] : UNKNOWN;
    const last = out[out.length - 1];
    if (last?.code === code) last.pts.push(...p.pts.slice(1)); else out.push({ code, pts: [...p.pts] });
  });
  return out;
}

export function plan(ways: Pt[][], all: Piece[], row: Uint8Array | null, parcel: Pt[], place: Pt, size: number, c: Ink): string {
  const half = Math.max(80, ...all.flatMap((p) => p.pts.map((q) => Math.max(Math.abs(q[0]), Math.abs(q[1])))), Math.abs(place[0]), Math.abs(place[1])) + 40;
  const f = size / (2 * half);
  const to = ([x, y]: Pt): string => `${n((x + half) * f)} ${n((half - y) * f)}`;
  const path = (l: Pt[]) => `M${l.map(to).join('L')}`;
  const [a, b] = [(half - HALF) * f, 2 * HALF * f];
  const near = ways.filter((l) => l.some((p) => Math.abs(p[0]) < half && Math.abs(p[1]) < half));
  const [px, py] = to(place).split(' ').map(Number);
  const edge = half > HALF
    ? `<rect x="${n(a)}" y="${n(a)}" width="${n(b)}" height="${n(b)}" fill="none" stroke="${c.muted}" stroke-dasharray="6 4"/><text x="${n(a + 4)}" y="${n(a + 13)}" font-size="11" fill="${c.muted}">bord de la maquette</text>` : '';
  return `<rect width="${size}" height="${size}" fill="${c.ground}"/><path d="${near.map(path).join('')}" fill="none" stroke="${c.line}" stroke-width="1"/>${edge}`
    + `<path d="${path(parcel)}Z" fill="${c.accent}"/>`
    + runs(all, row).map(({ code, pts }) => {
      const k = LOOK[code];
      return `<path d="${path(pts)}" fill="none" stroke="${c.ground}" stroke-width="${n(k.width * 1.5 + 3)}"/>${code === 3 ? `<path d="${path(pts)}" fill="none" stroke="${c.ink}" stroke-width="${n(k.width * 1.5 + 1.2)}"/>` : ''}<path d="${path(pts)}" fill="none" stroke="${k.colour}" stroke-width="${n(k.width * 1.5)}"${k.dash ? ` stroke-dasharray="${code === 1 ? '6 3' : '2.5 3'}"` : ''}/>`;
    }).join('')
    + `<path d="M${n(px)} ${n(py - 8)}l8 8l-8 8l-8 -8Z" fill="${c.ink}" stroke="${c.ground}" stroke-width="1.5"/>` + scale(half * 2, size, 1, c);
}

/** Only the states met, with their figure at the hour chosen. */
export const keyRows = (h: HourShare, metres: number, id: string, c: Ink): { svg: string; words: string }[] => LOOK.flatMap((l, i) => (h.parts[i] > 0
  ? [{ svg: `<svg width="26" height="16" aria-hidden="true">${patterns(id, c)}<rect x="0.5" y="0.5" width="25" height="15" fill="url(#${id}${i})" stroke="${c.ink}" stroke-width="0.8"/></svg>`, words: `${l.name} : ${pc(h.parts[i])} (${about(h.parts[i] * metres)})` }] : []));
export const pc = (v: number): string => (v > 0 && v < 0.01 ? 'moins de 1 %' : `${fr(v * 100)} %`);
/** To ten metres: the pieces are of five. */
export const about = (m: number): string => `environ ${fr(Math.max(10, Math.round(m / 10) * 10))} m`;
