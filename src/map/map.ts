/**
 * MapLibre GL map: IGN Géoplateforme raster layers (plan + orthophoto) with an
 * OSM fallback, plus the selected parcel polygon styled per design/MASTER §6.
 *
 * The map is the constant across steps; panels come and go. Clicking the map
 * emits the clicked lon/lat so the app can pick the cadastre parcel there.
 */

import maplibregl, { type Map as MlMap, type StyleSpecification } from 'maplibre-gl';
import type { Geometry } from '../data/apicarto';
import { bbox } from '../data/geometry';
import { getSettings } from '../config';
import { periodTiles, type Period } from './history';
import { createPress, isTouch } from '../ui/touch';
import { ignorePalms } from './palm';
import '../styles/map-credit.css';

// Basemap tile URLs come from user settings (IGN plan/ortho + OSM by default,
// or the studio's own WMTS/XYZ). {z}/{x}/{y} are filled by MapLibre.
function baseStyle(): StyleSpecification {
  const s = getSettings();
  return {
    version: 8,
    sources: {
      ign_plan: { type: 'raster', tiles: [s.basemapPlan], tileSize: 256, maxzoom: 19 },
      ign_ortho: { type: 'raster', tiles: [s.basemapOrtho], tileSize: 256, maxzoom: 20 },
      osm: { type: 'raster', tiles: [s.basemapOsm], tileSize: 256, maxzoom: 19 },
    },
    layers: [
      { id: 'osm', type: 'raster', source: 'osm', layout: { visibility: 'none' } },
      { id: 'ign_plan', type: 'raster', source: 'ign_plan' },
      { id: 'ign_ortho', type: 'raster', source: 'ign_ortho', layout: { visibility: 'none' } },
    ],
  };
}

export type BaseLayer = 'plan' | 'ortho' | 'osm';

export interface ParcelMap {
  map: MlMap;
  showParcel(geom: Geometry): void;
  frameParcel(geom: Geometry, metres: number): void;
  clearParcel(): void;
  /** Runs once the style is there. */
  whenReady(fn: () => void): void;
  setBase(layer: BaseLayer): void;
  /** Turns every background grey and pale while a coloured surface lies over it; false brings the colours back. */
  quiet(on: boolean, surface?: boolean): void;
  /** Called now and each time the ground turns dark or light: names are drawn for it. */
  onNight(cb: (dark: boolean) => void): void;
  /** Producers of what is drawn over the background, for the one credit line. */
  credit(names: string[]): void;
  /** Lay a historical map or photo over the basemap, under the parcel; null removes it. */
  showHistory(period: Period | null, opacity: number): void;
  fadeHistory(opacity: number): void;
  onPick(cb: (lon: number, lat: number) => void): void;
  flyTo(lon: number, lat: number, zoom?: number): void;
}

const PARCEL_SOURCE = 'parcel';
/** Empty layers that keep the order whatever comes later: basemap, past, areas, highlight, lines, parcel, points and names. */
export const FLOORS = { areas: 'floor-areas', marked: 'floor-marked', lines: 'floor-lines', top: 'floor-top' } as const;
const PAST = 'floor-past';
const HISTORY = 'history';
/** Enough ground around the parcel to see its street and its neighbours. */
export const AROUND = 70;

const OSM = '© contributeurs OpenStreetMap';
/** Each producer once, in the order given. */
export const creditLine = (names: string[]): string[] => [...new Set(names.map((n) => (n === 'OpenStreetMap' ? OSM : n)))];

/** Under a surface the background keeps its drawing but no hue, and stays light: the colours seen are those of the legend. */
export const QUIET = {
  plan: { 'raster-saturation': -1, 'raster-brightness-min': 0.4 },
  photo: { 'raster-saturation': -1, 'raster-brightness-min': 0.8 },
} as const;
const LIVELY = { 'raster-saturation': 0, 'raster-brightness-min': 0, 'raster-brightness-max': 1 };
/** In the dark theme: the plan is turned over in grey, the photo is dimmed. Not under a coloured surface: its colours are read against paper, like its legend. */
const NIGHT = {
  plan: { 'raster-saturation': -1, 'raster-brightness-min': 0.82, 'raster-brightness-max': 0.1 },
  photo: { 'raster-saturation': -0.15, 'raster-brightness-min': 0, 'raster-brightness-max': 0.72 },
} as const;

