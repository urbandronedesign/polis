# Polis — Desktop 3D Spatial Studio

An offline-capable desktop workspace for site analysis and cinematic 3D visualization,
built on **Electron + CesiumJS**. Draw a geographic zone in 2D, switch to a high-fidelity
3D view with Google Photorealistic 3D Tiles, analyze the site (sun, air quality, vegetation,
traffic, terrain), drop in local 3D models, and render 4K stills and cinematic video —
entirely offline thanks to a local tile-caching layer.

> **Status:** 🚧 Pre-development. This is the planning/skeleton commit — see [`plan.md`](./plan.md)
> for the full architecture and milestone roadmap. Application code lands in Milestone 0.

## What it does

- **2D zone planner** → `Shift`+drag a bounding box on a lightweight offline map.
- **3D masked view** → morph to a 3D globe, load Google Photorealistic 3D Tiles clipped to the zone.
- **Offline tile cache** → an Electron `protocol.handle` interceptor caches all tiles to disk
  (SQLite index + flat binary chunks), so a seeded zone renders with zero network calls and no repeat API billing.
- **Local asset drop** → drag `.glb` / `.ply` (3DGS) models onto the scene; raycast places them on the tileset surface.
- **Site Analysis** → sun/shadow study, air quality & pollution, weather & wind, vegetation
  (land cover + NDVI), traffic, and terrain — aggregated into an exportable **Site Report** with diagrams.
- **4K render** → offscreen still export + deterministic frame-by-frame cinematic video (FFmpeg),
  waiting for every tile to load per frame so nothing ships blurry.

## Tech stack

| Layer | Choice |
|---|---|
| Renderer | React 18 + TypeScript, CesiumJS, Tailwind CSS, Zustand |
| Desktop shell | Electron (TypeScript main + typed preload bridge) |
| Build | electron-vite |
| Cache | better-sqlite3 + disk chunk store under `userData` |
| Video | fluent-ffmpeg (bundled ffmpeg-static) |
| Packaging | electron-builder (Windows-first) |

## Getting started

> Application scaffold is not committed yet (Milestone 0). Once it lands:

```bash
git clone https://github.com/urbandronedesign/polis.git
cd polis
cp .env.example .env      # then add your CESIUM_ION_TOKEN
npm install
npm run dev
```

## Configuration

All secrets live in a git-ignored `.env` in development (see [`.env.example`](./.env.example))
and are stored encrypted via Electron `safeStorage` (Windows DPAPI) in production. **No key is
ever hardcoded or shipped in the renderer bundle.** Only the Cesium ion token reaches the
renderer at runtime (CesiumJS requires it client-side); all other provider keys stay in the main process.

Get a Cesium ion token at <https://ion.cesium.com/tokens>.

## Documentation

- [`plan.md`](./plan.md) — architecture, milestone roadmap, secrets strategy, free-data catalog, site-analysis design.

## License

Proprietary — © 2026 urbandronedesign. All rights reserved. See [`LICENSE`](./LICENSE).
