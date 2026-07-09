# Polis — Project Plan (Desktop 3D Spatial Studio · Electron + CesiumJS)

## Context

Greenfield build. The design brief (`Cesium 3d tile app.docx`, kept locally) specifies a
**desktop 3D spatial workspace** that lets a user:
1. Draw a geographic project zone in a lightweight 2D map.
2. Morph into a 3D globe view with Google Photorealistic 3D Tiles, masked to that zone via a clipping polygon.
3. Cache all tile/asset network traffic locally through an Electron network interceptor, so the app runs offline and avoids repeat API billing.
4. Drag-and-drop local 3D Gaussian Splatting (`.ply`) / glTF models onto the tileset surface via raycasting.
5. Compose camera view presets and render **4K stills** and **deterministic frame-by-frame 4K cinematic video** (FFmpeg), waiting for tiles to fully load per frame so no blurry/un-cached geometry ships.

The intended outcome is a **build roadmap**: how to scaffold the app and deliver the subsystems as
shippable milestones, on a **TypeScript + electron-vite** stack, **Windows-first**, cross-platform-ready.

**Scope expansion:** beyond visualization, the app is a **deep site-analysis tool** structured
around the professional architect's workflow (per archisoup's site-analysis framework: desktop study
→ field work → synthesis, across ~14 factor categories — see §5). A **local agentic intelligence
layer** (§6) drives this: an **open-weights vision model (Gemma 4, Apache 2.0) served locally via
Ollama** — no cloud, no per-token cost, fully private and offline — orchestrates the data providers,
reasons over multimodal evidence (maps, satellite, site photos, 3D captures), and produces an
**Opportunities & Constraints** report with annotated diagrams. A **PLU Rule Engine** (§5.1) extracts
authoritative French planning rules under a hard legal-trust contract.

This plan is an implementation roadmap, not code. Every file below is **new**.

---

## Project Workflow — the guided stepper (the app's spine)

Everything below serves one end-to-end design journey. The UI presents it as a persistent
**stage stepper**; the order is guided, but any completed stage stays revisitable so the user can
**iterate** (the core loop is Massing ⟲ 3D ⟲ Impact). A **Project** is the saved unit that carries
the zone, dossier, massing, and reports across stages.

```
 ┌── 1. LOCATE & ZONE ─────────────────────────────────────────────────────┐
 │   Draw the zone → morph to context → run the PLU Rule Engine (§5.1) →    │
 │   derive the BUILDABLE ENVELOPE (setbacks, max height, FAR/coverage).    │
 └───────────────┬─────────────────────────────────────────────────────────┘
                 ▼
 ┌── 2. SITE ANALYSIS ─────────────────────────────────────────────────────┐
 │   Agent runs the 14-factor desktop study → SiteDossier + Opportunities   │
 │   & Constraints (baseline, no building yet).                             │
 └───────────────┬─────────────────────────────────────────────────────────┘
                 ▼
 ┌── 3. MASSING / DESIGN ◀──────────────────────────┐  (draw footprint →    │
 │   Draw+extrude massing, OR import a real building │   extrude; OR import  │
 │   (Rhino .3dm / Revit-via-IFC) auto-geolocated;   │   .3dm/.ifc, auto-    │
 │   live coverage/FAR/height vs envelope. (§8.5)    │   georeference)       │
 └───────────────┬──────────────────────────────────┘                       │
                 ▼                                                            │
 ┌── 4. 3D CONTEXT ─────────────────────────────────┐   iterate loop        │
 │   See massing in full 3D with Photorealistic     │   (refine massing,    │
 │   tiles + placed assets; walk/orbit.             │    re-check impact)    │
 └───────────────┬──────────────────────────────────┘                       │
                 ▼                                                            │
 ┌── 5. IMPACT ANALYSIS (design-aware re-run) ──────┐                        │
 │   Same engine, now WITH the massing: shadow/     │────────────────────────┘
 │   right-to-light, views & overlooking, zoning    │
 │   compliance, solar/energy & wind → ImpactReport.│
 └───────────────┬──────────────────────────────────┘
                 ▼
 ┌── 6. PRESENTATION ──────────────────────────────────────────────────────┐
 │   Camera presets → 4K stills + cinematic video (M4/M5) + final combined  │
 │   Site + Design report (dossier + massing + impact).                     │
 └─────────────────────────────────────────────────────────────────────────┘
```

| Stage | User does | Powered by | Produces |
|---|---|---|---|
| **1 Locate & Zone** | draw zone, confirm; run the PLU Rule Engine | M1 + PLU engine (§5.1, M7.5) | `BoundingBox`, cited PLU rules, `ZoningEnvelope` |
| **2 Site Analysis** | one-click "Analyze Site" | agent (§6) + providers (§4/§5) | `SiteDossier`, Opportunities/Constraints |
| **3 Massing / Design** | draw+extrude **or** import a real building | Massing tool (M8) · CAD/BIM import (M8.5) | `MassingVolume[]` / `ImportedModel` + live compliance |
| **4 3D Context** | orbit/inspect in 3D | M1 tiles + M3 assets | design-in-context view |
| **5 Impact Analysis** | run design-aware analysis | Impact engine (M9) + agent | `ImpactReport` (4 dimensions) |
| **6 Presentation** | set views, render, export | M4 stills + M5 video + report | images, video, combined PDF |

**Build order ≠ runtime order.** The milestones (§2) build capabilities bottom-up; the stepper
(assembled in **M10**) wires the finished stages into this journey. Stage 5 feeds back into Stage 3.

---

## 1. Target Architecture & Tech Stack

Three decoupled layers (per the blueprint):

- **Renderer (UI + 3D):** React 18 + TypeScript, CesiumJS (ESM), Tailwind CSS, Zustand for app state (keeps camera/asset/track state out of the WebGL render loop). Vite dev server with HMR.
- **Main (native shell):** Electron main process (TypeScript). Owns the window, the `protocol.handle` cache interceptor, SQLite index, file dialogs, and FFmpeg invocation.
- **Preload bridge:** A typed `contextBridge` API (`window.studio.*`) exposing a *minimal, explicit* IPC surface. **Do not** blanket-disable security; scope `webSecurity` and file access deliberately (see §7).

### Proposed repository layout

