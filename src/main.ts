/**
 * Polis — app bootstrap (Milestone A spine).
 * Parcel search / map click → cadastre parcel → Tier-A GPU facts → règlement
 * retrieval → grounded Tier-B extraction → one-at-a-time confirm gate.
 */

import './pass'; // first: it adds the page's key to every request to /api
import { mountHistory } from './ui/history';
import { watchInput } from './ui/touch';
import 'maplibre-gl/dist/maplibre-gl.css';
import { AROUND, createMap, type BaseLayer } from './map/map';
import { setTheme, theme } from './ui/theme';
import { el } from './ui/dom';
import { siteSynthesis } from './site/synthesis';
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
import { gateway } from './data/gateway';
import { renderRulesPanel, renderSitePanel, renderSynthesis, renderEmpty, renderLoading, type DossierHandlers } from './ui/render';
import { renderBrief, showBrief, type BriefHandlers } from './ui/brief';
import { openSettings } from './ui/settings';
import { mountShell, tool } from './ui/shell';
import { mountTable } from './ui/table';
import { seasonsSection } from './ui/climate';
import { openWorkshopHandle } from './volume/handle';
import { askLab } from './config';
import { choicesOf } from './kb/choices';
import { kb } from './kb/store';
import { reglementReader } from './plu/reglement';
import { cannotType, checkTyped, keepScan, rulesOf, scanText, type KeptRule } from './plu/typed';
import { retainReading } from './plu/readings';
import { blankBrief, loadBrief, saveBrief, type Brief } from './brief/brief';
import { SHOW_CAPACITY } from './config';
import { buildFeasibilityConfig } from './brief/feasibilityConfig';
import { reviewBrief, reviewWithAgent, type BriefReview } from './agent/review';
import { planText } from './plu/planText';
import { notReadYet } from './plu/unread';
import { openProject, saveProject } from './project/project';
import { clearChat } from './chat/clear';
import { forgetShares } from './chat/share';
import { createFieldwork } from './survey';
import { mountField } from './fielddata';
import { library } from './library/client';
import { createDesk } from './library/desk';
import { ELSEWHERE, takeParcel } from './library/window';
import { applyKept, judge, setTyped, typedOf } from './project/kept';
import { openOn, workKey } from './project/pointer';
import { mountProjects } from './library/screens';
import { moveOldKey } from './realistic/key';
import { keepPlace, readPlace } from './place';
import { leavePages, watchCover } from './ui/page';
import { mountKeys } from './ui/keys';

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
let chosen: { lon: number; lat: number; byChat: boolean } | null = null;

const TITLES = { site: 'Site', rules: 'Règles', brief: 'Brief', volume: 'Volume' } as const;
function setRail(step: View | 'volume'): void {
  shell.title(TITLES[step]);
  const { gpuDocId, citation } = state.dossier?.tierA ?? {};
  readRules.hidden = step !== 'rules' || !gpuDocId;
  official.hidden = step !== 'rules' || !citation?.url;
  if (citation?.url) official.href = citation.url;
  if (step !== 'site') field.close(); // its panel would cover the other steps
  if (state.dossier && chosen) keepPlace({ lon: chosen.lon, lat: chosen.lat, step, address: searchInput.value });
  document.querySelectorAll<HTMLButtonElement>('.rail-step').forEach((b) => {
    b.disabled = !state.dossier && b.dataset.step !== 'site';
    b.classList.toggle('on', b.dataset.step === step);
    if (b.dataset.step === step) b.setAttribute('aria-current', 'step');
    else b.removeAttribute('aria-current');
  });
}

/** The address found by the search: the field keeps an old one after a click on the map. */
let searched: { label: string; lon: number; lat: number } | null = null;
/** The address typed, while its parcel is still the one shown. */
const addressNow = (): string => (searched && chosen?.lon === searched.lon && chosen.lat === searched.lat ? searched.label : '');