export function createMap(container: HTMLElement): ParcelMap {
  const map = new maplibregl.Map({
    container,
    style: baseStyle(),
    center: [2.3522, 48.8566], // Paris
    zoom: 12,
    // One line of our own (`credit`): the built-in one repeats producers and hides under the buttons.
    attributionControl: false,
    // Two hands sliding up laid the map down, and no button puts it straight again.
    touchPitch: false,
  });
  ignorePalms(container, map.getCanvasContainer());
  map.addControl(new maplibregl.NavigationControl({ showCompass: true }), 'top-right');
  map.addControl(new maplibregl.ScaleControl({ unit: 'metric' }), 'bottom-left');

  // MapLibre measures the container once at construction; if that happens before
  // the grid has finalised the row height, the canvas locks to a wrong height
  // (observed 300px). A ResizeObserver keeps the canvas synced to its container
  // (fixes initial mis-measure, window resize, and the dock toggle).
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => map.resize());
    ro.observe(container);
  }

  const line = document.createElement('p');
  line.className = 'map-credit';
  container.after(line);
  let base: BaseLayer = 'plan';
  let past = false;
  let grey = false;
  let paper = false;
  let over: string[] = [];
  const credits = () => {
    const { basemapPlan, basemapOrtho } = getSettings();
    const ign = base === 'osm' ? past : past || /geopf|ign/.test(base === 'plan' ? basemapPlan : basemapOrtho);
    line.replaceChildren(...creditLine([...(ign ? ['IGN'] : []), ...(base === 'osm' ? ['OpenStreetMap'] : []), ...over]).flatMap((name, i): (Node | string)[] => {
      const sep = i ? ' · ' : 'Données : ';
      if (name !== OSM) return [sep, name];
      const a = document.createElement('a');
      Object.assign(a, { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener', textContent: name });
      return [sep, a];
    }));
  };
  credits();
  const calmed = (id: string) => {
    if (!map.getLayer(id)) return;
    const kind = id === 'ign_ortho' || id === HISTORY ? 'photo' : 'plan';
    const how = { ...LIVELY, ...(!paper && document.documentElement.dataset.theme === 'dark' ? NIGHT[kind] : grey ? QUIET[kind] : {}) };
    for (const [k, v] of Object.entries(how)) map.setPaintProperty(id, k, v);
  };

  const nights: ((dark: boolean) => void)[] = [];
  const isNight = () => !paper && !past && base !== 'ortho' && document.documentElement.dataset.theme === 'dark';
  const calmAll = () => {
    ['ign_plan', 'ign_ortho', 'osm', HISTORY].forEach(calmed);
    nights.forEach((f) => f(isNight()));
  };

  let ready = false;
  const pending: (() => void)[] = [];
  const whenReady = (fn: () => void) => (ready ? fn() : pending.push(fn));

  map.on('load', () => {
    map.addSource(PARCEL_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    for (const id of [PAST, FLOORS.areas, FLOORS.marked, FLOORS.lines]) map.addLayer({ id, type: 'background', layout: { visibility: 'none' } });
    // Fill + stroke + vertex dots per design/MASTER §6 (accent-tint / accent).
    map.addLayer({
      id: 'parcel-fill',
      type: 'fill',
      source: PARCEL_SOURCE,
      paint: { 'fill-color': '#2F5170', 'fill-opacity': 0.18 },
    });
    // Pale casing: keeps the outline readable on dark aerial photos.
    map.addLayer({
      id: 'parcel-casing',
      type: 'line',
      source: PARCEL_SOURCE,
      paint: { 'line-color': '#FCFBF8', 'line-width': 8, 'line-opacity': 0.9 },
    });
    map.addLayer({
      id: 'parcel-line',
      type: 'line',
      source: PARCEL_SOURCE,
      paint: { 'line-color': '#2F5170', 'line-width': 3.5 },
    });
    map.addLayer({ id: FLOORS.top, type: 'background', layout: { visibility: 'none' } });
    ready = true;
    calmAll();
    new MutationObserver(calmAll).observe(document.documentElement, { attributeFilter: ['data-theme'] });
    pending.splice(0).forEach((fn) => fn());
  });

  function setData(features: { type: 'Feature'; geometry: Geometry; properties: object }[]) {
    const src = map.getSource(PARCEL_SOURCE) as maplibregl.GeoJSONSource | undefined;
    src?.setData({ type: 'FeatureCollection', features } as never);
  }

  /** The parcel with `metres` of ground on each side, in the part of the map no panel covers. */
  function frameParcel(geom: Geometry, metres: number) {
    const [minLon, minLat, maxLon, maxLat] = bbox(geom);
    const dLat = metres / 111_300;
    const dLon = dLat / Math.cos((minLat * Math.PI) / 180);
    map.fitBounds([[minLon - dLon, minLat - dLat], [maxLon + dLon, maxLat + dLat]], {
      padding: { top: 40, right: 40, bottom: 40, left: 28 }, maxZoom: 19, duration: matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 500,
    });
  }

  return {
    map,
    frameParcel(geom, metres) { whenReady(() => frameParcel(geom, metres)); },
    showParcel(geom) {
      whenReady(() => {
        setData([{ type: 'Feature', geometry: geom, properties: {} }]);
        frameParcel(geom, 2 * AROUND);
      });
    },
    clearParcel() {
      whenReady(() => setData([]));
    },
    whenReady,
    quiet(on, surface = on) {
      if (on === grey && surface === paper) return;
      [grey, paper] = [on, surface];
      whenReady(calmAll);
    },
    onNight(cb) { nights.push(cb); cb(isNight()); },
    credit(names) { over = names; credits(); },
    setBase(layer) {
      base = layer;
      credits();
      whenReady(calmAll);
      whenReady(() => {
        map.setLayoutProperty('ign_plan', 'visibility', layer === 'plan' ? 'visible' : 'none');
        map.setLayoutProperty('ign_ortho', 'visibility', layer === 'ortho' ? 'visible' : 'none');
        map.setLayoutProperty('osm', 'visibility', layer === 'osm' ? 'visible' : 'none');
      });
    },
    showHistory(period, opacity) {
      past = !!period;
      credits();
      whenReady(calmAll);
      whenReady(() => {
        if (map.getLayer(HISTORY)) map.removeLayer(HISTORY);
        if (map.getSource(HISTORY)) map.removeSource(HISTORY);
        if (!period) return;
        map.addSource(HISTORY, { type: 'raster', tiles: [periodTiles(period)], tileSize: 256, minzoom: 6, maxzoom: period.maxzoom });
        map.addLayer({ id: HISTORY, type: 'raster', source: HISTORY, paint: { 'raster-opacity': opacity } }, PAST);
        calmed(HISTORY);
      });
    },
    fadeHistory(opacity) {
      whenReady(() => {
        if (map.getLayer(HISTORY)) map.setPaintProperty(HISTORY, 'raster-opacity', opacity);
      });
    },
    onPick(cb) {
      map.on('click', (e) => cb(e.lngLat.lng, e.lngLat.lat));
      // Beside a palm that rests, the browser gives no click: a finger that lifts in place reads all the same.
      const box = map.getCanvasContainer();
      const press = createPress();
      box.addEventListener('pointerdown', (e) => press.down(e, isTouch(e) && !e.isPrimary && e.target === map.getCanvas()));
      box.addEventListener('pointerup', (e) => {
        if (!press.up(e)) return;
        const r = box.getBoundingClientRect();
        const at = map.unproject([e.clientX - r.left, e.clientY - r.top]);
        cb(at.lng, at.lat);
      });
    },
    flyTo(lon, lat, zoom = 18) {
      whenReady(() => map.flyTo({ center: [lon, lat], zoom, duration: 600 }));
    },
  };
}
