/**
 * The layers of the main map: list by theme, legend of what is shown, key facts, reading at a point,
 * and the link with the right panel (rows marked `data-map`). Loaded with the first parcel.
 */

import maplibregl from 'maplibre-gl';
import '../styles/map-layers.css';
import { INK, PAPER } from '../context/classes';
import { inAny } from '../context/themes/risques/shapes';
import type { ThemeRow } from '../context/theme';
import { AROUND, type ParcelMap } from '../map/map';
import { NotCovered } from '../context/theme';
import type { ParcelDossier } from '../plu/fetch';
import type { SiteData } from '../site/site';
import { el } from '../ui/dom';
import { usesFingers } from '../ui/touch';
import { fmtRuleValue } from '../ui/render';
import { makeFrame, polygons, type Pt } from '../volume/frame';
import { centroid } from '../data/geometry';
import { factsOf, ruleState, type Fact } from './facts';
import { rulesOf, typedMark } from '../plu/typed';
import { givesFigures } from '../plu/unchecked';
import { parts, ref, stepOf } from './links';
import { blankDrawing, GROUPS, settled, square, toggled, Waiting, type Drawing, type LegendRow, type MapLayer, type Place, type Reading, type State } from './model';
import { shortened, svgOf, textPicture } from './pictures';
import { creditOf, defaults, existsIn, layerById, LAYERS } from './registry';
import { CATALOG, scaleText } from './catalog';
import { askedBy, forget, QUESTIONS, questionsOf, readSaved, sameSet, VEILS, writeSaved } from './sets';
import { hatchPicture, painter, PARCEL, shapesOf, VEIL } from './render';

export interface LayersHost {
  stage: HTMLElement;
  dock: HTMLElement;
  map: ParcelMap;
  /** Studies the parcel at this point instead. */
  onStudy(lon: number, lat: number): void;
  goTo(step: 'site' | 'rules'): void;
}
export interface Layers {
  /** After every change of parcel, site data or rules, once the panel is drawn again. */
  update(dossier: ParcelDossier, site: SiteData | null, siteLost?: boolean): void;
  /** Reads the map at this point. */
  pick(lon: number, lat: number): void;
}

