/** Draws a `Drawing` with MapLibre. The order is fixed: areas, highlight, lines, parcel, points, names. */

import type maplibregl from 'maplibre-gl';
import type { Map as MlMap } from 'maplibre-gl';
import { INK, PAPER, type Klass } from '../context/classes';
import { FLOORS } from '../map/map';
import type { Frame, Pt } from '../volume/frame';
import { areaShape, collection, lineShape, pointShape, type Shape } from './geometry';
import type { Drawing, Mark, Picture, Stroke } from './model';
import { atNight, svgOf } from './pictures';
import { atDusk } from './tree-style';

/** Over a grey background (`quiet`), the colour seen stays nearest its own class; the legend shows the same veil. Checked in the tests. */
export const VEIL = 0.8;
/** The number of the studied parcel, always there. */
export const PARCEL = 'parcelle';

type Hatch = NonNullable<Klass['hatch']>;
export const hatchId = (h: Hatch): string => `h|${h.kind}|${h.color}`;
/** One square of hatching that repeats without a seam. */
export function hatchPicture({ kind, color }: Hatch): Picture {
  const s = 8;
  const pen = `stroke="${color}" stroke-width="1.5" fill="none"`;
  const up = `<path d="M-2 2L2 -2M0 ${s}L${s} 0M${s - 2} ${s + 2}L${s + 2} ${s - 2}" ${pen}/>`;
  const down = `<path d="M-2 ${s - 2}L2 ${s + 2}M0 0L${s} ${s}M${s - 2} -2L${s + 2} 2" ${pen}/>`;
  const body = kind === 'diagonal' ? up : kind === 'cross' ? up + down
    : kind === 'horizontal' ? `<path d="M0 ${s / 2}H${s}" ${pen}/>` : `<circle cx="${s / 2}" cy="${s / 2}" r="1.5" fill="${color}"/>`;
  return { id: hatchId({ kind, color }), w: s, h: s, body };
}

/** Strokes of one dash pattern and first zoom can share a layer; their own order is kept inside it. */
export function byDash(strokes: Stroke[]): { dash?: number[]; from?: number; own: { s: Stroke; order: number }[] }[] {
  const out = new Map<string, { dash?: number[]; from?: number; own: { s: Stroke; order: number }[] }>();
  strokes.forEach((s, order) => {
    const id = `${s.from ?? 0}|${s.dash?.join() ?? ''}`;
    if (!out.has(id)) out.set(id, { dash: s.dash, from: s.from, own: [] });
    out.get(id)!.own.push({ s, order });
  });
  return [...out.values()];
}

/** Everything that carries this key, as plain shapes. `all`: also what is too wide to be drawn by itself. */
export function shapesOf(d: Drawing, key: string, f: Frame, all = true): Shape[] {
  const points = [...d.dots, ...d.marks.filter((m) => m.always)].filter((x) => x.key === key).map((x) => pointShape(x.at, f));
  const named = d.marks.filter((m) => m.key === key && !m.always).map((m) => pointShape(m.at, f));
  const lines = d.strokes.filter((s) => s.key === key && (all || s.opacity > 0)).map((s) => lineShape(s.lines, f));
  const edges = d.fills.filter((x) => x.key === key).map((x) => lineShape(x.polys.flatMap((p) => [p.ring, ...p.holes]).map((r) => [...r, r[0]]), f));
  const drawn = [...lines, ...edges, ...points];
  return drawn.length ? drawn : named;
}

/** Further out, names and stops would only pile up. */
export const firstZoom = (m: Pick<Mark, 'from' | 'always'>): number => m.from ?? (m.always ? 13 : 14);

export interface Painter {
  show(id: string, d: Drawing, f: Frame): Promise<void>;
  hide(id: string): void;
  /** How strong the coloured areas of a layer are: `VEIL` unless said otherwise. Kept for its next drawing. */
  veil(id: string, value: number): void;
  /** Keeps the shapes of one legend row and fades the others; null: all of them. */
  only(id: string, pick: string | null): void;
  /** Puts these layers one over the other, the last on top; 2 and more go over the outline of the parcel. */
  order(all: { id: string; over: number }[]): void;
  /** Dashed squares: where the loaded data stop. */
  frames(reaches: number[], f: Frame | null): void;
  mark(shapes: Shape[]): void;
  /** Names for a dark map, or for a light one. */
  night(on: boolean): void;
}

