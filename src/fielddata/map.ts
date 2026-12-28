/** The survey on the main map: symbols and thumbnails that can be dragged, view cones, routes, lifted sketches, density. */

import maplibregl from 'maplibre-gl';
import { FLOORS, type ParcelMap } from '../map/map';
import { el } from '../ui/dom';
import { createPress, usesFingers } from '../ui/touch';
import { circle, metres, type LonLat } from './geo';
import type { Item, Layer } from './model';
import { density, headline, lookOf, symbolSvg, viewCone, type Cell } from './show';

export interface MapOptions {
  map: ParcelMap;
  /** The picture of an item, for its thumbnail or its strokes; null when it has none here. */
  url(i: Item, which: 'file' | 'ink'): Promise<string | null>;
  onOpen(id: string): void;
  onMove(id: string, at: LonLat, error: number): void;
}
export interface Look { layer: Layer | null; cones: boolean; inks: boolean; density: boolean; chosen: string | null; /** Touching an item classes it instead of opening it. */ brush: boolean }

/** One hue, four steps. A number of notes, so never the colours of a measured layer. */
const HEAT: [number, string][] = [[2, '#e6d3e4'], [4, '#c99dc4'], [7, '#a1629b'], [12, '#6f2f6a']];
export const heatRows = HEAT.map(([from, color], i) => ({ color, label: i === HEAT.length - 1 ? `${from} et plus` : `${from} à ${HEAT[i + 1][0] - 1}` }));
const heatOf = (n: number) => [...HEAT].reverse().find(([from]) => n >= from)?.[1] ?? HEAT[0][1];
const THUMB_ZOOM = 17.5;
const NEAR = 46;
const collection = (features: object[]) => ({ type: 'FeatureCollection' as const, features }) as never;
const feature = (type: string, coordinates: unknown, properties: object = {}) => ({ type: 'Feature', geometry: { type, coordinates }, properties });