```
polis/
  package.json
  electron.vite.config.ts        # electron-vite: main / preload / renderer targets
  tsconfig.json (+ per-target)
  tailwind.config.ts
  electron-builder.yml           # packaging (Windows NSIS first)
  resources/                     # bundled ffmpeg binary, offline NaturalEarthII assets
  src/
    main/
      index.ts                   # app lifecycle, BrowserWindow
      secrets/
        vault.ts                 # safeStorage (Windows DPAPI) encrypt/decrypt of keys
        keys.ts                  # dev .env loader + prod vault; single source for tokens
      cache/
        interceptor.ts           # protocol.handle reverse-proxy (Phase 3)
        store.ts                 # better-sqlite3 index + disk chunk store
        hash.ts                  # URL -> md5 signature
      context/                   # Deep Site Analysis providers (§4, §5)
        provider.ts              # ContextProvider interface + registry
        solar.ts                 # computed sun path / shadows / exposure (no key)
        airQuality.ts            # Open-Meteo Air Quality / OpenAQ (pollution, AQI)
        weather.ts               # Open-Meteo + NASA POWER climate/wind/solar history (no key)
        vegetation.ts            # ESA WorldCover land cover + Sentinel-2 NDVI + OSM greenspace
        traffic.ts               # "Traffic by time": TomTom Traffic Stats typical congestion by hour×day (§12)
        transit.ts               # FR public transport (transport.data.gouv.fr): GTFS stops/routes; OSM fallback (§5)
        transitFeeds.ts          # auto-pick: catalog API -> feeds whose coverage intersects the zone (§4.1)
        transitRealtime.ts       # LIVE GTFS-RT / SIRI: vehicle positions, arrivals, alerts — polled (§4.1)
        pois.ts                  # OSM Overpass amenities/land-use (no key)
        buildings.ts             # OSM/3D-tiles neighbor footprints: heights, uses, sightlines (§5)
        access.ts                # OSM roads/paths: vehicle + pedestrian access & circulation (§5)
        elevation.ts             # Cesium sampleTerrain / OpenTopography / IGN RGE ALTI + LiDAR HD
        hydrology.ts             # OSM water + flood/hazard layers (§5)
        ecology.ts               # Protected Planet (WDPA) protected areas / designations (§5)
        zoning.ts                # pluggable zoning adapter; FR adapter = IGN API Carto GPU (§5)
        viewshed.ts             # Cesium-based visibility: views out / views in (§5)
        osm.ts                   # shared OSM backbone: Overpass client + optional OSM raster base map
        ign.ts                   # IGN Géoplateforme (data.geopf.fr) + API Carto — FR authoritative data
        report.ts                # aggregate -> Site Report (markdown/PDF)
      plu/                       # PLU Rule Engine & Legal-Trust Contract (§5.1, FR-first)
        fetch.ts                 # API Carto GPU: zone-urba, prescriptions, SUP, document ref @ parcel
        documents.ts             # locate + download the official règlement (SRU XML or PDF) from GPU
        sru.ts                   # parse machine-readable règlement XML (reglementPLU.xsd) — Tier A
        extract.ts               # grounded extraction from règlement PDF via local model — Tier B
        rules.ts                 # PluRule schema + validator: NO source quote ⇒ value = 'undetermined'
        envelope.ts              # confirmed rules -> ZoningEnvelope (feeds massing M8)
        trust.ts                 # tier tagging, provenance, disclaimers, version pinning
      agent/                     # Local Agentic Intelligence Layer (§6)
        orchestrator.ts          # plans + runs the site-analysis workflow (autonomous + chat)
        client.ts                # OpenAI-compatible client -> local Ollama endpoint
        tools.ts                 # tool schemas exposing context providers + Cesium capture to the model
        vision.ts                # feed site photos / 4K captures / satellite tiles to the VLM
        rag/                     # local retrieval over the assembled site dossier
          index.ts               # embed + store dossier chunks (SQLite vector)
        prompts/                 # system prompts: desktop-study, synthesis, opportunities/constraints
      sidecar/                   # managed local model server (§6)
        ollama.ts                # detect/install/start Ollama, pull Gemma 4, health checks
      import/                    # CAD/BIM import & georeferencing (§8.5) — runs in a worker
        rhino.ts                 # parse .3dm via rhino3dm: meshes, layers, units, EarthAnchorPoint
        ifc.ts                   # parse .ifc via web-ifc: geometry + BIM (levels, spaces/areas, elements)
        georef.ts                # embedded georef (Rhino anchor / IFC IfcSite+IfcMapConversion+CRS) -> ENU/ECEF
        bim.ts                   # normalize BIM metadata -> BimModel (levels, spaces, elements, materials)
        toGltf.ts                # meshes -> Cesium Model/glTF; decimate / 3D-Tiles for heavy models
      render/
        stillExport.ts           # 4K framebuffer -> fs (Phase 4)
        videoPipeline.ts         # frame receiver + fluent-ffmpeg compile (Phase 5)
      ipc/handlers.ts            # typed ipcMain.handle registrations
    preload/
      index.ts                   # contextBridge: window.studio API
    renderer/
      main.tsx / App.tsx
      cesium/
        Viewer.tsx               # Cesium Viewer lifecycle, canvas
        useBoundingBox.ts        # Phase 1 shift+drag rectangle draw
        useSceneMorph.ts         # Phase 2 morphTo3D + clipping polygon
        useDropImport.ts         # Phase 4 drag/drop + raycast placement
        useCameraTracks.ts       # camera presets + Catmull-Rom spline
        useSolarStudy.ts         # clock-driven sun path + shadow toggle (§4)
        useContextLayers.ts      # render AQI/traffic/POI/NDVI/land-cover overlays as primitives
        useLiveTransit.ts        # animate real-time vehicles (deck.gl over Cesium) + live arrivals (§4.1)
      massing/                   # Stage 3 — draft building volumes (M8)
        useMassingDraw.ts        # sketch footprint on terrain → extrude to height
        MassingVolume.ts         # editable extruded-polygon primitive + transform gizmo
        envelope.ts              # buildable envelope from ZoningEnvelope (setbacks/height/FAR)
        compliance.ts            # live coverage/FAR/height checks -> advisory warnings
      impact/                    # Stage 5 — design-aware analysis (M9)
        useImpactStudy.ts        # shadow/right-to-light + viewshed/overlooking on massing (Cesium)
        solarWind.ts             # solar gain on facades/roof + wind exposure around massing
      import/                    # Stage 3 alt — import & place real buildings (§8.5)
        useModelImport.ts        # open/drop .3dm/.ifc → parse (worker) → georef or interactive place
        ImportInspector.tsx      # georef status, base point/rotation/elevation/units + BIM tree browser
      diagrams/                  # SVG diagram generators (D3/Plotly) for dock + report (§4, §5)
        {sunPath,windRose,ndviSeries,landCover,elevationProfile,climate}.tsx
        {accessCirculation,viewshed,transit,hazards,constraintsMap}.tsx  # §5 categories
        {complianceGauge,shadowImpact,overlooking}.tsx                    # Stage 5 impact
      ui/
        Dock.tsx                 # collapsible accordion sidebar
        Stepper.tsx              # persistent stage stepper (Zone→…→Present), free revisit (M10)
        panels/{ApiConfig,Location,AssetInspector,CameraManager,Sequencer,SiteAnalysis}.tsx
        panels/{AgentConsole,SiteChat,ModelSettings}.tsx   # §6 agentic layer UI
        panels/{MassingPanel,ImpactPanel}.tsx              # Stage 3 & 5 UI
      state/store.ts             # Zustand: project, stage, zone, envelope, massing, assets,
                                 #   tracks, mode, cache, dossier, impact, agent status
    shared/
      ipc-contract.ts            # shared TS types for every IPC channel
      types.ts                   # BoundingBox, Asset, CameraPreset, RenderJob, ContextLayer,
                                 #   SiteFactor, SiteDossier, SiteReport, AgentTask, ModelConfig,
                                 #   Project, ProjectStage, ZoningEnvelope, MassingVolume, ImpactReport,
                                 #   PluDocumentRef, PluRule (value|'undetermined' + source), LegalTier, Servitude,
                                 #   ImportedModel, GeoAnchor, CrsRef, Units, BimModel/BimLevel/BimSpace/BimElement
```

