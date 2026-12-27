/**
 * Polis — app bootstrap (Milestone A spine).
 * Parcel search / map click → cadastre parcel → Tier-A GPU facts → règlement
 * retrieval → grounded Tier-B extraction → one-at-a-time confirm gate.
 */

import './pass'; // first: it adds the page's key to every request to /api
import { mountHistory } from './ui/history';
import { watchInput } from './ui/touch';
import 'maplibre-gl/dist/maplibre-gl.css';
import { createMap, type BaseLayer } from './map/map';
import type { Layers } from './map-layers/control';
import { geocode } from './data/geocode';
import { fetchParcelDossier, type ParcelDossier } from './plu/fetch';
import { hourlyTempAt, windAt } from './data/wind';
import { climateAt } from './data/climate';
import { centroid } from './data/geometry';
import { fetchSiteData, type SiteData } from './site/site';
import { reglementFromGpu } from './plu/gpu';
import { printDossier, downloadDossierMarkdown, downloadJson } from './report/export';
import { confirmRule, markUndetermined } from './plu/rules';
import { toFeasibilityPluRules } from './plu/trust';
import { renderRulesPanel, renderSitePanel, renderSynthesis, renderEmpty, renderLoading, type DossierHandlers } from './ui/render';
import { renderBrief, type BriefHandlers } from './ui/brief';
import { openSettings } from './ui/settings';
import { openWorkshopHandle } from './volume/handle';
import { askLab } from './config';
import { choicesOf, withChoices } from './kb/choices';
import { kb } from './kb/store';
import { restoreRules } from './plu/reread';
import { reglementReader } from './plu/reglement';
import { cannotType, checkTyped, judgeTyped, keepScan, loadTyped, rulesOf, saveTyped, scanText, type KeptRule } from './plu/typed';
import { setsAside } from './plu/unchecked';
import { keyDefinitions } from './plu/definitions';
import { retainReading } from './plu/readings';
import { blankBrief, loadBrief, saveBrief, type Brief } from './brief/brief';
import { SHOW_CAPACITY } from './config';
import { buildFeasibilityConfig } from './brief/feasibilityConfig';
import { reviewWithAgent, type BriefReview } from './agent/review';
import { openProject, saveProject } from './project/project';
import { moveOldKey } from './realistic/key';
import { keepPlace, readPlace } from './place';

// Earlier versions left the Cesium key readable in the browser.
void moveOldKey().catch(() => {});
const lab = askLab();

const dock = document.getElementById('dock') as HTMLElement;
const mapEl = document.getElementById('map') as HTMLElement;
const searchForm = document.getElementById('search') as HTMLFormElement;
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const searchResults = document.getElementById('search-results') as HTMLUListElement;

const parcelMap = createMap(mapEl);

// Dev affordance: inspect / manage the knowledge base from the console
// (e.g. `await __kb.stats()`, `await __kb.exportAll()`). Stripped in prod builds.
if (import.meta.env.DEV) (window as unknown as { __kb: typeof kb }).__kb = kb;

type View = 'site' | 'rules' | 'brief';
interface State {
  dossier: ParcelDossier | null;
  site: SiteData | null;
  view: View;
  brief: Brief | null;
  review: BriefReview | null;
}
let state: State = { dossier: null, site: null, view: 'site', brief: null, review: null };

renderEmpty(dock, chooseProject);

// --- render + handlers -----------------------------------------------------

if (!SHOW_CAPACITY) document.querySelector<HTMLElement>('[data-step="feasibility"]')?.style.setProperty('display', 'none');

/** The point that opened the parcel shown. */
let chosen: { lon: number; lat: number } | null = null;