function rerender(): void {
  fieldwork.update(state.dossier, state.site);
  window.dispatchEvent(new Event('polis:place')); // the assistant shows the folder linked here (src/chat/attach.ts)
  sayWhere();
  sayNoParcel();
  if (!state.dossier) {
    renderEmpty(dock, chooseProject);
    return;
  }
  if (state.view === 'brief' && state.brief) {
    setRail('brief');
    renderBrief(dock, state.brief, state.dossier, state.review, briefHandlers, renderSynthesis(state.dossier, state.site));
  } else if (state.view === 'rules') {
    setRail('rules');
    renderRulesPanel(dock, state.dossier, handlers);
  } else {
    setRail('site');
    renderSitePanel(dock, state.dossier, handlers, state.site, fieldwork.root, fieldwork.first, addressNow());
    field.entry(dock, state.dossier);
  }
  if (document.getElementById('workshop')) setRail('volume'); // site data can arrive while it is open
  sayWork();
  syncLayers();
}

// --- the frame (src/ui/shell.ts) ---

const listBox = document.getElementById('list')!;
const rulesList = el('div', { class: 'list-scroll', id: 'rules-list', hidden: true });
listBox.append(rulesList);
const drawer = document.getElementById('drawer')!;
const climateTab = el('button', { type: 'button', 'aria-expanded': 'false', 'aria-controls': 'drawer', onclick: () => showClimate(drawer.hidden) }, 'Climat');
document.getElementById('strip')!.append(el('div', { class: 'tabs' }, climateTab));
const none = () => !state.dossier;
const shell = mountShell([
  ['Fichier', () => [
    { label: 'Projets…', run: () => void screens.show() },
    { label: 'Ouvrir un fichier .polis…', key: 'Ctrl+O', run: () => chooseProject() },
    null,
    { label: 'Enregistrer', key: 'Ctrl+S', off: none, run: () => void saveNow() },
    { label: 'Enregistrer un fichier .polis', off: none, run: () => void saveFile() },
    null,
    { label: 'Dossier d’analyse : conclusion et mise en page…', off: none, run: () => handlers.onDocument() },
    { label: 'Exporter l’analyse en PDF', off: none, run: () => handlers.onPrint() },
    { label: 'Exporter l’analyse en Markdown', off: none, run: () => handlers.onDownloadMd() },
    { label: 'Exporter le volume en DXF', off: () => !openWorkshopHandle(), run: () => openWorkshopHandle()?.dxf?.() },
    null,
    { label: 'Réglages…', run: () => openSettings() },
  ]],
  ['Affichage', () => [
    { label: 'Liste à gauche', on: () => shell.isOpen('list'), run: () => shell.fold('list', !shell.isOpen('list')) },
    { label: 'Détails à droite', on: () => shell.isOpen('details'), run: () => shell.fold('details', !shell.isOpen('details')) },
    { label: 'Vue réaliste (Google 3D)', off: () => !state.dossier, run: () => openVolume(() => openWorkshopHandle()?.google?.()) },
    { label: 'Graphiques du climat', on: () => !drawer.hidden, off: () => !state.site?.climate, run: () => showClimate(drawer.hidden) },
    null,
    { label: 'Interface claire', on: () => theme() === 'light', run: () => setTheme(theme() === 'dark' ? 'light' : 'dark') },
    { label: 'Table', on: () => table.on(), run: () => table.toggle() },
  ]],
  ['Aide', () => [
    { label: 'Raccourcis du clavier', run: () => showKeys() },
    { label: 'Réglages de l’assistant…', run: () => openSettings('chat') },
  ]],
]);
const table = mountTable({ turnMap: () => { parcelMap.map.rotateTo(parcelMap.map.getBearing() + 180); } });

function showKeys(): void {
  const keys: [string, string][] = [['Ctrl + K', 'chercher une adresse'], ['Ctrl + J', 'ouvrir l’assistant'], ['Ctrl + S', 'enregistrer le projet'], ['Ctrl + O', 'ouvrir un fichier .polis'], ['Alt + 1 à 5', 'aller à une étape'], ['F6, Maj + F6', 'passer d’une zone de l’écran à la suivante, ou à la précédente'], ['Alt + T', 'aller aux outils de l’étape'], ['Flèches gauche et droite', 'passer d’un outil au suivant'], ['Ctrl + Z, Ctrl + Y', 'annuler, rétablir dans l’atelier'], ['Échap', 'annuler ce qui est en cours']];
  const box = el('dialog', { class: 'modal', 'aria-labelledby': 'keys-title' }, el('h2', { id: 'keys-title' }, 'Raccourcis du clavier'),
    ...keys.map(([k, v]) => el('div', { class: 'kv' }, el('span', { class: 'v' }, k), el('span', {}, v))),
    el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => box.close() }, 'Fermer')));
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
}

