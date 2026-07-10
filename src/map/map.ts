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

export interface TransitPoint {
  name: string;
  kind: string;
  lon: number;
  lat: number;
}

// IGN Géoplateforme WMTS (keyless public layers) + OSM fallback.
const IGN_PLAN =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
  '&LAYER=GEOGRAPHICALGRIDSYSTEMS.PLANIGNV2&STYLE=normal&TILEMATRIXSET=PM' +
  '&FORMAT=image/png&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
const IGN_ORTHO =
  'https://data.geopf.fr/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0' +
  '&LAYER=ORTHOIMAGERY.ORTHOPHOTOS&STYLE=normal&TILEMATRIXSET=PM' +
  '&FORMAT=image/jpeg&TILEMATRIX={z}&TILEROW={y}&TILECOL={x}';
const OSM = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';

function baseStyle(): StyleSpecification {
  return {
    version: 8,
    sources: {
      ign_plan: { type: 'raster', tiles: [IGN_PLAN], tileSize: 256, attribution: '© IGN Géoplateforme', maxzoom: 19 },
      ign_ortho: { type: 'raster', tiles: [IGN_ORTHO], tileSize: 256, attribution: '© IGN Géoplateforme', maxzoom: 20 },
      osm: { type: 'raster', tiles: [OSM], tileSize: 256, attribution: '© OpenStreetMap', maxzoom: 19 },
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
  onPick(cb: (lon: number, lat: number) => void): void;
  flyTo(lon: number, lat: number, zoom?: number): void;
}

const PARCEL_SOURCE = 'parcel';
const TRANSIT_SOURCE = 'transit';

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
    map.addLayer({
      id: 'transit-label',
      type: 'symbol',
      source: TRANSIT_SOURCE,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': 10,
        'text-offset': [0, 1.1],
        'text-anchor': 'top',
      },
      paint: { 'text-color': '#615C4D', 'text-halo-color': '#FCFBF8', 'text-halo-width': 1.2 },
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
    onPick(cb) {
      map.on('click', (e) => cb(e.lngLat.lng, e.lngLat.lat));
    },
    flyTo(lon, lat, zoom = 18) {
      whenReady(() => map.flyTo({ center: [lon, lat], zoom, duration: 600 }));
    },
  };
}
