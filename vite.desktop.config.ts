import { defineConfig } from 'vite';

// Bundles the two Node programs: the desktop window, the server alone (`npm start`), and shared on the lab's network (`npm run lab`).
export default defineConfig({
  build: {
    ssr: true,
    target: 'node24',
    outDir: 'dist-electron',
    rollupOptions: { input: { main: 'desktop/main.ts', start: 'server/start.ts', lab: 'server/lab-start.ts' }, external: ['electron'] },
  },
});
