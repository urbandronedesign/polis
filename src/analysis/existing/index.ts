/**
 * « Garder ou démolir ? »: one sheet for each building standing on the parcel. Polis gives the published values and asks;
 * it never answers. Entry point: `createExisting` (analysis/contract.ts).
 */

import './existing.css';
import { neighbourTriangles } from '../../simulation/shapes';
import { printPages } from '../../survey/print';
import { deliberate } from '../../ui/deliberate';
import { clear, el } from '../../ui/dom';
import { polygons } from '../../volume/frame';
import { roofMesh } from '../../volume/lod2';
import { pathsArea } from '../../volume/shape';
import type { Neighbour } from '../../volume/site3d';
import type { Analysis, AnalysisOptions } from '../contract';
import { chips, keyed, watchView } from '../facades/kit';
import { createCells3D, type Painted } from '../facades/layer';
import { bdnbDate, fr, NONE, LOST, rowsOf, SOURCES, warnings, type Given, type Measured, type Row } from './facts';
import { loadBuildings, loadGroups, match, type Building, type Group, type Groups } from './load';
import { existingKey, isBlank, loadExisting, MAX_TEXT, noAnswers, QUESTIONS, saveAnswers, type Answers } from './part';
import { A4, pagesOf } from './print';

const TITLE = 'Garder ou démolir ?';
/** The chosen building on the model. Fixed, as in the other analyses; the outline and the words say the same. */
const LIT = '#d08a2e';

export interface ExistingAnalysis extends Analysis { withKey(b: Blob | null): Promise<Blob | null> }

