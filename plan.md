# Polis — Project Plan

Desktop 3D Spatial Studio (Electron + CesiumJS). This document is the source-of-truth
architecture and roadmap. Stack decisions: **TypeScript + electron-vite**, **MVP-first**,
**Windows-first** (cross-platform-ready).

---

## 1. Architecture

Three decoupled layers:

- **Renderer (UI + 3D):** React 18 + TypeScript, CesiumJS (ESM), Tailwind CSS, Zustand for
  app state (keeps camera/asset/track state out of the WebGL render loop). Vite + HMR.
- **Main (native shell):** Electron main process — owns the window, the `protocol.handle`
  tile-cache interceptor, SQLite index, secrets vault, file dialogs, and FFmpeg.
- **Preload bridge:** a typed `contextBridge` API (`window.studio.*`) exposing a minimal,
  explicit IPC surface. Security is scoped deliberately — no blanket `webSecurity:false`.

```
polis/
  electron.vite.config.ts        # main / preload / renderer targets
  electron-builder.yml           # packaging (Windows NSIS first)
  resources/                     # bundled ffmpeg, offline NaturalEarthII imagery
  src/
    main/
      index.ts                   # app lifecycle, BrowserWindow
      secrets/{vault,keys}.ts    # safeStorage (DPAPI) + dev .env loader
      cache/{interceptor,store,hash}.ts   # protocol.handle reverse-proxy + SQLite/disk
      context/                   # site-analysis providers (§4)
        provider.ts solar.ts airQuality.ts weather.ts vegetation.ts
        traffic.ts pois.ts elevation.ts report.ts
      render/{stillExport,videoPipeline}.ts   # 4K stills + FFmpeg video
      ipc/handlers.ts
    preload/index.ts             # contextBridge: window.studio API
    renderer/
      cesium/                    # Viewer + hooks (bbox, morph, drop, tracks, solar, layers)
      diagrams/                  # SVG generators: sunPath windRose ndviSeries landCover ...
      ui/{Dock, panels/*}        # collapsible accordion dock
      state/store.ts             # Zustand
    shared/{ipc-contract,types}.ts   # single source of truth for IPC + domain types
```