export function createFieldMap(o: MapOptions) {
  const { map } = o.map;
  let items: Item[] = [];
  let look: Look = { layer: null, cones: true, inks: true, density: false, chosen: null, brush: false };
  let closed = false;
  let ready = false;
  const pins = new Map<string, { marker: maplibregl.Marker; node: HTMLElement; sign: string; at: LonLat }>();
  const inks = new Map<string, string>();

  const sources = ['fd-heat', 'fd-lines', 'fd-cones', 'fd-doubt'];
  const put = (id: string, features: object[]) => (map.getSource(id) as maplibregl.GeoJSONSource | undefined)?.setData(collection(features));

  /** Things that would hide each other become one button with their number. Judged on the screen, from the most to the least important. */
  function groups(): { at: LonLat; of: Item[] }[] {
    const out: { at: LonLat; of: Item[]; x: number; y: number }[] = [];
    const [w, h] = [map.getContainer().clientWidth, map.getContainer().clientHeight];
    for (const i of items) {
      if (!i.where) continue;
      const p = map.project(i.where.at);
      if (p.x < -60 || p.y < -60 || p.x > w + 60 || p.y > h + 60) continue;
      // The chosen one always stands alone, so that it can be dragged.
      const near = i.id === look.chosen ? undefined : out.find((g) => g.of[0].id !== look.chosen && Math.hypot(g.x - p.x, g.y - p.y) < (usesFingers() ? 52 : NEAR));
      if (near) near.of.push(i); else out.push({ at: i.where.at, of: [i], x: p.x, y: p.y });
    }
    return out;
  }

  function pin(i: Item): void {
    const thumb = map.getZoom() >= THUMB_ZOOM && !!i.file && (i.kind === 'photo' || (i.kind === 'croquis' && !i.ink));
    const l = lookOf(i, look.layer);
    const sign = JSON.stringify([l, thumb, i.file?.sha256, headline(i), i.id === look.chosen, i.before, i.count?.by, look.brush, i.vague]);
    const known = pins.get(i.id);
    if (known?.sign === sign) { if (known.at !== i.where!.at) { known.marker.setLngLat(i.where!.at); known.at = i.where!.at; } return; }
    known?.marker.remove();
    const node = el('button', { type: 'button', class: `fd-pin${thumb ? ' thumb' : ''}${i.id === look.chosen ? ' on' : ''}`, 'aria-label': `${headline(i)}${i.before ? ' (prévision)' : ''}`, 'data-id': i.id });
    node.innerHTML = `<svg viewBox="-13 -13 26 26" width="28" height="28" aria-hidden="true">${symbolSvg(l, 11, i.before)}</svg>`;
    if (i.count) node.append(el('b', { class: 'mono' }, String(i.count.by.reduce((s, b) => s + b.n, 0))));
    if (thumb) void o.url(i, 'file').then((u) => { if (u && node.isConnected) node.prepend(el('img', { src: u, alt: '', draggable: 'false' })); });
    const marker = new maplibregl.Marker({ element: node, draggable: !i.vague && !look.brush, clickTolerance: usesFingers() ? 14 : 4 } as maplibregl.MarkerOptions).setLngLat(i.where!.at).addTo(map);
    let moved = false;
    marker.on('dragstart', () => { moved = true; node.classList.add('drag'); });
    marker.on('drag', () => { const at = marker.getLngLat(); put('fd-doubt', [feature('LineString', [i.where!.at, [at.lng, at.lat]])]); });
    marker.on('dragend', () => {
      node.classList.remove('drag');
      const { lng, lat } = marker.getLngLat();
      // As exact as a hand can be at this scale: eight points of the screen.
      const side = map.unproject([map.project([lng, lat]).x + 8, map.project([lng, lat]).y]);
      o.onMove(i.id, [lng, lat], Math.max(1, metres([lng, lat], [side.lng, side.lat])));
      window.setTimeout(() => { moved = false; }, 60);
    });
    node.addEventListener('click', (e) => { e.stopPropagation(); if (!moved) o.onOpen(i.id); });
    pins.set(i.id, { marker, node, sign, at: i.where!.at });
  }

  function bunch(g: { at: LonLat; of: Item[] }): void {
    const key = `+${g.of[0].id}`;
    const sign = String(g.of.length);
    const known = pins.get(key);
    if (known?.sign === sign && known.at === g.at) return;
    known?.marker.remove();
    const node = el('button', { type: 'button', class: 'fd-pin bunch', 'aria-label': `${g.of.length} observations ici : rapprocher` }, el('b', { class: 'mono' }, sign));
    node.addEventListener('click', (e) => {
      e.stopPropagation();
      const box = new maplibregl.LngLatBounds();
      g.of.forEach((i) => box.extend(i.where!.at));
      const wide = metres(box.getSouthWest().toArray() as LonLat, box.getNorthEast().toArray() as LonLat);
      // On top of each other for good: opened one after the other.
      if (wide < 4 || map.getZoom() > 20.5) o.onOpen(g.of[0].id);
      else map.fitBounds(box, { padding: 120, maxZoom: 21, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400 });
    });
    pins.set(key, { marker: new maplibregl.Marker({ element: node }).setLngLat(g.at).addTo(map), node, sign, at: g.at });
  }

  function place(): void {
    if (closed || !ready) return;
    const all = groups();
    const wanted = new Set(all.map((g) => (g.of.length > 1 ? `+${g.of[0].id}` : g.of[0].id)));
    for (const [k, p] of pins) if (!wanted.has(k)) { p.marker.remove(); pins.delete(k); }
    for (const g of all) if (g.of.length > 1) bunch(g); else pin(g.of[0]);
  }

  async function drawInks(): Promise<void> {
    const wanted = look.inks ? items.filter((i) => i.ink && i.corners) : [];
    for (const [id] of inks) if (!wanted.some((i) => i.id === id && inks.get(id) === signOf(i))) { if (map.getLayer(`fd-ink-${id}`)) map.removeLayer(`fd-ink-${id}`); if (map.getSource(`fd-ink-${id}`)) map.removeSource(`fd-ink-${id}`); inks.delete(id); }
    for (const i of wanted) {
      if (inks.has(i.id)) continue;
      inks.set(i.id, signOf(i));
      const url = await o.url(i, 'ink');
      if (closed || !url || inks.get(i.id) !== signOf(i) || map.getSource(`fd-ink-${i.id}`)) continue;
      map.addSource(`fd-ink-${i.id}`, { type: 'image', url, coordinates: i.corners as [LonLat, LonLat, LonLat, LonLat] });
      map.addLayer({ id: `fd-ink-${i.id}`, type: 'raster', source: `fd-ink-${i.id}`, paint: { 'raster-fade-duration': 0 } }, FLOORS.lines);
    }
  }
  const signOf = (i: Item) => `${i.ink?.sha256} ${i.corners?.join()}`;

  let heat: Cell[] | null = null;
  function draw(): void {
    if (closed || !ready) return;
    put('fd-cones', look.cones ? items.flatMap((i) => { const c = viewCone(i); return c ? [feature('Polygon', [c], { color: lookOf(i, look.layer).color })] : []; }) : []);
    put('fd-lines', items.flatMap((i) => [i.route, i.count?.across].flatMap((l) => (l ? [feature('LineString', l, { color: lookOf(i, look.layer).color })] : []))));
    heat = look.density ? density(items) : null;
    put('fd-heat', (heat ?? []).map((c) => {
      const [dx, dy] = [5 / (111320 * Math.cos((c.at[1] * Math.PI) / 180)), 5 / 111200];
      const [x, y] = c.at;
      return feature('Polygon', [[[x - dx, y - dy], [x + dx, y - dy], [x + dx, y + dy], [x - dx, y + dy], [x - dx, y - dy]]], { color: heatOf(c.n) });
    }));
    const c = items.find((i) => i.id === look.chosen);
    const r = c?.vague ?? c?.where?.error;
    put('fd-doubt', c?.where && r && r > 1 ? [feature('LineString', circle(c.where.at, r))] : []);
    void drawInks();
    place();
  }
  map.on('moveend', place);

  // --- a point asked for: the next press on the map answers, the map can still be moved ---
  let asking: { stop(): void } | null = null;
  function ask(say: string, done: (at: LonLat, error: number) => void, giveUp?: () => void): void {
    asking?.stop();
    const box = map.getContainer();
    const press = createPress();
    const bar = el('div', { class: 'fd-ask', role: 'status' }, el('span', {}, say), el('button', { type: 'button', class: 'btn', onclick: () => { stop(); giveUp?.(); } }, 'Annuler'));
    const down = (e: PointerEvent) => press.down(e, !(e.target as Element).closest?.('.fd-pin'));
    const up = (e: PointerEvent) => {
      if (!press.up(e)) return;
      const r = box.getBoundingClientRect();
      const [x, y] = [e.clientX - r.left, e.clientY - r.top];
      const [a, b] = [map.unproject([x, y]), map.unproject([x + 8, y])];
      stop(true);
      done([a.lng, a.lat], Math.max(1, metres([a.lng, a.lat], [b.lng, b.lat])));
    };
    // The same press must not also read the layers of the map.
    const quiet = (e: Event) => { e.stopPropagation(); e.preventDefault(); };
    function stop(late = false): void {
      box.removeEventListener('pointerdown', down, true);
      box.removeEventListener('pointerup', up, true);
      const off = () => box.removeEventListener('click', quiet, true);
      if (late) window.setTimeout(off, 350); else off();
      box.classList.remove('fd-asking');
      bar.remove();
      asking = null;
    }
    box.addEventListener('pointerdown', down, true);
    box.addEventListener('pointerup', up, true);
    box.addEventListener('click', quiet, true);
    box.classList.add('fd-asking');
    box.parentElement!.append(bar);
    asking = { stop };
  }

  // Last: a map already drawn answers at once.
  o.map.whenReady(() => {
    if (closed) return;
    for (const id of sources) map.addSource(id, { type: 'geojson', data: collection([]) });
    map.addLayer({ id: 'fd-heat', type: 'fill', source: 'fd-heat', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.65, 'fill-antialias': false } }, FLOORS.areas);
    map.addLayer({ id: 'fd-cones-fill', type: 'fill', source: 'fd-cones', paint: { 'fill-color': ['get', 'color'], 'fill-opacity': 0.22 } }, FLOORS.lines);
    map.addLayer({ id: 'fd-cones', type: 'line', source: 'fd-cones', paint: { 'line-color': ['get', 'color'], 'line-width': 1.4, 'line-dasharray': [3, 2] } }, FLOORS.lines);
    map.addLayer({ id: 'fd-lines-edge', type: 'line', source: 'fd-lines', layout: { 'line-join': 'round' }, paint: { 'line-color': '#ffffff', 'line-width': 5, 'line-opacity': 0.8 } }, FLOORS.lines);
    map.addLayer({ id: 'fd-lines', type: 'line', source: 'fd-lines', layout: { 'line-join': 'round' }, paint: { 'line-color': ['get', 'color'], 'line-width': 2.5, 'line-dasharray': [2.5, 1.5] } }, FLOORS.lines);
    map.addLayer({ id: 'fd-doubt', type: 'line', source: 'fd-doubt', paint: { 'line-color': '#1c1b16', 'line-width': 1.5, 'line-dasharray': [2, 2] } });
    ready = true;
    draw();
  });

  return {
    show(next: Item[], l: Look) { items = next; look = l; draw(); },
    get heat() { return heat; },
    ask, cancel: () => asking?.stop(),
    /** In a picture laid by hand: seen before it is kept. */
    go(at: LonLat) { if (!map.getBounds().contains(at) || map.getZoom() < 16) map.easeTo({ center: at, zoom: Math.max(map.getZoom(), 17.5), duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 400 }); },
    centre: (): LonLat => { const c = map.getCenter(); return [c.lng, c.lat]; },
    dispose() {
      closed = true;
      asking?.stop();
      map.off('moveend', place);
      pins.forEach((p) => p.marker.remove());
      pins.clear();
      for (const l of ['fd-heat', 'fd-cones-fill', 'fd-cones', 'fd-lines-edge', 'fd-lines', 'fd-doubt', ...[...inks.keys()].map((k) => `fd-ink-${k}`)]) if (map.getLayer(l)) map.removeLayer(l);
      for (const s of [...sources, ...[...inks.keys()].map((k) => `fd-ink-${k}`)]) if (map.getSource(s)) map.removeSource(s);
      inks.clear();
    },
  };
}
export type FieldMap = ReturnType<typeof createFieldMap>;
