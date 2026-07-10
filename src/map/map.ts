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
  setBase(layer: BaseLayer): void;
  onPick(cb: (lon: number, lat: number) => void): void;
  flyTo(lon: number, lat: number, zoom?: number): void;
}

const PARCEL_SOURCE = 'parcel';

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
