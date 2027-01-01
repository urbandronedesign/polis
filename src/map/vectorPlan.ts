/**
 * IGN's plan as vector tiles (« Essais », off at the start): the same map as the images, lighter to load and sharp at
 * every zoom. IGN's own style is read at the moment of use; the addresses are ours, never those written in it.
 *
 * The images are greyed, paled and turned over by MapLibre (map.ts, QUIET and NIGHT). `toned` does the same sum on each
 * colour of the style, so that both plans look alike and the colours laid over them stay those of their legend.
 */

import type { LayerSpecification, Map as MlMap } from 'maplibre-gl';

const IGN = 'https://data.geopf.fr';
const RESOURCES = `${IGN}/annexes/ressources/vectorTiles`;
const STYLE = `${RESOURCES}/styles/PLAN.IGN/standard.json`;
export const VECTOR = 'ign_vector';
const SPRITE = 'ign';
/** So many refusals in a row, without one good tile between them, and the images come back. */
const ENOUGH = 4;

export interface Look { 'raster-saturation': number; 'raster-brightness-min': number; 'raster-brightness-max'?: number }

/** One colour, 0 to 255 each, as MapLibre's raster shader would show it. Saturations of 0 and below only: no other is used. */
export function tonedRgb(c: number[], look: Look): number[] {
  const { 'raster-saturation': s, 'raster-brightness-min': low, 'raster-brightness-max': high = 1 } = look;
  const mean = (c[0] + c[1] + c[2]) / 3;
  return c.slice(0, 3).map((v) => Math.round(255 * low + (v + (mean - v) * -s) * (high - low)));
}

/** « #rrggbb » and « rgba(r, g, b, a) », the two ways IGN writes a colour. Anything else is given back as it is. */
export function toned(color: string, look: Look): string {
  const hex = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(color);
  const rgba = /^rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)\s*(?:,\s*([\d.]+)\s*)?\)$/i.exec(color);
  if (!hex && !rgba) return color;
  const c = hex ? hex.slice(1).map((v) => parseInt(v, 16)) : rgba!.slice(1, 4).map(Number);
  return `rgba(${tonedRgb(c, look).join(', ')}, ${rgba?.[4] ?? 1})`;
}

/** The same in every colour of a paint value, steps by zoom included. */
export function recolour(value: unknown, look: Look): unknown {
  if (typeof value === 'string') return toned(value, look);
  if (Array.isArray(value)) return value.map((v) => recolour(v, look));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, recolour(v, look)]));
  return value;
}

type Layer = { id: string; type: string; source?: string; layout?: Record<string, unknown>; paint?: Record<string, unknown> };

/** IGN's layers under names of our own, reading our source and our icons. Throws when it is not the style expected. */
export function planLayers(style: unknown): { layers: LayerSpecification[]; images: string[] } {
  const all = (style as { layers?: Layer[] } | null)?.layers;
  const good = Array.isArray(all) ? all.filter((l) => l?.source && ['fill', 'line', 'symbol', 'circle'].includes(l.type)) : [];
  if (!good.length) throw new Error('style du plan IGN non reconnu');
  const images = new Set<string>();
  const ours = (from: Record<string, unknown> | undefined, key: string) => {
    const name = from?.[key];
    if (typeof name !== 'string') return from;
    images.add(`${SPRITE}:${name}`);
    return { ...from, [key]: `${SPRITE}:${name}` };
  };
  const layers = good.map((l, i) => ({
    ...l, id: `${VECTOR}/${i}`, source: VECTOR,
    layout: { ...ours(l.layout, 'icon-image') }, paint: { ...ours(l.paint, 'fill-pattern') },
  }) as unknown as LayerSpecification);
  return { layers, images: [...images] };
}

export interface VectorPlan {
  /** Asks for the style if it is not there yet. */
  want(on: boolean): void;
  /** Wanted, and neither refused nor broken: the images need not be asked for. */
  serves(): boolean;
  show(on: boolean): void;
  tone(look: Look): void;
}

