/**
 * Polis — app bootstrap (Milestone A spine).
 * Parcel search / map click → cadastre parcel → Tier-A GPU facts → règlement
 * retrieval → grounded Tier-B extraction → one-at-a-time confirm gate.
 */

import { mountHistory } from './ui/history';
import 'maplibre-gl/dist/maplibre-gl.css';
import { createMap, type BaseLayer } from './map/map';
import { geocode } from './data/geocode';
import { fetchParcelDossier, type ParcelDossier } from './plu/fetch';
import { hourlyTempAt, windAt } from './data/wind';
import { climateAt } from './data/climate';
import { centroid } from './data/geometry';
import { fetchSiteData, type SiteData } from './site/site';
import { fetchReglementText } from './plu/documents';
import { reglementFromGpu } from './plu/gpu';
import { printDossier, downloadDossierMarkdown, downloadJson } from './report/export';
import { extractRules } from './plu/extract';
import { confirmRule, markUndetermined } from './plu/rules';
import { toFeasibilityPluRules } from './plu/trust';
import { ollamaAvailable } from './llm/ollama';
import { renderRulesPanel, renderSitePanel, renderSynthesis, renderEmpty, renderLoading, type DossierHandlers } from './ui/render';
import { renderBrief, type BriefHandlers } from './ui/brief';
import { openSettings } from './ui/settings';
import { openWorkshopHandle } from './volume/handle';
import type { ChatPanel } from './ui/chat';
import { askLab, getSettings } from './config';
import { kb } from './kb/store';
import { findZoneChapter } from './kb/chunk';
import { checkRetained, rereadZone } from './plu/reread';
import { PAGE_BREAK } from './plu/pdfText';
import { keyDefinitions } from './plu/definitions';
import { readChapter, retainReading, withReadings, READER_VERSION } from './plu/readings';
import { blankBrief, loadBrief, saveBrief, type Brief } from './brief/brief';
import { SHOW_CAPACITY } from './config';
import { buildFeasibilityConfig } from './brief/feasibilityConfig';
import { reviewWithAgent, type BriefReview } from './agent/review';
import { openProject, saveProject } from './project/project';
import { moveOldKey } from './realistic/key';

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

function setRail(step: View | 'volume'): void {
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
}

