# Polis as a desktop app: assessment

27 December 2026. **[M]** = measured on the project laptop (i5-1235U, Iris Xe, 16 GB, Windows 11). **[R]** = read in official documentation. **[C]** = read in our code.

## Decision

**Go, with Electron.** The shell is built and works: one window around the existing app, 60 images/s in the workshop, the same Node code behind it. Two things matter more than the shell:

1. **Student drawings have no file.** They sit in one browser store, cannot be moved to another PC, and can be lost (see below). Fix this before a class uses the app.
2. **Electron must be updated at least twice a year.** A version is supported for about six months [R]. If nobody will do that, use Edge app mode instead.

## 1. The shell

| | **Electron 45** (chosen) | Tauri 2 (WebView2) | Local server + Edge app mode |
|---|---|---|---|
| Download / on disk | 121 MB / 336 MB [M] | Far smaller: uses Windows' own WebView2. Node must be added as a separate program [R] | Our files: 27 MB [M], plus Node |
| Start to visible map | 0.5 to 0.9 s; 2.8 s the very first time [M] | Not measured | 0.6 to 0.8 s, server already running [M] |
| Memory, map only | 345 MB [M] | Not measured; same engine as Edge | 300 to 490 MB, plus 59 MB for the server [M] |
| WebGL2 | Yes, on the graphics card [M] | Same engine as Edge, so expected; not measured | Yes, on the graphics card [M] |
| Engine version | We choose it and test it | Changes by itself; we cannot pin it unless we ship 180 MB [R] | Changes by itself |
| Our Node server | Reused as is | Packed into a second program, started and stopped by us, or rewritten in Rust [R] | Reused, but something must start and stop it |
| Install without admin | Yes, per-user installer | Yes [R] | No installer; Node needed |
| Security updates | **Our job**: new version every 8 weeks, about 6 months of support [R] | Windows does it [R] | Windows does it |
| Upkeep for one person | One language | Adds Rust and the C++ build tools [R] | Least code, but no control of the window |

Why not Tauri: its gain is download size. Its cost is a second language, a second process to manage, and a 3D engine that can change under us, while push/pull in both three.js and CesiumJS is the hard requirement. Why not Edge app mode: nothing would own the server, the single window or the print window. It stays available as a fallback: `npm start`, then open the address.

**Limits of these measures.** The workshop held 60 images/s while dragging (95% of images within 17 ms). Memory reached 700 MB with the map, workshop and CesiumJS all open [M]. CesiumJS ran in a small window with one block, without Google's tiles, because the test must not use the real key. **Smoothness with Google's tiles in the app is not measured yet.**

**The port.** Chromium files drawings under the page's address, so Polis always uses 127.0.0.1:41730. If the port is taken, it says so and offers to retry. It never opens on another port, because it would look empty.

## 2. The rest of the stack

| Part | Verdict | Reason |
|---|---|---|
| TypeScript, no UI framework | **Keep** | Works and is small. Reconsider only if panels start to share a lot of state. |
| Vite 5, Vitest 2 | **Change soon** | Vite 5 gets no more fixes, even for security [R]. It is a build tool and is not in the installed app, so students are not exposed. |
| MapLibre 4 | **Change later** | Two major versions behind. Does its job. |
| three.js | **Keep** | Right tool for the workshop: we own the picking and the push/pull. |
| CesiumJS | **Keep, for Google's tiles only** | 23 MB, loaded only when that view opens. Do not merge the two engines: Google's terms bar measuring and tracing on its tiles. |
| clipper2-ts | **Keep** | Small and exact for outlines. |
| localStorage and IndexedDB for drawings | **Change now** | See below. |
| Hidden Python engine | **Keep out of the app** | It is hidden in the interface. Shipping Python would add size for nothing. If it returns, port it to TypeScript. |
| Ollama on the PC | **Keep, optional** | Not bundled: models weigh gigabytes. Only rule extraction and the brief review use it. |
| School LLM server | **Keep, test on site** | The page calls it directly, so the server must accept the origin `http://127.0.0.1:41730` (its CORS option). Not tested from the app. |

