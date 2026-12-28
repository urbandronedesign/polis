/** The survey as a printed sheet: symbols at their true place with a number, the words beside. What is sensitive is never drawn here. */

import { PAPER, INK } from '../context/classes';
import { theme, type ThemeMap, type ThemeTools } from '../context/theme';
import { centroid } from '../data/geometry';
import type { ParcelDossier } from '../plu/fetch';
import type { Frame, Pt } from '../volume/frame';
import { metres } from './geo';
import type { FieldData, Item } from './model';
import { headline, rowsOf, sayMany, lookOf, shareable, symbolSvg, viewCone } from './show';
import { getPicture, loadField } from './store';

export interface FieldSheetData { data: FieldData; kept: Item[]; held: number; frame: Frame; pictures: Map<string, string> }
const n = (v: number) => String(+v.toFixed(2));
/** Words given on the sheet; the others are counted. */
const TOLD = 14;
const SHOWN = 6;

async function small(b: Uint8Array, side: number, type: string): Promise<string> {
  const bmp = await createImageBitmap(new Blob([b as BlobPart]));
  const k = Math.min(1, side / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas');
  [c.width, c.height] = [Math.max(1, Math.round(bmp.width * k)), Math.max(1, Math.round(bmp.height * k))];
  c.getContext('2d')!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c.toDataURL(type, 0.85);
}

/** Null when there is nothing to draw. Read again at each opening: the survey changes. */
export function fieldBoard(dossier: ParcelDossier): ThemeMap | null {
  const id = dossier.parcel.id;
  if (typeof localStorage === 'undefined') return null; // the tests
  const placed = loadField(id)?.items.flatMap((i) => (i.where ? [i.where.at] : [])) ?? [];
  if (!placed.length) return null;
  // Nine out of ten on the sheet: one far photo must not shrink the others.
  const centre = centroid(dossier.parcel.geometry) as [number, number];
  const reach = placed.map((p) => metres(p, centre)).sort((a, b) => a - b)[Math.floor((placed.length - 1) * 0.9)];
  const map: ThemeMap<FieldSheetData> = {
    id: 'releve-terrain', title: 'Relevé de terrain', legend: 'Observations d’étudiants : ni mesures officielles, ni comptages complets', scale: reach < 85 ? 1000 : reach < 170 ? 2000 : 5000, streetNames: true,
    source: 'Relevé de terrain par des étudiants, sur place.', missing: 'Relevé de terrain',
    async load({ frame }) {
      const data = loadField(id);
      if (!data) throw new Error('le relevé gardé dans ce navigateur ne peut pas être lu');
      const all = data.items.filter((i) => i.where);
      const kept = shareable(data).filter((i) => i.where);
      const pictures = new Map<string, string>();
      const wanted = [...kept.flatMap((i) => (i.ink && i.corners ? [[i.ink, 1400, 'image/png'] as const] : [])), ...kept.filter((i) => i.kind === 'photo' && i.file).slice(0, SHOWN).map((i) => [i.file!, 420, 'image/jpeg'] as const)];
      for (const [a, side, type] of wanted) { const b = await getPicture(id, a); if (b) pictures.set(a.sha256, await small(b, side, type).catch(() => '')); }
      return { data, kept, held: all.length - kept.length, frame, pictures };
    },
    draw: (d, t) => drawSheet(d, t),
    read({ kept, frame }, p) {
      const near = kept.map((i) => ({ i, d: Math.hypot(...(frame.toLocal(i.where!.at).map((v, k) => v - p[k]) as Pt)) })).sort((a, b) => a.d - b.d)[0];
      return near && near.d < 8 ? headline(near.i) : '';
    },
  };
  return theme(map);
}

export function drawSheet({ data, kept, held, frame, pictures }: FieldSheetData, t: ThemeTools) {
  const { k, view } = t;
  const put = (at: [number, number]) => t.put(frame.toLocal(at));
  const seen = kept.filter((i) => { const [x, y] = frame.toLocal(i.where!.at); return x > view.x0 && x < view.x1 && y > view.y0 && y < view.y1; });
  // The first layer of the student gives the colours, when somebody used it.
  const layer = data.layers.find((l) => seen.some((i) => i.tags[l.id] !== undefined)) ?? null;
  const path = (pts: [number, number][]) => pts.map((p, i) => `${i ? 'L' : 'M'}${put(p).map(n).join(' ')}`).join('');
  const [[x0, y1], [x1, y0]] = [t.put([view.x0, view.y0]), t.put([view.x1, view.y1])];
  let under = '';
  for (const i of seen) {
    const src = i.ink && pictures.get(i.ink.sha256);
    if (!src || !i.corners) continue;
    const [a, b, , c] = i.corners.map(put);
    under += `<image href="${src}" width="1" height="1" preserveAspectRatio="none" transform="matrix(${[b[0] - a[0], b[1] - a[1], c[0] - a[0], c[1] - a[1], a[0], a[1]].map((v) => +v.toFixed(3)).join(' ')})"/>`;
  }
  const boxes: { x: number; y: number; w: number; h: number }[] = [];
  let [lines, signs, thumbs] = ['', '', ''];
  const spot = seen.map((i) => put(i.where!.at));
  const r = 1.9 * k;
  spot.forEach(([x, y]) => boxes.push({ x: x - r, y: y - r, w: 2 * r + 2.6 * k, h: 2 * r }));
  seen.forEach((i, at) => {
    const l = lookOf(i, layer);
    const [x, y] = spot[at];
    const c = viewCone(i);
    if (c) lines += `<path d="${path(c)}Z" fill="${l.color}" fill-opacity="0.16" stroke="${l.color}" stroke-width="${n(0.2 * k)}" stroke-dasharray="${n(0.9 * k)} ${n(0.6 * k)}"/>`;
    for (const way of [i.route, i.count?.across]) if (way) lines += `<path d="${path(way)}" fill="none" stroke="${PAPER}" stroke-width="${n(1.1 * k)}"/><path d="${path(way)}" fill="none" stroke="${l.color}" stroke-width="${n(0.55 * k)}" stroke-dasharray="${n(1.4 * k)} ${n(0.8 * k)}"/>`;
    signs += `<g transform="translate(${n(x)} ${n(y)})">${symbolSvg(l, r, i.before)}</g>${t.label([x + r + 0.5 * k, y + 0.8 * k], 2.7 * k, String(at + 1))}`;
    const src = i.kind === 'photo' && i.file && pictures.get(i.file.sha256);
    if (!src) return;
    const [w, h] = [15 * k, 11 * k];
    const free = [[r + 4 * k, -h - k], [-w - r - k, -h - k], [r + 4 * k, k], [-w - r - k, k], [-w / 2, -h - 3 * r], [-w / 2, 3 * r]].map(([dx, dy]) => ({ x: x + dx, y: y + dy, w, h }))
      .find((b) => b.x > x0 + k && b.y > y0 + k && b.x + w < x1 - k && b.y + h < y1 - k && !boxes.some((o) => b.x < o.x + o.w && b.x + b.w > o.x && b.y < o.y + o.h && b.y + b.h > o.y));
    if (!free) return;
    boxes.push(free);
    thumbs += `<path d="M${n(x)} ${n(y)}L${n(free.x + w / 2)} ${n(free.y + h / 2)}" stroke="${INK}" stroke-width="${n(0.2 * k)}"/><rect x="${n(free.x)}" y="${n(free.y)}" width="${n(w)}" height="${n(h)}" fill="${PAPER}"/><image href="${src}" x="${n(free.x)}" y="${n(free.y)}" width="${n(w)}" height="${n(h)}" preserveAspectRatio="xMidYMid slice"/><rect x="${n(free.x)}" y="${n(free.y)}" width="${n(w)}" height="${n(h)}" fill="none" stroke="${INK}" stroke-width="${n(0.25 * k)}"/>`;
  });
  const cut = (s: string) => { const one = s.replace(/\s+/g, ' ').trim(); return one.length > 90 ? `${one.slice(0, 88)}…` : one; };
  const told = seen.slice(0, TOLD).map((i, at) => `${at + 1}. ${i.kind === 'entretien' && i.text ? `« ${cut(i.text)} »` : cut(headline(i))}${i.time ? `, ${i.time.slice(8, 10)}/${i.time.slice(5, 7)} à ${i.time.slice(11, 16).replace(':', ' h ')}` : ''}${i.before ? ' (prévision)' : ''}`);
  const away = kept.length - seen.length;
  const counts = seen.filter((i) => i.count).length;
  return {
    body: under + lines, over: thumbs + signs, taken: boxes.map((b) => ({ x0: b.x, y0: b.y, x1: b.x + b.w, y1: b.y + b.h })),
    legend: `${layer ? `${layer.name}${layer.question ? ` — ${layer.question}` : ''}` : 'Par sorte d’observation'} · signe cerclé de tirets : vu par un étudiant, ni mesure officielle ni donnée publiée`,
    rows: rowsOf(seen, layer).filter((x) => x.n).map((x) => ({ c: { id: x.id || 'non-classe', label: x.name, fill: x.color }, value: String(x.n), swatch: (sx: number, sy: number, w: number, h: number) => `<g transform="translate(${n(sx + w / 2)} ${n(sy + h / 2)})">${symbolSvg(x, h * 0.55)}</g>` })),
    total: sayMany(seen), facts: [...told, ...(seen.length > TOLD ? [`et ${seen.length - TOLD} autres.`] : [])],
    notes: [
      'Ce que des étudiants ont vu ou entendu, à ces moments-là. Un endroit sans signe n’a pas été observé : cela ne veut pas dire qu’il ne s’y passe rien.',
      ...(counts ? ['Un comptage vaut pour ses quelques minutes, pas pour la journée.'] : []),
      ...(seen.some((i) => i.measure) ? ['Mesures indicatives : appareils non étalonnés.'] : []),
      ...(seen.some((i) => i.vague) ? ['Certaines positions sont volontairement données à 50 ou 100 m près.'] : []),
      ...(held ? [`${held} élément${held > 1 ? 's' : ''} non dessiné${held > 1 ? 's' : ''} : accord manquant ou photo pas encore vérifiée.`] : []),
      ...(away ? [`${away} hors de la feuille.`] : []),
    ],
  };
}