**Reused / standard building blocks (adopt, don't hand-roll):**
- Cesium built-ins: `Rectangle`, `Cartographic`, `Cartesian2/3`, `ScreenSpaceEventHandler`, `scene.morphTo3D`, `ClippingPolygonCollection`, `Cesium3DTileset`, `Model`, `scene.pickPosition`, `viewer.resize`, `scene.globe.tilesLoaded`, `CatmullRomSpline`, `Quaternion`/`HeadingPitchRoll`.
- Libraries: `better-sqlite3` (+ `sqlite-vec` for RAG), `fluent-ffmpeg` + `ffmpeg-static` (bundled binary), `electron-vite`, `electron-builder`, `zustand`, `openai` (SDK pointed at the local Ollama OpenAI-compatible endpoint), `gtfs-realtime-bindings` (decode GTFS-RT protobuf), `deck.gl` (animated real-time overlays over Cesium), `rhino3dm` (.3dm parse + EarthAnchorPoint), `web-ifc` (.ifc parse + georef + BIM), `proj4` (CRS transforms, e.g. Lambert-93 EPSG:2154 → WGS84).
- Local inference: **Ollama** managed as a sidecar (OpenAI-compatible API on `127.0.0.1:11434`); default open-weights model **Gemma 4 26B A4B** (vision + native function calling, Apache 2.0).

---

## 2. Delivery Roadmap (MVP-first milestones)

Each milestone is independently demoable. Gate progression on the verification in §10.

### Milestone 0 — Scaffold & shell
- `npm create @electron-vite`-style scaffold; wire TypeScript, Tailwind, ESLint.
- Boot a Cesium `Viewer` in `SCENE2D` with bundled offline `NaturalEarthII` imagery (no commercial network calls at startup).
- Establish the typed preload bridge + one round-trip IPC ping to prove main↔renderer wiring.
- Packaging smoke test with electron-builder (Windows NSIS).

### Milestone 1 — Phase 1+2: 2D planner → 3D masked swap
- `useBoundingBox`: `Shift`+drag on canvas maps `Cartesian2`→`Cartographic`, live-updates a rectangle entity; "Confirm Zone" freezes `{west,south,east,north}` into Zustand.
- Location panel shows live W/S/E/N readout; Reset Boundary returns to Phase 1.
- `useSceneMorph`: `morphTo3D`, fly camera into the zone, instance Google Photorealistic 3D Tiles, apply `ClippingPolygonCollection` from the drawn coords (GPU-culls everything outside).
- API Config panel: masked Cesium ion token field + Offline toggle; amber state disables map until token validates, then auto-collapses.

### Milestone 2 — Phase 3: Native cache gatekeeper (the core differentiator)
- `protocol.handle` interceptor over Cesium/Google tile requests.
- `hash.ts`: normalize URL → md5. `store.ts`: SQLite metadata index + flat binary chunks (`.glb/.b3dm/.gltf/.ply`) under `app.getPath('userData')`.
- **Cache hit** → stream file from disk as array buffer (no network). **Cache miss**: *Online Seeding* → download, persist, resolve; *Offline* → controlled 404 to prevent unbudgeted API hits.

### Milestone 3 — Phase 4: Drag-and-drop local asset placement
- `useDropImport`: HTML5 drag events + full-window drop overlay; extract absolute OS path from the Electron `File` (`webUtils.getPathForFile`).
- Raycast: `scene.pickPosition` at drop pixel → `Cartesian3` world position on the tileset.
- Mount `Model` from `file://…` at that position. Asset Inspector: translation (X/Y/Z), Heading/Pitch/Roll sliders, per-asset Max SSE slider.

### Milestone 4 — Phase 4 (§4 of doc): 4K still export
- Init WebGL with `preserveDrawingBuffer: true`.
- On export: freeze UI → resize canvas/container to 3840×2160 → `viewer.resize()` (forces high-LOD SSE reload from cache) → read framebuffer → send base64 over IPC → main writes PNG via Save dialog + `fs.writeFile` → restore UI. Resolution presets 1080p/1440p/4K.

### Milestone 5 — Phase 5: Deterministic cinematic video pipeline
- Camera Manager: `[+ Add View]` captures position + HPR into a presets array.
- Sequencer: bind presets to timeline keyframes; `CatmullRomSpline` for positions, quaternion slerp for orientation; compute total frames (e.g. 8s @ 60fps = 480).
- Non-realtime loop per frame: move camera to spline time-slice → **await `while(!scene.globe.tilesLoaded)`** → capture 4K buffer → stream `frame_%04d.png` to disk via IPC → GC flush.
- `videoPipeline.ts`: `fluent-ffmpeg` compiles frames — `ffmpeg -r 60 -i frame_%04d.png -c:v libx264 -crf 15 -pix_fmt yuv420p out.mp4` — then scrub temp folder. FPS (24/30/60), bitrate, MP4 (ProRes deferred to macOS milestone).

### Milestone 6 — Location Context Intelligence (Site Analysis)
Delivers the "understand my location — sun, traffic, pollution, etc." capability (full design in §4).
- **6a — Solar study (no external key, do first):** clock-driven sun path, real-time shadows, per-surface/per-asset solar exposure. Slots naturally beside M1/M4 since it's pure Cesium.
- **6b — Environmental data:** air quality/pollution (Open-Meteo Air Quality / OpenAQ), weather & wind (Open-Meteo). Free, no key.
- **6c — Traffic-by-time & POIs:** typical congestion **by hour×weekday** (TomTom Traffic Stats, §12 — no live feed) + OSM Overpass amenities/land-use (no key).
- **6d — Vegetation & terrain:** ESA WorldCover land cover, Sentinel-2 NDVI, OSM greenspace, DEM slope/aspect (all free — see §4).
- **6e — Diagrams engine:** generate sun-path, wind rose, NDVI/land-cover charts, elevation profile, climate normals as SVG/PNG for the report (see §4).
- **6f — Site Report:** aggregate all layers + diagrams into an exportable markdown/PDF report for the chosen zone.

### Milestone 6.5 — Full architect factor coverage (§5)
Extend the provider set to cover the remaining archisoup site-analysis categories: **access &
circulation, public transport, neighboring buildings & sightlines, hydrology/flood & hazards,
ecology/protected areas, zoning & legal constraints, views (viewshed)**. Each becomes a
`ContextProvider` + diagram, feeding the same dossier and report. **OpenStreetMap** (`osm.ts`) is
the global vector backbone; **IGN** (`ign.ts` — Géoplateforme + API Carto) is the France-preferred
authority and ships as the **first regional adapter** (zoning via GPU, elevation via RGE ALTI/LiDAR
HD, buildings/roads via BD TOPO, land cover via OCS GE/BD Forêt, cadastre, orthophoto base). See §5.
- **6.5-RT — Real-time transit (§4.1):** `transitFeeds.ts` **auto-picks** every transport.data.gouv.fr
  network covering the drawn zone → wire static **GTFS** + **live GTFS-RT/SIRI** into `transitRealtime.ts`
  (protobuf decode + poll) and `useLiveTransit.ts` (animated vehicles via deck.gl over Cesium, live
  arrivals board, service-alert banners). Online-only, with a graceful "scheduled service" fallback offline.

### Milestone 7 — Local Agentic Intelligence Layer (§6)
The deep-analysis brain. Delivered after the providers exist so the agent has real tools to call.
- **7a — Sidecar & model:** managed Ollama lifecycle (detect/install/start), first-run pull of
  **Gemma 4 26B A4B** (vision), health checks, OpenAI-compatible client. Adaptive fallback to a
  smaller Gemma 4 size if VRAM is short.
- **7b — Tools & orchestrator:** expose every `ContextProvider` + Cesium capture as model tools
  (native function calling); orchestrator plans and runs the desktop-study workflow.
- **7c — Vision analysis:** feed site photos, 4K scene captures, and satellite/NDVI tiles to the
  VLM for contextual reading (features, character, sightlines, obstructions).
- **7d — Synthesis:** generate the **Opportunities & Constraints** narrative + per-factor findings;
  compose the annotated Site Report (reuses the §5 diagrams and 4K exporter).
- **7e — Dossier RAG + chat:** embed the assembled dossier locally (SQLite vector) for an
  interactive **Site Chat** grounded in the collected evidence.
- **Two modes:** one-click **"Analyze Site"** (autonomous) and interactive **Site Chat** copilot.

### Milestone 7.5 — PLU Rule Engine & Legal-Trust Contract (§5.1, FR-first, safety-critical)
The authoritative zoning brain. Depends on the agent (M7) for Tier-B extraction.
- **7.5a — Authoritative fetch (Tier A):** API Carto GPU at the parcel → zone code, applicable
  document + approval date, prescriptions, SUP/servitudes; render as cited facts.
- **7.5b — Règlement retrieval:** locate + download the official document from GPU; detect **SRU XML**
  (parse directly, Tier A) vs **PDF** (→ 7.5c).
- **7.5c — Grounded extraction (Tier B):** RAG over the official PDF; the local model extracts each
  rule **with verbatim quote + article + page**; the `rules.ts` validator forces any unsourced field
  to `'undetermined'`.
- **7.5d — Confirmation gate + envelope:** user confirms/corrects each Tier-B rule (Tier A auto-flows)
  → builds the `ZoningEnvelope` for M8 and a cited **PLU Rules & Liabilities sheet**; mandatory
  "not legal advice" disclaimer + source links everywhere.

### Milestone 8 — Massing tool (Stage 3 of the workflow)
Draft building volumes on the site. See the **Project Workflow** section (Stage 3) for the loop context.
- **8a — Buildable envelope:** consume the `ZoningEnvelope` from the PLU engine (M7.5) — confirmed
  setbacks, max height, FAR/coverage (or manual fields where "not determined"); render it as a
  translucent guide volume.
- **8b — Draw + extrude:** sketch a footprint polygon on the terrain/tileset surface (reuse
  `pickPosition`), extrude to a height → an editable `MassingVolume`; move/edit vertices + height.
- **8c — Live compliance (advisory):** `compliance.ts` computes coverage %, FAR, height vs the
  envelope and flags violations without blocking (advisory). Multiple volumes per project.

### Milestone 8.5 — CAD/BIM Import & Georeferencing (Rhino + Revit-via-IFC)
An alternative to hand-drawn massing at Stage 3: bring in a **real building model** and streamline its
**implantation + geolocation** on the site. Reuses M3's placement/transform machinery; feeds M9 impact
and compliance. All local/offline — no cloud.
- **8.5a — Rhino `.3dm`:** parse with **`rhino3dm`** (render meshes, layers, units); read the
  **`EarthAnchorPoint`** for automatic georeferencing.
- **8.5b — Revit via `.ifc`:** user exports RVT→IFC in Revit; parse locally with **`web-ifc`** —
  geometry **plus BIM metadata** (`IfcBuildingStorey` levels, `IfcSpace` areas, element types,
  materials). (Direct `.rvt` is proprietary; IFC is the offline path — confirmed.)
- **8.5c — Auto-georeference (implantation):** `georef.ts` reads embedded geodata — Rhino
  EarthAnchorPoint, or IFC `IfcSite` lat/lon + **`IfcMapConversion`** (Eastings/Northings/rotation) +
  **`IfcProjectedCRS`** — and transforms via **`proj4`** (e.g. Lambert-93 **EPSG:2154** → WGS84) into a
  Cesium ENU→ECEF frame. Units (mm/m/ft) normalized to metres. The model lands at the right place,
  scale, and orientation with no manual work when the file carries georef.
- **8.5d — Interactive placement fallback:** when no embedded georef exists (or to override), drop the
  base point on the site (M3 raycast), rotate/align to a parcel edge, set elevation, or type WGS84
  lat/lon or Lambert-93 E/N. Always show the detected CRS/anchor for **user confirmation** before commit.
- **8.5e — BIM-aware compliance:** feed real **floor areas** from the IFC (`IfcSpace`/storeys) into the
  FAR/coverage compliance (8c) and the `ImpactReport` — more accurate than extruded massing. A BIM tree
  (levels/spaces/elements) is browsable in the `ImportInspector`.
- **Perf:** parse in a worker; decimate or convert heavy models to **3D Tiles** for smooth rendering.

### Milestone 9 — Impact analysis (Stage 5 — design-aware re-run)
Re-run the analysis engine **with the design present** (hand-drawn massing **or** an imported
Rhino/IFC building, M8.5), across the four confirmed dimensions:
- **9a — Shadow / right-to-light:** Cesium shadows from the massing over a day/season onto
  neighbors; overshadowing + solar-access metrics (reuses the M6a solar clock machinery).
- **9b — Views & overlooking:** viewshed from/around the massing — new view blockage and
  overlooking/privacy onto neighbors (reuses the §5 `viewshed`).
- **9c — Zoning compliance:** pass/fail summary vs the envelope (from 8c) as a design gate.
- **9d — Solar/energy & wind:** solar gain on proposed facades/roof (PV potential, NASA POWER
  irradiance) + wind exposure/shelter around the massing.
- Output: an **`ImpactReport`**; the agent (§6) narrates it and suggests refinements → **loop to M8**.

### Milestone 10 — Guided workflow stepper + Project persistence
Assemble the finished stages into the journey (see Project Workflow): the persistent **Stepper**
(guided order, free revisit), a saved **`Project`** (zone, envelope, dossier, massing, impact,
presets) under `userData`, and the **combined Site + Design report** (baseline analysis + massing +
impact) exported via the M4/M5 pipeline. This is the last milestone — it wires everything into the product.

> Sequencing note: the secrets layer (§3) is a prerequisite for M0/M1 (Cesium ion) and for 6b/6c
> (provider keys). Build it in M0. The agentic layer (M7) is **fully local** — it needs no keys.
> Massing (M8) needs Stage-1 zoning; Impact (M9) needs M8 + the solar/viewshed pieces from M6.

---

## 3. Secrets & API Key Management

**Problem:** an Electron renderer bundle is not a secret — anything shipped to the renderer (including a hardcoded token) is trivially extractable. CesiumJS needs the ion token client-side, and the context providers (§4) need their own keys. The strategy keeps every key out of source control and out of the renderer wherever possible.

**Design:**
- **Dev:** a git-ignored **`.env`** at repo root loaded **only in the main process** (via electron-vite's env handling / `dotenv`). Ship a committed **`.env.example`** documenting every variable. Add `.env` to `.gitignore` from commit 1.
- **Production:** on first run, prompt for keys in **Section A** of the dock; encrypt with Electron **`safeStorage`** (Windows **DPAPI**-backed) and persist the ciphertext under `userData`. `secrets/vault.ts` handles encrypt/decrypt; `secrets/keys.ts` is the single accessor (`.env` in dev → vault in prod). Keys are **never** written to logs, the renderer bundle, or the SQLite cache.
- **Key never reaches the renderer, with one exception:**
  - **Context providers (§4)** run entirely in the **main process** — the renderer asks over IPC, main injects the key, calls the API, caches the *result*, and returns normalized data. Provider keys never leave main.
  - **Cesium ion token** is the exception (CesiumJS sets `Ion.defaultAccessToken` client-side). It is injected at runtime via IPC into renderer memory — never hardcoded in source/bundle. Because tiles route through the offline cache (Phase 3), once a zone is seeded the token isn't needed again.
- **Validation:** Section A validates the ion token before enabling map interaction (amber → green state already in M1). Optional provider keys degrade gracefully — their layers show "key required" instead of blocking the app.

---

## 4. Location Context Intelligence (Site Analysis)

**Goal:** for the chosen zone, gather and visualize everything that describes the site's real-world context — **sun/shadows, air quality & pollution, weather & wind, traffic, points of interest & land use, terrain/slope** — and roll it into an exportable **Site Report**.

### Architecture — a provider pattern reusing the existing cache
Every data source implements one `ContextProvider` interface (`context/provider.ts`):
```ts
analyze(zone: BoundingBox, center: LatLng, when: JulianDate) => Promise<ContextLayer>
```
All HTTP providers run in **main** (keys stay server-side, §3) and reuse the **Phase-3 cache** (SQLite + disk) keyed by `(provider, geohash(center), dateBucket)` — so context queries are also billed once and available offline, exactly like tiles. The renderer toggles layers on/off and requests a report; providers return normalized `ContextLayer`s the renderer draws as Cesium primitives.

### Free data provider catalog (researched July 2026)
**✅ = no key / no signup**, **🔑 = free key**, **🔑↕ = free key + rate limit**. All cached through the Phase-3 layer.

**Weather, climate & historical**
| Provider | What you get | History depth | Access |
|---|---|---|---|
| **Open-Meteo Forecast/Historical** | Temp, wind, precip, cloud, humidity; ERA5 reanalysis | **1940→present** | ✅ ~10k req/day, non-commercial |
| **NASA POWER** | 300+ solar irradiance + meteorology params, analysis-ready | meteo **1981→**, solar **1984→** | ✅ no restrictions, ideal for solar-PV & climate normals |
| **Open-Meteo Air Quality** | PM2.5, PM10, NO₂, SO₂, O₃, CO + AQI, real-time & historical | multi-year | ✅ no key |
| **OpenAQ** | Ground-station measured pollutants, global | historical | 🔑↕ ~300 req/5min |
| **NOAA / NWS** | US gov weather + climatology (US only) | deep | ✅ US-only fallback |

**Vegetation, land cover & satellite**
| Provider | What you get | Resolution | Access |
|---|---|---|---|
| **ESA WorldCover** | 11-class global land cover (Tree cover, Grassland, Built-up, Water, Wetland…) 2020 & 2021 | **10 m** | ✅ CC-BY-4.0; download tiles or via GEE |
| **Copernicus Data Space / Sentinel Hub** | Sentinel-2 imagery + **NDVI** (Statistical API gives NDVI time series for a polygon) | 10 m | 🔑 free tier |
| **Sentinel-2 on AWS Open Data** | Raw Sentinel-2 tiles (compute NDVI yourself) | 10 m | ✅ open data |
| **OSM Overpass** | Greenspace/land-use polygons (`leisure=park`, `landuse=forest/grass`, `natural=wood`) | vector | ✅ no key |

**Elevation & terrain**
| Provider | What you get | Resolution | Access |
|---|---|---|---|
| **Cesium World Terrain (ion)** | In-app terrain for slope/aspect/shadows via `sampleTerrainMostDetailed` | — | 🔑 ion token |
| **OpenTopography** | Copernicus GLO-30 (default), SRTM, ALOS, NASADEM as GeoTIFF | 30 m | 🔑↕ 250/day academic · 50/day non-academic |
| **Copernicus GLO-30 DEM** | Global DSM | 30 m | ✅ open |

**Traffic by time (typical/historical profile — not live; see §12)**
| Provider | What you get | Access |
|---|---|---|
| **TomTom Traffic Stats / Historical Traffic Volumes** | Typical congestion & speed **by hour-of-day and weekday/weekend** (distance-weighted annual average) | 🔑 30-day free trial, then paid |

Rendered as a **time scrubber** recoloring roads by typical congestion at the selected hour + a clock/heatmap chart (hour × day). The live road-traffic-flow layer was dropped per request; real-time **public transport** (§4.1) stays.

**OpenStreetMap — the open vector backbone (first-class, used across many factors)**
| Service | What you get | Access |
|---|---|---|
| **Overpass API** | Buildings, roads/paths, transit stops & routes, water, land-use, amenities, `power`/`man_made` hazards, greenspace — source behind factors 2, 4, 9, 10, 13, 14 | ✅ no key (respect usage policy; self-host for heavy use) |
| **OSM base tiles** | Optional base map for the 2D planner (alongside offline NaturalEarthII) | ✅ tile-usage-policy applies; or MapTiler/own tileserver |
| **Nominatim** | Geocoding the Location panel address bar | ✅ no key (usage policy) |

**IGN — France authoritative national data (`data.geopf.fr` Géoplateforme + `apicarto.ign.fr` API Carto)**
| Product / API | What you get | Access |
|---|---|---|
| **API Carto — GPU module** | Applicable urban-planning doc (PLU/PLUi/CC/RNU) + **zoning**, prescriptions, SUP for a geometry — authoritative **zoning/legal** (factor 3); powers the **PLU Rule Engine (§5.1)** | ✅ REST GeoJSON, WGS84 |
| **API Carto — Cadastre** | Parcels/cadastral boundaries — site boundary & ownership context (factor 1) | ✅ REST GeoJSON |
| **RGE ALTI / LiDAR HD** | **1 m** DEM (and LiDAR-HD point cloud) — vastly better topography than global 30 m (factor 5) | ✅ WMS/WMTS/WFS + downloads |
| **BD ORTHO** | High-res orthophotography — base imagery & visual context | ✅ WMTS `ORTHOIMAGERY.ORTHOPHOTOS` |
| **BD TOPO** | Buildings (heights/uses), roads, hydro, networks — factors 2, 4, 13, 14 | ✅ WFS/WMS |
| **OCS GE / BD Forêt** | Detailed land cover + forest types — richer than global 10 m (factor 10) | ✅ WFS/WMS |

> When a site is in France, **prefer IGN** for zoning, elevation, buildings, land cover, and orthophoto; fall back to the global/OSM sources elsewhere. GPU WFS is paginated (5 000 objects/req).

### Vegetation analysis strategy
1. **Categorical (fast):** clip **ESA WorldCover 10 m** to the zone → % tree cover / grassland / built-up / water; drape the class raster over the terrain and summarize.
2. **Quantitative (time-aware):** **Sentinel-2 NDVI** (Sentinel Hub or AWS bands) → NDVI value + seasonal time series; cross-check **OSM greenspace** for named parks/woods.

### Diagrams & visualization toolkit
A `renderer/diagrams/` module (SVG-first): **sun-path** (SunCalc + D3), **wind rose** (Open-Meteo/NASA POWER + D3/Plotly), **NDVI/green-cover series**, **land-cover** pie/bar, **elevation profile + slope**, **climate normals**, **AQI/pollutant** series. Follows the dataviz conventions for a consistent light/dark system; embedded in the dock + baked into the Site Report; **deck.gl** over Cesium for dense map overlays.

### Solar study — first-class Cesium feature
Enable shadows, drive `viewer.clock` through a day/season; SunCalc azimuth/elevation → shadow-study animation, daily solar-exposure hours per asset/surface, seasonal comparison. Reuses the M5 clock/spline machinery.

### 4.1 Real-time public transport (France) + live dataviz

**Source — the authoritative one:** **transport.data.gouv.fr**, France's **National Access Point (PAN)**
for mobility open data (part of the data.gouv.fr ecosystem). It aggregates, per network, **GTFS**
(static: stops, routes, schedules) and **real-time** feeds — **GTFS-RT** (vehicle positions, trip
updates, service alerts) and **SIRI / SIRI-Lite** — for urban, suburban, and rail networks nationwide,
and runs a **proxy** (`proxy.transport.data.gouv.fr`) that re-serves real-time as GTFS-RT. Static
GTFS caches like every other layer (§4); real-time is a **live poll** (see below). Licensing is the
*Licence mobilités* / Open License — attribution required.

| Feed | What you get | Format | Cache? |
|---|---|---|---|
| **GTFS** (static) | stops, routes, trip shapes, timetables | zip / CSV | ✅ Phase-3 cache like tiles |
| **GTFS-RT** (real-time) | **vehicle positions** (lat/lon, bearing, speed), trip updates (delays), service alerts | Protocol Buffers | ❌ live poll, short TTL |
| **SIRI-Lite** (real-time) | same, European standard some FR networks use | JSON/XML | ❌ live poll |

**Feed discovery — auto-pick for the drawn zone (confirmed):**
- `main/context/transitFeeds.ts` queries the **transport.data.gouv.fr catalog API** (`/api/datasets`)
  and selects **every dataset whose geographic coverage (AOM / region / bbox) intersects the drawn
  zone** — so all networks serving the site are picked automatically (e.g. a Paris zone resolves
  Île-de-France Mobilités + SNCF + RATP feeds together). It collects each dataset's **GTFS-RT**
  resource (preferring the transport.data.gouv.fr **proxy** URL) and its static **GTFS**, dedupes
  overlapping networks, and caches the catalog match (refreshed periodically). Networks that publish
  only **SIRI-Lite** go through the SIRI adapter; networks with no real-time fall back to scheduled GTFS.

**Pipeline (real-time is online-only, distinct from the offline-first model):**
- `main/context/transitRealtime.ts` polls each discovered GTFS-RT endpoint (refresh varies ~10–60 s),
  **decodes the protobuf** with `gtfs-realtime-bindings`, normalizes to `{ vehicleId, tripId, routeId,
  lat, lon, bearing, speed, delay }`, and pushes deltas to the renderer over IPC. (SIRI-Lite via a
  small adapter to the same shape.) No caching beyond a brief in-memory TTL; when offline, the layer
  shows "live data unavailable — showing scheduled service from GTFS."
- `renderer/cesium/useLiveTransit.ts` renders the **live dataviz**: vehicles as moving markers
  (**deck.gl `IconLayer`/`ScatterplotLayer` over Cesium**, or Cesium billboards) **interpolated between
  polls** along the route shape so motion is smooth, colored by route/mode (bus/tram/train), oriented
  by bearing; click a vehicle → route + next-stop + live delay; **deck.gl `TripsLayer`** optionally
  draws motion trails. A **live arrivals board** per selected stop (from TripUpdates) counts down, and
  **service alerts** surface as banners. This is a real-time layer in the dock's Site Analysis section
  with a play/pause + "follow live" toggle.

**Why it matters for site analysis:** real service frequency and live reliability at the site (factor 9)
are stronger signals than static schedules alone — the agent (§6) can summarize "N lines within 400 m,
live headways, current disruptions" from the same normalized feed.

---

## 5. Deep Site Analysis Framework (architect's method)

Model the app on the professional workflow (per archisoup): **① desktop study → ② field work →
③ synthesis**. The app automates ① and ③ and *structures* ② (checklists + photo intake). Each factor
is one `ContextProvider` producing a `SiteFactor` (data + diagram + agent notes), merged into one
**`SiteDossier`** that feeds the report and the agent.

### The ~14 factor categories → data source → diagram
Two tiers per factor: a **global** source (anywhere) and, in **France**, a higher-fidelity **IGN** source preferred automatically.
| # | Factor | Global source | France (IGN, preferred) | Overlay / diagram |
|---|---|---|---|---|
| 1 | **General** (location, boundary, entrances, existing structures) | user zone + OSM | API Carto **Cadastre** parcels | annotated site plan |
| 2 | **Neighboring buildings** (heights, uses, sightlines, right-to-light) | OSM footprints + Google 3D Tiles heights | **BD TOPO** buildings | massing/sightline diagram |
| 3 | **Legal & zoning** (conservation, easements, TPOs, planning history) | pluggable adapter + OSM boundaries; manual fields | **PLU Rule Engine §5.1** (API Carto GPU + cited règlement) | constraints map + PLU sheet |
| 4 | **Access & circulation** (vehicle/pedestrian, public/private) | OSM roads/paths/footways | **BD TOPO** roads | access-circulation diagram |
| 5 | **Topography** (levels, gradients, exposure) | Cesium terrain / OpenTopography 30 m | **RGE ALTI 1 m / LiDAR HD** | contour + slope/aspect |
| 6 | **Views** (out & in) | Cesium viewshed from sample points | (+ RGE ALTI for accuracy) | viewshed fans |
| 7 | **Sun paths** (solar gain, shading) | computed (SunCalc) + Cesium shadows | — | sun-path chart + shadow study |
| 8 | **Wind** (prevailing direction, shelter, exposure) | Open-Meteo / NASA POWER history | — | wind rose |
| 9 | **Public transport** (bus/train/tram) | **transport.data.gouv.fr** GTFS + **live GTFS-RT/SIRI** (§4.1); OSM fallback | (+ BD TOPO) | transit map + **live vehicles** |
| 10 | **Trees & vegetation** (cover, protected, root zones) | ESA WorldCover + Sentinel-2 NDVI + OSM | **OCS GE / BD Forêt** | land-cover + NDVI |
| 11 | **Ecology** (protected species/zones, impact) | Protected Planet (WDPA) | INPN/ZNIEFF (FR) via adapter | ecology overlay |
| 12 | **Climate & air** (temp, precip, pollution/AQI) | Open-Meteo (+ Air Quality) / NASA POWER | — | climate bands + AQI series |
| 13 | **Hydrology & hazards** (water, flood, landslide, pollution) | OSM water + flood/hazard; DEM flow | **BD TOPO hydro** + Géorisques (FR) | hazard map |
| 14 | **Utilities & hazards** (power lines, drainage, substations, derelict) | OSM `power`/`man_made` tags; manual fields | **BD TOPO** networks | services overlay |

**OSM is the global vector backbone** (factors 1,2,4,9,10,13,14) and **IGN is the France authority**
(1,2,3,4,5,10,13,14 + orthophoto base). Global-free coverage is strong for 1,2,4,5,6,7,8,9,10,12;
**partial/regional** for 3 (authoritative in FR via IGN GPU), 11 (WDPA global; INPN richer in FR),
13/14 (OSM + national datasets like Géorisques in FR). Gaps are surfaced honestly in the report as
"desktop-study input required," never silently blank.

### Two analysis passes
- **Baseline (Stage 2)** — site as-is, no building; produces the `SiteDossier` + Opportunities/Constraints.
- **Impact (Stage 5)** — re-run **with the massing present** (M9): shadow/right-to-light, views &
  overlooking, zoning compliance, solar/energy & wind → an `ImpactReport`. The agent compares the two
  passes and recommends refinements, feeding the Massing ⟲ 3D ⟲ Impact loop.

### Outputs
- **SiteDossier** — the structured union of all `SiteFactor`s (data + diagrams + notes), cached.
- **Opportunities & Constraints** — the core architectural synthesis (§6 agent writes it).
- **ImpactReport** — design-aware findings across the four impact dimensions (Stage 5).
- **Site + Design Report** — annotated markdown/PDF (baseline + massing + impact); **Site Visit Checklist** auto-generated from gaps.

### 5.1 PLU Rule Engine & Legal-Trust Contract (FR-first)

**Goal:** for the chosen parcel, automatically determine the applicable urban-planning document and
extract the **design rules** (setbacks, height, footprint/emprise, aspect, parking, green space) and
**liabilities** (servitudes, prescriptions, protected perimeters) — with a **hard trust guarantee:
never state a rule unless it is backed by a trusted legal source; if unknown, say "not determined."**

**Sole trusted source = the official French cadastral/planning platform** (IGN **API Carto GPU** +
the **Géoportail de l'Urbanisme**, where communes are legally obliged since 1 Jan 2020 to publish
enforceable documents). No third-party or model "knowledge" is ever treated as legal fact.

#### Two trust tiers (never blurred)
- **Tier A — Authoritative structured data** (stated as fact, always with source):
  - `zone-urba` → exact zone code + applicable document (PLU/PLUi/CC/RNU) and its **approval date**.
  - `prescription-surf/lin/pct` → EBC, emplacements réservés, protected elements (L151-19/23), etc.
  - SUP (`assiette-/acte-/generateur-sup-*`) → **servitudes d'utilité publique** = the liabilities.
  - If a commune publishes the **SRU** machine-readable règlement (`reglementPLU.xsd` XML), its
    written rules are parsed directly and treated as Tier A.
- **Tier B — Grounded extraction from the official règlement PDF** (common case, no SRU XML):
  the **local model** (§6) extracts each rule **only** from the retrieved official document. **Every
  extracted rule carries a verbatim quote + article reference + page + document id & date**; it is
  shown with the quote and a **"verify against source"** badge and a link to the PDF.

#### The trust contract (enforced in code, not just prompts)
- **`PluRule` schema:** `{ topic, value | 'undetermined', unit, sourceQuote, articleRef, page,
  documentId, documentDate, sourceUrl, tier, confidence }`. The **validator rejects any rule that has
  a value but no `sourceQuote` + `sourceUrl`**, forcing it to `'undetermined'`. "Never assert without
  a trusted source" is a structural invariant, not a hope.
- **Retrieval-only extraction:** the model sees only the retrieved official passages (RAG over the
  downloaded règlement) and is instructed to quote, not infer; unanswered fields return `undetermined` —
  no cross-document or prior-knowledge fill-in.
- **Version pinning:** every result records `idurba` + `datappro`; the UI shows the document and date and warns that PLUs are revised.
- **No document ⇒ say so:** if GPU has no enforceable document (e.g. **RNU** applies, or not yet published), state that explicitly — never substitute generic rules.
- **Human confirmation gate:** Tier-A data flows automatically, but each **Tier-B extracted rule must
  be confirmed (or corrected) by the user** before it feeds the massing `ZoningEnvelope` (M8) or the
  compliance gate (M9). Unconfirmed rules are reference-only.
- **Mandatory disclaimer:** output is decision-support, **not legal advice / not a certificat
  d'urbanisme**; the architect must verify against the official documents (links provided).

#### Flow
parcel → API Carto GPU (zone + document + prescriptions + SUP) → locate official règlement (GPU) →
SRU XML? parse (Tier A) : RAG-extract from PDF with citations (Tier B) → validate/tier-tag → **user
confirms Tier B** → `ZoningEnvelope` + a cited **PLU Rules & Liabilities sheet**. Feeds Stage 1
(zoning), Stage 3 (massing envelope), Stage 5 (compliance).

> **Scope:** FR-first via GPU; the engine only activates where an authoritative source exists.
> Outside France it degrades to "no trusted PLU source — desktop-study input required" (the pluggable
> adapter pattern lets other jurisdictions be added later, each with its own trusted source).

---

## 6. Local Agentic Intelligence Layer

**Constraint:** the agent runs on a **local server with open-weights models** — private, offline,
zero per-token cost. No site data leaves the machine.

### Runtime
- **Server:** **Ollama** managed as a sidecar (`sidecar/ollama.ts`) — detects an existing install or
  provisions one, starts it, pulls the model on first run. Exposes an **OpenAI-compatible** API at
  `127.0.0.1:11434`, so `agent/client.ts` uses the standard `openai` SDK with a swapped base URL.
  A user can point at a **vLLM** endpoint instead (same URL swap) for GPU throughput — deferred.
- **Model:** default **Gemma 4 26B A4B** — multimodal (vision), **native function calling**, 256K
  context, Apache 2.0; MoE (~3.8B active) so it's fast on a 16GB+ NVIDIA GPU. **Adaptive fallback**
  to Gemma 4 12B/4B when VRAM is short. Qwen 3.5/3.6 is a drop-in alternative via the same client.

### How the agent works
1. **Tools = the providers.** `agent/tools.ts` exposes each `ContextProvider` (§5) and Cesium capture as a function-calling tool. The model requests data per factor; the orchestrator runs the provider (hitting the §4 cache), returns structured results.
2. **Vision.** `agent/vision.ts` sends imagery — site photos, 4K captures, satellite/NDVI tiles — to the VLM to read context it can't get from numbers.
3. **Reasoning → synthesis.** Using the prompts in `agent/prompts/`, the model walks the factor list, writes per-factor notes, then the **Opportunities & Constraints** narrative and design implications.
4. **Grounded chat (RAG).** `agent/rag/` embeds the `SiteDossier` into a local SQLite vector store (`sqlite-vec`) so **Site Chat** answers cite collected evidence rather than hallucinate.
5. **Two modes.** One-click **"Analyze Site"** (autonomous, with review before export) and **Site Chat** copilot.

### Guardrails
- **Provenance:** every agent claim links back to the provider/data point or image it used; the report separates *measured data* from *model interpretation*.
- **Determinism where it matters:** numeric facts (sun angles, slope, AQI, distances) come from the providers, not the model.
- **Fully offline:** once the model is pulled and a zone is cached, analysis needs no network.

---

## 7. Cross-cutting concerns
- **Shared IPC contract** (`src/shared/ipc-contract.ts`) is the single source of truth for every channel's request/response types — build it before Milestone 2.
- **Security posture:** avoid global `webSecurity:false`. Prefer the custom `protocol.handle` scheme + `webUtils.getPathForFile` for drop paths; if `file://` model loading forces a relaxation, scope it and document the tradeoff. Secrets follow §3 — no key in source/bundle.
- **State:** Zustand store is the boundary between UI and the Cesium render loop — never drive Cesium from React re-renders; use imperative refs + effects.
- **Performance:** per-asset Max SSE + the deterministic frame loop are the levers; keep the render loop free of allocations during capture.
- **Context providers reuse the cache:** all §4 fetches route through the Phase-3 SQLite/disk cache so they are billed once and work offline like tiles. **Exception — real-time transit (§4.1):** live GTFS-RT/SIRI is polled, not cached (short in-memory TTL only); it is online-only and degrades to scheduled GTFS when offline. Keep the live loop off the render thread; interpolate positions between polls.
- **Agent = orchestration, providers = truth:** the model (§6) never invents numbers; measured facts always come from a `ContextProvider`. Keep this boundary explicit in `agent/tools.ts`.
- **Local-first AI:** the sidecar binds to `127.0.0.1` only; no telemetry, no cloud fallback. The agentic layer must degrade gracefully (feature-flag off) if no model is installed.

---

## 8. Key risks & mitigations
1. **`protocol.handle` vs Cesium's request pipeline** — Cesium may use `fetch`/`XHR`/workers; verify the interceptor catches all tile transports early (spike in Milestone 2). Fallback: Cesium `Resource` proxy hooks.
2. **3D Gaussian Splatting rendering** — vanilla CesiumJS has no native 3DGS renderer; `.ply` splats likely need a splat rendering layer or conversion. Confirm whether 3DGS is true splat rendering or glTF/point-cloud stand-ins (affects M3 scope).
3. **`pickPosition` accuracy** requires depth-testing against tiles enabled; validate on real Google tiles.
4. **4K offscreen capture** memory/GPU limits on lower-end Windows hardware — test the resize→capture→restore cycle early.
5. **FFmpeg packaging** — bundle `ffmpeg-static` and resolve its path correctly in the packaged app.
6. **Secret leakage** — audit that no key appears in the renderer bundle, logs, or SQLite; verify `safeStorage.isEncryptionAvailable()` on target Windows.
7. **Provider rate limits / TOS** — respect free-tier limits (Open-Meteo, Overpass, TomTom); cache mitigates, but add polite backoff and honor attribution.
8. **Model footprint & first-run** — Gemma 4 26B A4B is a multi-GB pull; do it as a visible, resumable first-run step, verify VRAM/disk, adaptively fall back. Never block app startup on it.
9. **Ollama provisioning across machines** — detect an existing install before provisioning; handle the sidecar not being present/running with a clear setup path; treat the agentic layer as optional.
10. **Agent hallucination / provenance** — enforce the "providers = truth" boundary, require citations, separate measured data from interpretation.
11. **Zoning/legal coverage gaps** — global zoning has no single free API; ship a pluggable regional adapter + manual fields, and label uncovered factors honestly rather than fabricating.
12. **Massing geometry on tilesets** — footprint drawing depends on accurate `pickPosition`; extruded volumes must depth-test correctly against Photorealistic tiles. Validate placement + z-fighting early (M8).
13. **Impact-metric fidelity** — shadow/right-to-light and viewshed are *design-grade indicators*, not certified daylight/BREEAM analyses; state this in the report. FAR/coverage math must match the local definition used by the zoning source.
14. **Project state model** — massing edits, dossier, and two report passes make `Project` complex state; version the saved schema from M10 to avoid breaking older projects.
15. **PLU legal trust (highest-stakes, §5.1/M7.5)** — hallucinated planning rules are unacceptable. Mitigations are structural: single trusted source (GPU), the validator forcing unsourced fields to `'undetermined'`, retrieval-only extraction with mandatory citations, human confirmation before downstream use, version pinning, explicit "no document/RNU" handling, and a "not legal advice" disclaimer. **Never** let model prior-knowledge become a stated rule.
16. **PLU PDF parsing variability** — règlements vary wildly (scanned, multi-column, tables); extraction must fail *safe* (return `undetermined` + surface passage/link) rather than guess. OCR may be needed for scanned docs; flag low-confidence extractions.
17. **Real-time transit feeds (§4.1)** — GTFS-RT is protobuf and feed reliability/refresh varies by network; some publish SIRI only. Decode defensively, handle stale/missing feeds, throttle polling per feed TOS, and always fall back to scheduled GTFS. Animating many vehicles must not stall the WebGL loop — cap on-screen vehicles, interpolate, and run decode/poll in main.
18. **CAD/BIM georeferencing correctness (§8.5)** — a wrong CRS/unit puts the building in the wrong place or scale. IFC georef quality depends on Revit export settings (Revit's `IfcMapConversion` support has historically been partial). Always parse the declared CRS/units, **show the detected anchor on the map for user confirmation**, and offer manual override. Validate proj4 EPSG availability (bundle Lambert-93 EPSG:2154).
19. **Heavy CAD/BIM models** — Rhino/IFC files can be large; parse in a worker (WASM memory limits), decimate or convert to 3D Tiles, and stream. Rhino polysurfaces without render meshes may need meshing — prefer files saved with render meshes; note compute.rhino3d as an optional fallback (breaks offline, so opt-in).
20. **`.rvt` expectation** — users may expect to drop raw `.rvt`; it's proprietary and unsupported locally. Surface a clear "export to IFC in Revit" prompt (with steps) rather than failing silently.

---

## 9. Critical new files to create first
- `electron.vite.config.ts`, `tsconfig*.json`, `tailwind.config.ts` — scaffold.
- `.gitignore` (+ `.env.example`), `src/main/secrets/{vault,keys}.ts` — secrets from commit 1.
- `src/shared/ipc-contract.ts`, `src/shared/types.ts` — contracts.
- `src/main/index.ts`, `src/preload/index.ts` — shell + bridge.
- `src/renderer/cesium/Viewer.tsx` — the viewport all phases build on.

---

## 10. Verification (end-to-end, per milestone)
- **M0:** `npm run dev` launches the window; 2D globe renders offline with zero commercial network requests (DevTools Network); IPC ping round-trips.
- **M1:** Shift+drag draws a live box; Confirm → morphs to 3D, camera flies to zone, Google tiles render *only inside* the clip polygon.
- **M2:** Seed a zone online, enable Offline, restart — same zone renders fully from disk with no outbound tile requests; inspect SQLite index + `userData` chunks.
- **M3:** Drag a local `.glb`/`.ply` → mounts at the cursor's ground position; transform + SSE sliders move/reorient it live.
- **M4:** Export → a true 3840×2160 PNG lands via the Save dialog; UI restores cleanly.
- **M5:** Add ≥2 views, render an 8s @ 60fps clip → 480 sharp frames compile to a playable MP4; temp frames cleaned up.
- **M6:** For a real zone — scrub the clock and watch shadows track the sun; toggle Air/Weather/Traffic/POI layers; export a Site Report with populated data. Re-run offline from cache.
- **M6.5:** All 14 factor categories produce a `SiteFactor` + diagram (or explicit "input required"); the dossier assembles without gaps crashing the report.
- **M7:** Network **disabled** → "Analyze Site" runs the sidecar model, calls providers as tools, reads a dropped site photo, produces an Opportunities & Constraints report whose numeric claims trace to providers. Site Chat cites dossier evidence. Sidecar bound only to `127.0.0.1`.
- **M7.5:** For a real French parcel, the engine returns the correct zone + document + date (verify vs geoportail-urbanisme.gouv.fr), lists SUP/prescriptions, extracts règlement rules **each with a verbatim quote + article + link**; a rule absent from the document shows **"not determined"**, never a guess. RNU-only parcel → it says so. No rule reaches the envelope without user confirmation. Attempt to make it assert an unsourced rule → it refuses (validator forces `undetermined`).
- **M8:** Draw a footprint and extrude → an editable massing volume snapped to the (M7.5-confirmed) envelope; exceeding max height/FAR raises an advisory warning (not a block); coverage/FAR readout updates live.
- **M8.5:** Import a georeferenced Rhino `.3dm` (with EarthAnchorPoint) → it lands at the correct location/scale/orientation automatically; import a Revit-exported `.ifc` → same, plus a browsable BIM tree (levels/spaces) whose floor areas feed FAR compliance. Import a non-georeferenced file → interactive placement works and the detected/absent CRS is shown for confirmation. Drop a raw `.rvt` → a clear "export to IFC" prompt appears.
- **M9:** With a massing in place, run Impact → shadows fall on neighbors and animate over the day; a blocked view and an overlooking case are flagged; the compliance gate shows pass/fail; the `ImpactReport` lists all four dimensions and the agent suggests a refinement.
- **M10:** Full journey on a real site: Zone → Analysis → Massing → 3D → Impact → refine (jump back) → Presentation exports images + video + a combined Site + Design PDF. Reopen the saved `Project` and every stage restores.
- **Secrets:** grep the built renderer bundle for the token strings → zero hits; keys resolve from `.env` in dev and the DPAPI vault in prod.

Run each milestone via `npm run dev` (electron-vite HMR) and a packaged `electron-builder` build before calling a milestone done.

---

## 11. Open items
- **3DGS scope** (risk #2): native splat rendering vs glTF/point-cloud proxies.
- **`file://` relaxation** vs routing local assets through the custom protocol scheme (preferred).
- **Context providers (§4):** which keyed layers to enable — free core (Open-Meteo, NASA POWER, ESA WorldCover, OSM, computed solar) vs keyed add-ons (TomTom, Sentinel Hub NDVI, OpenTopography).
- **Vegetation depth:** categorical land-cover only vs also quantitative NDVI time series.
- **Agentic layer (§6/M7):** confirmed — Gemma 4 26B A4B (dev: managed Ollama; prod: **vLLM** per §12), NVIDIA 16GB+ default, both autonomous + chat modes. Remaining: fallback sizes to ship (12B/4B?); whether to expose a Qwen option.
- **Agent runtime — decided:** custom **thin orchestrator** over the OpenAI-compatible endpoint (vLLM prod, Ollama dev), with tool schemas / structured outputs / provenance / trust contracts in our own code. **OpenClaw evaluated and rejected for the core** — messaging-assistant UX, open-ended "does things" autonomy vs. our determinism/trust guarantees, single-user orientation, code-execution security surface. Revisit only for peripheral, non-authoritative automation (never the legal/measured-fact paths).
- **IGN / regional adapter:** confirmed first regional adapter (France). Remaining: which IGN products first (recommend GPU zoning + RGE ALTI + BD TOPO + orthophoto), then OCS GE/BD Forêt + Géorisques/INPN; France-only default vs global-with-FR-boost.
- **OSM usage:** self-hosted Overpass / a tile provider vs public endpoints for production.
- **Real-time transit (§4.1):** confirmed — source = **transport.data.gouv.fr** GTFS + GTFS-RT/SIRI with **live dataviz**, and **auto-pick every network covering the drawn zone** (catalog-API coverage match, `transitFeeds.ts`). Remaining: (a) prefer GTFS-RT via the transport.data.gouv.fr **proxy**, with SIRI-Lite adapter as fallback (recommended); (b) whether to also surface **journey planning** (e.g. Navitia API) or keep it to positions/arrivals/alerts; (c) map render target — deck.gl over Cesium (recommended) vs pure Cesium billboards; (d) cap on-screen vehicles for very dense zones (e.g. central Paris) — max count + viewport cull.
- **Workflow (M8–M10):** confirmed — draw+extrude massing, advisory envelope, guided stepper with free revisit, all four impact dimensions. Remaining: envelope behavior when zoning is partial; whether massing converts to an editable building base later; units (metric for FR).
- **PLU Rule Engine (§5.1/M7.5):** confirmed — grounded extraction with mandatory citations, human-confirms each Tier-B rule. Remaining: which règlement topics first (implantation/setbacks, hauteur, emprise/CES, espaces verts, stationnement, aspect); OCR for scanned docs now vs defer; whether to parse OAP; **confirm the "not legal advice" disclaimer wording with a professional before ship.**
- **3D reconstruction from site photos** — optional future: photogrammetry/3DGS from dropped photos.
- **CAD/BIM import (§8.5):** confirmed — Rhino `.3dm` + **Revit via IFC** (local/offline, web-ifc), **with BIM metadata**. Remaining: (a) which CRSes to bundle in proj4 beyond Lambert-93 (other RGF93 zones, overseas territories?); (b) heavy-model threshold for auto 3D-Tiles conversion; (c) whether to also accept direct glTF/OBJ (already partly via M3) and SketchUp; (d) how much BIM detail to surface (levels/areas for compliance now; full element schedules later?); (e) optional opt-in APS cloud path for raw `.rvt` if ever needed (breaks offline).

---

## 12. Distributed Client-Server Architecture (multi-user, collaborative)

**This supersedes the single-process desktop assumption in §1.** The product becomes a
**self-hosted client-server system**: a **server** owns compute, inference, agents, external data,
and the *authoritative* project state; **clients** render and issue requests. This matches the real
engagement and lets a **team work live on one project**.

### Why — the real workflow
1. The **client** provides a **site localization + a brief** (program, budget, goals).
2. The **architects gather all site info** (providers + agents, server-side).
3. A **feasibility simulation** assesses whether the brief is achievable on this site under its constraints.
4. The team **iterates together** (massing/import → impact → refine) until feasible.

### Topology
```
   ┌──────────────── CLIENTS (render + request) ────────────────┐
   │ Electron desktop (architects): Cesium 3D, dataviz, massing/ │
   │   import UI, local L2 cache + offline sync                  │
   │ Web viewer (client/reviewers): view, comment, set brief     │
   └──────────▲───────────────────────────────────▲─────────────┘
      WebSocket (CRDT + presence + job stream)     │ HTTPS REST
   ┌──────────┴───────────────────────────────────┴─────────────┐
   │                    SELF-HOSTED SERVER                        │
   │ API gateway + auth (roles: client / architect / admin)       │
   │ Collab service (Yjs CRDT docs, presence) ── Redis pub/sub     │
   │ Agent orchestrator ── job queue (Redis/BullMQ) ── workers     │
   │ Inference: vLLM serving Gemma 4 (OpenAI-compat, batched)      │
   │ Compute/sim workers (feasibility, shadow, solar, wind)        │
   │ Providers service (Open-Meteo/NASA/IGN/OSM/GTFS…) + keys      │
   │ Shared tile cache/proxy (was Phase-3, now team-wide)          │
   │ PLU engine (agent + extraction)                               │
   │ Data: PostgreSQL + PostGIS + pgvector · Object store (MinIO)  │
   │ Render/export workers (headless 4K stills + video)            │
   └──────────────────────────────────────────────────────────────┘
```

### What moves where (vs the old local design)
| Subsystem | Old (single desktop) | New (client-server) |
|---|---|---|
| Inference | local Ollama per user | **vLLM** on the server (multi-user continuous batching, ~16–20× throughput), OpenAI-compatible — Gemma 4 open weights |
| Agents | Electron main process | **distributed agent workers** on a job queue; many run in parallel per/across projects |
| Providers + keys | main process | **providers service** on server; keys centralized (never on clients) |
| Tile/asset cache | per-user `userData` | **shared server cache/proxy** (Postgres + object store); one download serves the whole team; clients keep an **L2 cache** for offline |
| PLU engine | local | server (agent + extraction); results shared |
| Simulation / impact compute | client Cesium | **compute workers** (headless) for heavy runs; client keeps interactive preview |
| Rendering (3D + dataviz) | client | **client** (unchanged — each user's own viewport) |
| CAD/BIM import parse | client worker | **upload → server worker** parses/georeferences/converts → shared model in object store |
| 4K stills / video | client | **render/export workers** on server (offload, consistent) or client |
| Project state | local file | **server DB**, authoritative; CRDT doc for live edit; client caches a snapshot |

> Reconciliation with earlier "local-first / fully offline" framing: the ethos is **preserved** — still
> private, still open-weights, still no per-token cost — but centralized on **one self-hosted server**
> the firm controls instead of per-desktop. "Offline" becomes the client **L2 cache + sync** (below).

### Real-time collaboration
- **Transport:** WebSocket; **Redis pub/sub** fans out to all clients.
- **Shared state:** **Yjs (CRDT)** documents per project — massing volumes, annotations, camera
  bookmarks, settings, the brief — conflict-free concurrent editing; server persists CRDT + periodic
  snapshots to Postgres. Large binaries (meshes, tiles, renders) live in object storage; the CRDT doc
  holds only **metadata/refs**, not raw geometry.
- **Presence/awareness:** live teammate cursors, camera frusta, current selection, "who's editing what."
- **Live job feed:** agent / simulation / render status streamed to everyone; results appear for all when done.
- **Comments:** threads pinned to the site, a factor, a massing element, or a report line (the web viewer's primary tool for the client role).

### The Brief + Feasibility Simulation (new first-class concepts)
- **`Brief`** — structured program the client sets: required GFA / unit mix, target height/storeys,
  budget, use, sustainability/energy goals, key constraints.
- **Feasibility Simulation** — a server compute job scoring the current design (massing **or** imported
  model) against the **Brief** under the **site constraints** (PLU envelope + zoning §5.1, sun /
  right-to-light, wind, access, hazards): *can the buildable envelope + zoning deliver the required GFA?
  are overshadowing/solar within targets? does it comply?* → a **Feasibility Report** with per-goal
  pass/fail + the *binding* constraint. This is the "assess if it's possible to meet the brief" step;
  it ties PLU, impact (M9), and the brief together, and the agent narrates the trade-offs.

### Offline cache + sync (clients)
- The **desktop** client keeps an **L2 cache** (tiles, a project snapshot, last dossier/report) for
  field visits / flaky networks; **read-only offline**, and edits queue as CRDT updates that **merge on
  reconnect** (CRDT makes this clean). Server stays authoritative. The **web viewer is online-only**.

### Best-solution tech stack (self-hosted, containerized)
- **Backend:** Node.js + TypeScript (shared types with the client in a monorepo) for gateway / collab /
  orchestration; workers in TS (reuse turf/geometry), Python only where a library demands it.
- **Inference:** **vLLM** serving **Gemma 4** (open weights, Apache-2.0), OpenAI-compatible, continuous
  batching for the team; GPU server sized to team. **Ollama** remains the single-user/dev fallback.
- **Data:** **PostgreSQL + PostGIS** (geospatial) + **pgvector** (RAG embeddings; replaces sqlite-vec)
  + **MinIO/S3** object storage (models, tiles, frames, renders).
- **Queue / realtime:** **Redis** (BullMQ job queue + pub/sub + presence).
- **Collab:** **Yjs** CRDT + a `y-websocket`-style provider.
- **Deploy:** **Docker Compose** for a single-box self-host (`docker compose up` on the firm's GPU box);
  Kubernetes when scaling out.
- **Clients:** Electron + React + Cesium (working client) + a slimmer React **web viewer** sharing the
  same component library and CRDT client.
- **Auth:** accounts + **roles** (client / architect / admin) + per-project membership; OIDC-ready.

### Traffic layer change (per request)
- **Removed** the real-time road-traffic layer (live TomTom/HERE flow).
- **Added "Traffic by time" dataviz** — typical congestion/speed **by hour-of-day and weekday/weekend**
  from **TomTom Traffic Stats / Historical Traffic Volumes** (hourly, distance-weighted annual average;
  30-day free trial key), cached server-side. Rendered as a **time scrubber** that recolors roads by
  typical congestion at the selected hour (deck.gl/Cesium overlay) **+ a clock/heatmap chart**
  (hour × day) in the Site Analysis panel. Static/historical profile — **no live feed**.
  *(Real-time **public transport** GTFS-RT (§4.1) stays — that's transit, not road traffic.)*

### Roadmap impact (re-sequencing)
- **New Milestone S0 — Server Foundation:** API gateway + auth + roles, PostgreSQL/PostGIS + object
  store, Redis job queue, **vLLM** inference, shared tile cache/proxy. Most existing milestones' *logic*
  moves behind this largely unchanged — the client calls the server instead of doing it in-process.
- **Port** providers / agent / PLU / cache to server services (they were already main-process — a modest move).
- **New Milestone S1 — Collaboration:** Yjs CRDT project doc, presence, comments, live job feed.
- **New Milestone S2 — Brief + Feasibility Simulation.**
- **New Milestone S3 — Web viewer** (client/reviewer role).
- Suggested order: **S0 → port subsystems → S1 → S2 → S3**, interleaved with the feature milestones
  (M1–M10) which now target the client+server split.

### Key risks
- **Distributed complexity / ops** — many services; mitigate with Docker Compose, health checks, and a single-box default before K8s.
- **Shared GPU capacity** — team inference + sims contend for the GPU; vLLM batching + a **priority job queue**; size the GPU box to the team.
- **CRDT for 3D** — model massing/import edits as **structured ops** (not raw meshes); keep binaries in object storage, refs in the doc; define rules for semantic conflicts (deleted-then-edited).
- **Offline ↔ online merge** — clear conflict UX for queued offline edits.
- **Self-host burden** — the firm runs infra; ship a turnkey installer, backups (Postgres + object store), and an upgrade path.
- **Traffic-by-time licensing** — TomTom Traffic Stats is free-trial then paid; cache aggressively and label the profile as *indicative*.

---

## 13. Studio Knowledge Agent ("Studio Brain")

The firm's **institutional memory + expert judgment** as an agent. Distinct from the other two brains
and composes with them:
- **Site-analysis agent (§6)** = external facts about *this* site.
- **PLU engine (§5.1)** = *legal* rules (authoritative).
- **Studio Knowledge Agent (§13)** = the studio's *own* past projects, methodology, in-house standards,
  and **judgment** — **advisory**, never overriding legal facts or measured data.

Runs **server-side** (§12) on the shared **vLLM/Gemma 4** as a distributed agent with its **own private
RAG index**, isolated **per firm** — the studio's IP never leaves the self-hosted server.

### Knowledge base — intake & indexing (per decisions)
- **Intake = manual curated upload only.** Nothing enters the KB unless the studio deliberately uploads
  it (no auto-connectors pulling from Drive/SharePoint) — maximum control + confidentiality. An admin
  **Studio Knowledge** UI handles drag-drop / bulk upload of past projects, methodology docs, standards,
  detail libraries, specs, briefs, post-occupancy notes, competition entries, lessons learned.
- **Indexing = hybrid.** Everything uploaded is **auto-parsed + embedded** (pgvector) for broad recall;
  the studio marks **canonical** items (approved details, methodology, exemplar projects) that the agent
  **weights highest and cites preferentially**.
- **Parsing:** PDF/docx/text, images (VLM captioning), CAD/BIM metadata (Rhino/IFC), spreadsheets (cost).
  Per-chunk metadata: project, phase, program type, **location**, date, author, `canonical` flag.

### Capabilities
1. **Brief analysis & red-flag pre-check — BEFORE any simulation (the core ask):** given the client's
   **brief + site location**, the agent reviews the brief for **gaps, inconsistencies, unrealistic or
   missing goals, and risks**, grounded in (a) **studio precedent** ("similar program we did — what
   worked / what bit us") and (b) a **lightweight early site read** (quick PLU zone/envelope §5.1 +
   obvious constraints: flood/heritage/slope/access — *not* a full simulation). Output = **flagged
   problems in the brief + questions to put back to the client**. This is a cheap, fast **Stage-0 gate**
   that runs before the heavy analysis/feasibility work.
2. **Always-on studio copilot (any stage):** across Zone → Analysis → Massing → Impact → Presentation,
   answers "how does the studio usually handle this," surfaces relevant past projects, suggests
   methodology / standards / details, and reviews the current design against firm conventions.
3. **Precedent retrieval:** "our past projects with similar program/site/constraints" → retrieves,
   compares, and summarizes with links to the source projects.
4. **Methodology / process guidance:** applies the studio's own checklists/process to the current stage.
5. **Knowledge capture:** on project completion, offer to add it (curated) to the KB — the brain grows.

### Grounding & trust
- Every suggestion **cites its source** (which past project / doc / canonical reference); canonical
  items rank first.
- **Authority separation (enforced in prompts + UI):** studio agent output is **advisory
  precedent/judgment** — it must **never** override the PLU legal-trust contract (§5.1) or measured site
  data (§4). The UI labels it as advisory.
- **Cold start:** works with an empty KB (falls back to general architectural reasoning) and gets
  sharper as the studio uploads more.

### Workflow placement
- New **Stage 0 — Brief Intake & Studio Review** (entry before Stage 1): the client's brief + site
  location go in; the studio agent returns its red-flag review. Then Stage 1+ proceed.
- The **Studio Copilot** panel is available in **every** stage; ties to the `Brief` and the Feasibility
  Simulation (§12) — the studio pre-check is the *qualitative* early read, the feasibility sim the
  *quantitative* validation.

### Components (server + client)
- `server/studio/`: `ingest.ts` (upload → parse → chunk → embed), `kb.ts` (pgvector index + canonical
  weighting + metadata + per-firm isolation), `agent.ts` (brief-analysis + copilot + retrieval
  orchestration), `precedent.ts` (similar-project search), `prompts/` (brief-critique, advisory, methodology).
- Client: **Studio Knowledge** admin UI (upload, tag canonical, browse KB) + **Studio Copilot** panel
  (all stages) + **Brief Review** panel (Stage 0).
- Types: `StudioDoc`, `StudioProject`, `KbChunk`, `CanonicalRef`, `BriefReview`, `Precedent`.

### Roadmap
- New milestone **S4 — Studio Knowledge Agent** (after S2 Brief + Feasibility, since it references the
  brief; KB **ingestion/admin UI can land earlier** so the studio starts uploading during S0–S2).

### Risks
- **KB quality / hallucination** — cite sources, weight canonical, label advisory; never present
  precedent as fact.
- **IP confidentiality** — private, self-hosted, per-firm isolation + access control; **manual-only
  intake** means no accidental ingestion of unrelated cloud content.
- **Stale precedent** — date metadata + periodic canonical re-review; flag old regulatory/code
  references as possibly outdated (defer to the PLU engine for anything legal).
- **Authority confusion** — hard rule: studio opinion never overrides PLU legal facts or measured site
  data; enforce in prompts + UI.