function setRail(step: View | 'volume'): void {
  if (state.dossier && chosen) keepPlace({ ...chosen, step, address: searchInput.value });
  document.querySelectorAll<HTMLButtonElement>('.rail-step').forEach((b) => {
    b.disabled = !state.dossier && b.dataset.step !== 'site';
    b.classList.toggle('on', b.dataset.step === step);
    if (b.dataset.step === step) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
}

function rerender(): void {
  if (!state.dossier) {
    renderEmpty(dock, chooseProject);
    return;
  }
  if (state.view === 'brief' && state.brief) {
    setRail('brief');
    renderBrief(dock, state.brief, state.review, briefHandlers, renderSynthesis(state.dossier, state.site));
  } else if (state.view === 'rules') {
    setRail('rules');
    renderRulesPanel(dock, state.dossier, handlers);
  } else {
    setRail('site');
    renderSitePanel(dock, state.dossier, handlers, state.site);
  }
  if (document.getElementById('workshop')) setRail('volume'); // site data can arrive while it is open
  syncLayers();
}

let layers: Promise<Layers> | null = null;
/** The layers of the map are loaded with the first parcel. They follow the panel, never the other way round. */
function syncLayers(siteLost = false): void {
  layers ??= import('./map-layers/control').then((m) => new Promise<Layers>((done) => parcelMap.whenReady(() => done(m.mountLayers({
    stage: document.querySelector<HTMLElement>('.stage')!, dock, map: parcelMap, onStudy: (lon, lat) => void selectAt(lon, lat), goTo,
  })))));
  layers.then((l) => { if (state.dossier) l.update(state.dossier, state.site, siteLost); })
    .catch((e: Error) => { console.warn('Couches', e); });
}

const handlers: DossierHandlers = {
  onFetchFromGpu: () => reader.fetchFromGpu(),
  onFindPassage: (words) => reader.find(words),
  onRetain(key, index, applies, atTable) {
    const d = state.dossier;
    if (!d) return;
    const source = { documentTitle: d.tierA.partition, url: d.tierA.citation.url };
    d.rules = d.rules.map((r) => (r.key === key ? retainReading(r, index, source, applies, atTable) : r));
    persistZoneToKb();
    rerender();
  },
  onConfirm(key, atTable) {
    if (!state.dossier) return;
    state.dossier.rules = state.dossier.rules.map((r) => (r.key === key ? confirmRule(r, atTable) : r));
    persistZoneToKb();
    rerender();
  },
  onUndetermined(key) {
    if (!state.dossier) return;
    state.dossier.rules = state.dossier.rules.map((r) => (r.key === key ? markUndetermined(r) : r));
    persistZoneToKb();
    rerender();
  },
  async onCheckTyped(f) {
    const d = state.dossier!;
    return checkTyped(f, await textOf(d), d);
  },
  async onSaveTyped(f, atTable, ticked) {
    const d = state.dossier;
    const { gpuDocId, zoneCode } = d?.tierA ?? {};
    if (!d || !gpuDocId || !zoneCode || cannotType(d)) return 'Aucune règle ne peut être saisie sur cette parcelle.';
    const { errors, ticks, scan } = checkTyped(f, await textOf(d), d);
    if (state.dossier !== d) return 'Une autre parcelle a été ouverte.';
    const [error] = Object.values(errors);
    if (error) return error;
    if (ticks.some((t) => !ticked.includes(t.said))) return 'Un point à vérifier a changé. Contrôlez de nouveau la règle.';
    const entry = { ...f, documentId: gpuDocId, zoneCode, confirmed: !scan, ticks: ticks.map((t) => t.said), ...(atTable ? { atTable: true } : {}) } as KeptRule;
    return (await setTyped(d, [...typedOf(d).filter((t) => t.key !== entry.key), entry])) ? null : 'Mémoire du navigateur pleine : la règle n’a pas pu être enregistrée.';
  },
  onConfirmTyped(key, atTable, ticked) {
    const d = state.dossier;
    if (d) void setTyped(d, typedOf(d).map((t) => (t.key === key ? { ...t, confirmed: true, atTable: atTable || undefined, ticks: ticked } : t)));
  },
  onRemoveTyped(key) {
    const d = state.dossier;
    if (d) void setTyped(d, typedOf(d).filter((t) => t.key !== key));
  },
  onStreetWidth(m) {
    const d = state.dossier;
    if (!d) return;
    d.streetWidthM = m ?? undefined;
    if (m) localStorage.setItem(`polis.voie.${d.parcel.id}`, String(m));
    else localStorage.removeItem(`polis.voie.${d.parcel.id}`);
    rerender();
  },
  onStep: (step) => goTo(step),
  onMaps() {
    const p = state.dossier?.parcel;
    if (!p) return;
    void import('./context/view')
      .then((m) => m.openContextMaps({ parcel: p.geometry, label: `${p.commune ?? ''} · parcelle ${p.id}`, codeInsee: p.codeInsee, dossier: state.dossier }))
      .catch((e: Error) => alert(`Cartes indisponibles : ${e.message}`));
  },
  onSaveProject: () => saveNow(),
  onOpenProject: () => chooseProject(),
  onPrint() {
    if (state.dossier) printDossier(state.dossier, state.site, state.review);
  },
  onDownloadMd() {
    if (state.dossier) downloadDossierMarkdown(state.dossier, state.site, state.review);
  },
};

// --- rules typed by a person (plu/typed.ts) --------------------------------

/** The last document read: the browser may still be saving it. */
let lastText: { id: string; text: string } | null = null;
async function textOf(d: ParcelDossier): Promise<string | undefined> {
  const id = d.tierA.gpuDocId;
  if (!id) return undefined;
  return lastText?.id === id ? lastText.text : (await kb.getCachedText(id)) ?? scanText(id);
}
const typedOf = (d: ParcelDossier): KeptRule[] => (d.typed ?? []).map((t) => t.entry);
/** Checked again against the document, each time: nothing typed counts on its own word. */
async function judge(d: ParcelDossier, entries: KeptRule[]): Promise<void> {
  d.typed = judgeTyped(d, entries, entries.length ? await textOf(d) : undefined);
}
/** False, and nothing changed, when the browser is full. */
async function setTyped(d: ParcelDossier, entries: KeptRule[]): Promise<boolean> {
  if (!saveTyped(d.parcel.id, entries)) return false;
  await judge(d, entries);
  if (state.dossier === d) rerender();
  return true;
}
async function textArrived(): Promise<void> {
  const d = state.dossier;
  if (!d?.typed?.length) return;
  await judge(d, typedOf(d));
  if (state.dossier === d) rerender();
}

// --- brief step (Milestone D) ----------------------------------------------

/** three.js is only loaded when the workshop is opened. */
function openVolume(): void {
  const d = state.dossier;
  if (!d) return alert('Choisissez d’abord une parcelle.');
  if (document.getElementById('workshop')) return;
  setRail('volume');
  void import('./volume/workshop')
    .then((m) => {
      // Meanwhile: a second click, or another parcel.
      if (document.getElementById('workshop')) return;
      if (state.dossier === d) m.openWorkshop(d, rerender, saveNow);
      rerender();
    })
    .catch((e: Error) => { alert(`Atelier volume indisponible : ${e.message}`); rerender(); });
}

function openBrief(): void {
  if (!state.dossier) return alert('Choisissez d’abord une parcelle.');
  if (!state.brief) {
    state.brief = loadBrief(state.dossier.parcel.id) ?? blankBrief(state.dossier.parcel.id);
  }
  state.view = 'brief';
  rerender();
}

const briefHandlers: BriefHandlers = {
  onChange(patch) {
    if (!state.brief) return;
    state.brief = { ...state.brief, ...patch };
    saveBrief(state.brief);
    // Don't re-render on every keystroke (would drop focus); state is saved.
  },
  async onAnalyze() {
    if (!state.dossier || !state.brief) return;
    const all = rulesOf(state.dossier);
    const rules = toFeasibilityPluRules(all);
    renderLoading(dock, 'Analyse du brief (agent local)…');
    state.review = await reviewWithAgent({
      brief: state.brief,
      rules,
      all,
      tierA: state.dossier.tierA,
      terrainAreaM2: state.dossier.terrainAreaM2,
      site: state.site,
    });
    rerender();
  },
  onExportConfig() {
    if (!state.dossier || !state.brief) return;
    const all = rulesOf(state.dossier);
    const cfg = buildFeasibilityConfig(toFeasibilityPluRules(all), state.brief, state.dossier.terrainAreaM2, all);
    downloadJson(cfg, `feasibility-${state.dossier.parcel.id.replace(/\s+/g, '-')}.json`);
  },
  onBack: () => goTo('site'),
};

// --- project file ----------------------------------------------------------

function saveNow(): void {
  if (!state.dossier) return alert('Choisissez d’abord une parcelle.');
  (document.activeElement as HTMLElement | null)?.blur(); // a value being typed counts too
  saveProject(state.dossier, state.brief);
}

function chooseProject(): void {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = '.polis';
  input.addEventListener('change', () => { if (input.files?.[0]) void openFile(input.files[0]); });
  input.click();
}

let opening = false;
async function openFile(file: File): Promise<void> {
  if (opening) return;
  if (document.getElementById('workshop')) return alert('Fermez d’abord l’atelier volume, puis ouvrez le projet.');
  opening = true;
  try {
    const done = await openProject(await file.text(), selectAt);
    if (!done || state.dossier !== done.dossier) return;
    if (done.typed) await judge(done.dossier, loadTyped(done.dossier.parcel.id));
    rerender();
    if (done.drawing) openVolume();
  } catch (e) {
    alert((e as Error).message);
  } finally {
    opening = false;
  }
}

document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
  const k = e.key.toLowerCase();
  if (k !== 's' && k !== 'o') return;
  e.preventDefault();
  if (k === 's') saveNow();
  else chooseProject();
});
// A file dropped anywhere on the window; without this the browser would leave Polis to show it.
for (const type of ['dragover', 'drop'] as const) {
  document.addEventListener(type, (e) => {
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    if (type === 'drop' && e.dataTransfer.files[0]) void openFile(e.dataTransfer.files[0]);
  });
}

