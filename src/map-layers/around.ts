/** Sun, wind and slope drawn around the parcel. Directions only: the size of the drawing means nothing on the ground. */

import { mainSectors, roseOf, SECTORS } from '../data/wind';
import { REACH } from '../data/topography';
import { dayOfYear, solarDeclinationDeg } from '../data/sun';
import { PAPER } from '../context/classes';
import type { Pt } from '../volume/frame';
import { blankDrawing, Waiting, type Drawing, type MapLayer } from './model';
import { textPicture } from './pictures';

const RAD = Math.PI / 180;
const fr = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });
/** A point at a bearing, clockwise from true north. */
export const toward = (bearing: number, r: number): Pt => [r * Math.sin(bearing * RAD), r * Math.cos(bearing * RAD)];

/** Bearing of sunrise on a flat horizon, or null when the sun does not rise or set that day. Sunset is its mirror. */
export function sunriseBearing(lat: number, month: number, day = 21): number | null {
  const decl = solarDeclinationDeg(dayOfYear(new Date(Date.UTC(2025, month - 1, day))));
  const c = Math.sin(decl * RAD) / Math.cos(lat * RAD);
  return Math.abs(c) > 1 ? null : Math.acos(c) / RAD;
}
const arc = (from: number, to: number, r: number): Pt[] => {
  const n = Math.max(2, Math.ceil(Math.abs(to - from) / 4));
  return Array.from({ length: n + 1 }, (_, i) => toward(from + ((to - from) * i) / n, r));
};

const SUN = { ete: '#e56f17', hiver: '#257de0' };
const WIND = '#386388';
const R = 58;

const LEGEND = 'Directions depuis la parcelle';
const ONLY = 'Seules les directions comptent : la taille du dessin ne correspond à rien au sol.';
function pen(d: Drawing) {
  let rank = 0;
  return {
    tag: (at: Pt, text: string, color?: string) => { d.marks.push({ at, svg: textPicture(text, { size: 11, color }), rank: rank++, from: 17 }); },
    line: (key: string, color: string, width: number, lines: Pt[][]) => { d.strokes.push({ color: PAPER, width: width + 2.5, opacity: 0.8, lines, key }, { color, width, opacity: 1, lines, key }); },
  };
}

export const sunPath: MapLayer = {
  id: 'soleil', group: 'Climat', title: 'Course du soleil', form: 'ligne', reach: 600, usesSite: true, source: 'Calcul de Polis, pour la latitude de la parcelle.', missing: 'Course du soleil : non récupérée',
  async load({ frame, site }) {
    if (!site) throw new Waiting();
    const d = { ...blankDrawing(), legend: LEGEND };
    const { tag, line } = pen(d);

    // From south hemisphere latitudes the noon sun stands in the north: arcs go through the right side.
    for (const [id, month, name, r] of [['ete', 6, '21 juin', R + 22], ['hiver', 12, '21 décembre', R + 10]] as const) {
      const rise = sunriseBearing(frame.lat0, month);
      if (rise === null) continue;
      const south = frame.lat0 >= solarDeclinationDeg(dayOfYear(new Date(Date.UTC(2025, month - 1, 21))));
      line('soleil', SUN[id], 2.4, [south ? arc(rise, 360 - rise, r) : arc(rise, -rise, r)]);
      tag(toward(rise, r + 10), `Lever ${name}`);
      tag(toward(360 - rise, r + 10), `Coucher ${name}`);
      const noon = id === 'ete' ? site.sun.summerSolsticeNoonAltitudeDeg : site.sun.winterSolsticeNoonAltitudeDeg;
      d.rows.push({ c: { id, label: `Course du soleil le ${name}, du lever au coucher (horizon plat)`, fill: SUN[id] }, value: `midi ${fr(noon)}°`, mark: 'line' });
    }
    d.notes.push(`${ONLY} Ni les bâtiments voisins ni le relief lointain ne sont pris en compte.`);
    return { drawing: d, at: new Date() };
  },
};

export const windAndSlope: MapLayer = {
  id: 'vent-pente', group: 'Climat', title: 'Vent et pente', form: 'ligne', reach: 600, usesSite: true,
  source: 'Vent : Météo-France ou ERA5 (Open-Meteo). Pente : IGN, LiDAR HD ou RGE ALTI.', missing: 'Vent et pente : non récupérés',
  async load({ site }) {
    if (!site) throw new Waiting();
    const d = { ...blankDrawing(), legend: LEGEND };
    const { tag, line } = pen(d);
    const w = site.wind;
    if (w) {
      const rose = roseOf(w, null);
      const most = Math.max(...rose.sectors.map((s) => s.share), 1);
      const petals = rose.sectors.map((s, i): Pt[] => { const at = i * 22.5; const r = 14 + (s.share / most) * (R - 24); return [toward(at, 14), ...arc(at - 8, at + 8, r)]; });
      // Outlines: a fill here would lie over the one coloured surface and change its colours.
      line('vent', WIND, 2, petals.map((ring) => [...ring, ring[0]]));
      const main = mainSectors(rose);
      for (const s of main) tag(toward(SECTORS.indexOf(s.name) * 22.5, 14 + (s.share / most) * (R - 24)), `${s.name} ${fr(s.share)} %`);
      d.rows.push({ c: { id: 'vent', label: `D’où vient le vent, part du temps sur l’année. ${w.source}${w.distanceKm === undefined ? '' : `, à ${fr(w.distanceKm, 1)} km`} (${w.period})`, fill: WIND }, value: '', mark: 'line' });
    } else d.notes.push(w === undefined ? 'Vent : chargement…' : 'Vent : non récupéré, donc non dessiné.');
    const t = site.topography;
    if (!t) d.notes.push('Pente : non récupérée, donc non dessinée.');
    else if (t.slope.slopePct < 2) d.notes.push(`Pente de ${fr(t.slope.slopePct, 1)} % : presque plat, pas de flèche.`);
    else if (t.steady === false) d.notes.push(`Pente d’environ ${fr(t.slope.slopePct)} %, mais le sol ne descend pas d’un seul côté : pas de flèche. Voyez les courbes de niveau.`);
    else {
      const end = toward(t.slope.aspectDeg, R - 18);
      line('pente', '#532302', 3, [[toward(t.slope.aspectDeg, 18), end], [toward(t.slope.aspectDeg - 9, R - 28), end, toward(t.slope.aspectDeg + 9, R - 28)]]);
      tag(end, `Descend, ≈ ${fr(t.slope.slopePct)} %`);
      d.rows.push({ c: { id: 'pente', label: `Le terrain descend dans ce sens, en moyenne sur ${2 * REACH} m`, fill: '#532302' }, value: `≈ ${fr(t.slope.slopePct)} %`, mark: 'line' });
    }
    d.notes.push(`${ONLY} Les bâtiments voisins détournent le vent : ce n’est pas montré.`);
    return { drawing: d, at: new Date() };
  },
};
