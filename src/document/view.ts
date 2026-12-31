/**
 * The window « Dossier d'analyse » : first the conclusion, then the page layout, with every page shown as it will print.
 * What is shown is what is printed: the preview's own page goes to the printer.
 */

import '../context/context.css';
import './document.css';
import type { ParcelDossier } from '../plu/fetch';
import { downloadBlob } from '../report/export';
import type { SiteData } from '../site/site';
import { clear, el } from '../ui/dom';
import { openPage, pageHead } from '../ui/page';
import { createConclusion, type Held } from './conclusion';
import { isEmpty } from './draft';
import { buildFacts, renumber, shownNow, studentWork, type Shown, type StudentWork } from './facts';
import { createLayout } from './layout';
import { createShelf } from './maps';
import { buildDocument, type DocModel, type DrawnMap, type LostMap } from './model';
import { outlineOf } from './outline';
import { layOut } from './pages';
import { storedStudies, studyPart, type StudyPart } from '../studies/report';
import { openWorkshopHandle } from '../volume/handle';
import { workKey } from '../project/pointer';
import { CHANGED, loadDocument, pictureBlob, saveDocument } from './pictures';

export type DocumentTab = 'conclusion' | 'document';
export interface DocumentHost {
  dossier(): ParcelDossier | null;
  site(): SiteData | null;
  /** Address or name of the place, written on the maps. */
  label(): string;
}
export interface OpenOptions {
  tab?: DocumentTab;
  /** Asked for in the chat: starts the draft, unless there is already a text. The agreement is still asked for. */
  write?: boolean;
}

let current: { dialog: HTMLDialogElement; id: string; tab(t: DocumentTab): void; write(): void } | null = null;