const frameOn = (metres: number) => { if (state.dossier) parcelMap.frameParcel(state.dossier.parcel.geometry, metres); };
const readRules = tool('Récupérer le règlement', 'M12 4v11M8 11l4 4 4-4M5 20h14', () => {
  readRules.disabled = true;
  void Promise.resolve(handlers.onFetchFromGpu()).finally(() => { readRules.disabled = false; });
}, { title: 'Depuis le Géoportail de l’urbanisme (GPU), document en vigueur' });
const official = el('a', { class: 'tb', target: '_blank', rel: 'noopener' }, 'Document officiel');
const framing = tool('Cadrer la parcelle', 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', () => frameOn(AROUND));
const around = tool('Secteur', 'M4 5h16v14H4zM10 10h4v4h-4z', () => frameOn(600), { title: 'Cadrer sur tout le carré de données' });
document.getElementById('act-tools')!.append(readRules, official, framing, around);
const observe = tool('Observation', 'M12 5v14M5 12h14', () => {
  if (!state.dossier) return;
  if (state.view !== 'site') goTo('site');
  document.querySelector<HTMLElement>('[data-field="open"]')?.click();
}, { title: 'Ajouter une photo, un croquis, un comptage ou un entretien, placé sur la carte' });
document.getElementById('act-more')!.append(observe);
/** With no parcel there is nothing to read, frame or observe. */
const needParcel = [framing, around, observe].map((b) => [b, b.title] as const);
function sayNoParcel(): void {
  const none = !state.dossier;
  if (none) readRules.hidden = official.hidden = true;
  for (const [b, title] of needParcel) {
    b.disabled = none;
    b.title = none ? 'Choisissez d’abord une parcelle' : title;
  }
}
sayNoParcel();
watchCover();
mountKeys();

/** The charts under the map. Closed, or opened again when the measures arrive. */
let chartsOf: SiteData['climate'] | null = null;
function showClimate(on: boolean): void {
  const site = state.site;
  on &&= !!site?.climate;
  drawer.hidden = !on;
  climateTab.setAttribute('aria-expanded', String(on));
  if (on && chartsOf !== site!.climate) drawer.replaceChildren(seasonsSection(site!, true));
  chartsOf = on ? site!.climate : null;
}
document.addEventListener('polis:drawer', () => showClimate(true));

function sayWhere(): void {
  const d = state.dossier;
  shell.where(d ? [d.parcel.id, d.terrainAreaM2 ? `${Math.round(d.terrainAreaM2).toLocaleString('fr-FR')} m²` : '', d.tierA.zoneCode ? `zone ${d.tierA.zoneCode}` : ''].filter(Boolean) : []);
  climateTab.disabled = !state.site?.climate;
  if (!drawer.hidden && chartsOf !== state.site?.climate) showClimate(true);
}

/** Under each step of the rail: what waits there. And the subjects of the règlement, one line each. */
function sayWork(): void {
  const d = state.dossier!;
  const missing = siteSynthesis(d, state.site).filter((p) => p.state === 'missing').length;
  shell.say('site', state.site ? (missing ? `${missing} manque${missing > 1 ? 's' : ''}` : '') : 'chargement', missing > 0);
  const all = rulesOf(d).filter((r) => r.tier === 'B');
  const kept = all.filter((r) => r.confirmed).length;
  const wait = all.filter((r) => !r.confirmed && r.readings?.length).length;
  shell.say('rules', d.tierA.isRnu ? 'RNU' : kept ? `${kept} retenue${kept > 1 ? 's' : ''}${wait ? `, ${wait} à lire` : ''}` : wait ? `${wait} à lire` : 'à récupérer');
  shell.say('maps', 'au choix');
  const work = desk.mine(d.parcel.id);
  const written = work ? state.brief ?? loadBrief(d.parcel.id) : null;
  shell.say('brief', written && (written.goal?.trim() || written.seen?.trim() || written.users?.trim() || written.rooms?.length) ? 'commencé' : 'à écrire');
  showBrief(state.view === 'brief');
  const rules = state.view === 'rules';
  rulesList.hidden = !rules;
  listBox.querySelector<HTMLElement>('.ml')?.toggleAttribute('hidden', rules || state.view === 'brief');
  if (!rules) return;
  const seen = rulesList.querySelector<HTMLElement>('[aria-current]')?.dataset.key;
  rulesList.replaceChildren(el('h2', {}, 'Sujets du règlement'), ...(all.length ? all.map((r) => {
    const place = dock.querySelector<HTMLDetailsElement>(`details[data-key="${r.key}"]`);
    const status = place?.querySelector(':scope > summary > .rstatus')?.textContent ?? (r.confirmed ? 'retenue' : planText(d.tierA.planRules, r.key) ? 'au plan, à vérifier' : notReadYet(d) ? 'pas encore lu' : 'non déterminé');
    return el('button', {
      class: 'it', type: 'button', 'data-key': r.key, 'aria-current': r.key === seen ? 'true' : undefined,
      onclick: (e) => {
        rulesList.querySelector('[aria-current]')?.removeAttribute('aria-current');
        (e.currentTarget as HTMLElement).setAttribute('aria-current', 'true');
        dock.querySelectorAll<HTMLDetailsElement>('details[data-key]').forEach((x) => { x.open = x === place; });
        (place ?? dock.querySelector('[data-undetermined]') ?? dock.querySelector('[data-gate]'))?.scrollIntoView();
      },
    }, el('span', {}, r.label), el('small', {}, status));
  }) : [el('p', { class: 'list-empty' }, 'Aucun règlement à lire ici.')]));
}

let layers: Promise<Layers> | null = null;
/** The layers of the map are loaded with the first parcel. They follow the panel, never the other way round. */
function syncLayers(siteLost = false): void {
  layers ??= import('./map-layers/control').then((m) => new Promise<Layers>((done) => parcelMap.whenReady(() => done(m.mountLayers({
    list: listBox, line: document.getElementById('strip')!, dock, map: parcelMap, onStudy: (lon, lat) => void selectAt(lon, lat), goTo, toBoard: openMaps,
  })))));
  layers.then((l) => { if (state.dossier) l.update(state.dossier, state.site, siteLost); })
    .catch((e: Error) => { console.warn('Couches', e); });
}

/** « Dossier d'analyse »: the conclusion and the document (src/document). False when nothing can be opened. */
function openAnalysisDocument(tab: 'conclusion' | 'document', write = false): boolean {
  const id = state.dossier?.parcel.id;
  if (!id) return false;
  // It shows the student's words: first, whose project is it?
  if (!desk.mine(id)) { void screens.ask(); return false; }
  if (desk.replacing) { screens.toast('Un projet est en cours d’ouverture : le dossier s’ouvrira ensuite.'); return false; }
  void import('./document/view').then((m) => m.openDocument({
    dossier: () => state.dossier,
    site: () => state.site,
    label: () => { const p = state.dossier?.parcel; return p ? `${p.commune ?? ''} · parcelle ${p.id}` : ''; },
  }, { tab, write })).catch((e: Error) => alert(`Dossier indisponible : ${e.message}`));
  return true;
}

/** « Planches »: the maps to scale, then what leads to the drawings of the project and to the documents. */
function openMaps(first?: string): void {
  const p = state.dossier?.parcel;
  if (!p) return;
  const drawings = () => {
    openVolume();
    // The workshop loads, or first asks whose project it is.
    let turns = 0;
    const wait = setInterval(() => { const w = openWorkshopHandle(); if (w || ++turns > 100) { clearInterval(wait); w?.go?.('dessins'); } }, 100);
  };
  void import('./context/view')
    .then((m) => m.openContextMaps({
      parcel: p.geometry, label: `${p.commune ?? ''} · parcelle ${p.id}`, codeInsee: p.codeInsee, dossier: state.dossier, first,
      also: [
        { name: 'Projet', items: [{ label: 'Plan masse, coupe et vues', say: 'dans Volume, page Dessins', run: () => { leavePages(); drawings(); } }] },
        { name: 'Documents', items: [
          { label: 'Dossier d’analyse', say: 'conclusion et mise en page', run: () => void openAnalysisDocument('document') },
          { label: 'Ma synthèse du site', say: 'vos mots, avec les preuves', run: () => fieldwork.openSynthesis() },
          { label: 'Feuille de relevé', say: 'à imprimer avant la visite', run: () => fieldwork.openSheet() },
        ] },
      ],
    }))
    .catch((e: Error) => alert(`Cartes indisponibles : ${e.message}`));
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
    const key = workKey(d.parcel.id);
    const { errors, ticks, scan } = checkTyped(f, await textOf(d), d);
    if (state.dossier !== d || workKey(d.parcel.id) !== key) return 'Un autre projet a été ouvert.';
    const [error] = Object.values(errors);
    if (error) return error;
    if (ticks.some((t) => !ticked.includes(t.said))) return 'Un point à vérifier a changé. Contrôlez de nouveau la règle.';
    const entry = { ...f, documentId: gpuDocId, zoneCode, confirmed: !scan, ticks: ticks.map((t) => t.said), ...(atTable ? { atTable: true } : {}) } as KeptRule;
    return (await keepTyped(d, [...typedOf(d).filter((t) => t.key !== entry.key), entry])) ? null : 'Mémoire du navigateur pleine : la règle n’a pas pu être enregistrée.';
  },
  onConfirmTyped(key, atTable, ticked) {
    const d = state.dossier;
    if (d) void keepTyped(d, typedOf(d).map((t) => (t.key === key ? { ...t, confirmed: true, atTable: atTable || undefined, ticks: ticked } : t)));
  },
  onRemoveTyped(key) {
    const d = state.dossier;
    if (d) void keepTyped(d, typedOf(d).filter((t) => t.key !== key));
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
  onMaps: () => openMaps(),
  onDocument: () => void openAnalysisDocument('document'),
  onSaveProject: () => void saveFile(),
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
/** False, and nothing changed, when the browser is full. */
async function keepTyped(d: ParcelDossier, entries: KeptRule[]): Promise<boolean> {
  // While another project is being opened, what is on the screen is still the one before.
  if (desk.replacing || !(await setTyped(d, entries, textOf))) return false;
  if (state.dossier === d) rerender();
  return true;
}
async function textArrived(): Promise<void> {
  const d = state.dossier;
  if (!d?.typed?.length) return;
  await judge(d, typedOf(d), textOf);
  if (state.dossier === d) rerender();
}

// --- brief step (Milestone D) ----------------------------------------------

/** three.js is only loaded when the workshop is opened. */
function openVolume(then?: () => void): void {
  const d = state.dossier;
  if (!d) return alert('Choisissez d’abord une parcelle.');
  if (document.getElementById('workshop')) return then?.();
  if (!desk.mine(d.parcel.id)) return void screens.ask();
  if (desk.replacing) return screens.toast('Un projet est en cours d’ouverture : l’atelier s’ouvrira ensuite.');
  setRail('volume');
  void import('./volume/workshop')
    .then((m) => {
      // Meanwhile: a second click, or another parcel.
      if (document.getElementById('workshop')) return;
      if (state.dossier === d && !desk.replacing) m.openWorkshop(d, rerender, () => void saveNow(), addressNow());
      rerender();
      if (document.getElementById('workshop')) then?.();
    })
    .catch((e: Error) => { alert(`Atelier volume indisponible : ${e.message}`); rerender(); });
}

function openBrief(): void {
  if (!state.dossier) return alert('Choisissez d’abord une parcelle.');
  if (!desk.mine(state.dossier.parcel.id)) return void screens.ask();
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
    const [d, key] = [state.dossier, workKey(state.dossier.parcel.id)];
    const facts = {
      brief: state.brief,
      rules,
      all,
      tierA: state.dossier.tierA,
      terrainAreaM2: state.dossier.terrainAreaM2,
      site: state.site,
    };
    // What Polis checks itself is there at once; the words of the local model follow, if there is one.
    const first = state.review = reviewBrief(facts);
    rerender();
    const review = await reviewWithAgent(facts);
    if (state.dossier !== d || workKey(d.parcel.id) !== key || state.review !== first || !review.narrative) return;
    state.review = review;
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

/** Field sheet, predictions, the student's own synthesis, the climate to come (src/survey). */
const fieldwork = createFieldwork({
  address: addressNow,
  onVolume() { goTo('volume'); },
  onBrief(said) {
    goTo('brief');
    if (state.view !== 'brief' || !state.brief) return;
    const goal = state.brief.goal.trim();
    if (!goal.includes(said)) briefHandlers.onChange({ goal: goal ? `${goal}\n\n${said}` : said });
    rerender();
  },
});

/** Photos, sketches, counts and interviews, placed on the map (src/fielddata). */
const field = mountField({
  stage: document.querySelector<HTMLElement>('.stage')!, map: parcelMap,
  allow: (id) => { if (desk.replacing) return false; if (desk.mine(id)) return true; void screens.ask(); return false; },
});

// --- project file ----------------------------------------------------------

/** The synthesis, the predictions, the field sheet, the document: each is about one project, and writes its last words when it closes. */
function closePages(): boolean {
  field.close();
  const pages = document.querySelectorAll<HTMLDialogElement>('dialog.sv[open], dialog.cm[open]');
  for (const page of pages) page.close();
  return pages.length > 0;
}
// The student's words found on a parcel are shown only once somebody has said, in this window, whose project it is.
for (const part of [fieldwork.first, fieldwork.root]) part.addEventListener('click', (e) => {
  const id = state.dossier?.parcel.id;
  if (!id || desk.mine(id) || !(e.target as Element).closest('.fw-do button')) return;
  e.stopPropagation();
  void screens.ask();
}, true);

const nextFrame = () => new Promise<void>((done) => { requestAnimationFrame(() => done()); setTimeout(done, 200); });
const desk = createDesk({
  dossier: () => state.dossier,
  brief: () => state.brief,
  async closePages() {
    if (closePages()) await nextFrame().then(nextFrame);
  },
  async closeWorkshop() {
    openWorkshopHandle()?.close();
    // Its last change is written at the next image.
    await nextFrame();
    await nextFrame();
  },
  async changed(other) {
    const d = state.dossier!;
    if (other) forgetShares();
    state.brief = null;
    state.review = null;
    if (state.view === 'brief') state.view = 'site';
    // The conversation is about the project before, or was somebody else's. Not when the assistant itself opened this parcel.
    if (other || !chosen?.byChat) clearChat();
    await applyKept(d, true, textOf);
    if (state.dossier === d) rerender();
  },
  busy: (text) => screens.busy(text),
}, library, () => {
  screens.paint();
  if (desk.status.problem !== told && (told = desk.status.problem)) screens.toast(told, true);
});
/** The last problem shown: it is said once, and stays in « Projets ». */
let told = '';
const screens = mountProjects(document.getElementById('rail-res')!, () => desk, {
  parcelId: () => state.dossier?.parcel.id ?? null,
  goTo: async (lon, lat) => { leaveWorkshop(); return (await selectAt(lon, lat, undefined, false))?.parcel.id ?? null; },
  save: async () => { await desk.save('kept'); },
  saveFile: () => saveFile(),
  chooseFile: () => chooseProject(),
  async leave() {
    if (closePages()) await nextFrame().then(nextFrame); // their last words are written as they close
    await desk.autosave();
    desk.leave();
    forgetShares();
    // The next person decides again whether Claude may read their work. A server that does not answer must not keep them waiting.
    await Promise.race([import('./chat/bridge').then((m) => m.setMcp({ on: false, edit: false })).catch(() => undefined), new Promise((r) => setTimeout(r, 2000))]);
    location.reload(); // nothing of the person before stays on the screen or in the conversation
  },
});
/** Saved while it is still open: when the browser is full, the workshop alone has the last drawing. */
function leaveWorkshop(): void {
  void desk.autosave();
  openWorkshopHandle()?.close();
}
document.addEventListener('polis:workshop-leaving', () => void desk.autosave());
setInterval(() => void desk.autosave(), 120_000);
document.addEventListener('visibilitychange', () => { if (document.hidden) void desk.autosave(); });
window.addEventListener('pagehide', () => void desk.autosave());

/** In the library; without one, as a file. */
async function saveNow(): Promise<void> {
  if (!state.dossier) return alert('Choisissez d’abord une parcelle.');
  if (!desk.mine(state.dossier.parcel.id)) return void screens.ask();
  (document.activeElement as HTMLElement | null)?.blur(); // a value being typed counts too
  if (desk.state.is === 'none') return saveFile();
  try {
    await desk.save('kept');
    if (!desk.status.problem) screens.toast(`« ${desk.status.open?.name} » est enregistré dans la bibliothèque.`);
  } catch (e) {
    screens.toast(`Pas enregistré dans la bibliothèque : ${(e as Error).message} Un fichier .polis est enregistré à la place.`, true);
    await saveFile();
  }
}
async function saveFile(): Promise<void> {
  if (!state.dossier) return alert('Choisissez d’abord une parcelle.');
  (document.activeElement as HTMLElement | null)?.blur();
  try {
    const said = await saveProject(state.dossier, state.brief, (p) => screens.busy(`Lecture des modèles… ${Math.round(p * 100)} %`));
    if (said) screens.toast(said, true);
  } catch (e) {
    alert((e as Error).message);
  }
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
    screens.busy('Lecture du projet…');
    const done = await openProject(file, file.name.replace(/\.polis$/i, ''), (lon, lat) => selectAt(lon, lat, undefined, false), desk, () => state.brief);
    if (!done || state.dossier !== done.dossier) return;
    if (done.said) alert(done.said);
    if (done.drawing) openVolume();
  } catch (e) {
    alert((e as Error).message);
  } finally {
    opening = false;
    // Not opened in the end: what is on this parcel is still somebody's.
    if (state.dossier && !desk.mine(state.dossier.parcel.id)) void screens.ask();
  }
}

document.addEventListener('keydown', (e) => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
  const k = e.key.toLowerCase();
  if (k !== 's' && k !== 'o') return;
  e.preventDefault();
  if (k === 's') void saveNow();
  else chooseProject();
});
// A project opened from the desktop (desktop/main.ts).
document.addEventListener('polis:project', (e) => {
  const { name, data } = (e as CustomEvent<{ name: string; data: string }>).detail;
  void openFile(new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name));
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
    // While another project is being opened, these rules are still those of the one before.
    if (desk.replacing || !desk.mine(d.parcel.id)) return;
    const own = choicesOf(d.rules);
    void kb.saveParcel(d.parcel.id, gpuDocId, zoneCode, own).then(() => (Object.keys(own).length && !openOn(d.parcel.id) && state.dossier === d ? desk.begin() : undefined))
      .catch((e: Error) => screens.toast(`Pas enregistré dans la bibliothèque : ${e.message}`, true));
  }
}