export function painter(map: MlMap): Painter {
  const turn = new Map<string, number>();
  const mine = new Map<string, { layers: string[]; sources: string[] }>();
  const added = new Map<string, Promise<void>>();

  let dark = false;
  /** Over the dark map: ink and paper change places, and the trees have their own hues. Other colours keep theirs. */
  const DUSK = [[INK, '#ebe9e2'], [PAPER, '#111110'], ...atDusk].flat();
  const tone = (prop: 'color' | 'ring') => (dark ? ['match', ['get', prop], ...DUSK, ['get', prop]] : ['get', prop]) as never;
  /** Paint that follows it. Surfaces do not: under one, the map stays light. */
  const TONED: Record<string, ['color' | 'ring', string][]> = { line: [['color', 'line-color']], circle: [['color', 'circle-color'], ['ring', 'circle-stroke-color']] };
  const pictures = new Map<string, Picture>();
  const image = (p: Picture) => new Promise<HTMLImageElement>((done, fail) => {
    const img = new Image(p.w * 2, p.h * 2);
    img.onload = () => done(img);
    img.onerror = () => fail(new Error('symbole non dessiné'));
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgOf(dark ? atNight(p) : p))}`;
  });
  const picture = (p: Picture): Promise<void> => {
    const known = added.get(p.id);
    if (known) return known;
    pictures.set(p.id, p);
    const job = image(p).then((img) => { if (!map.hasImage(p.id)) map.addImage(p.id, img, { pixelRatio: 2 }); }, (e) => { added.delete(p.id); throw e; });
    added.set(p.id, job);
    return job;
  };

  const FADED = 0.25;
  const picked = new Map<string, string>();
  const base = new Map<string, unknown>();
  const veils = new Map<string, number>();
  const OPACITY = { fill: ['fill-opacity'], line: ['line-opacity'], circle: ['circle-opacity', 'circle-stroke-opacity'], symbol: ['icon-opacity'] } as Record<string, string[]>;
  const fade = (id: string) => {
    const p = picked.get(id);
    for (const l of mine.get(id)?.layers ?? []) {
      for (const prop of OPACITY[map.getLayer(l)?.type ?? ''] ?? []) {
        const at = `${l}|${prop}`;
        if (!base.has(at)) base.set(at, map.getPaintProperty(l, prop) ?? 1);
        const full = base.get(at);
        const own = ['coalesce', ['get', 'pick'], ''];
        map.setPaintProperty(l, prop, (p ? ['*', full, ['case', ['any', ['==', own, p], ['==', ['slice', own, 0, p.length + 1], `${p}/`]], 1, FADED]] : full) as never);
      }
    }
  };

  const drop = (id: string) => {
    const own = mine.get(id);
    for (const at of [...base.keys()]) if (own?.layers.includes(at.split('|')[0])) base.delete(at);
    own?.layers.forEach((l) => map.getLayer(l) && map.removeLayer(l));
    own?.sources.forEach((s) => map.getSource(s) && map.removeSource(s));
    mine.delete(id);
  };

  // Highlight and frames, once for all.
  for (const id of ['ml-mark', 'ml-frame']) map.addSource(id, { type: 'geojson', data: collection([]) as never });
  map.addLayer({ id: 'ml-frame', type: 'line', source: 'ml-frame', paint: { 'line-color': '#77705f', 'line-width': 1, 'line-opacity': 0.8, 'line-dasharray': [6, 4] } }, FLOORS.areas);
  map.addLayer({ id: 'ml-mark-edge', type: 'line', source: 'ml-mark', filter: ['!=', ['geometry-type'], 'Point'], layout: { 'line-join': 'round' }, paint: { 'line-color': INK, 'line-width': 12 } }, FLOORS.marked);
  map.addLayer({ id: 'ml-mark-line', type: 'line', source: 'ml-mark', filter: ['!=', ['geometry-type'], 'Point'], layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffd23f', 'line-width': 9 } }, FLOORS.marked);
  map.addLayer({ id: 'ml-mark-point', type: 'circle', source: 'ml-mark', filter: ['==', ['geometry-type'], 'Point'], paint: { 'circle-radius': 17, 'circle-color': '#ffd23f', 'circle-stroke-color': INK, 'circle-stroke-width': 1.5 } });

  return {
    night(on) {
      if (on === dark) return;
      dark = on;
      for (const l of [...mine.values()].flatMap((x) => x.layers)) {
        const type = map.getLayer(l)?.type ?? '';
        if (l.includes('-areas')) continue;
        if (type === 'fill') map.setPaintProperty(l, 'fill-color', tone('color'));
        for (const [prop, paint] of TONED[type] ?? []) map.setPaintProperty(l, paint, tone(prop));
      }
      for (const p of pictures.values()) {
        if (atNight(p) === p) continue;
        void added.get(p.id)?.then(() => image(p)).then((img) => { if (dark === on && img && map.hasImage(p.id)) map.updateImage(p.id, img); }).catch(() => {});
      }
    },
    async show(id, d, f) {
      const n = (turn.get(id) ?? 0) + 1;
      turn.set(id, n);
      const hatches = d.fills.flatMap((x) => (x.hatch ? [x.hatch] : []));
      await Promise.all([...hatches.map((h) => picture(hatchPicture(h))), ...d.marks.map((m) => picture(m.svg))]);
      if (turn.get(id) !== n) return; // switched off, or drawn again, meanwhile
      drop(id);
      const own = { layers: [] as string[], sources: [] as string[] };
      mine.set(id, own);
      const source = (name: string, shapes: Shape[]) => {
        const s = `ml-${id}-${name}`;
        map.addSource(s, { type: 'geojson', data: collection(shapes) as never });
        own.sources.push(s);
        return s;
      };
      const layer = (spec: maplibregl.LayerSpecification, before?: string) => { map.addLayer(spec, before && map.getLayer(before) ? before : undefined); own.layers.push(spec.id); };

      // Crowns: with the lines, under them; not a surface of the "one at a time" rule.
      const crowns = d.fills.filter((x) => x.over);
      if (crowns.length) {
        const s = source('lines-under', crowns.map((x) => areaShape(x.polys, f, { color: x.color, opacity: x.opacity ?? VEIL, pick: x.pick ?? '' })));
        layer({ id: s, type: 'fill', source: s, minzoom: Math.min(...crowns.map((x) => x.from ?? 0)), paint: { 'fill-color': tone('color'), 'fill-opacity': ['get', 'opacity'], 'fill-antialias': false } }, FLOORS.lines);
      }
      const fills = d.fills.filter((x) => !x.over);
      if (fills.length) {
        const s = source('areas', fills.map((x) => areaShape(x.polys, f, { ...(x.color && { color: x.color }), ...(x.hatch && { hatch: hatchId(x.hatch) }), dashed: !!x.dashed })));
        layer({ id: `${s}-fill`, type: 'fill', source: s, filter: ['has', 'color'], paint: { 'fill-color': ['get', 'color'], 'fill-opacity': veils.get(id) ?? VEIL, 'fill-antialias': false } }, FLOORS.areas);
        if (hatches.length) layer({ id: `${s}-hatch`, type: 'fill', source: s, filter: ['has', 'hatch'], paint: { 'fill-pattern': ['image', ['get', 'hatch']] } }, FLOORS.areas);
        if (d.edges) layer({ id: `${s}-edge`, type: 'line', source: s, paint: { 'line-color': PAPER, 'line-width': 0.8 } }, FLOORS.areas);
        if (fills.some((x) => x.dashed)) layer({ id: `${s}-unknown`, type: 'line', source: s, filter: ['==', ['get', 'dashed'], true], paint: { 'line-color': INK, 'line-width': 1, 'line-dasharray': [3, 2] } }, FLOORS.areas);
      }
      if (d.strokes.length) {
        const groups = byDash(d.strokes);
        const s = source('lines', groups.flatMap((g, i) => g.own.map((x) => lineShape(x.s.lines, f, { group: i, order: x.order, color: x.s.color, width: x.s.width, opacity: x.s.opacity, pick: x.s.pick ?? '' }))));
        groups.forEach((g, i) => layer({
          id: `${s}-${i}`, type: 'line', source: s, minzoom: g.from ?? 0, filter: ['==', ['get', 'group'], i], layout: { 'line-join': 'round', 'line-sort-key': ['get', 'order'] },
          paint: { 'line-color': tone('color'), 'line-width': ['get', 'width'], 'line-opacity': ['get', 'opacity'], ...(g.dash ? { 'line-dasharray': g.dash } : {}) },
        }, FLOORS.lines));
      }
      // Added without a floor: above the parcel, points under names so that names keep clear of symbols.
      if (d.dots.length) {
        const s = source('dots', d.dots.map((x) => pointShape(x.at, f, { color: x.color, r: x.r, ring: x.ring, pick: x.pick ?? '', far: x.r * (x.pick ? 0.35 : 1), mid: x.r * (x.pick ? 0.55 : 1) })));
        layer({ id: s, type: 'circle', source: s, paint: { 'circle-color': tone('color'), /* Hundreds of trees: smaller from afar. */ 'circle-radius': ['interpolate', ['linear'], ['zoom'], 14, ['get', 'far'], 16.9, ['get', 'mid'], 17.2, ['get', 'r']], 'circle-stroke-color': tone('ring'), 'circle-stroke-width': ['interpolate', ['linear'], ['zoom'], 14, 0.4, 17, 1] } });
      }
      if (d.marks.length) {
        // An offset kept in the data comes back as text: only its number is, and the values are in the style.
        const shifts = [...new Map(d.marks.map((m) => [String(m.shift ?? [0, 0]), m.shift ?? [0, 0]])).values()];
        const s = source('marks', d.marks.map((m) => pointShape(m.at, f, {
          img: m.svg.id, anchor: m.anchor ?? 'center', shift: shifts.findIndex((v) => String(v) === String(m.shift ?? [0, 0])), rank: m.rank, always: !!m.always, from: firstZoom(m), pick: m.pick ?? '',
        })));
        const offset = shifts.length > 1 ? ['match', ['get', 'shift'], ...shifts.slice(1).flatMap((v, i) => [i + 1, ['literal', v]]), ['literal', shifts[0]]] : shifts[0];
        const layout = { 'icon-image': ['get', 'img'], 'icon-anchor': ['get', 'anchor'], 'icon-offset': offset, 'icon-padding': 1 };
        const kinds = [...new Map(d.marks.map((m) => [`${!!m.always}|${firstZoom(m)}`, { always: !!m.always, from: firstZoom(m) }])).values()].sort((a, b) => Number(a.always) - Number(b.always) || b.from - a.from);
        for (const { always, from } of kinds) {
          layer({
            id: `${s}-${always ? 'signs' : 'names'}${from === (always ? 13 : 14) ? '' : `-${from}`}`, type: 'symbol', source: s, minzoom: from,
            filter: ['all', ['==', ['get', 'always'], always], ['==', ['get', 'from'], from]],
            layout: (always ? { ...layout, 'icon-allow-overlap': true, 'icon-ignore-placement': true, 'symbol-sort-key': ['-', 0, ['get', 'rank']] } : { ...layout, 'symbol-sort-key': ['get', 'rank'] }) as never,
          });
        }
      }
      if (picked.has(id)) fade(id);
    },
    only(id, pick) { if (pick) picked.set(id, pick); else picked.delete(id); fade(id); },
    veil(id, value) {
      veils.set(id, value);
      const l = `ml-${id}-areas-fill`;
      if (!map.getLayer(l)) return;
      base.delete(`${l}|fill-opacity`);
      map.setPaintProperty(l, 'fill-opacity', value);
      if (picked.has(id)) fade(id);
    },
    hide(id) { picked.delete(id); turn.set(id, (turn.get(id) ?? 0) + 1); drop(id); },
    order(all) {
      for (const { id, over } of all) {
        for (const l of mine.get(id)?.layers ?? []) {
          if (l.startsWith(`ml-${id}-lines-`)) map.moveLayer(l, over > 1 ? FLOORS.top : FLOORS.lines);
          else if (!l.startsWith(`ml-${id}-areas-`)) map.moveLayer(l);
        }
      }
      // What is on top is placed first: no other name takes the room of the parcel's number.
      if (map.getLayer(`ml-${PARCEL}-marks-names`)) map.moveLayer(`ml-${PARCEL}-marks-names`);
    },
    frames(reaches, f) {
      const ring = (r: number): Pt[] => [[-r, -r], [r, -r], [r, r], [-r, r], [-r, -r]];
      (map.getSource('ml-frame') as maplibregl.GeoJSONSource).setData(collection(f ? [...new Set(reaches)].map((r) => lineShape([ring(r)], f)) : []) as never);
    },
    mark(shapes) { (map.getSource('ml-mark') as maplibregl.GeoJSONSource).setData(collection(shapes) as never); },
  };
}