/** Fetching and reading the règlement, always for the dossier it started with. */
const reader = reglementReader({
  current: () => state.dossier,
  cachedText: async (id) => (lastText?.id === id ? lastText.text : kb.getCachedText(id)),
  saveText: (id, text) => { lastText = { id, text }; void kb.saveCachedText(id, text); void textArrived(); },
  saveScan: (id, pages) => { keepScan(id, pages); void textArrived(); },
  fromGpu: reglementFromGpu,
  say: (message) => alert(message),
  changed: () => { persistZoneToKb(); rerender(); },
});

/** Persist the current zone's rule snapshot to the KB (process a PLU once). */
function persistZoneToKb(): void {
  const d = state.dossier;
  if (!d) return;
  const { gpuDocId, zoneCode, zoneLabel } = d.tierA;
  if (gpuDocId && zoneCode) {
    void kb.saveZone(gpuDocId, zoneCode, d.rules, zoneLabel, d.readerVersion);
    void kb.saveParcel(d.parcel.id, gpuDocId, zoneCode, choicesOf(d.rules));
  }
}

// --- parcel selection ------------------------------------------------------

/** Only the last parcel asked for may open: a slow answer to an earlier one is dropped. */
let asked = 0;

async function selectAt(lon: number, lat: number, signal?: AbortSignal): Promise<ParcelDossier | null> {
  const turn = ++asked;
  const late = () => turn !== asked;
  renderLoading(dock, 'Recherche de la parcelle et du zonage…');
  parcelMap.flyTo(lon, lat);
  try {
    const dossier = await fetchParcelDossier(lon, lat);
    if (late()) return null;
    if (signal?.aborted) { // asked by the assistant, then stopped: what was open stays
      rerender();
      return null;
    }
    if (!dossier) {
      renderLoading(dock, 'Aucune parcelle cadastrale à ce point.');
      return null;
    }

    // Knowledge base: if this (document, zone) has been extracted before, reuse
    // those rules — no re-download, no re-extraction (process each PLU once).
    const { gpuDocId, zoneCode } = dossier.tierA;
    if (gpuDocId && zoneCode) {
      const known = await kb.getZone(gpuDocId, zoneCode);
      if (known && known.rules.some((r) => r.provenance === 'confirmed' || r.review || r.readings?.length)) {
        const fresh = restoreRules(dossier, withChoices(known.rules, await kb.choices(dossier.parcel.id, gpuDocId, zoneCode)), known.readerVersion, await kb.getCachedText(gpuDocId));
        dossier.rules = fresh.rules;
        dossier.readerVersion = fresh.readerVersion;
        dossier.kbReused = !setsAside(dossier);
        if (fresh.readerVersion !== known.readerVersion) {
          void kb.saveZone(gpuDocId, zoneCode, fresh.rules, known.libelong, fresh.readerVersion);
        }
      }
      void kb.saveParcel(dossier.parcel.id, gpuDocId, zoneCode, dossier.kbReused ? choicesOf(dossier.rules) : undefined);
      void kb.saveDocument({
        gpuDocId,
        communes: [dossier.parcel.codeInsee],
        type: dossier.tierA.documentType,
        partition: dossier.tierA.partition,
        approvalDate: dossier.tierA.approvalDate,
        reglementUrl: dossier.tierA.citation.url,
      });
    }

    if (dossier.paris) {
      dossier.streetWidthM = Number(localStorage.getItem(`polis.voie.${dossier.parcel.id}`)) || undefined;
      const text = dossier.kbReused && gpuDocId ? await kb.getCachedText(gpuDocId) : undefined;
      if (text) dossier.definitions = keyDefinitions(text);
    }

    await judge(dossier, loadTyped(dossier.parcel.id));
    if (late()) return null;
    if (signal?.aborted) {
      rerender();
      return null;
    }

    chosen = { lon, lat };
    state.dossier = dossier;
    state.site = null;
    state.view = 'site';
    state.brief = null;
    state.review = null;
    parcelMap.showParcel(dossier.parcel.geometry);
    rerender();
    // Site data (Milestone B) loads in the background; sun is instant, the rest
    // fills in as providers answer. Re-render when ready.
    const [lon0, lat0] = centroid(dossier.parcel.geometry);
    const wind = windAt(dossier.parcel.codeInsee, lon0, lat0).catch(() => null);
    void fetchSiteData(dossier.parcel)
      .then((site) => {
        if (state.dossier === dossier) {
          state.site = site;
          rerender();
          void wind.then((w) => {
            if (state.site !== site) return;
            site.wind = w;
            rerender();
          });
          // Hour by hour comes from the wind's own file, so it never costs a download of its own.
          const hourly = wind.then(() => hourlyTempAt(dossier.parcel.codeInsee)).catch(() => 'missing' as const);
          void climateAt(dossier.parcel.codeInsee, { lon: lon0, lat: lat0, alt: site.topography?.elevationM ?? null })
            .catch((e: Error) => { console.warn('Climat', e); return null; })
            .then(async (c) => {
              const mine = () => state.site === site;
              if (!mine()) return;
              site.climate = c;
              rerender();
              site.hourly = await hourly;
              if (mine()) rerender();
            });
        }
      })
      .catch((e: Error) => {
        console.warn('Site data', e);
        const line = [...document.querySelectorAll<HTMLElement>('.dock p, .dock div')].find((x) => !x.children.length && /^Chargement/.test(x.textContent ?? ''));
        if (state.dossier === dossier && line) {
          line.className = 'missing';
          line.textContent = 'Données du site non récupérées. Cherchez de nouveau l’adresse pour réessayer.';
        }
        if (state.dossier === dossier) syncLayers(true);
      });
    return dossier;
  } catch (e) {
    if (late()) return null;
    renderLoading(dock, `Erreur : ${(e as Error).message}`);
    return null;
  }
}