// --- parcel selection ------------------------------------------------------

/** Only the last parcel asked for may open: a slow answer to an earlier one is dropped. */
let asked = 0;

/** The parcel on the screen is this window's again, after another one was asked for and not shown. */
const stay = () => { const id = state.dossier?.parcel.id; if (id) void takeParcel(id).then(() => desk.arrive(id)).catch(() => {}); };

/** `ask`: whose project it is, when the parcel already has work. Not when a project is being opened there. */
async function selectAt(lon: number, lat: number, signal?: AbortSignal, ask = true): Promise<ParcelDossier | null> {
  const turn = ++asked;
  closePages();
  void desk.autosave(); // what is open, before leaving it
  const late = () => turn !== asked;
  renderLoading(dock, 'Recherche de la parcelle et du zonage…');
  showBrief(false);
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

    const { gpuDocId } = dossier.tierA;
    if (gpuDocId) {
      void kb.saveDocument({
        gpuDocId,
        communes: [dossier.parcel.codeInsee],
        type: dossier.tierA.documentType,
        partition: dossier.tierA.partition,
        approvalDate: dossier.tierA.approvalDate,
        reglementUrl: dossier.tierA.citation.url,
      });
    }

    // The parcel is this window's before anything of its work is read.
    const { id } = dossier.parcel;
    const got = await takeParcel(id);
    if (late()) return null;
    if (!got) {
      if (!state.dossier) renderEmpty(dock, chooseProject);
      else rerender();
      if (!ask) throw new Error(ELSEWHERE);
      screens.toast(ELSEWHERE, true);
      return null;
    }
    const whose = await desk.arrive(id).catch((e: Error) => { screens.toast(e.message, true); return true; });
    if (late()) return null;
    await applyKept(dossier, !whose, textOf);
    if (late()) return null;
    if (signal?.aborted) {
      stay();
      rerender();
      return null;
    }

    if (state.dossier && state.dossier.parcel.id !== id) gateway()?.leave(); // what the last parcel was still waiting for
    chosen = { lon, lat, byChat: !!signal };
    state.dossier = dossier;
    state.site = null;
    state.view = 'site';
    state.brief = null;
    state.review = null;
    parcelMap.showParcel(dossier.parcel.geometry);
    rerender();
    screens.paint();
    if (whose) { if (ask) void screens.ask(); } else void desk.autosave();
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
    if ((e as Error).message === ELSEWHERE) throw e;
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
  const list = [...searchResults.querySelectorAll<HTMLElement>('li:not(.note)')];
  if (e.key === 'Enter' && !list.length) enterWaits = true;
  if (e.key === 'Escape' && !searchResults.hidden) { e.preventDefault(); searchResults.hidden = true; }
  if (searchResults.hidden || !list.length) return;
  const at = list.findIndex((x) => x.ariaSelected === 'true');
  if (e.key === 'Enter') {
    e.preventDefault();
    list[Math.max(at, 0)].click();
  } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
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
          searched = { label: h.label, lon: h.lon, lat: h.lat };
          searchResults.hidden = true;
          screens.leave();
          void selectAt(h.lon, h.lat);
        });
        searchResults.append(li);
      }
      searchResults.hidden = hits.length === 0;
      if (!hits.length) sayNoResult('Aucune adresse trouvée', 'status');
      if (enterWaits) (searchResults.firstElementChild as HTMLElement | null)?.click();
      enterWaits = false;
    } catch {
      if (searchInput.value === q) sayNoResult('Pas de connexion : la recherche d’adresse a besoin d’internet', 'alert');
    }
  }, 250);
});