const svg = (d: string) => `<svg viewBox="0 0 16 16" width="14" height="14" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const icon = (d: string, more = '') => el('span', { class: `ml-icon ${more}`, html: svg(d) });
const CROSS = '<path d="M4 4l8 8M12 4l-8 8"/>';
const DOWN = '<path d="M4 6l4 4 4-4"/>';
const FORM: Record<MapLayer['form'], [string, string]> = {
  surface: ['surface colorée', '<path d="M3 4h10v8H3z" fill="currentColor" fill-opacity=".35"/>'],
  ligne: ['lignes', '<path d="M2 11l4-5 4 4 4-6"/>'],
  point: ['points', '<circle cx="4.5" cy="10.5" r="1.8" fill="currentColor"/><circle cx="11" cy="5.5" r="1.8" fill="currentColor"/>'],
};
const day = (d: Date) => d.toLocaleDateString('fr-FR');

/** Same veil as on the map, so that the legend shows the colour that is seen. */
function swatchOf({ c, mark, swatch }: ThemeRow, k: number, strength = VEIL): HTMLElement {
  const box = el('span', { class: 'ml-swatch', 'aria-hidden': 'true' });
  if (swatch) box.innerHTML = `<svg viewBox="0 0 ${7 * k} ${4 * k}" width="28" height="16">${swatch(0.2 * k, 0.2 * k, 6.6 * k, 3.6 * k)}</svg>`;
  else if (mark === 'line') box.innerHTML = `<svg viewBox="0 0 28 16" width="28" height="16"><path d="M1 8h26" stroke="${c.fill}" stroke-width="4"${c.unknown ? ' stroke-dasharray="5 3"' : ''}/></svg>`;
  else if (mark === 'dot') box.innerHTML = `<svg viewBox="0 0 28 16" width="28" height="16"><circle cx="14" cy="8" r="5" fill="${c.fill}" stroke="${PAPER}"/></svg>`;
  else {
    const hatch = c.hatch ? `background-image:url("data:image/svg+xml,${encodeURIComponent(svgOf(hatchPicture(c.hatch)))}");background-size:8px 8px;` : '';
    box.classList.add('area');
    if (c.unknown) box.classList.add('unknown');
    box.style.cssText = `background-color:${c.fill === 'none' ? PAPER : `color-mix(in srgb, ${c.fill} ${Math.round(strength * 100)}%, ${PAPER})`};${hatch}`;
  }
  return box;
}

export function mountLayers({ stage, dock, map: parcelMap, onStudy, goTo }: LayersHost): Layers {
  const { map } = parcelMap;
  const paint = painter(map);
  const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

  let dossier: ParcelDossier | null = null;
  /** Site data as last seen: the same object is filled in several steps. */
  let seen: unknown[] = [];
  let noSite = false;
  let place: Place | null = null;
  let facts: Fact[] = [];
  let active: string[] = [];
  /** What this reader last chose, in any city; null: the usual layers of each place. */
  const kept = readSaved(LAYERS);
  let wanted: string[] | null = kept?.layers ?? null;
  const veils = new Map(Object.entries(kept?.veils ?? {}));
  veils.forEach((v, id) => paint.veil(id, v));
  /** Taken from this computer and not touched since: on a shared one, perhaps someone else's. */
  let resumed = !!wanted;
  /** Shown before a question replaced them. */
  let before: string[] | null = null;
  const states = new Map<string, State>();
  const folded = new Set<string>();
  /** Legend row kept alone in a layer, and rows whose list is open. */
  const alone = new Map<string, string>();
  const spread = new Set<string>();
  /** Shape pointed at, on the map and in the panel. */
  let here: string | null = null;
  let openFact: string | null = null;

  // ---- Parts of the control ----

  const legend = el('div', { class: 'ml-legend' });
  const themes = el('div', { class: 'ml-themes' });
  const asked = el('div', { class: 'ml-asked' });
  /** One line once a question has chosen for the reader: the legend that answers it comes at once. */
  const byTheme = el('details', { class: 'ml-all', open: true }, el('summary', {}, icon(DOWN, 'turn'), el('span', {}, 'Toutes les couches, par thème')), themes);
  const body = el('div', { class: 'ml-body', id: 'ml-body' },
    asked,
    byTheme,
    legend,
    el('p', { class: 'ml-note' }, 'Une surface colorée à la fois. Les données s’arrêtent au cadre pointillé autour de la parcelle.'));
  const count = el('span', { class: 'ml-count' });
  const fold = el('button', { class: 'ml-fold', type: 'button', 'aria-expanded': 'true', 'aria-controls': 'ml-body', onclick: () => setOpen(box.classList.contains('closed')) }, icon(DOWN), 'Couches', count);
  const near = (label: string, title: string, metres: number) => el('button', { class: 'chip', type: 'button', title, onclick: () => { if (dossier) parcelMap.frameParcel(dossier.parcel.geometry, metres); } }, label);
  const said = el('p', { class: 'sr-only', role: 'status' });
  const box = el('section', { class: 'ml', 'aria-label': 'Couches de la carte' },
    el('div', { class: 'ml-head' }, fold, near('Parcelle', 'Cadrer sur la parcelle', AROUND), near('Secteur', 'Cadrer sur tout le carré de données', 600)), body, said);
  const strip = el('section', { class: 'ml-facts', 'aria-label': 'Repères du site' });
  stage.append(box, strip);

  function setOpen(on: boolean) {
    box.classList.toggle('closed', !on);
    body.hidden = !on;
    fold.setAttribute('aria-expanded', String(on));
  }
  setOpen(stage.clientWidth >= 640);

  const boxes = new Map<string, HTMLInputElement>();
  /** Map chosen in each family; the list has one entry for all of them. */
  const choice = new Map<string, string>();
  const family = (l: MapLayer) => LAYERS.filter((x) => x.family && x.family.id === l.family?.id);
  const nameOf = (l: MapLayer) => (l.family ? `${l.family.title} : ${l.family.choice.charAt(0).toLowerCase()}${l.family.choice.slice(1)}` : l.title);
  const lines = new Map<string, HTMLElement>();
  const counts = new Map<string, HTMLElement>();
  for (const g of GROUPS) {
    const own = LAYERS.filter((l) => l.group === g && (!l.family || family(l)[0] === l));
    const n = el('span', { class: 'ml-count' });
    counts.set(g, n);
    themes.append(el('details', { name: 'ml-theme' },
      el('summary', {}, icon(DOWN, 'turn'), el('span', {}, g), n),
      el('ul', {}, ...own.map((l) => {
        const tick = el('input', { type: 'checkbox', onchange: () => turn(family(l).find((x) => active.includes(x.id))?.id ?? choice.get(l.family?.id ?? '') ?? l.id) });
        boxes.set(l.id, tick);
        const item = el('li', {}, el('label', {}, tick, el('span', {}, l.family?.title ?? l.title), el('span', { class: 'ml-icon', title: FORM[l.form][0], role: 'img', 'aria-label': FORM[l.form][0], html: svg(FORM[l.form][1]) })));
        lines.set(l.id, item);
        return item;
      }), g === 'Histoire' && el('li', {}, el('button', { class: 'ml-link', type: 'button', onclick: () => {
        const past = stage.querySelector<HTMLButtonElement>('[aria-controls="history"]');
        if (past?.getAttribute('aria-expanded') === 'false') past.click();
        past?.focus();
      } }, 'Cartes et photos anciennes (bouton « Passé »)')))));
  }

  // ---- Loading and drawing ----

  const failed = (l: MapLayer, e: unknown): State => {
    if (e instanceof Waiting && !noSite) return { is: 'loading' };
    if (e instanceof NotCovered) return { is: 'uncovered', why: e.message };
    console.warn(l.id, e);
    return { is: 'failed', why: l.missing.replace(/\.$/, '') };
  };

  /** `again`: the data behind it moved on; what is drawn stays until the new drawing is ready. */
  async function load(l: MapLayer, again = false): Promise<void> {
    const at = place;
    if (!at) return;
    const known = states.get(l.id);
    if (!again || known?.is !== 'ready') states.set(l.id, { is: 'loading' });
    redraw();
    let next: State;
    try { next = settled(await l.load(at, square(l.reach))); } catch (e) { next = failed(l, e); }
    if (place !== at) return;
    states.set(l.id, next);
    if (active.includes(l.id)) await draw(l);
    if (place !== at) return;
    redraw();
    if (next.is !== 'loading' && !l.on) said.textContent = `${l.title} : ${next.is === 'ready' ? 'affiché' : next.is === 'empty' ? 'rien ici' : next.why}`;
  }
  async function draw(l: MapLayer): Promise<void> {
    const s = states.get(l.id);
    if (!place || !s) return;
    if (s.is !== 'ready') return paint.hide(l.id);
    // The credit line of the map keeps the producer; the legend has the full source.
    try { await paint.show(l.id, s.got.drawing, place.frame); paint.order(LAYERS.filter((x) => active.includes(x.id)).map((x) => ({ id: x.id, over: x.over ?? 0 })).sort((a, b) => a.over - b.over)); } catch (e) { states.set(l.id, failed(l, e)); }
  }
  function squares() {
    const reaches = active.map(layerById).filter((l): l is MapLayer => !!l && !l.usesSite && states.get(l.id)?.is === 'ready').map((l) => l.reach);
    paint.frames(reaches, place?.frame ?? null);
    const shown = active.map(layerById).flatMap((l) => { const s = l && states.get(l.id); return l && s?.is === 'ready' ? [{ l, got: s.got }] : []; });
    // The pinks and mauves of the plan would read as zones, or as an answer to the question.
    parcelMap.quiet(active.some((id) => id.startsWith('plu-')) || (!!place && !!askedBy(active, place.codeInsee)) || shown.some(({ got }) => got.drawing.fills.some((f) => f.color && !f.over)));
    parcelMap.credit(place ? ['IGN', ...shown.flatMap(({ l, got }) => creditOf(got.source ?? l.source, place!.codeInsee))] : []);
  }

  function turn(id: string) {
    const of = layerById(id)?.family;
    if (of) choice.set(of.id, id);
    before = null;
    show(toggled(active, id, LAYERS));
    save(id);
  }
  /** Kept on this computer. A layer that does not exist in this city stays wanted for the next one. */
  function save(id?: string) {
    const code = place?.codeInsee;
    const away = id && code ? (wanted ?? []).filter((x) => !existsIn(layerById(x)!, code) && !active.some((a) => layerById(a)!.slot && layerById(a)!.slot === layerById(x)!.slot)) : [];
    wanted = [...active, ...away];
    resumed = false;
    writeSaved({ layers: wanted, veils: Object.fromEntries(veils) });
  }
  function show(next: string[]) {
    const old = active;
    active = next;
    old.filter((x) => !active.includes(x)).forEach((x) => { paint.hide(x); alone.delete(x); });
    for (const id of active.filter((x) => !old.includes(x))) {
      folded.delete(id);
      const l = layerById(id)!;
      const s = states.get(id);
      if (s && s.is !== 'failed' && s.is !== 'loading') void draw(l).then(redraw);
      else void load(l);
    }
    window.clearTimeout(timer);
    hover.remove();
    closeCard();
    point(null);
    redraw();
  }

  // ---- A question turns on its layers ----

  const openAsked = el('details', { class: 'ml-ask' });
  function drawAsked() {
    if (!place) return;
    const code = place.codeInsee;
    const now = askedBy(active, code);
    const usual = defaults(code);
    const focus = asked.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
    const go = (label: string, id: string, to: () => void) => el('button', { type: 'button', class: 'ml-link', 'data-id': id, onclick: to }, label);
    openAsked.replaceChildren(
      el('summary', { 'data-id': 'q' }, icon(DOWN, 'turn'), el('span', {}, now ? now.ask : 'Partir d’une question')),
      el('ul', {}, ...QUESTIONS.map((q) => el('li', {}, el('button', { type: 'button', class: 'ml-q', 'aria-pressed': String(q === now), 'data-id': `q-${q.id}`, onclick: () => {
        if (q === now) return;
        if (!before) before = active;
        // Room for the legend: the question stays readable on the closed list.
        openAsked.open = false;
        show(q.layers(code).filter((id) => existsIn(layerById(id)!, code)));
        save();
        byTheme.open = false;
        foldFacts(true);
        body.scrollTop = 0;
        said.textContent = `${q.ask} ${active.length} couche${active.length > 1 ? 's' : ''} affichée${active.length > 1 ? 's' : ''}`;
      } }, q.ask)))));
    const same = sameSet(active, usual);
    asked.replaceChildren(openAsked, now ? el('p', { class: 'ml-note' }, now.limit) : '',
      resumed && !same ? el('p', { class: 'ml-kept' }, el('b', {}, 'Couches reprises'), ' du dernier usage de cet ordinateur.') : '',
      el('p', { class: 'ml-back' },
        now && before ? go('Mes couches d’avant', 'back', () => { const to = before!; before = null; show(to); save(); byTheme.open = true; foldFacts(false); }) : '',
        wanted && !same ? go('Couches de départ', 'usual', () => { before = null; wanted = null; veils.forEach((_, id) => paint.veil(id, VEIL)); veils.clear(); forget(); resumed = false; show(usual); byTheme.open = true; foldFacts(false); }) : ''));
    const back = (openAsked.open || !focus?.startsWith('q-') ? asked.querySelector<HTMLElement>(`[data-id="${focus}"]`) : null) ?? openAsked.querySelector<HTMLElement>('summary');
    if (focus) back?.focus();
  }

  /** Only where the legend can show the colour as it is seen. */
  function strengthOf(l: MapLayer, rows: LegendRow[]): HTMLElement | null {
    if (l.slot !== 'surface' || rows.some((r) => r.swatch) || !rows.some((r) => !r.mark || r.mark === 'area')) return null;
    const now = veils.get(l.id) ?? VEIL;
    return el('div', { class: 'ml-veil', role: 'group', 'aria-label': `${l.title} : force des couleurs` }, el('span', {}, 'Couleurs'), ...VEILS.map(({ value, name }) =>
      el('button', { type: 'button', class: 'ml-q', 'aria-pressed': String(now === value), 'data-id': `v-${l.id}-${value}`, onclick: () => {
        if (value === VEIL) veils.delete(l.id); else veils.set(l.id, value);
        paint.veil(l.id, value);
        save(l.id);
        redraw();
      } }, name)));
  }

  function redraw() {
    squares();
    drawAsked();
    for (const [id, tick] of boxes) tick.checked = active.includes(id) || family(layerById(id)!).some((x) => active.includes(x.id));
    for (const g of GROUPS) counts.get(g)!.textContent = String(active.filter((id) => layerById(id)?.group === g).length || '');
    count.textContent = String(active.length || '');
    const focus = legend.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
    // The coloured surface first, then the newest: it is what was just asked for.
    const first = (id: string) => Number(layerById(id)!.slot === 'surface');
    legend.replaceChildren(...(active.length ? [...active].reverse().sort((a, b) => first(b) - first(a)).map((id) => legendOf(layerById(id)!)) : [el('p', { class: 'ml-note' }, 'Aucune couche. Choisissez un thème ci-dessus.')]));
    if (focus) legend.querySelector<HTMLElement>(`[data-id="${focus}"]`)?.focus();
  }

  function keep(l: MapLayer, pick: string | null) {
    if (pick && alone.get(l.id) !== pick) alone.set(l.id, pick); else { alone.delete(l.id); pick = null; }
    paint.only(l.id, pick);
    redraw();
  }
  function rowOfLegend(l: MapLayer, r: LegendRow, k: number): HTMLElement {
    const kept = alone.get(l.id);
    const cells = (...x: (Node | string)[]) => x;
    const button = (pick: string, ...x: (Node | string)[]) => el('button', { type: 'button', class: 'ml-pick', 'aria-pressed': String(kept === pick), 'data-id': `p-${l.id}-${pick}`, onclick: () => keep(l, pick) }, ...x);
    const main = cells(swatchOf(r, k, veils.get(l.id)), el('span', {}, r.c.label), el('span', { class: 'mono' }, r.value));
    if (!r.pick) return el('li', {}, ...main);
    const id = `${l.id}/${r.pick}`;
    const open = spread.has(id);
    const n = r.under?.length ?? 0;
    const label = `${r.c.label} : ${n > 1 ? `${n} espèces ou genres` : 'l’espèce'}`;
    const more = n > 0 && el('button', { type: 'button', class: 'ml-x ml-spread', 'aria-expanded': String(open), 'aria-label': label, title: label, 'data-id': `u-${id}`, onclick: () => { if (open) spread.delete(id); else spread.add(id); redraw(); } }, icon(DOWN));
    const list = open && el('ul', { class: 'ml-under' }, ...r.under!.map((u) => el('li', {}, button(u.pick, el('span', { class: 'mono' }, u.code), el('span', {}, u.name, u.name === u.latin ? '' : el('i', {}, ` ${u.latin}`)), el('span', { class: 'mono' }, u.value)))));
    return el('li', { class: 'ml-choice' }, button(r.pick, ...main), more, list);
  }

  function toBoard(id: string) {
    const d = dossier;
    if (!d) return;
    void import('../context/view')
      .then((m) => m.openContextMaps({ parcel: d.parcel.geometry, label: `${d.parcel.commune ?? ''} · parcelle ${d.parcel.id}`, codeInsee: d.parcel.codeInsee, dossier: d, first: id }))
      .catch((e: Error) => { said.textContent = `Cartes indisponibles : ${e.message}`; });
  }

  function legendOf(l: MapLayer): HTMLElement {
    const s = states.get(l.id) ?? { is: 'loading' as const };
    const item = el('details', { class: 'ml-item', 'data-layer': l.id, open: !folded.has(l.id) },
      el('summary', { 'data-id': `s-${l.id}` }, icon(DOWN, 'turn'), el('span', {}, l.family?.title ?? l.title),
        el('button', { class: 'ml-x', type: 'button', 'aria-label': `Retirer « ${l.title} »`, title: 'Retirer', 'data-id': `x-${l.id}`, onclick: (e) => { e.preventDefault(); turn(l.id); fold.focus(); }, html: svg(CROSS) })));
    item.addEventListener('toggle', () => { if (item.open) folded.delete(l.id); else folded.add(l.id); });
    const add = (...x: (Node | null | false | undefined)[]) => item.append(...x.filter((v): v is Node => !!v));
    if (l.family) {
      const pick = el('select', { class: 'ml-select', 'aria-label': `${l.family.title} : carte affichée`, 'data-id': `f-${l.family.id}`, onchange: () => turn(pick.value) },
        ...family(l).map((x) => el('option', { value: x.id, selected: x === l }, x.family!.choice)));
      add(pick);
    }
    if (s.is === 'loading') add(el('p', { class: 'ml-wait' }, 'Chargement…'));
    if (s.is === 'failed') {
      add(el('p', { class: 'missing' }, `${s.why}. `, el('button', { class: 'ml-link', type: 'button', 'data-id': `r-${l.id}`, onclick: () => void load(l) }, 'Réessayer')));
    }
    if (s.is === 'uncovered') add(el('p', { class: 'ml-out' }, el('b', {}, 'Non couvert. '), s.why));
    if (s.is === 'empty' || s.is === 'ready') {
      const { rows, legend: head, total, notes, lost, k = 1 } = s.got.drawing;
      if (lost) add(el('p', { class: 'missing' }, `${lost}. `, el('button', { class: 'ml-link', type: 'button', 'data-id': `r-${l.id}`, onclick: () => void load(l) }, 'Réessayer')));
      if (s.is === 'empty') add(el('p', { class: 'ml-none' }, el('b', {}, 'Rien ici. '), 'La source a répondu, sans rien donner dans ce cadre.'));
      else {
        add(head ? el('p', { class: 'ml-sub' }, head) : null,
          el('ul', { class: 'ml-rows' }, ...rows.map((r) => rowOfLegend(l, r, k))), strengthOf(l, rows));
      }
      add(total ? el('p', { class: 'ml-total' }, total) : null,
        s.is === 'ready' && CATALOG[l.id].drawn.planche === 'same' ? el('button', { class: 'ml-link', type: 'button', 'data-id': `b-${l.id}`, onclick: () => toBoard(l.id) }, 'Mettre en planche') : null,
        el('details', { class: 'ml-more' }, el('summary', { 'data-id': `n-${l.id}` }, 'Source et limites'),
          ...notes.map((n) => el('p', {}, n)), el('p', {}, scaleText(l.id)), questionsOf(l.id).length > 0 && el('p', {}, `Aide à répondre à : ${questionsOf(l.id).join(' ')}`), el('p', {}, `Source : ${s.got.source ?? l.source}`)));
    }
    if (s.is === 'uncovered' || s.is === 'failed') add(el('p', { class: 'ml-sub' }, `Source : ${l.source}`));
    return item;
  }

  // ---- Key facts: what has no shape ----

  let clay: string | undefined;
  let clayAsked = false;
  /** Géorisques answers through two services: when the one read at a point is down, its map often still answers. */
  async function askClay(d: ParcelDossier, s: SiteData | null, lost: boolean) {
    if (clayAsked || !place || d.parcel.codeInsee.startsWith('75') || !(lost || (s && (!s.risks || s.risks.clayUnavailable)))) return;
    clayAsked = true;
    const [at, l] = [place, layerById('sol-argiles')!];
    const got = await l.load(at, square(l.reach)).catch(() => null);
    if (place !== at || !got?.drawing.total) return;
    clay = got.drawing.total;
    facts = factsOf(d, at.site, noSite, clay);
    drawFacts();
  }

  /** Folded by a question: the cells hid the metro of « Comment vient-on ici ? ». */
  let factsFolded = false;
  function foldFacts(on: boolean) { factsFolded = on; if (on) openFact = null; drawFacts(); }
  function drawFacts() {
    const focus = strip.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.id : undefined;
    const open = facts.find((f) => f.id === openFact);
    const WORD: Partial<Record<Fact['state'], string>> = { missing: 'non récupéré', loading: 'chargement' };
    strip.replaceChildren(
      open ? el('div', { class: 'ml-fact-more', id: 'ml-fact-more', role: 'status' }, el('p', {}, el('b', {}, `${open.label} (${open.scope.toLowerCase()}). `), open.detail),
        el('button', { class: 'ml-link', type: 'button', 'data-id': 'more', onclick: () => read(open.step, open.row) }, 'Lire dans le panneau')) : '',
      el('button', { type: 'button', class: 'chip ml-facts-fold', 'data-id': 'fold', 'aria-expanded': String(!factsFolded), onclick: () => foldFacts(!factsFolded) }, factsFolded ? 'Repères du site' : 'Replier les repères'),
      factsFolded ? '' : el('ul', {}, ...facts.map((f) => el('li', {}, el('button', {
        type: 'button', class: `ml-fact ${f.state}`, 'data-id': f.id, 'aria-expanded': String(f.id === openFact), 'aria-controls': 'ml-fact-more',
        'aria-label': `${f.label}, ${f.scope.toLowerCase()} : ${WORD[f.state] ?? f.value}`, onclick: () => { openFact = openFact === f.id ? null : f.id; drawFacts(); },
      }, el('span', {}, f.label), el('b', {}, f.value), el('small', {}, f.scope))))));
    if (focus) strip.querySelector<HTMLElement>(`[data-id="${focus}"]`)?.focus();
  }

  // ---- Map and panel point at each other ----

  /** Panel row of a shape: its own, or the first of its layer. */
  const rowOf = (r: string): HTMLElement | null => {
    const all = [...dock.querySelectorAll<HTMLElement>('[data-map]')];
    return all.find((x) => x.dataset.map === r) ?? all.find((x) => x.dataset.map === ref(parts(r).layer)) ?? null;
  };
  function markRow(scroll: boolean) {
    dock.querySelectorAll('.ml-here').forEach((x) => x.classList.remove('ml-here'));
    const row = here ? rowOf(here) : null;
    if (!row) return;
    row.classList.add('ml-here');
    if (!scroll) return;
    for (let d = row.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
    row.scrollIntoView({ block: 'center', behavior: calm() ? 'auto' : 'smooth' });
  }
  /** Opens the step and shows the place in it. */
  function read(step: 'site' | 'rules', selector: string) {
    goTo(step);
    const target = dock.querySelector<HTMLElement>(selector) ?? dock.querySelector<HTMLElement>('h2');
    if (!target) return;
    for (let d = target.closest('details'); d; d = d.parentElement?.closest('details') ?? null) d.open = true;
    if (!target.hasAttribute('tabindex')) target.tabIndex = -1;
    target.focus({ preventScroll: true });
    target.scrollIntoView({ block: target.offsetHeight > 200 ? 'start' : 'center' });
  }
  function point(r: string | null, scroll = false, all = true, move = false): boolean {
    here = r;
    markRow(scroll);
    const s = r ? states.get(parts(r).layer) : undefined;
    const shapes = r && place && s?.is === 'ready' && active.includes(parts(r).layer) ? shapesOf(s.got.drawing, parts(r).key, place.frame, all) : [];
    paint.mark(shapes);
    if (!shapes.length) return false;
    const at: [number, number][] = [];
    const walk = (c: unknown): void => { if (Array.isArray(c)) { if (typeof c[0] === 'number') at.push(c as [number, number]); else c.forEach(walk); } };
    shapes.forEach((x) => walk(x.geometry.coordinates));
    // Only for a row of the panel, when nothing of the shape is in sight: a click on the map must not move it from under the card.
    if (move && at.length && !at.some((c) => map.getBounds().contains(c))) {
      const all = at.reduce((b, c) => b.extend(c), new maplibregl.LngLatBounds(at[0], at[0]));
      if (dossier) centroidOf(dossier).forEach(() => all.extend(centroidOf(dossier!)));
      map.fitBounds(all, { padding: { top: 70, right: 40, bottom: 130, left: box.classList.contains('closed') ? 40 : box.offsetWidth + 40 }, maxZoom: 18, duration: calm() ? 0 : 500 });
    }
    return true;
  }
  const centroidOf = (d: ParcelDossier) => centroid(d.parcel.geometry) as [number, number];

  async function fromPanel(r: string) {
    const { layer } = parts(r);
    if (layer === 'fait') { factsFolded = false; openFact = parts(r).key; drawFacts(); strip.querySelector<HTMLElement>(`[data-id="${openFact}"]`)?.scrollIntoView({ block: 'nearest' }); return; }
    const l = layerById(layer);
    if (!l) return;
    closeCard();
    if (!active.includes(layer)) turn(layer);
    for (let i = 0; i < 100 && states.get(layer)?.is === 'loading'; i++) await new Promise((ok) => setTimeout(ok, 100));
    if (!active.includes(layer)) return;
    const shown = point(r, false, true, true);
    if (box.classList.contains('closed') && stage.clientWidth >= 640) setOpen(true);
    const item = legend.querySelector<HTMLDetailsElement>(`[data-layer="${layer}"]`);
    if (item) { item.open = true; item.scrollIntoView({ block: 'nearest' }); item.classList.add('ml-here'); setTimeout(() => item.classList.remove('ml-here'), 1600); }
    said.textContent = shown ? `${l.title} : montré sur la carte` : `${l.title} : voir la légende`;
  }
  dock.addEventListener('click', (e) => {
    const t = e.target as HTMLElement;
    const row = t.closest<HTMLElement>('[data-map]');
    if (row && !t.closest('a, button, input, summary')) void fromPanel(row.dataset.map!);
  });
  dock.addEventListener('keydown', (e) => {
    const t = e.target as HTMLElement;
    if ((e.key !== 'Enter' && e.key !== ' ') || !t.dataset?.map) return;
    e.preventDefault();
    void fromPanel(t.dataset.map);
  });

  // ---- Reading at a point ----

  const hover = new maplibregl.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: '300px', className: 'ml-pop ml-hover' });
  let card: maplibregl.Popup | null = null;
  const closeCard = () => { card?.remove(); card = null; };

  /** The list lies over the map and MapLibre does not know it: a card goes beside the point, right of it unless only the left has room. */
  function beside(x: number, y: number, wide: number) {
    const [w, h] = [map.getContainer().clientWidth, map.getContainer().clientHeight];
    const free = box.classList.contains('closed') ? 0 : box.offsetLeft + box.offsetWidth;
    const [right, left] = [x + wide < w, x - wide >= free];
    const side = right || !left ? 'left' as const : 'right' as const;
    return { free, fits: right || left, anchor: y < 190 ? `top-${side}` as const : y > h - 190 ? `bottom-${side}` as const : side };
  }

  interface Hit { l: MapLayer; got: Reading; source: string; date?: string; at: Date }
  function readAt(lon: number, lat: number): Hit[] {
    if (!place) return [];
    const p = place.frame.toLocal([lon, lat]) as Pt;
    // Ten pixels, in metres; 22 under a finger.
    const reach = ((usesFingers() ? 22 : 10) * 78271.517 * Math.cos((lat * Math.PI) / 180)) / 2 ** map.getZoom();
    return [...active].reverse().flatMap((id): Hit[] => {
      const s = states.get(id);
      const l = layerById(id)!;
      if (s?.is !== 'ready' && s?.is !== 'empty') return [];
      if (Math.max(Math.abs(p[0]), Math.abs(p[1])) > l.reach) return [];
      const got = s.got.read?.(p, reach);
      return got ? [{ l, got, source: s.got.source ?? l.source, date: got.date ?? s.got.date, at: s.got.at }] : [];
    });
  }

  let timer: number | undefined;
  map.on('mousemove', (e) => {
    window.clearTimeout(timer);
    hover.remove();
    if (card || !dossier || e.originalEvent.buttons) return;
    timer = window.setTimeout(() => {
      const all = readAt(e.lngLat.lng, e.lngLat.lat).filter((h) => !h.got.aside);
      // A small thing aimed at speaks alone; the click gives everything.
      const aimed = all.filter((h) => h.l.form === 'point');
      const hits = aimed.length ? aimed : all;
      map.getCanvas().style.cursor = hits.length ? 'pointer' : '';
      hover.options.anchor = beside(e.point.x, e.point.y, 315).anchor;
      if (hits.length) hover.setLngLat(e.lngLat).setDOMContent(el('ul', {}, ...hits.slice(0, 5).map((h) => el('li', {}, el('small', {}, nameOf(h.l)), shortened(h.got.text, h.l.form === 'point' ? 400 : 170))))).addTo(map);
    }, 140);
  });
  map.on('mouseout', () => { window.clearTimeout(timer); hover.remove(); });
  map.on('movestart', () => { window.clearTimeout(timer); hover.remove(); });

  /** The parcel itself: only what the reader confirmed looks like a rule. */
  function parcelPart(d: ParcelDossier): HTMLElement {
    const { tierA, parcel } = d;
    const b = rulesOf(d).filter((r) => r.tier === 'B');
    const kept = b.filter((r) => ruleState(r) === 'retenue');
    const names = (of: ReturnType<typeof ruleState>[]) => b.filter((r) => of.includes(ruleState(r))).map((r) => r.label);
    const [wait, none] = [names(['a-confirmer', 'a-revoir', 'lue']), names(['non-determinee'])];
    const link = (url?: string) => (url ? el('a', { href: url, target: '_blank' }, 'document') : null);
    return el('div', { class: 'ml-parcel' },
      el('p', {}, el('b', {}, `Parcelle ${parcel.section} ${parcel.numero}`), ` · ${parcel.contenanceM2.toLocaleString('fr-FR')} m² au cadastre · ${tierA.isRnu ? 'RNU' : tierA.zoneCode ? `zone ${tierA.zoneCode}` : 'zone non déterminée'}`),
      ...kept.map((r) => el('div', { class: 'ml-rule' }, el('b', {}, `${r.typed ? '✎' : '✓'} ${r.label} : ${fmtRuleValue(r)}${r.special ? ' (cas particulier, déclaré applicable par vous)' : ''}${r.atTable ? ' · à la table' : ''}`), r.typed && el('small', { class: 'typed-mark' }, [typedMark(r), r.note].filter(Boolean).join('. ')), r.citation && el('q', {}, r.citation.quote.length > 160 ? `${r.citation.quote.slice(0, 159)}…` : r.citation.quote),
        r.citation && el('small', {}, `art. ${r.citation.article ?? '?'}${r.citation.page ? `, p. ${r.citation.page}` : ''} · `, link(r.citation.url ?? tierA.citation.url)))),
      wait.length > 0 && el('p', { class: 'ml-pending' }, el('b', {}, givesFigures(d) ? '? À confirmer : ' : '? À lire dans le règlement : '), wait.join(', ')),
      none.length > 0 && el('p', { class: 'ml-undet' }, el('b', {}, '— Non déterminé : '), none.join(', ')),
      el('p', { class: 'ml-note' }, 'Aide à la décision, pas un avis juridique.'),
      el('button', { class: 'ml-link', type: 'button', onclick: () => read('rules', '[data-gate]') }, 'Lire les règles dans le panneau'));
  }

  function pick(lon: number, lat: number) {
    if (!dossier || !place) return;
    window.clearTimeout(timer);
    hover.remove();
    const p = place.frame.toLocal([lon, lat]) as Pt;
    const hits = readAt(lon, lat);
    const inside = inAny(p, place.parcel);
    const out = active.map((id) => layerById(id)!).filter((l) => Math.max(Math.abs(p[0]), Math.abs(p[1])) > l.reach);
    closeCard();
    const first = hits.find((h) => h.got.key && stepOf(h.l.id));
    point(first ? ref(first.l.id, first.got.key) : null, false, false);
    const content = el('div', { class: 'ml-card' },
      el('button', { class: 'ml-x', type: 'button', 'aria-label': 'Fermer', html: svg(CROSS), onclick: () => { closeCard(); point(null); } }),
      inside && parcelPart(dossier),
      hits.length > 0 && el('ul', {}, ...hits.map((h) => {
        const step = stepOf(h.l.id);
        const r = ref(h.l.id, h.got.key ?? '');
        return el('li', {}, el('small', {}, nameOf(h.l)), el('p', {}, h.got.text), el('small', {}, h.source, h.date ? ` ${h.date}.` : ` Affiché le ${day(h.at)}.`,
          h.got.url ? ' ' : '', h.got.url ? el('a', { href: h.got.url, target: '_blank' }, 'Document') : null),
        step && !h.got.aside && el('button', { class: 'ml-link', type: 'button', onclick: () => { goTo(step); if (!point(r, true) || !rowOf(r)) markRow(true); } }, 'Lire dans le panneau'));
      })),
      !hits.length && !inside && el('p', {}, out.length === active.length && active.length ? 'Hors du cadre chargé autour de la parcelle étudiée : rien à lire ici.' : 'Aucune des couches affichées ne donne d’information à ce point.'),
      !inside && el('button', { class: 'btn', type: 'button', onclick: () => { closeCard(); onStudy(lon, lat); } }, 'Étudier la parcelle à ce point'));
    // Beside the point, so that what was clicked stays in sight.
    const at = map.project([lon, lat]);
    const { free, fits, anchor } = beside(at.x, at.y, 350);
    // Between the list and the edge there may be room on neither side: the map moves a little.
    if (!fits) map.panBy([at.x - Math.max(free + 16, 16), 0], { duration: calm() ? 0 : 250 });
    card = new maplibregl.Popup({ anchor, closeButton: false, closeOnClick: false, offset: 10, maxWidth: '320px', className: 'ml-pop', focusAfterOpen: false }).setLngLat([lon, lat]).setDOMContent(content).addTo(map);
  }
  document.addEventListener('keydown', (e) => { if (e.key !== 'Escape') return;
    if (card) { closeCard(); point(null); } else if (alone.size) { for (const id of alone.keys()) paint.only(id, null); alone.clear(); redraw(); } });

  // ---- The parcel and its number ----

  function tag(d: ParcelDossier, f: Place['frame'], parcel: Place['parcel']) {
    const [xs, ys] = [0, 1].map((i) => parcel.flatMap((p) => p.ring.map((q) => q[i])));
    const [west, east, top] = [Math.min(...xs), Math.max(...xs), Math.max(...ys)];
    const name: Drawing = { ...blankDrawing(), marks: [{ at: [(west + east) / 2, top], anchor: 'bottom', shift: [0, -4], svg: textPicture(`${d.parcel.section} ${d.parcel.numero}`, { size: 13, bold: true, color: INK, under: `${d.parcel.contenanceM2.toLocaleString('fr-FR')} m²` }), rank: -1 }] };
    void paint.show(PARCEL, name, f);
  }

  return {
    pick,
    update(d, s, lost = false) {
      const fresh = dossier !== d;
      const now = [s, s?.wind, lost];
      const moved = now.some((x, i) => x !== seen[i]);
      seen = now;
      noSite = lost;
      dossier = d;
      if (fresh) {
        const [lon, lat] = centroid(d.parcel.geometry);
        const frame = makeFrame(lon, lat);
        closeCard();
        here = null;
        openFact = null;
        active.forEach(paint.hide);
        paint.mark([]);
        states.clear();
        alone.clear();
        clay = undefined;
        clayAsked = false;
        for (const [id, item] of lines) item.hidden = !existsIn(layerById(id)!, d.parcel.codeInsee);
        place = { frame, parcel: polygons(d.parcel.geometry, frame), codeInsee: d.parcel.codeInsee, dossier: d, site: s };
        active = wanted?.filter((id) => existsIn(layerById(id)!, d.parcel.codeInsee)) ?? defaults(d.parcel.codeInsee);
        before = null;
        byTheme.open = !askedBy(active, d.parcel.codeInsee);
        factsFolded = !byTheme.open;
        tag(d, frame, place.parcel);
      } else if (place) place.site = s;
      if (fresh) active.map(layerById).forEach((l) => l && void load(l));
      else if (moved) active.map(layerById).forEach((l) => l?.usesSite && void load(l, true));
      if (moved) LAYERS.forEach((l) => { if (l.usesSite && !active.includes(l.id)) states.delete(l.id); });
      facts = factsOf(d, s, lost, clay);
      void askClay(d, s, lost);
      drawFacts();
      markRow(false);
    },
  };
}
