import type { Plugin } from 'vite';
import { defineConfig } from 'vitest/config';
import { createApi } from './server/api';
import { cesiumAssets } from './server/cesiumAssets';
import { oddPath } from './server/oddPath';
import { sameSession } from './server/session';

// The local server's routes (/api), the same as in the desktop app: see server/api.ts.
function localApi(): Plugin {
  return {
    name: 'polis-api',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (!oddPath(req.url ?? '/')) return next();
        res.statusCode = 403;
        res.end();
      });
      const session = sameSession();
      server.middlewares.use(createApi(undefined, undefined, undefined, { session }));
      server.httpServer?.once('listening', () => {
        const at = server.httpServer!.address();
        if (at && typeof at === 'object') setTimeout(() => server.config.logger.info(`  \x1b[36m[Polis]\x1b[0m À ouvrir la première fois (marche une fois) : ${session.link(`localhost:${at.port}`)}`));
      });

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
    },
  };
}

export default defineConfig({
  plugins: [cesiumAssets(), localApi()],
  // Its wasm and worker are found by address: bundled ahead, the first .3dm opened would reload the page.
  optimizeDeps: { exclude: ['rhino3dm', '@sparkjsdev/spark'] },
  server: {
    port: 5173,
    // The first four are Vite's own. A working copy inside .claude must still be served.
    fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/*.docx', '**/graphify-out/**', ...(process.cwd().includes('.claude') ? [] : ['**/.claude/**'])] },
    // Working copies and built apps are not this app's source; watching an .exe being built stops the server.
    watch: { ignored: ['.claude', 'release'].map((d) => `${process.cwd().replace(/\\/g, '/')}/${d}/**`) },
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'server/**/*.test.ts', 'desktop/**/*.test.ts'],
    // Some tests compute sun and wind for real: 5 s is too short when every core is busy.
    testTimeout: 30_000,
  },
});
