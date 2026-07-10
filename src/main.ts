/**
 * Polis — app bootstrap (Milestone A spine).
 * Parcel search / map click → cadastre parcel → Tier-A GPU facts → règlement
 * retrieval → grounded Tier-B extraction → one-at-a-time confirm gate.
 */

import 'maplibre-gl/dist/maplibre-gl.css';
import { createMap, type BaseLayer } from './map/map';
import { geocode } from './data/geocode';
import { fetchParcelDossier, type ParcelDossier } from './plu/fetch';
import { fetchSiteData, type SiteData } from './site/site';
import { fetchReglementText } from './plu/documents';
import { printDossier, downloadDossierMarkdown } from './report/export';
import { extractRules } from './plu/extract';
import { confirmRule, markUndetermined } from './plu/rules';
import { ollamaAvailable } from './llm/ollama';
import { renderDossier, renderEmpty, renderLoading, type DossierHandlers } from './ui/render';

const dock = document.getElementById('dock') as HTMLElement;
const mapEl = document.getElementById('map') as HTMLElement;
const searchForm = document.getElementById('search') as HTMLFormElement;
const searchInput = document.getElementById('search-input') as HTMLInputElement;
const searchResults = document.getElementById('search-results') as HTMLUListElement;

const parcelMap = createMap(mapEl);
let state: { dossier: ParcelDossier | null; site: SiteData | null } = {
  dossier: null,
  site: null,
};

renderEmpty(dock);

// --- render + handlers -----------------------------------------------------

function rerender(): void {
  if (state.dossier) renderDossier(dock, state.dossier, handlers, state.site);
  else renderEmpty(dock);
}

const handlers: DossierHandlers = {
  async onFetchReglement() {
    if (!state.dossier) return;
    const src = await fetchReglementText(state.dossier.tierA.citation.url);
    if (src.text) {
      renderLoading(dock, 'Règlement récupéré — extraction…');
      await runExtraction(src.text);
    } else {
      alert(src.note ?? 'Règlement non récupéré — collez le texte de l’article.');
    }
  },
  async onExtract(text) {
    if (!text.trim()) {
      alert('Collez d’abord le texte de l’article à analyser.');
      return;
    }
    await runExtraction(text);
  },
  onConfirm(key) {
    if (!state.dossier) return;
    state.dossier.rules = state.dossier.rules.map((r) => (r.key === key ? confirmRule(r) : r));
    rerender();
  },
  onUndetermined(key) {
    if (!state.dossier) return;
    state.dossier.rules = state.dossier.rules.map((r) => (r.key === key ? markUndetermined(r) : r));
    rerender();
  },
  onPrint() {
    if (state.dossier) printDossier(state.dossier, state.site);
  },
  onDownloadMd() {
    if (state.dossier) downloadDossierMarkdown(state.dossier, state.site);
  },
};

async function runExtraction(text: string): Promise<void> {
  if (!state.dossier) return;
  if (!(await ollamaAvailable())) {
    alert('Ollama introuvable. Lancez `ollama serve` puis réessayez.');
    rerender();
    return;
  }
  renderLoading(dock, 'Extraction des règles (Ollama/Gemma)…');
  try {
    const rules = await extractRules(text, {
      documentTitle: state.dossier.tierA.partition,
      url: state.dossier.tierA.citation.url,
    });
    // Merge: keep already-confirmed rules, take newly extracted determined ones.
    const prev = new Map(state.dossier.rules.map((r) => [r.key, r] as const));
    state.dossier.rules = rules.map((r) => {
      const p = prev.get(r.key);
      return p && p.confirmed ? p : r;
    });
  } catch (e) {
    alert(`Extraction échouée : ${(e as Error).message}`);
  }
  rerender();
}

// --- parcel selection ------------------------------------------------------

async function selectAt(lon: number, lat: number): Promise<void> {
  renderLoading(dock, 'Recherche de la parcelle et du zonage…');
  parcelMap.flyTo(lon, lat);
  try {
    const dossier = await fetchParcelDossier(lon, lat);
    if (!dossier) {
      renderLoading(dock, 'Aucune parcelle cadastrale à ce point.');
      return;
    }
    state.dossier = dossier;
    state.site = null;
    parcelMap.showParcel(dossier.parcel.geometry);
    parcelMap.showTransit([]);
    rerender();
    // Site data (Milestone B) loads in the background; sun is instant, the rest
    // fills in as providers answer. Re-render when ready.
    void fetchSiteData(dossier.parcel)
      .then((site) => {
        if (state.dossier === dossier) {
          state.site = site;
          parcelMap.showTransit(site.transport);
          rerender();
        }
      })
      .catch(() => {
        /* providers already fail soft; leave the "loading" line */
      });
  } catch (e) {
    renderLoading(dock, `Erreur : ${(e as Error).message}`);
  }
}

parcelMap.onPick((lon, lat) => void selectAt(lon, lat));

// --- search ----------------------------------------------------------------

let searchTimer: number | undefined;
searchInput.addEventListener('input', () => {
  window.clearTimeout(searchTimer);
  const q = searchInput.value;
  searchTimer = window.setTimeout(async () => {
    if (q.trim().length < 3) {
      searchResults.hidden = true;
      return;
    }
    try {
      const hits = await geocode(q);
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

document.querySelectorAll<HTMLButtonElement>('.baselayer .chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.baselayer .chip').forEach((b) => b.classList.remove('on'));
    btn.classList.add('on');
    parcelMap.setBase(btn.dataset.base as BaseLayer);
  });
});