/** `changed`: whether it serves may have changed. `trouble`: it was wanted, and the images take its place. */
export function createVectorPlan(map: MlMap, before: string, changed: () => void, trouble: () => void): VectorPlan {
  let wanted = false;
  let failed = false;
  let asked = false;
  let refusals = 0;
  let layers: LayerSpecification[] = [];
  let images: string[] = [];
  let visible = false;
  let look: Look = { 'raster-saturation': 0, 'raster-brightness-min': 0 };
  let painted = '';
  const first = new Map<string, Uint8ClampedArray>();
  const drawn = new Map<string, string>();

  const fail = (why: unknown) => {
    if (failed) return;
    failed = true;
    console.warn('Plan IGN vectoriel :', why);
    if (!wanted) return;
    trouble();
    changed();
  };

  /** Patterns and symbols are pictures: their pixels are changed. Those not received yet are done once they are. */
  const paintImages = () => {
    const key = JSON.stringify(look);
    let late = false;
    for (const id of images) {
      if (drawn.get(id) === key) continue;
      const img = map.hasImage(id) ? map.getImage(id) : undefined;
      if (!img?.data) { late = true; continue; }
      const { width, height } = img.data;
      if (!first.has(id)) first.set(id, new Uint8ClampedArray(img.data.data));
      const from = first.get(id)!;
      const data = new Uint8ClampedArray(from);
      for (let i = 0; i < data.length; i += 4) data.set(tonedRgb([from[i], from[i + 1], from[i + 2]], look), i);
      map.updateImage(id, { width, height, data });
      drawn.set(id, key);
    }
    if (late) map.once('idle', () => { if (visible && !failed) paintImages(); });
  };

  /** Several hundred layers: only when it is seen, and only if the look is another one. */
  const paint = () => {
    const key = JSON.stringify(look);
    if (!visible || key === painted) return;
    painted = key;
    for (const l of layers) {
      for (const [k, v] of Object.entries(l.paint ?? {})) if (k.endsWith('color')) map.setPaintProperty(l.id, k as never, recolour(v, look) as never, { validate: false });
    }
    paintImages();
  };

  const load = async () => {
    asked = true;
    try {
      const res = await fetch(STYLE, { signal: AbortSignal.timeout(10_000) });
      if (!res.ok) throw new Error(`réponse ${res.status}`);
      const read = planLayers(await res.json());
      map.setGlyphs(`${RESOURCES}/fonts/{fontstack}/{range}.pbf`);
      map.addSprite(SPRITE, `${RESOURCES}/styles/PLAN.IGN/sprite/PlanIgn`);
      map.addSource(VECTOR, { type: 'vector', tiles: [`${IGN}/tms/1.0.0/PLAN.IGN/{z}/{x}/{y}.pbf`], maxzoom: 18 });
      for (const l of read.layers) map.addLayer({ ...l, layout: { ...l.layout, visibility: 'none' } } as LayerSpecification, before);
      ({ layers, images } = read);
      changed();
    } catch (e) { fail(e); }
  };

  map.on('error', (e) => {
    if ((e as { sourceId?: string }).sourceId === VECTOR && ++refusals >= ENOUGH) fail(e.error?.message);
  });
  map.on('sourcedata', (e) => { if (e.sourceId === VECTOR && e.tile) refusals = 0; });

  return {
    want(on) {
      // Switched off and on again: one more try.
      if (on && !wanted && failed) { failed = false; refusals = 0; if (!layers.length) asked = false; }
      wanted = on;
      if (on && !asked) void load();
    },
    serves: () => wanted && !failed,
    show(on) {
      if (on === visible || !layers.length) return;
      visible = on;
      // IGN hides some of its layers: those stay hidden.
      for (const l of layers) map.setLayoutProperty(l.id, 'visibility', on ? (l.layout as { visibility?: 'none' | 'visible' })?.visibility ?? 'visible' : 'none', { validate: false });
      paint();
    },
    tone(next) { look = next; paint(); },
  };
}