export function createExisting(o: AnalysisOptions): ExistingAnalysis {
  const { frame } = o;
  const { parcel } = o.dossier;
  const land = polygons(parcel.geometry, frame);
  const layer = createCells3D(o.stage, 'garder-demolir');
  const strip = el('div', { class: 'vw-legend an-legend ex-strip', hidden: true, role: 'group', 'aria-label': `Légende : ${TITLE}` });
  o.views.append(strip);

  let closed = false;
  let on = false;
  let busy = false;
  let failed = '';
  let found: { list: Building[]; edge: number } | null = null;
  /** Null when the BDNB did not answer. */
  let groups: Groups | null = null;
  let why = '';
  let matched = new Map<string, Group>();
  let pick = '';

  // --- the student's words --------------------------------------------------------
  let written = noAnswers();
  let writtenFor = '';
  let timer = 0;
  /** What is stored cannot be read: nothing is written over it before the student says so. */
  let locked = false;
  /** What the browser refused to keep, by building: never lost while Polis is open. */
  const unsaved = new Map<string, Answers>();
  const REFUSED = 'Pas enregistré : le navigateur a refusé l’écriture (mémoire pleine ?). Votre texte reste ici tant que Polis est ouvert : imprimez la fiche avant de fermer.';
  const state = el('p', { class: 'srcline', role: 'status' });
  function save(): void {
    clearTimeout(timer);
    // Once closed, another project may be in the same place.
    if (!timer || closed) return;
    timer = 0;
    if (locked || !writtenFor) return;
    const ok = saveAnswers(parcel.id, writtenFor, written);
    if (ok) unsaved.delete(writtenFor); else unsaved.set(writtenFor, written);
    state.className = ok ? 'srcline' : 'missing';
    state.textContent = ok ? 'Enregistré dans ce navigateur, avec le projet.' : REFUSED;
  }
  const later = () => { if (closed) return; clearTimeout(timer); timer = window.setTimeout(save, 400); };
  window.addEventListener('pagehide', save);
  // The library reads the work at that moment, before the analyses are closed: heard first.
  document.addEventListener('polis:workshop-leaving', save, true);

  // --- loading --------------------------------------------------------------------
  async function start(): Promise<void> {
    if (!on) { on = true; o.onStart(); }
    if (busy) return;
    failed = '';
    if (!found || !groups) {
      busy = true;
      draw();
      const [a, b] = await Promise.allSettled([
        found ?? loadBuildings(frame, land),
        groups ?? (parcel.idu ? loadGroups(parcel.idu) : Promise.reject(new Error('identifiant national de la parcelle absent du cadastre'))),
      ]);
      busy = false;
      if (closed) return;
      if (a.status === 'fulfilled') found = a.value; else failed = `Bâtiments non récupérés : ${(a.reason as Error).message}.`;
      if (b.status === 'fulfilled') groups = b.value; else why = (b.reason as Error).message;
      if (found && groups) matched = match(found.list, groups.list, frame);
      if (!on) return;
    }
    if (found && !found.list.some((x) => x.id === pick)) pick = found.list[0]?.id ?? '';
    draw();
    light();
  }

  const chosen = (): Building | null => found?.list.find((b) => b.id === pick) ?? null;
  const piecesOf = (id: string): Neighbour[] => o.now().site?.neighbours.filter((x) => x.id === id) ?? [];

  /** Only when every piece of the building was read in the heights: a part is not the building. */
  function measuredOf(id: string): Measured[] | null {
    const pieces = piecesOf(id);
    const all = pieces.flatMap(({ roof, ring, holes }): Measured[] => (roof && roof.method !== 'bloc' && roof.gutter !== null && roof.gutter > roof.base
      ? [{ area: pathsArea([ring, ...holes]), gutter: roof.gutter - roof.base, ridge: roof.ridge === null ? null : roof.ridge - roof.base }] : []));
    return all.length && all.length === pieces.length ? all : null;
  }
  function givenOf(b: Building): Given {
    const group = groups ? matched.get(b.id) ?? null : undefined;
    return { building: b, group, shared: group ? [...matched.values()].filter((g) => g === group).length : 0, measured: measuredOf(b.id) };
  }

  // --- on the model ---------------------------------------------------------------
  function edgesOf(piece: Neighbour): number[] {
    const out: number[] = [];
    if (piece.roof && piece.roof.method !== 'bloc' && piece.roof.faces.length) {
      const e = roofMesh([piece.roof], 0).edges;
      for (let i = 0; i < e.length; i += 3) out.push(e[i], -e[i + 2], e[i + 1]);
      return out;
    }
    const foot = Number.isFinite(piece.groundZ) ? piece.groundZ : o.now().baseZ;
    const top = foot + (piece.height ?? 0.3);
    for (const r of [piece.ring, ...piece.holes]) r.forEach((a, i) => {
      const b = r[(i + 1) % r.length];
      out.push(...a, foot, ...b, foot, ...a, top, ...b, top, ...a, foot, ...a, top);
    });
    return out;
  }
  function light(): void {
    if (!on || !found) return;
    const parts = new Map<string, Painted>();
    for (const b of found.list) piecesOf(b.id).forEach((piece, i) => {
      const tri = neighbourTriangles(piece);
      // The others are laid there without a colour, so that a finger can choose them.
      if (tri) parts.set(`${b.id}/${i}`, { tri, of: new Int32Array(tri.length / 9), colour: () => (b.id === pick ? LIT : null) });
    });
    layer.show(parts);
    const lines = piecesOf(pick).flatMap(edgesOf);
    layer.outline(lines.length ? Float32Array.from(lines) : null);
    drawStrip(lines.length > 0);
  }
  const unwatch = watchView(o, {
    active: () => on && !!found?.list.length,
    over: () => undefined,
    out: () => undefined,
    tap(x, y) {
      const hit = layer.pick(x, y);
      if (hit) choose(hit.id.slice(0, hit.id.lastIndexOf('/')));
    },
  });
  function choose(id: string): void {
    if (id === pick) return;
    save();
    pick = id;
    draw();
    light();
  }

  const nameOf = (b: Building): string => { const list = found!.list; return list.length > 1 ? `Bâtiment ${list.indexOf(b) + 1} sur ${list.length}` : 'Le bâtiment de la parcelle'; };
  function drawStrip(drawn: boolean): void {
    const b = chosen();
    strip.hidden = !on || !b;
    if (!b) return;
    const many = found!.list.length > 1;
    strip.replaceChildren(
      el('div', { class: 'an-title' }, el('strong', {}, TITLE), el('span', {}, nameOf(b))),
      drawn ? el('ul', { class: 'an-rows' }, el('li', {}, el('span', { class: 'an-swatch', style: `background:${LIT}` }), 'Bâtiment de la fiche, au contour noir'))
        : el('p', {}, 'Ce bâtiment n’est pas encore dans la maquette.'),
      el('button', { class: 'btn an-off', type: 'button', onclick: stop }, 'Retirer'),
      el('p', { class: 'an-foot' }, `${many ? 'Touchez un autre bâtiment de la parcelle pour lire sa fiche. ' : ''}${o.now().showExisting ? '' : 'Montré à sa place, même si la maquette le cache. '}Source : IGN, BD TOPO.`),
    );
  }

  // --- panel ----------------------------------------------------------------------
  const body = el('div', { class: 'an' });
  const facts = el('div', { class: 'an' });
  const root = el('section', { class: 'an ex' }, el('p', { class: 'eyebrow' }, TITLE), body);
  const retry = () => el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Réessayer');

  const rowView = (r: Row) => el('div', {}, el('dt', {}, r.label),
    ...r.facts.map((f) => el('dd', {}, el('span', { class: 'ex-value' }, el('strong', {}, f.text), el('span', { class: 'ex-kind', 'data-kind': f.kind }, f.kind)), el('small', {}, `${f.source}${f.note ? ` · ${f.note}` : ''}`))),
    !r.facts.length && el('dd', {}, el('span', { class: 'ex-none' }, r.missing ? LOST : NONE)),
    r.missing && el('dd', {}, el('small', {}, r.missing)));

  function fillFacts(): void {
    const b = chosen();
    if (!b) return;
    const g = givenOf(b);
    const notes = warnings(g);
    // Fields of the student are not touched: this box alone is drawn again when the roofs arrive.
    facts.replaceChildren(
      el('dl', { class: 'ex-rows' }, ...rowsOf(g).map(rowView)),
      ...(notes.length ? [el('ul', { class: 'ex-warn', 'aria-label': 'À savoir' }, ...notes.map((t) => el('li', {}, t)))] : []),
    );
  }

  let fields = 0;
  function field(title: string, ask: string | null, value: string, put: (v: string) => void): HTMLElement {
    const id = `ex-t${++fields}`;
    const box: HTMLTextAreaElement = el('textarea', { class: 'inp', id, maxlength: MAX_TEXT, disabled: locked, 'aria-describedby': ask ? `${id}-q` : undefined });
    box.value = value;
    box.addEventListener('input', () => { put(box.value); later(); });
    box.addEventListener('change', save);
    return el('label', { class: 'ex-text', for: id }, el('span', {}, title), ask && el('small', { id: `${id}-q` }, ask), box);
  }

  function answersBox(b: Building): HTMLElement {
    const stored = loadExisting(parcel.id);
    locked = stored.bad;
    const kept = unsaved.get(b.id);
    if (kept && !locked && saveAnswers(parcel.id, b.id, kept)) unsaved.delete(b.id);
    written = kept ?? stored.data.buildings[b.id] ?? noAnswers();
    writtenFor = b.id;
    state.className = unsaved.has(b.id) ? 'missing' : 'srcline';
    state.textContent = unsaved.has(b.id) ? REFUSED : isBlank(written) ? 'Vos réponses s’enregistrent avec le projet.' : 'Réponses enregistrées avec le projet.';
    const mine = written;
    const lost = Object.entries(stored.data.buildings).filter(([id]) => !found!.list.some((x) => x.id === id));
    const words = (a: Answers) => [a.keep && `Garder : ${a.keep}`, a.demolish && `Démolir : ${a.demolish}`, ...QUESTIONS.map((q) => a.answers[q.id] && `${q.title} : ${a.answers[q.id]}`)].filter(Boolean).join('\n');
    return el('div', { class: 'an' },
      el('h4', {}, 'À vous de répondre'),
      el('p', {}, 'Polis ne donne pas d’avis. Allez voir, puis écrivez ce qui parle pour chaque choix.'),
      locked && el('div', { class: 'missing', role: 'alert' }, 'Les réponses enregistrées ici sont illisibles. Elles ne sont pas effacées. ',
        deliberate(el('button', { class: 'btn', type: 'button' }, 'Les effacer et recommencer'), 'Effacer les réponses illisibles', () => { localStorage.removeItem(existingKey(parcel.id)); draw(); })),
      el('div', { class: 'ex-sides' }, field('Garder', null, mine.keep, (v) => { mine.keep = v; }), field('Démolir', null, mine.demolish, (v) => { mine.demolish = v; })),
      ...QUESTIONS.map((q) => field(q.title, q.ask, mine.answers[q.id] ?? '', (v) => { mine.answers[q.id] = v; })),
      state,
      lost.length > 0 && el('details', {}, el('summary', {}, 'Réponses sur un bâtiment qui n’est plus dans la liste'), ...lost.map(([, a]) => el('p', { class: 'ex-old' }, words(a)))));
  }

  function toPaper(): void {
    const b = chosen();
    if (!b) return;
    save();
    const g = givenOf(b);
    const commune = parcel.commune ? `, ${parcel.commune}` : '';
    const pages = pagesOf({
      name: nameOf(b), place: `parcelle ${parcel.section} ${parcel.numero}${commune}`, building: b.polys, parcel: land,
      neighbours: o.now().site?.neighbours.filter((x) => x.id !== b.id) ?? [], rows: rowsOf(g), warnings: warnings(g), answers: written, date: new Date().toLocaleDateString('fr-FR'), bdnb: bdnbDate(groups?.asked ?? null),
    });
    printPages(pages, `garder-demolir-${parcel.id.replace(/[^\w-]+/g, '-')}-${found!.list.indexOf(b) + 1}`, A4.w, A4.h, root);
  }

  function draw(): void {
    // What is being typed first: the fields are made again from what is stored.
    save();
    clear(body);
    if (!on) {
      body.append(el('p', {}, 'Ce que l’on sait des bâtiments de la parcelle : âge, matériaux déclarés, niveaux, volume. Puis vos raisons de garder ou de démolir.'),
        el('div', { class: 'ex-actions' }, el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Ouvrir les fiches')));
      return;
    }
    if (busy) { body.append(el('p', { class: 'srcline', role: 'status' }, 'Bâtiments de la parcelle : chargement…')); return; }
    if (failed) body.append(el('div', { class: 'missing', role: 'alert' }, `${failed} `, retry()));
    if (found && !found.list.length) {
      body.append(el('p', {}, el('strong', {}, 'Aucun bâtiment sur cette parcelle dans la BD TOPO.')),
        el('p', {}, groups?.list.length ? 'La BDNB en signale pourtant : à vérifier sur place.' : 'Une construction récente ou légère peut manquer : à vérifier sur place.'));
    }
    if (found?.edge) body.append(el('p', { class: 'srcline' }, `${found.edge} bâtiment${found.edge > 1 ? 's' : ''} voisin${found.edge > 1 ? 's' : ''} pass${found.edge > 1 ? 'ent' : 'e'} un peu la limite du cadastre : sans fiche, car les deux plans n’ont pas la même précision.`));
    if (found && !groups) body.append(el('div', { class: 'missing', role: 'alert' }, `BDNB non récupérée : ${why}. L’âge, les matériaux et l’étiquette peuvent manquer. `, retry()));
    if (groups?.cut) body.append(el('p', { class: 'srcline' }, 'La BDNB ne donne que dix fiches à la fois : il peut en manquer pour cette parcelle.'));
    const b = chosen();
    if (b) {
      const { list } = found!;
      if (list.length > 1) body.append(chips(`${list.length} bâtiments sur la parcelle`, list.map((x, i) => [x.id, `${i + 1} · ${fr(x.area)} m²`] as const), pick, choose));
      fillFacts();
      body.append(facts, answersBox(b),
        el('div', { class: 'ex-actions' }, el('button', { class: 'btn', type: 'button', onclick: toPaper }, 'Imprimer la fiche A4')),
        el('details', {}, el('summary', {}, 'Sources et limites'),
          el('p', {}, 'Mesuré : lu dans les relevés de l’IGN. Déclaré : écrit par un propriétaire, une commune ou un diagnostiqueur, non vérifié. Estimé : tiré d’un modèle. Calculé : par Polis, avec les valeurs de la fiche.'),
          el('p', {}, 'Quand deux sources ne disent pas la même chose, les deux sont montrées. Rien n’est dit des propriétaires.'),
          el('p', {}, `Sources : ${SOURCES} ${bdnbDate(groups?.asked ?? null)}`)));
    }
    body.append(el('div', { class: 'ex-actions' }, el('button', { class: 'btn', type: 'button', onclick: stop }, 'Retirer de la maquette')));
  }

  function stop(): void {
    if (!on) return;
    save();
    on = false;
    failed = '';
    layer.hide();
    strip.hidden = true;
    draw();
  }
  draw();

  let wait = 0;
  return {
    id: 'existant', title: TITLE, root, stop,
    refresh(): void {
      if (!on || !found || busy) return;
      clearTimeout(wait);
      // The roofs read in the heights arrive after the blocks: height and volume follow them, the student's fields stay.
      wait = window.setTimeout(() => { if (!closed && on && !busy) { fillFacts(); light(); } }, 300);
    },
    withKey: (b) => (on ? keyed(strip, b) : Promise.resolve(b)),
    dispose(): void {
      save();
      for (const [id, a] of unsaved) saveAnswers(parcel.id, id, a);
      closed = true;
      on = false;
      clearTimeout(wait);
      window.removeEventListener('pagehide', save);
      document.removeEventListener('polis:workshop-leaving', save, true);
      unwatch();
      layer.dispose();
      strip.remove();
      root.remove();
    },
  };
}
