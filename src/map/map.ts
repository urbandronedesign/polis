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

export interface TransitPoint {
  name: string;
  kind: string;
  lon: number;
  lat: number;
}

// Basemap tile URLs come from user settings (IGN plan/ortho + OSM by default,
// or the studio's own WMTS/XYZ). {z}/{x}/{y} are filled by MapLibre.
function baseStyle(): StyleSpecification {
  const s = getSettings();
  return {
    version: 8,
    sources: {
      ign_plan: { type: 'raster', tiles: [s.basemapPlan], tileSize: 256, attribution: '© IGN Géoplateforme', maxzoom: 19 },
      ign_ortho: { type: 'raster', tiles: [s.basemapOrtho], tileSize: 256, attribution: '© IGN Géoplateforme', maxzoom: 20 },
      osm: { type: 'raster', tiles: [s.basemapOsm], tileSize: 256, attribution: '© OpenStreetMap', maxzoom: 19 },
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
  clearParcel(): void;
  showTransit(stops: TransitPoint[]): void;
  setBase(layer: BaseLayer): void;
  /** Lay a historical map or photo over the basemap, under the parcel; null removes it. */
  showHistory(period: Period | null, opacity: number): void;
  fadeHistory(opacity: number): void;
  onPick(cb: (lon: number, lat: number) => void): void;
  flyTo(lon: number, lat: number, zoom?: number): void;
}

const PARCEL_SOURCE = 'parcel';
const TRANSIT_SOURCE = 'transit';
const HISTORY = 'history';

export function createMap(container: HTMLElement): ParcelMap {
  const map = new maplibregl.Map({
    container,
    style: baseStyle(),
    center: [2.3522, 48.8566], // Paris
    zoom: 12,
    attributionControl: { compact: true },
  });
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

  let ready = false;
  const pending: (() => void)[] = [];
  const whenReady = (fn: () => void) => (ready ? fn() : pending.push(fn));

  map.on('load', () => {
    map.addSource(PARCEL_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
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
      paint: { 'line-color': '#FCFBF8', 'line-width': 5, 'line-opacity': 0.85 },
    });
    map.addLayer({
      id: 'parcel-line',
      type: 'line',
      source: PARCEL_SOURCE,
      paint: { 'line-color': '#2F5170', 'line-width': 2.2 },
    });
    // Transit overlay (risk/transport layer per plan.md Milestone C).
    map.addSource(TRANSIT_SOURCE, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: 'transit-dot',
      type: 'circle',
      source: TRANSIT_SOURCE,
      paint: {
        'circle-radius': 5,
        'circle-color': '#9C6E23',
        'circle-stroke-color': '#FCFBF8',
        'circle-stroke-width': 1.5,
      },
    });
    // Stop names show in the dossier list; a symbol/text layer would need a
    // `glyphs` font endpoint in the style (which we don't host), so we keep dots
    // and attach the name to a hover popup instead.
    const popup = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 10 });
    map.on('mouseenter', 'transit-dot', (e) => {
      map.getCanvas().style.cursor = 'pointer';
      const f = e.features?.[0];
      const name = (f?.properties as { name?: string } | undefined)?.name;
      if (f && name && f.geometry.type === 'Point') {
        const [x, y] = f.geometry.coordinates as [number, number];
        popup.setLngLat([x, y]).setText(name).addTo(map);
      }
    });
    map.on('mouseleave', 'transit-dot', () => {
      map.getCanvas().style.cursor = '';
      popup.remove();
    });
    ready = true;
    pending.splice(0).forEach((fn) => fn());
  });

  function setData(features: { type: 'Feature'; geometry: Geometry; properties: object }[]) {
    const src = map.getSource(PARCEL_SOURCE) as maplibregl.GeoJSONSource | undefined;
    src?.setData({ type: 'FeatureCollection', features } as never);
  }

  return {
    map,
    showParcel(geom) {
      whenReady(() => {
        setData([{ type: 'Feature', geometry: geom, properties: {} }]);
        const [minLon, minLat, maxLon, maxLat] = bbox(geom);
        map.fitBounds([[minLon, minLat], [maxLon, maxLat]], { padding: 80, maxZoom: 19, duration: 500 });
      });
    },
    clearParcel() {
      whenReady(() => setData([]));
    },
    showTransit(stops) {
      whenReady(() => {
        const src = map.getSource(TRANSIT_SOURCE) as maplibregl.GeoJSONSource | undefined;
        src?.setData({
          type: 'FeatureCollection',
          features: stops.map((s) => ({
            type: 'Feature',
            geometry: { type: 'Point', coordinates: [s.lon, s.lat] },
            properties: { name: s.name, kind: s.kind },
          })),
        } as never);
      });
    },
    setBase(layer) {
      whenReady(() => {
        map.setLayoutProperty('ign_plan', 'visibility', layer === 'plan' ? 'visible' : 'none');
        map.setLayoutProperty('ign_ortho', 'visibility', layer === 'ortho' ? 'visible' : 'none');
        map.setLayoutProperty('osm', 'visibility', layer === 'osm' ? 'visible' : 'none');
      });
    },
    showHistory(period, opacity) {
      whenReady(() => {
        if (map.getLayer(HISTORY)) map.removeLayer(HISTORY);
        if (map.getSource(HISTORY)) map.removeSource(HISTORY);
        if (!period) return;
        map.addSource(HISTORY, { type: 'raster', tiles: [periodTiles(period)], tileSize: 256, minzoom: 6, maxzoom: period.maxzoom, attribution: '© IGN Géoplateforme' });
        map.addLayer({ id: HISTORY, type: 'raster', source: HISTORY, paint: { 'raster-opacity': opacity } }, 'parcel-fill');
      });
    },
    fadeHistory(opacity) {
      whenReady(() => {
        if (map.getLayer(HISTORY)) map.setPaintProperty(HISTORY, 'raster-opacity', opacity);
      });
    },
    onPick(cb) {
      map.on('click', (e) => cb(e.lngLat.lng, e.lngLat.lat));
    },
    flyTo(lon, lat, zoom = 18) {
      whenReady(() => map.flyTo({ center: [lon, lat], zoom, duration: 600 }));
    },
  };
}