/** A line of the list that says why there is nothing to choose. */
function sayNoResult(text: string, role: 'status' | 'alert'): void {
  const said = el('span', { role });
  searchResults.replaceChildren(el('li', { class: 'note' }, said));
  searchResults.hidden = false;
  requestAnimationFrame(() => { said.textContent = text; }); // written once it is there, so that it is announced
}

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
  brief: () => state.brief ?? (state.dossier && desk.mine(state.dossier.parcel.id) ? loadBrief(state.dossier.parcel.id) : null),
  workshop: openWorkshopHandle,
  reglementText: (id) => kb.getCachedText(id),
  geocode: (q) => geocode(q),
  openParcel: async (lon, lat, signal) => void (await selectAt(lon, lat, signal)),
  show: (step) => document.querySelector<HTMLElement>(`.rail-step[data-step="${step}"]`)?.click(),
  document: openAnalysisDocument,
  mine: (id) => desk.mine(id),
  project: () => { const id = state.dossier?.parcel.id; return id !== undefined && desk.mine(id) ? openOn(id)?.id ?? null : null; },
}));

/** The site first (Site, Règles), the project second (Brief, Volume). Nothing is locked: the order is a guide. */
function goTo(step: View | 'volume'): void {
  leavePages();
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
    if (step !== 'volume') {
      if (step !== 'maps' && openWorkshopHandle()?.unsaved?.() && !confirm('Dessin non enregistré : la mémoire du navigateur est pleine. Fermer l’atelier quand même ?')) return;
      if (step !== 'maps') leaveWorkshop(); // « Planches » lies over it, and closing it comes back to it
    }
    if (step === 'maps') handlers.onMaps();
    else goTo(step === 'feasibility' ? 'brief' : step as View | 'volume');
  });
});

// --- after a reload --------------------------------------------------------

const last = readPlace();
if (!last) void screens.show().catch((e: Error) => screens.toast(e.message, true)); // nothing under way: the projects first
if (last) {
  searchInput.value = last.address;
  void selectAt(last.lon, last.lat).then((d) => { if (d && state.dossier === d && last.step !== 'site') goTo(last.step); });
}
