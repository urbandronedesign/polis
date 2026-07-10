import { defineConfig } from 'vite';

// Local single-user app. A tiny dev proxy fronts the free authoritative APIs so
// the browser never hits CORS walls and we can cache/inspect responses.
export default defineConfig({
  server: {
    port: 5173,
    proxy: {
      // IGN API Carto — GPU (zoning) + cadastre
      '/api/apicarto': {
        target: 'https://apicarto.ign.fr',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/apicarto/, ''),
      },
      // BAN / IGN Géoplateforme geocoder
      '/api/geocode': {
        target: 'https://data.geopf.fr',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/geocode/, ''),
      },
      // Ollama local LLM
      '/api/ollama': {
        target: 'http://127.0.0.1:11434',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/ollama/, ''),
      },
      // IGN RGE ALTI altimetry (elevation/slope)
      '/api/alti': {
        target: 'https://data.geopf.fr',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/alti/, ''),
      },
      // Géorisques — natural/technological risks
      '/api/georisques': {
        target: 'https://georisques.gouv.fr',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/georisques/, ''),
      },
      // OSM Overpass — nearby transit stops (primary + fallback mirror)
      '/api/overpass': {
        target: 'https://overpass-api.de',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/overpass/, ''),
      },
      '/api/overpass-fallback': {
        target: 'https://overpass.kumi.systems',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/overpass-fallback/, ''),
      },
      // Open-Meteo — climate archive + air quality
      '/api/openmeteo-archive': {
        target: 'https://archive-api.open-meteo.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/openmeteo-archive/, ''),
      },
      '/api/openmeteo-air': {
        target: 'https://air-quality-api.open-meteo.com',
        changeOrigin: true,
        rewrite: (p) => p.replace(/^\/api\/openmeteo-air/, ''),
      },
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