**Reuse Cesium built-ins** (don't hand-roll): `Rectangle`, `Cartographic`, `Cartesian2/3`,
`ScreenSpaceEventHandler`, `scene.morphTo3D`, `ClippingPolygonCollection`, `Cesium3DTileset`,
`Model`, `scene.pickPosition`, `viewer.resize`, `scene.globe.tilesLoaded`, `CatmullRomSpline`,
`HeadingPitchRoll`/`Quaternion`, `SunLight`, `sampleTerrainMostDetailed`.
Libraries: `better-sqlite3`, `fluent-ffmpeg` + `ffmpeg-static`, `zustand`, `electron-vite`,
`electron-builder`, `suncalc`, `d3`.

---

## 2. Roadmap (MVP-first milestones)

Each milestone is independently demoable; gate on the verification in §6.

- **M0 — Scaffold & shell.** electron-vite + TS + Tailwind; Cesium `Viewer` in `SCENE2D` with
  bundled offline NaturalEarthII (no startup network calls); typed preload bridge + IPC ping;
  secrets layer (§3); electron-builder Windows smoke test.
- **M1 — 2D planner → 3D masked swap.** `Shift`+drag bounding box → Confirm freezes `{W,S,E,N}`;
  `morphTo3D` + fly-to; Google Photorealistic 3D Tiles clipped via `ClippingPolygonCollection`;
  API-config panel validates the ion token (amber→green, auto-collapse).
- **M2 — Native cache gatekeeper (core differentiator).** `protocol.handle` interceptor; URL→md5
  hash; SQLite metadata index + flat binary chunks under `userData`. Cache hit → stream from disk;
  miss → Online-Seeding downloads+persists, Offline drops a controlled 404.
- **M3 — Drag-and-drop local assets.** HTML5 drop + overlay; `webUtils.getPathForFile`;
  `scene.pickPosition` → `Cartesian3`; mount `Model` from local path; Asset Inspector
  (X/Y/Z, Heading/Pitch/Roll, per-asset Max SSE).
- **M4 — 4K still export.** `preserveDrawingBuffer:true`; resize to 3840×2160 → `viewer.resize()`
  (forces high-LOD reload from cache) → read framebuffer → IPC → `fs.writeFile` via Save dialog →
  restore UI. Presets 1080p/1440p/4K.
- **M5 — Cinematic video pipeline.** Camera presets → timeline keyframes; `CatmullRomSpline`
  positions + quaternion slerp; deterministic per-frame loop **awaiting `scene.globe.tilesLoaded`**
  → capture → `frame_%04d.png` → `fluent-ffmpeg` compile
  (`-c:v libx264 -crf 15 -pix_fmt yuv420p`) → scrub temp.
- **M6 — Location Context Intelligence (Site Analysis).**
  6a solar study · 6b environment (air/weather) · 6c traffic/POIs · 6d vegetation/terrain ·
  6e diagrams engine · 6f Site Report. See §4.

---

## 3. Secrets & API key management

An Electron renderer bundle is **not** a secret. Strategy keeps every key out of source control
and out of the renderer wherever possible.

- **Dev:** git-ignored `.env` loaded **only in main**; committed `.env.example` documents every var.
- **Prod:** keys entered in-app → encrypted with Electron **`safeStorage`** (Windows **DPAPI**),
  persisted under `userData`. Never logged, never in the bundle, never in the cache.
- **Keys stay in main:** context providers (§4) run in main — renderer asks over IPC, main injects
  the key, calls the API, caches the result. **Exception:** the Cesium ion token (CesiumJS needs it
  client-side) is injected at runtime into renderer memory, never hardcoded; and since tiles route
  through the offline cache, a seeded zone no longer needs it.

---

## 4. Location Context Intelligence (Site Analysis)

For the chosen zone, gather and visualize real-world context and roll it into an exportable
**Site Report**. Every source implements one `ContextProvider` interface and reuses the Phase-3
cache (billed once, works offline).

### Free data provider catalog (researched 2026)
✅ no key · 🔑 free key · 🔑↕ free key + rate limit

**Weather / climate / historical**
- **Open-Meteo** — temp/wind/precip/cloud; ERA5 history **from 1940**; ✅ ~10k req/day.
- **NASA POWER** — 300+ solar-irradiance + meteorology params; meteo from 1981, solar from 1984; ✅ no restrictions (best for solar-PV & climate normals).
- **NOAA/NWS** — deep US climatology; ✅ US-only fallback.

**Air quality / pollution**
- **Open-Meteo Air Quality** — PM2.5/PM10/NO₂/SO₂/O₃/CO + AQI, real-time & historical; ✅ no key.
- **OpenAQ** — measured ground-station data; 🔑↕.

**Vegetation / land cover / satellite**
- **ESA WorldCover** — 11-class global land cover @ **10 m** (Tree cover, Grassland, Built-up, Water…); ✅ CC-BY-4.0.
- **Copernicus / Sentinel Hub** — Sentinel-2 **NDVI** time series via Statistical API; 🔑 free tier. (Or compute NDVI from **free Sentinel-2 on AWS**.)
- **OSM Overpass** — greenspace/land-use polygons (parks, woods, grass); ✅ no key.

**Elevation / terrain**
- **Cesium World Terrain** (ion token) — in-app slope/aspect/shadows via `sampleTerrainMostDetailed`.
- **OpenTopography** — Copernicus GLO-30 / SRTM / ALOS DEM export; 🔑↕ 250/day.

**Traffic (only keyed layer)**
- **TomTom Traffic Flow** / **HERE** — congestion/speed; 🔑 free tier.

### Solar study (highest value, no external dependency)
Cesium `SunLight` + `viewer.clock` + **SunCalc** → shadow study animation, daily solar-exposure
hours per placed asset/surface, seasonal comparison. Reuses the M5 clock/spline machinery.

### Vegetation strategy
1. **Categorical:** clip ESA WorldCover to the zone → % tree/grass/built-up/water; drape as overlay.
2. **Quantitative:** Sentinel-2 NDVI value + seasonal time series; cross-check OSM greenspace.

### Diagrams toolkit (`renderer/diagrams/`, SVG-first)
Sun-path chart, wind rose, NDVI/green-cover time series, land-cover pie/bar, elevation profile +
slope, climate normals, AQI/pollutant series. Built with **D3 / Plotly** following the project's
dataviz conventions; embedded in dock **Section F** and baked into the Site Report; dense map
overlays via **deck.gl** over Cesium when needed.

### Site Report
`context/report.ts` aggregates active layers + diagrams into an exportable **markdown/PDF**
(dominant wind, mean AQI, peak-hour congestion, sunlight hours, land-cover breakdown, terrain
summary, nearby amenities), via the same Save-dialog + `fs` path as still export.

---

## 5. Key risks & mitigations

1. **`protocol.handle` vs Cesium's request pipeline** — verify the interceptor catches all tile
   transports (fetch/XHR/workers); fallback = Cesium `Resource` proxy hooks. *(Spike in M2.)*
2. **3D Gaussian Splatting** — vanilla CesiumJS has no native 3DGS renderer; `.ply` splats likely
   need a splat layer or conversion. **Confirm scope before M3.**
3. **`pickPosition` accuracy** — requires depth-test against tiles enabled; validate on real Google tiles.
4. **4K offscreen capture** — memory/GPU limits on low-end Windows; test resize→capture→restore early.
5. **FFmpeg packaging** — bundle `ffmpeg-static` and resolve its path in the packaged app.
6. **Secret leakage** — audit that no key appears in the renderer bundle/logs/SQLite; check
   `safeStorage.isEncryptionAvailable()` on target Windows.
7. **Provider rate limits / TOS** — respect free-tier limits + attribution; cache mitigates, add backoff.

---

## 6. Verification (end-to-end, per milestone)

- **M0** — `npm run dev` opens the window; 2D globe renders offline with zero commercial network
  requests (DevTools Network); IPC ping round-trips.
- **M1** — Shift+drag draws a live box; Confirm morphs to 3D and Google tiles render only inside the clip polygon.
- **M2** — seed a zone online, enable Offline, restart → same zone renders fully from disk with no
  outbound tile requests; inspect SQLite index + `userData` chunks.
- **M3** — drag a local `.glb`/`.ply` → mounts at cursor ground position; transform + SSE sliders work live.
- **M4** — export → a true 3840×2160 PNG lands via Save dialog; UI restores cleanly.
- **M5** — 8s @ 60fps clip → 480 sharp frames compile to a playable MP4; temp frames cleaned up.
- **M6** — scrub the clock and watch shadows track the sun; toggle Air/Weather/Traffic/Vegetation
  layers; export a Site Report with populated data + diagrams; re-run offline from cache.
- **Secrets** — grep the built renderer bundle for token strings → zero hits.

Run each milestone via `npm run dev` and a packaged `electron-builder` build before calling it done.

---

## 7. Open items

- **3DGS scope** (risk #2): native splat rendering vs glTF/point-cloud proxies.
- **`file://` relaxation** vs routing local assets through the custom protocol scheme (preferred).
- **Keyed layers:** confirm TomTom traffic, Sentinel Hub NDVI (vs free AWS compute), OpenTopography
  (vs Cesium terrain). Free/keyless core = Open-Meteo, NASA POWER, ESA WorldCover, OSM, computed solar.
- **Extra domains?** noise, flood/hazard, demographics, solar-PV yield (NASA POWER already supplies irradiance).