/** Returns false when no parcel is open. */
export function openDocument(host: DocumentHost, { tab = 'conclusion', write = false }: OpenOptions = {}): boolean {
  const dossier = host.dossier();
  if (!dossier) return false;
  if (current?.dialog.open && current.id === dossier.parcel.id) {
    current.tab(tab);
    if (write) current.write();
    return true;
  }
  current?.dialog.close();
  const id = dossier.parcel.id;
  const still = () => host.dossier()?.parcel.id === id ? host.dossier()! : dossier;
  let saved = loadDocument(id);
  let shown: Shown[] = [];
  let student: StudentWork & { failed: number } = { notes: [], points: [], failed: 0 };
  let now: DocumentTab = tab;

  const status = el('p', { class: 'cm-read', role: 'status' });
  const say = (t: string) => { status.textContent = t; };
  /** Once closed: whose document it was. A picture still being read may only join that one. */
  let shut: string | null = null;
  const get = () => (shut === null ? saved : loadDocument(id));
  const set = (d: typeof saved) => {
    if (shut !== null) {
      if (workKey(id) === shut && saveDocument(id, d)) window.dispatchEvent(new CustomEvent(CHANGED, { detail: id }));
      return;
    }
    saved = d;
    if (!saveDocument(id, d)) say('Non enregistré : la mémoire de ce navigateur est pleine. Enregistrez votre projet dans un fichier.');
    if (now === 'document') later();
  };

  // --- pictures and drawings as addresses, given back when the window closes ---------
  const urls = new Map<string, string>();
  const urlOf = (key: string, blob: Blob) => { const u = URL.createObjectURL(blob); urls.set(key, u); return u; };
  const gone = new Set<string>();
  const thumb = async (sha: string): Promise<string | null> => {
    const kept = urls.get(sha);
    if (kept || gone.has(sha)) return kept ?? null;
    const blob = await pictureBlob(id, sha);
    if (blob) return urls.get(sha) ?? urlOf(sha, blob);
    gone.add(sha);
    return null;
  };

  // --- the two sides -----------------------------------------------------------------
  const held = (): Held => ({ dossier: still(), site: host.site(), shown, student });
  const text = createConclusion({ held, get: () => saved.conclusion, set: (conclusion) => set({ ...saved, conclusion }), say });
  const layout = createLayout({ dossier: still, get, set: (d) => { gone.clear(); set(d); }, say, thumb });

  /** Kept for this window once the neighbours are in: the drawings cannot change under it. */
  let forms: StudyPart | null = null;
  async function drawForms(): Promise<StudyPart | null> {
    const w = openWorkshopHandle();
    const live = w?.parcelId === id ? await w.report?.() : null;
    const all = live ?? storedStudies(still());
    const part = all && studyPart(all);
    if (live && !live.missing.length) forms = part; // else asked again with the next pages
    return part;
  }

  // --- the pages ---------------------------------------------------------------------
  const shelf = createShelf(dossier, host.label());
  const outline = outlineOf(dossier);
  const holder = el('div', { class: 'doc-holder' });
  const pane = el('div', { class: 'doc-pane', tabindex: 0, role: 'group', 'aria-label': 'Aperçu des pages' }, holder);
  const where = el('span', { class: 'mono' });
  const zoomed = el('button', { class: 'btn', type: 'button', 'aria-pressed': 'false', onclick: () => { whole = !whole; fit(); } }, 'Page entière');
  const print = el('button', { class: 'btn primary', type: 'button', onclick: () => toPrint() }, 'Exporter en PDF');
  const word = el('button', { class: 'btn', type: 'button', onclick: () => void toWord() }, 'Exporter en Word');
  const retry = el('button', { class: 'btn', type: 'button', hidden: true, onclick: () => { shelf.retry(); void render(); } }, 'Réessayer les cartes');
  const go = (by: number) => { const p = pages(); const at = Math.max(0, Math.min(p.length - 1, here() + by)); pane.scrollTo({ top: p[at] ? p[at].offsetTop * scale : 0 }); };
  const bar = el('div', { class: 'doc-bar' }, el('button', { class: 'btn', type: 'button', 'aria-label': 'Page précédente', onclick: () => go(-1) }, '↑'), where, el('button', { class: 'btn', type: 'button', 'aria-label': 'Page suivante', onclick: () => go(1) }, '↓'), zoomed, el('div', { class: 'cm-out' }, retry, word, print));

  let frame: HTMLIFrameElement | null = null;
  let model: DocModel | null = null;
  let whole = false;
  let scale = 1;
  let run = 0;
  let timer = 0;
  let busy = new AbortController();
  const pages = (): HTMLElement[] => [...(frame?.contentDocument?.body.children ?? [])] as HTMLElement[];
  const here = () => { const p = pages(); const y = pane.scrollTop / scale + 40; const i = p.findIndex((x) => x.offsetTop + x.offsetHeight > y); return i < 0 ? p.length - 1 : i; };
  const tellPage = () => { where.textContent = frame ? `${here() + 1} / ${pages().length}` : ''; };
  pane.addEventListener('scroll', tellPage);

  function fit(): void {
    if (!frame) return;
    const all = pages();
    if (!all.length) return;
    const gap = 19;
    const [w, h] = [Math.max(...all.map((p) => p.offsetWidth)) + 2 * gap, all.at(-1)!.offsetTop + all.at(-1)!.offsetHeight + gap];
    const at = here();
    const into = scale ? pane.scrollTop / scale - (all[at]?.offsetTop ?? 0) : 0;
    const first = all[0];
    scale = Math.min((pane.clientWidth - 14) / w, whole ? (pane.clientHeight - 6) / (first.offsetHeight + 2 * gap) : 1.6);
    frame.style.cssText = `width:${w}px;height:${h}px;transform:scale(${scale})`;
    holder.style.cssText = `width:${w * scale}px;height:${h * scale}px`;
    zoomed.setAttribute('aria-pressed', String(whole));
    zoomed.classList.toggle('on', whole);
    pane.scrollTop = ((all[at]?.offsetTop ?? 0) + Math.max(0, into)) * scale;
    tellPage();
  }
  const resized = new ResizeObserver(() => requestAnimationFrame(fit));
  resized.observe(pane);

  function later(): void {
    clearTimeout(timer);
    print.disabled = word.disabled = true;
    timer = window.setTimeout(() => void render(), 350);
  }
  async function render(): Promise<void> {
    clearTimeout(timer);
    const mine = ++run;
    busy.abort();
    const { signal } = (busy = new AbortController());
    print.disabled = word.disabled = true;
    const { settings, conclusion, pictures } = saved;
    const next = el('iframe', { class: 'doc-frame', sandbox: 'allow-same-origin allow-modals', title: 'Pages du dossier', tabindex: -1 });
    try {
      const wants = settings.parts.some((p) => p.id === 'cartes' && p.on) ? settings.maps : [];
      const maps: (DrawnMap | LostMap)[] = await shelf.get(wants, settings.format, signal, (title, i, of) => say(`Carte ${i} sur ${of} : ${title}…`));
      await Promise.all(pictures.map((p) => thumb(p.file.sha256)));
      const studies = settings.parts.some((p) => p.id === 'etudes' && p.on) ? forms ?? await drawForms() : null;
      if (mine !== run) return;
      retry.hidden = !maps.some((m) => !('svg' in m) && m.why.startsWith('non récupéré'));
      const d = still();
      const site = host.site();
      const m = buildDocument({ dossier: d, site, settings, conclusion, pictures, student, maps, studies, facts: renumber(buildFacts({ dossier: d, site, shown, student }), conclusion.facts) });
      next.style.cssText = 'width:1700px;height:1200px;visibility:hidden';
      holder.append(next);
      say('Mise en page…');
      const laid = await layOut(next.contentDocument!, m, settings, {
        picture: (sha) => urls.get(sha) ?? null, drawing: (svg) => urls.get(svg) ?? urlOf(svg, new Blob([svg], { type: 'image/svg+xml' })), outline,
      });
      if (mine !== run) return next.remove();
      const at = pane.scrollTop / (scale || 1);
      frame?.remove();
      frame = next;
      model = m;
      fit();
      pane.scrollTop = at * scale;
      tellPage();
      print.disabled = word.disabled = false;
      const lost = maps.filter((x) => !('svg' in x)).length;
      say(`${laid.pages} pages.${lost ? ` ${lost} carte${lost > 1 ? 's' : ''} non dessinée${lost > 1 ? 's' : ''} : la raison est dans la partie Cartes.` : ''}${!site ? ' Les données du site ne sont pas encore chargées.' : ''}`);
    } catch (e) {
      next.remove();
      if (mine === run && !signal.aborted) say(`Mise en page impossible (${(e as Error).message}).`);
    }
  }

  const fileName = () => `dossier-${id.replace(/[^\w-]+/g, '-')}`;
  function toPrint(): void {
    if (!frame) return;
    // The name offered for the PDF is the title of the page.
    const w = frame.contentWindow!;
    const title = document.title;
    document.title = fileName();
    w.addEventListener('afterprint', () => { document.title = title; }, { once: true });
    say('Dans la fenêtre d’impression : « Enregistrer au format PDF », échelle 100 %, sans marges.');
    w.focus();
    w.print();
  }
  async function toWord(): Promise<void> {
    if (!model) return;
    print.disabled = word.disabled = true;
    const { signal } = busy;
    try {
      const { wordFile } = await import('./word');
      const blob = await wordFile(model, saved.settings, { picture: (sha) => pictureBlob(id, sha), outline, signal, wait: (t) => say(`Fichier Word : ${t}…`) });
      downloadBlob(blob, `${fileName()}.docx`);
      say('Fichier Word enregistré. Ses pages sont recalculées par Word : relisez-les. Pour l’échelle des plans, préférez le PDF.');
    } catch (e) {
      if (!signal.aborted) say(`Fichier Word impossible (${(e as Error).message}).`);
    } finally { if (!signal.aborted) print.disabled = word.disabled = false; }
  }

  // --- the window --------------------------------------------------------------------
  const tabs = el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Partie de la fenêtre' });
  const body = el('div', { class: 'doc-body' });
  const again = () => { if (now === 'conclusion') text.draw(); };
  const changed = (e: Event) => { if ((e as CustomEvent).detail === id) { saved = loadDocument(id); show(now); } };
  const dialog = el('dialog', { class: 'cm doc', 'aria-labelledby': 'doc-title', onclose: () => {
    // First: it may keep the last words typed, which asks for new pages.
    text.close();
    shut = workKey(id);
    run++;
    busy.abort();
    clearTimeout(timer);
    resized.disconnect();
    for (const u of urls.values()) URL.revokeObjectURL(u);
    window.removeEventListener('polis:settings', again);
    window.removeEventListener(CHANGED, changed);
    if (current?.dialog === dialog) current = null;
    dialog.remove();
  } },
    pageHead('doc-title', 'Dossier d’analyse', () => dialog.close(), tabs, el('span', { class: 'muted page-of' }, host.label())), body, status);
  window.addEventListener('polis:settings', again);
  window.addEventListener(CHANGED, changed);

  function show(t: DocumentTab): void {
    now = t;
    tabs.replaceChildren(...([['conclusion', '1. Conclusion'], ['document', '2. Mise en page']] as const).map(([k, title]) => el('button', { class: k === t ? 'on' : '', type: 'button', 'aria-pressed': String(k === t), onclick: () => show(k) }, title)));
    clear(body);
    if (t === 'conclusion') {
      body.append(text.side, text.main);
      text.draw();
      say('');
    } else {
      body.append(layout.side, el('div', { class: 'doc-view' }, bar, pane));
      layout.draw();
      void render();
    }
  }
  const start = () => { if (isEmpty(saved.conclusion)) text.write(); else say('La conclusion est déjà commencée : « Proposer un autre brouillon » en écrit une autre, à comparer.'); };
  const ready = Promise.all([studentWork(id), shownNow(id)]).then(([mine, seen]) => {
    student = mine;
    shown = seen.items;
    if (dialog.open) show(now);
    if (seen.failed) say('Une couche affichée n’a pas pu être lue : elle n’est pas dans les faits.');
  });
  document.body.append(dialog);
  show(tab);
  openPage(dialog);
  if (write) void ready.then(() => { if (dialog.open) start(); });
  current = { dialog, id, tab: show, write: () => void ready.then(start) };
  return true;
}
