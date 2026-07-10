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
    },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
});