### Drawings need a real project file

What the code does today [C]:
- Drawings share a 5 MB store with cached site data. Expired cache entries are only removed when read again. Once the store is full, **a drawing is no longer saved and nothing says so**.
- A drawing is kept only while the parcel's corners match the cadastre. If the cadastre changes, **the workshop starts again and overwrites the old drawing**.
- Nothing can be handed in, backed up or opened on another PC. Only the PLU knowledge base can be exported.

Proposal: a `.polis` file (JSON) with the parcel, drawing, brief and confirmed rules, with Open, Save and Save as, plus automatic saving in IndexedDB. Never put the Cesium key or the assistant's key in it.

## 3. Known vulnerabilities (`npm audit`, 27 December 2026)

19 reports: 4 critical, 5 high, 10 moderate. **Only two are in the shipped app**, and neither looks reachable in how Polis uses the library:

| Package | Report | In Polis | Action |
|---|---|---|---|
| pdfjs-dist 6.1.200 (high) | A hostile PDF can run scripts, through the viewer's scripting option | Polis only extracts text and has no viewer [C] | Update to 6.5 (minor version), then re-read a few règlements to compare the text |
| maplibre-gl 4.7.1 (critical) | Scripts hidden in a map's credit line | Our credit lines are fixed text [C] | Needs 5.24.1 or later: major update, later |

The other 17 are in development tools (Vite, Vitest, esbuild, electron-builder and their dependencies). They concern the PC that develops Polis: do not open unknown web pages while `npm run dev` runs. No major version was changed here.

The installer is **not signed**. SmartScreen warns about downloaded programs it does not know [R]; the usual screen is "Windows protected your PC", then *More info* and *Run anyway*. Some school PCs may block this completely.

## 4. Next steps, in order

1. **Install it on one PC and try the realistic view with the real key**, including push/pull. This is the remaining go/no-go test. (S)
2. **Warn when a drawing cannot be saved, and never overwrite one when the parcel changes.** (S)
3. **Project file: open, save, share.** (M)
4. **Update pdfjs-dist to 6.5**, checking the extracted text. (S)
5. **Move to Vite 8 and Vitest 5.** (M)
6. **Try the assistant with the school's server, from the app.** (S)
7. **Electron update routine:** a new version every three to four months, checked with `npm run app:test`. By 27 April 2027 at the latest, the planned end of version 45 [R]. (S each time)
8. **Automatic updates**, only if several PCs use it. Needs published releases, and signing is advisable. (M)
9. **MapLibre 6.** (M)

Not worth doing: Tauri, merging the two 3D engines, bundling Python or an LLM, macOS (until someone asks).

## Sources

[Electron support policy](https://www.electronjs.org/docs/latest/tutorial/electron-timelines) and [schedule](https://releases.electronjs.org/schedule) · [Electron security](https://www.electronjs.org/docs/latest/tutorial/security) · [Tauri Windows installer](https://v2.tauri.app/distribute/windows-installer/), [Node sidecar](https://v2.tauri.app/learn/sidecar-nodejs/), [prerequisites](https://v2.tauri.app/start/prerequisites/) · [WebView2 versions](https://learn.microsoft.com/en-us/microsoft-edge/webview2/concepts/evergreen-vs-fixed-version) · [Vite releases](https://vite.dev/releases) · [Browser storage limits](https://developer.mozilla.org/en-US/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria) · [SmartScreen](https://learn.microsoft.com/en-us/windows/security/operating-system-security/virus-and-threat-protection/microsoft-defender-smartscreen/) · advisories GHSA-hq66-cqwq-w95j (PDF.js), GHSA-jrc7-96c5-q579 (MapLibre)
