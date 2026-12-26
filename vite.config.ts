import { cesiumAssets } from './server/cesiumAssets';
import { defineConfig, type Plugin } from 'vite';
import { BadRequest, getReglementPdf, parseReglementRequest } from './server/gpuArchive';

// Dev middleware: fetch an arbitrary document URL server-side and stream it back
// with permissive CORS. Lets the browser pull PLU règlement PDFs/HTML from any
// commune/GPU host (which don't send CORS headers). Dev-only, single-user.
function docFetchProxy(): Plugin {
  return {
    name: 'polis-doc-fetch',
    configureServer(server) {
      // Non-blocking Ollama presence check on startup — tells the user on THIS
      // machine whether the local LLM is ready for rule extraction / brief review.
      void (async () => {
        try {
          const r = await fetch('http://127.0.0.1:11434/api/tags', { signal: AbortSignal.timeout(3000) });
          if (r.ok) {
            const models = (((await r.json()) as { models?: { name: string }[] }).models ?? []).map((m) => m.name);
            server.config.logger.info(
              `  \x1b[36m[Polis]\x1b[0m Ollama: running — ${models.length ? models.join(', ') : 'no models yet (ollama pull gemma3:4b)'}`,
            );
          } else throw new Error();
        } catch {
          server.config.logger.warn(
            '  \x1b[33m[Polis]\x1b[0m Ollama not detected — rule extraction is disabled until you install/start it ' +
              '(https://ollama.com/download). Run `npm run check:ollama` for details.',
          );
        }
      })();

      // The règlement PDF of a GPU document: ?gpuDocId, plus &partition &nomfic
      // (from the zone) to read its file directly instead of the PLU archive.
      server.middlewares.use('/api/gpu-reglement', async (req, res) => {
        try {
          const query = new URL(req.originalUrl ?? req.url ?? '', 'http://localhost').searchParams;
          const { pdf, filename } = await getReglementPdf(parseReglementRequest(query));
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/pdf');
          res.setHeader('X-Reglement-Filename', encodeURIComponent(filename));
          res.setHeader('Access-Control-Allow-Origin', '*');
          res.end(pdf);
        } catch (e) {
          res.statusCode = e instanceof BadRequest ? 400 : 502;
          res.end('gpu-reglement: ' + (e as Error).message);
        }
      });

      server.middlewares.use('/api/fetch', async (req, res) => {
        try {
          const full = req.originalUrl ?? req.url ?? '';
          const target = new URL(full, 'http://localhost').searchParams.get('url');
          if (!target || !/^https?:\/\//i.test(target)) {
            res.statusCode = 400;
            res.end('missing or invalid ?url');
            return;
          }
          const upstream = await fetch(target, {
            headers: { 'User-Agent': 'Mozilla/5.0' },
            redirect: 'follow',
          });
          res.statusCode = upstream.status;
          res.setHeader('Access-Control-Allow-Origin', '*');
          const ct = upstream.headers.get('content-type');
          if (ct) res.setHeader('Content-Type', ct);
          res.end(Buffer.from(await upstream.arrayBuffer()));
        } catch (e) {
          res.statusCode = 502;
          res.end('fetch failed: ' + (e as Error).message);
        }
      });
    },
  };
}

// Local single-user app. A tiny dev proxy fronts the free authoritative APIs so
// the browser never hits CORS walls and we can cache/inspect responses.
export default defineConfig({
  plugins: [cesiumAssets(), docFetchProxy()],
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
    include: ['src/**/*.test.ts', 'server/**/*.test.ts'],
  },
});