// Before any parcel, a click chooses one. After, it reads the map; the card offers to study another parcel.
parcelMap.onPick((lon, lat) => {
  if (!state.dossier) return void selectAt(lon, lat);
  void layers?.then((l) => l.pick(lon, lat));
});

// --- search ----------------------------------------------------------------

let searchTimer: number | undefined;
/** Enter came before the results of what is typed: open the first one when they arrive. */
let enterWaits = false;
searchInput.addEventListener('keydown', (e) => {
  const list = [...searchResults.children] as HTMLElement[];
  if (e.key === 'Enter' && !list.length) enterWaits = true;
  if (searchResults.hidden || !list.length) return;
  const at = list.findIndex((x) => x.ariaSelected === 'true');
  if (e.key === 'Enter') {
    e.preventDefault();
    list[Math.max(at, 0)].click();
  } else if (e.key === 'Escape') searchResults.hidden = true;
  else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    const next = e.key === 'ArrowDown' ? (at + 1) % list.length : (at <= 0 ? list.length : at) - 1;
    list.forEach((x, k) => { x.ariaSelected = String(k === next); });
  }
});

searchInput.addEventListener('input', () => {
  window.clearTimeout(searchTimer);
  const q = searchInput.value;
  // The list of the previous words must not be opened by mistake.
  searchResults.replaceChildren();
  searchResults.hidden = true;
  enterWaits = false;
  searchTimer = window.setTimeout(async () => {
    if (q.trim().length < 3) {
      searchResults.hidden = true;
      return;
    }
    try {
      const hits = await geocode(q);
      if (searchInput.value !== q) return; // a slow answer to older words
      searchResults.replaceChildren();
      for (const h of hits) {
        const li = document.createElement('li');
        li.textContent = h.label;
        li.addEventListener('click', () => {
          searchInput.value = h.label;
          searchResults.hidden = true;
          void selectAt(h.lon, h.lat);
        });
        searchResults.append(li);
      }
      searchResults.hidden = hits.length === 0;
      if (enterWaits) (searchResults.firstElementChild as HTMLElement | null)?.click();
      enterWaits = false;
    } catch {
      searchResults.hidden = true;
    }
  }, 250);
});

