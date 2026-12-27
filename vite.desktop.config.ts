import { defineConfig } from 'vite';

// Bundles the two Node programs: the desktop window, and the server alone (`npm start`).
export default defineConfig({
  build: {
    ssr: true,
    target: 'node24',
    outDir: 'dist-electron',
    rollupOptions: { input: { main: 'desktop/main.ts', start: 'server/start.ts' }, external: ['electron'] },
  },
});