const handlers: DossierHandlers = {
  async onFetchReglement(url) {
    if (!state.dossier) return;
    const ta = reglementBox();
    if (ta) ta.value = 'Récupération du document…';

    // Parse the PDF once per document: reuse the KB-cached text if we have it.
    const gpuDocId = state.dossier.tierA.gpuDocId;
    const cached = gpuDocId ? await kb.getCachedText(gpuDocId) : undefined;
    if (cached?.includes(PAGE_BREAK)) return presentReglement(cached);

    // No cache → we need a URL (the pasted one, the GPU link, or the KB memo).
    let target = url ?? state.dossier.tierA.citation.url;
    const base = getSettings().pluDocBase;
    if (target && base && !/^https?:\/\//i.test(target)) {
      target = base.replace(/\/$/, '') + '/' + target.replace(/^\//, '');
    }
    if (!target) {
      if (ta) ta.value = '';
      alert('Indiquez l’URL du règlement, ou utilisez « Récupérer via le GPU ».');
      return;
    }
    const src = await fetchReglementText(target);
    if (!src.text) {
      if (ta) ta.value = '';
      alert(src.note ?? 'Règlement non récupéré — collez le texte de l’article.');
      return;
    }
    if (src.text.length < 3000) {
      // A one-page note pointing elsewhere (e.g. Annecy) is not a règlement: don't cache it.
      if (ta) ta.value = src.text;
      alert('Ce document est trop court pour être un règlement. Lisez-le : il renvoie sans doute vers un autre site.');
      return;
    }
    if (gpuDocId) {
      void kb.saveDocument({ gpuDocId, communes: [state.dossier.parcel.codeInsee], reglementUrl: target });
    }
    presentReglement(src.text);
  },
  async onFetchFromGpu() {
    if (!state.dossier) return;
    const gpuDocId = state.dossier.tierA.gpuDocId;
    if (!gpuDocId) {
      alert('Le Géoportail de l’urbanisme n’a pas de document pour cette parcelle : il n’y a pas de règlement à récupérer ici.');
      return;
    }
    const ta = reglementBox();
    const cached = await kb.getCachedText(gpuDocId);
    if (cached?.includes(PAGE_BREAK)) return presentReglement(cached);
    if (ta) ta.value = 'Récupération depuis le GPU (fichier officiel, quelques secondes)…';
    const src = await reglementFromGpu(gpuDocId, state.dossier.reglementFile);
    if (!src.text) {
      if (ta) ta.value = '';
      alert(src.note ?? 'Règlement GPU non récupéré.');
      return;
    }
    presentReglement(src.text);
  },
  onRead(text) {
    if (!text.trim()) return alert('Récupérez le règlement, ou collez le texte de l’article.');
    if (!readRules(text)) {
      alert('Aucun article numéroté reconnu dans ce texte. Collez l’article avec son titre (ex. « ARTICLE UA 7 … »).');
    }
  },
  onRetain(key, index) {
    const d = state.dossier;
    if (!d) return;
    const source = { documentTitle: d.tierA.partition, url: d.tierA.citation.url };
    d.rules = d.rules.map((r) => (r.key === key ? retainReading(r, index, source) : r));
    persistZoneToKb();
    rerender();
  },
  async onExtract(text) {
    if (!text.trim()) {
      alert('Collez d’abord le texte de l’article à analyser.');
      return;
    }
    // A local 4B model has a limited context; a whole règlement won't fit.
    if (text.length > 60_000 &&
        !confirm(`Le texte est long (${text.length.toLocaleString('fr-FR')} caractères) et peut ` +
                 'dépasser la fenêtre du modèle local. Extraire quand même ? ' +
                 '(Conseil : ne garder que le chapitre de votre zone.)')) {
      return;
    }
    await runExtraction(text);
  },
  onConfirm(key) {
    if (!state.dossier) return;
    state.dossier.rules = state.dossier.rules.map((r) => (r.key === key ? confirmRule(r) : r));
    persistZoneToKb();
    rerender();
  },
  onUndetermined(key) {
    if (!state.dossier) return;
    state.dossier.rules = state.dossier.rules.map((r) => (r.key === key ? markUndetermined(r) : r));
    persistZoneToKb();
    rerender();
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
      .then((m) => m.openContextMaps({ parcel: p.geometry, label: `${p.commune ?? ''} · parcelle ${p.id}`, codeInsee: p.codeInsee }))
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
    const rules = toFeasibilityPluRules(state.dossier.rules);
    renderLoading(dock, 'Analyse du brief (agent local)…');
    state.review = await reviewWithAgent({
      brief: state.brief,
      rules,
      tierA: state.dossier.tierA,
      terrainAreaM2: state.dossier.terrainAreaM2,
      site: state.site,
    });
    rerender();
  },
  onExportConfig() {
    if (!state.dossier || !state.brief) return;
    const rules = toFeasibilityPluRules(state.dossier.rules);
    const cfg = buildFeasibilityConfig(rules, state.brief, state.dossier.terrainAreaM2);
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

async function runExtraction(text: string): Promise<void> {
  if (!state.dossier) return;
  if (!(await ollamaAvailable())) {
    alert('Ollama introuvable. Lancez `ollama serve` puis réessayez.');
    rerender();
    return;
  }
  renderLoading(dock, 'Extraction des règles (Ollama/Gemma)…');
  try {
    const rules = await extractRules(
      text,
      { documentTitle: state.dossier.tierA.partition, url: state.dossier.tierA.citation.url },
      {
        onProgress: (done, total) =>
          renderLoading(dock, `Extraction des règles (Gemma) — fenêtre ${done}/${total}…`),
      },
    );
    // Merge: keep already-confirmed rules, take newly extracted determined ones.
    const prev = new Map(state.dossier.rules.map((r) => [r.key, r] as const));
    state.dossier.rules = rules.map((r) => {
      const p = prev.get(r.key);
      return p && p.confirmed ? p : { ...r, readings: p?.readings };
    });
    persistZoneToKb(); // one extraction → shared for every parcel in this zone
  } catch (e) {
    alert(`Extraction échouée : ${(e as Error).message}`);
  }
  rerender();
}

/** Zone chapter last loaded from a document (gives pasted-back text its page numbers). */
let loadedChapter: { text: string; firstPage?: number } | null = null;

/** Instant, LLM-free reading of a zone chapter. False when no article was recognised. */
function readRules(text: string): boolean {
  const d = state.dossier;
  if (!d) return false;
  const firstPage = loadedChapter?.text === text ? loadedChapter.firstPage : undefined;
  const { readings } = readChapter(text, d.tierA.zoneCode ?? '', firstPage);
  if (!readings.length) return false;
  // Compare with what was retained from an older reading before replacing it.
  // A single pasted article says nothing about the other rules: those stay as chosen.
  const whole = loadedChapter?.text === text;
  d.rules = withReadings(whole ? checkRetained(d.rules, readings) : d.rules, readings);
  if (whole || !d.rules.some((r) => r.confirmed)) d.readerVersion = READER_VERSION;
  persistZoneToKb();
  rerender();
  const ta = reglementBox();
  if (ta) ta.value = text;
  return true;
}

function reglementBox(): HTMLTextAreaElement | null {
  return document.getElementById('reglement-text') as HTMLTextAreaElement | null;
}

/**
 * Common post-fetch step: cache the full text per document, narrow it to this
 * zone's chapter (so it fits the local model), and load it into the paste box.
 */
function presentReglement(fullText: string): void {
  const d = state.dossier;
  if (!d) return;
  const gpuDocId = d.tierA.gpuDocId;
  if (gpuDocId) void kb.saveCachedText(gpuDocId, fullText);
  d.definitions = keyDefinitions(fullText);
  const zoneCode = d.tierA.zoneCode;
  const chapter = zoneCode
    ? findZoneChapter(fullText, zoneCode)
    : { text: fullText, matchedCode: null, whole: true };
  const ta = reglementBox();
  if (ta) ta.value = chapter.text;
  loadedChapter = { text: chapter.text, firstPage: 'firstPage' in chapter ? chapter.firstPage : undefined };
  if (chapter.whole) {
    // Never read rules from the wrong part of the document.
    alert(
      `Chapitre de la zone ${zoneCode ?? ''} introuvable dans ce document. Aucune règle lue. ` +
        'Ouvrez le document et collez le chapitre de votre zone.',
    );
  } else if (!readRules(chapter.text)) {
    alert(`Chapitre de la zone ${chapter.matchedCode} trouvé, mais aucun article numéroté reconnu.`);
  }
}

/** Persist the current zone's rule snapshot to the KB (process a PLU once). */
function persistZoneToKb(): void {
  const d = state.dossier;
  if (!d) return;
  const { gpuDocId, zoneCode, zoneLabel } = d.tierA;
  if (gpuDocId && zoneCode) {
    void kb.saveZone(gpuDocId, zoneCode, d.rules, zoneLabel, d.readerVersion);
  }
}

// --- parcel selection ------------------------------------------------------

async function selectAt(lon: number, lat: number): Promise<ParcelDossier | null> {
  renderLoading(dock, 'Recherche de la parcelle et du zonage…');
  parcelMap.flyTo(lon, lat);
  try {
    const dossier = await fetchParcelDossier(lon, lat);
    if (!dossier) {
      renderLoading(dock, 'Aucune parcelle cadastrale à ce point.');
      return null;
    }

    // Knowledge base: if this (document, zone) has been extracted before, reuse
    // those rules — no re-download, no re-extraction (process each PLU once).
    const { gpuDocId, zoneCode } = dossier.tierA;
    if (gpuDocId && zoneCode) {
      const known = await kb.getZone(gpuDocId, zoneCode);
      if (known && known.rules.some((r) => r.provenance === 'confirmed' || r.review)) {
        const fresh = rereadZone(known.rules, known.readerVersion, await kb.getCachedText(gpuDocId), zoneCode);
        dossier.rules = fresh.rules;
        dossier.readerVersion = fresh.readerVersion;
        dossier.kbReused = true;
        if (fresh.rules !== known.rules) void kb.saveZone(gpuDocId, zoneCode, fresh.rules, known.libelong, fresh.readerVersion);
      }
      // Remember the règlement URL the studio found for this document (GPU's
      // link is often empty) so it prefills on later parcels of the same PLU.
      const knownDoc = await kb.getDocument(gpuDocId);
      if (knownDoc?.reglementUrl && !dossier.tierA.citation.url) {
        dossier.tierA.citation.url = knownDoc.reglementUrl;
      }
      void kb.saveParcel(dossier.parcel.id, gpuDocId, zoneCode);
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

    state.dossier = dossier;
    state.site = null;
    state.view = 'site';
    state.brief = null;
    state.review = null;
    parcelMap.showParcel(dossier.parcel.geometry);
    parcelMap.showTransit([]);
    rerender();
    // Site data (Milestone B) loads in the background; sun is instant, the rest
    // fills in as providers answer. Re-render when ready.
    const [lon0, lat0] = centroid(dossier.parcel.geometry);
    const wind = windAt(dossier.parcel.codeInsee, lon0, lat0).catch(() => null);
    void fetchSiteData(dossier.parcel)
      .then((site) => {
        if (state.dossier === dossier) {
          state.site = site;
          parcelMap.showTransit(site.transport ?? []);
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
      });
    return dossier;
  } catch (e) {
    renderLoading(dock, `Erreur : ${(e as Error).message}`);
    return null;
  }
}

parcelMap.onPick((lon, lat) => void selectAt(lon, lat));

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

mountHistory(document.querySelector<HTMLElement>('.stage')!, document.querySelector<HTMLElement>('.baselayer')!, parcelMap);

document.getElementById('gear')?.addEventListener('click', () => openSettings());

// --- assistant -------------------------------------------------------------

const chatBox = document.getElementById('chat') as HTMLElement;
const chatToggle = document.getElementById('chat-toggle') as HTMLButtonElement;
let chat: Promise<ChatPanel> | null = null;

function showChat(on: boolean): void {
  chatBox.hidden = !on;
  document.body.classList.toggle('chat-open', on);
  chatToggle.classList.toggle('on', on);
  chatToggle.setAttribute('aria-expanded', String(on));
  if (!on) return chatToggle.focus();
  // The panel and the MCP SDK are only loaded when the assistant is first opened.
  chat ??= lab.then(() => import('./ui/chat')).then((m) => m.createChat(chatBox, {
    dossier: () => state.dossier,
    site: () => state.site,
    workshop: openWorkshopHandle,
    reglementText: (id) => kb.getCachedText(id),
    geocode: (q) => geocode(q),
    openParcel: async (lon, lat) => void (await selectAt(lon, lat)),
  }, () => showChat(false)));
  chat.then((c) => c.open()).catch((e: Error) => { chat = null; showChat(false); alert(`Assistant indisponible : ${e.message}`); });
}
chatToggle.addEventListener('click', () => showChat(chatBox.hidden));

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