searchForm.addEventListener('submit', (e) => e.preventDefault());
document.addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    searchInput.focus();
    searchInput.select();
  }
});

// --- base layer toggle -----------------------------------------------------

document.querySelectorAll<HTMLButtonElement>('.baselayer [data-base]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.baselayer [data-base]').forEach((b) => b.classList.remove('on'));
    btn.classList.add('on');
    document.querySelectorAll('.baselayer [data-base]').forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    parcelMap.setBase(btn.dataset.base as BaseLayer);
  });
});

watchInput();
mountHistory(document.querySelector<HTMLElement>('.stage')!, document.querySelector<HTMLElement>('.baselayer')!, parcelMap);

document.getElementById('gear')?.addEventListener('click', () => openSettings());

// --- assistant -------------------------------------------------------------

// The bar at the bottom is always there; its code comes after the map's.
void lab.then(() => import('./ui/chat')).then((m) => m.createChat(document.getElementById('chat')!, {
  dossier: () => state.dossier,
  site: () => state.site,
  brief: () => state.brief ?? (state.dossier && loadBrief(state.dossier.parcel.id)),
  workshop: openWorkshopHandle,
  reglementText: (id) => kb.getCachedText(id),
  geocode: (q) => geocode(q),
  openParcel: async (lon, lat, signal) => void (await selectAt(lon, lat, signal)),
  show: (step) => document.querySelector<HTMLElement>(`.rail-step[data-step="${step}"]`)?.click(),
}));

/** The site first (Site, Règles), the project second (Brief, Volume). Nothing is locked: the order is a guide. */
function goTo(step: View | 'volume'): void {
  if (step === 'volume') return openVolume();
  if (step === 'brief') return openBrief();
  state.view = step;
  rerender();
}

// --- stepper navigation ----------------------------------------------------

document.querySelectorAll<HTMLButtonElement>('.rail-step').forEach((btn) => {
  btn.addEventListener('click', () => {
    if (!state.dossier) return;
    const step = btn.dataset.step;
    // The workshop covers the dossier and the brief: going there closes it (the drawing is saved).
    if (step !== 'volume') openWorkshopHandle()?.close();
    if (step === 'maps') handlers.onMaps();
    else goTo(step === 'feasibility' ? 'brief' : step as View | 'volume');
  });
});

// --- after a reload --------------------------------------------------------

const last = readPlace();
if (last) {
  searchInput.value = last.address;
  void selectAt(last.lon, last.lat).then((d) => { if (d && state.dossier === d && last.step !== 'site') goTo(last.step); });
}
