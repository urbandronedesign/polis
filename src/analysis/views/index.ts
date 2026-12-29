/** « Ce qu'on voit d'ici »: a place on the ground or a floor of the project, and what an eye sees from there. The calculation is in engine.ts. */

import type { Analysis, CreateAnalysis } from '../contract';
import { saveSvg } from '../../context/output';
import { dayOfYear } from '../../simulation/sky';
import { inLeaf } from '../../simulation/days';
import { el } from '../../ui/dom';
import { ringsOf } from '../../volume/blocks';
import type { Pt } from '../../volume/frame';
import { inside } from '../../volume/shape';
import { groundAt, HALF } from '../../volume/site3d';
import type { Cells } from '../facades/cells';
import { chips, createTrees, fr, keyed, redraw, watchView } from '../facades/kit';
import { rayAt } from '../facades/layer';
import { aroundOf, counted, drawnOf, sideOf, the, soilOf, treesFor, type Options } from '../facades/site';
import { earthKey } from '../../simulation/earth';
import { basisOf, dropResult, keepResult, releaseResult, type Basis } from '../facades/offer';
import type { Band } from '../facades/world';
import { KINDS, UP, type Look, type Seen, type V3 } from './engine';
import { createView3D } from './layer';
import { INK, NAMES, paint } from './look';
import { planSvg, type PlanInput } from './plan';
import type { Answer, Ask } from './worker';

const TITLE = 'Ce qu’on voit d’ici';
const HEIGHTS = [['1.6', 'Debout, 1,60 m'], ['1.2', 'Assis, 1,20 m']] as const;
const IDLE = 300;

/** Where the eye stands: on the ground, on a floor behind a façade, or on a roof of the project. */
type Place = { kind: 'sol'; at: Pt } | { kind: 'etage'; at: Pt; n: [number, number]; bands: Band[]; floor: number } | { kind: 'toit'; at: Pt; z: number };

/** Metres from a point to the nearest side of an outline. */
const toRing = (p: Pt, r: Pt[]): number => Math.min(...r.map((a, i) => {
  const b = r[(i + 1) % r.length];
  const [ux, uy] = [b[0] - a[0], b[1] - a[1]];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * ux + (p[1] - a[1]) * uy) / (ux * ux + uy * uy || 1)));
  return Math.hypot(p[0] - a[0] - t * ux, p[1] - a[1] - t * uy);
}));

export const createViews: CreateAnalysis = (o0) => {
  const o = o0 as Options;
  let [on, closed] = [false, false];
  let place: Place | null = null;
  let tall: (typeof HEIGHTS)[number][0] = '1.6';
  let leaf = inLeaf(dayOfYear(new Date()));
  let project = true;
  let [status, failed] = ['', ''];
  let seen: Seen | null = null;
  let eye: V3 = [0, 0, 0];
  /** What was asked for: while another place is calculated, the words and the plan stay those of the picture. */
  interface Told { place: Place; tall: string; leaf: boolean; project: boolean; eye: V3 }
  let asking: Told | null = null;
  let told: Told | null = null;
  /** Something was sent to the calculation and no view has been asked for since. */
  let owed = false;
  let cells: { key: string; cells: Cells } | null = null;
  const layer = createView3D(o.stage);
  const trees = createTrees(o, () => { if (!closed && on) { if (place) ask(); else draw(); } });

  // --- calculation -------------------------------------------------------------
  let worker: Worker | null = null;
  let [siteSent, drawnSent] = ['', ''];
  let siteRef: unknown = null;
  let siteCount = 0;
  let turn = 0;
  let picked = 0;
  /** What the look under way was asked on. */
  let basis: Basis | null = null;
  let timer = 0;
  let asked = 0;
  const times = { coarse: 0, fine: 0, calc: [0, 0] };
  const post = (a: Ask) => {
    if (!worker) {
      const w = worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = ({ data }: MessageEvent<Answer>) => { if (!closed && w === worker) heard(data); };
      w.onerror = () => { if (w !== worker) return; halt(); wipe(); failed = 'Calcul interrompu par le navigateur.'; draw(); };
    }
    worker.postMessage(a);
  };
  function halt(): void {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    siteSent = drawnSent = '';
    cells = null;
    turn++;
    picked++;
    status = '';
  }
  /** Null while the site is not there; true when something new was sent. */
  function sync(): boolean | null {
    const n = o.now();
    if (!n.site) return null;
    if (n.site !== siteRef) { siteRef = n.site; siteCount++; }
    const site = JSON.stringify([siteCount, n.showExisting, trees.version, n.site.neighbours.filter((b) => b.roof).length, n.site.ground ? 0 : n.baseZ]);
    const drawn = JSON.stringify([n.baseZ, n.blocks, n.models, earthKey(n.finished)]);
    if (site === siteSent && drawn === drawnSent) return false;
    const all = treesFor(o, trees.got);
    if (site !== siteSent) post({ type: 'site', site: aroundOf(o, n, all, true) });
    post({ type: 'project', project: drawnOf(o, n, all) });
    [siteSent, drawnSent] = [site, drawn];
    return owed = true;
  }
  const soilAt = (p: Pt): number => { const n = o.now(); const g = soilOf(n, project); return g ? groundAt(g, p) : n.baseZ; };
  function ask(): void {
    clearTimeout(timer);
    if (!on || closed || !place) return draw();
    failed = '';
    trees.ask();
    if (sync() === null) { status = 'En attente des bâtiments voisins et du terrain (IGN)…'; return draw(); }
    const up = Number(tall);
    const z = place.kind === 'sol' ? soilAt(place.at) : place.kind === 'toit' ? place.z : place.bands[place.floor].z0;
    eye = [place.at[0], place.at[1], z + up];
    const look: Look = { id: ++turn, eye, n: place.kind === 'etage' ? place.n : null, leaf, project: project || place.kind !== 'sol' };
    asking = { place: { ...place }, tall, leaf, project: look.project, eye };
    owed = false;
    asked = performance.now();
    status = 'Calcul…';
    basis = basisOf(o.now());
    dropResult('vues');
    post({ type: 'look', look });
    draw();
  }
  function heard(a: Answer): void {
    if (a.type === 'pick') return void (a.id === picked && on && take(a.hit));
    if (a.type === 'refused' || a.type === 'error') {
      if (a.id !== turn && a.id) return;
      wipe();
      status = '';
      failed = a.type === 'refused' ? `${a.text} Choisissez un autre point.` : `Calcul non abouti (${a.text}).`;
      return draw();
    }
    const s = a.seen;
    if (s.walls.cells) cells = { key: s.walls.key, cells: s.walls.cells };
    if (!on || s.id !== turn) return;
    seen = s;
    told = asking;
    times[s.coarse ? 'coarse' : 'fine'] = Math.round(performance.now() - asked);
    times.calc[+!s.coarse] = Math.round(s.ms);
    status = s.coarse ? 'Première réponse, à gros traits : le détail arrive…' : '';
    const n = o.now();
    if (!s.coarse) offer(s);
    layer.show(s, cells?.key === s.walls.key ? cells.cells : null, eye, soilOf(n, told!.project), n.baseZ);
    draw();
  }
  function wipe(): void { seen = told = null; layer.hide(); }
  function take(h: Extract<Answer, { type: 'pick' }>['hit']): void {
    if (!h) return;
    if (h.kind === 'bati') { failed = 'C’est un bâtiment voisin. Touchez le sol, ou un étage du projet.'; return draw(); }
    if (h.kind === 'sol') place = { kind: 'sol', at: [h.at[0], h.at[1]] };
    else if (h.kind === 'toit') place = { kind: 'toit', at: [h.at[0], h.at[1]], z: h.at[2] };
    else {
      const l = Math.hypot(h.n[0], h.n[1]);
      if (l < 0.5 || !h.bands.length) return;
      const n: [number, number] = [h.n[0] / l, h.n[1] / l];
      place = { kind: 'etage', at: [h.at[0] + 0.1 * n[0], h.at[1] + 0.1 * n[1]], n, bands: h.bands, floor: h.band };
    }
    ask();
  }

  // --- words -------------------------------------------------------------------
  const where = ({ place, tall }: { place: Place | null; tall: string }): string => {
    if (!place) return '';
    const up = tall.replace('.', ',') + '0 m';
    if (place.kind === 'sol') return `Du sol, œil à ${up}`;
    if (place.kind === 'toit') return `Du toit du projet, œil à ${up}`;
    return `De l’étage ${place.bands[place.floor].name}, façade ${sideOf(...place.n)}, œil à ${up} du plancher`;
  };
  const metres = (v: number) => `${fr(v < 20 ? Math.round(v) : Math.round(v / 5) * 5)} m`;
  const WHAT: Record<string, string> = { bati: 'un bâtiment', projet: 'le projet', arbre: 'des arbres', sol: 'le relief' };
  const free = (k: number) => KINDS[k] === 'loin' || KINDS[k] === 'ciel';
  /** Eight sides of the horizon: half of the sights go at least as far as `mid`. */
  function sides(s: Seen): { name: string; mid: number; midFree: boolean; most: number; free: boolean; end: string }[] {
    const by = new Map<string, number[]>();
    s.level.far.forEach((_, i) => { const a = ((s.level.from + i * s.level.step) * Math.PI) / 180; const k = sideOf(Math.sin(a), Math.cos(a)); by.set(k, [...(by.get(k) ?? []), i]); });
    return ['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'].flatMap((name) => {
      const list = by.get(name);
      if (!list || list.length < 5) return [];
      // A sight that leaves the model has no known length: longer than all the others.
      const len = (i: number) => s.level.far[i] + (free(s.level.end[i]) ? 1e4 : 0);
      list.sort((x, y) => len(x) - len(y));
      const [m, far] = [list[list.length >> 1], list[list.length - 1]];
      return [{ name, mid: s.level.far[m], midFree: free(s.level.end[m]), most: s.level.far[far], free: free(s.level.end[far]), end: KINDS[s.level.end[far]] }];
    });
  }
  const LIMIT = 'libre jusqu’à la limite du modèle';
  /** The sight that goes farthest, one that leaves the model before all the others. */
  const farthest = (list: ReturnType<typeof sides>) => list.reduce((a, b) => (Number(b.free) * 1e4 + b.most > Number(a.free) * 1e4 + a.most ? b : a));
  /** For the document: one sentence, its source and its limits. */
  function offer(s: Seen): void {
    const list = sides(s);
    if (!basis || !told || !list.length) return;
    const best = farthest(list);
    const parts = (Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((k) => s.shares[k] >= 0.01).map((k) => `${NAMES[k].toLowerCase()} ${fr(100 * s.shares[k])} %`).join(', ');
    keepResult(o, basis, {
      id: 'vues', title: TITLE,
      text: `${where(told)}${!told.project ? ', sans le projet' : ', avec le projet'}, ${trees.counted ? (told.leaf ? 'arbres en feuilles' : 'arbres sans feuilles') : 'arbres non comptés'}. Part du tour d’horizon : ${parts}. ${best.free ? `Vers ${the(best.name)}, une partie de la vue est ${LIMIT} (${metres(best.most)})` : `Vue la plus longue : ${metres(best.most)}, vers ${the(best.name)}, arrêtée par ${WHAT[best.end]}`}. Seuls les bâtiments chargés comptent ; ne dit rien de la covisibilité avec un monument.`,
      source: `Calcul de Polis. Bâtiments : IGN BD TOPO ; toits et terrain : IGN LiDAR HD ou RGE ALTI (carré de ${2 * HALF} m)`,
    });
  }
  function planInput(s: Seen): PlanInput {
    const n = o.now();
    const { eye, leaf, project: with0 } = told!;
    return {
      seen: s, eye: [eye[0], eye[1]], parcel: o.parcel,
      buildings: (n.site?.neighbours ?? []).filter((b) => !b.onParcel || !with0 || n.showExisting).map((b) => [b.ring, ...b.holes]),
      project: with0 ? [...n.blocks.map(ringsOf), ...n.models.map((m) => m.rings)] : [],
      title: `${TITLE}. ${where(told!)}`,
      notes: [
        `En jaune : ce que l’on voit à hauteur d’œil (${fr(eye[2], 1)} m NGF). Tireté : limite du modèle, la vue peut continuer. Arbres ${trees.counted ? (leaf ? 'en feuilles' : 'sans feuilles') : 'non comptés'}.${with0 ? '' : ' Sans le projet.'}`,
        `Calcul de Polis, non mesuré. Seuls les bâtiments chargés comptent (carré de ${2 * HALF} m autour de la parcelle). Bâtiments : IGN BD TOPO, Licence Ouverte 2.0.`,
        'Ce dessin ne dit rien de la covisibilité avec un monument : c’est l’architecte des Bâtiments de France (ABF) qui en juge.',
      ],
    };
  }
  function result(s: Seen): HTMLElement[] {
    const pano = el('canvas', { class: 'an-pano', width: s.panorama.w, height: s.panorama.h, role: 'img', 'aria-label': 'Tour d’horizon déroulé : ce que l’œil rencontre dans chaque direction' });
    pano.getContext('2d')!.putImageData(paint(s.panorama), 0, 0);
    const marks: HTMLElement[] = [];
    for (let a = Math.ceil(s.panorama.from / 45) * 45; a <= s.panorama.from + s.panorama.span; a += 45) {
      const x = (100 * (a - s.panorama.from)) / s.panorama.span;
      if (x > 2 && x < 98) marks.push(el('span', { style: `left:${x}%` }, ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'][((a / 45) % 8 + 8) % 8]));
    }
    const list = sides(s);
    const best = farthest(list);
    const plan = el('div', { html: planSvg(planInput(s), false) });
    return [
      el('p', { class: 'eyebrow' }, 'Tour d’horizon, calculé'), el('div', {}, pano, el('div', { class: 'an-sides', 'aria-hidden': 'true' }, ...marks)),
      el('p', { class: 'srcline' }, `De ${UP}° vers le bas à ${UP}° vers le haut, ${told!.place.kind === 'etage' ? 'du côté de la façade' : 'tout autour'}. Couleurs : légende sous les vues.`),
      el('p', { class: 'eyebrow' }, 'À hauteur d’œil'), plan,
      el('p', { class: 'srcline' }, best.free ? `Vers ${the(best.name)}, une partie de la vue est ${LIMIT} (${metres(best.most)}).` : `Vue la plus longue : ${metres(best.most)}, vers ${the(best.name)}, arrêtée par ${WHAT[best.end]}.`),
      el('table', { class: 'an-table' }, el('thead', {}, el('tr', {}, ...['Vers', 'la moitié des vues', 'la plus longue'].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, ...list.map((d) => el('tr', {}, el('th', { scope: 'row' }, the(d.name)), el('td', {}, d.midFree ? 'limite' : d.mid < 1 ? 'moins de 1 m' : `au moins ${metres(d.mid)}`), el('td', {}, d.free ? 'limite' : d.most < 1 ? 'moins de 1 m' : metres(d.most)))))),
      el('p', { class: 'srcline' }, `« limite » : ${LIMIT}. Au-delà, Polis ne sait pas. Sol vu, rues, cours et terrain compris : environ ${fr(Math.round(s.soil.area / 50) * 50)} m².`),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', disabled: s.coarse, onclick: () => saveSvg(planSvg(planInput(s), true), `vue-${o.dossier.parcel.id}`) }, 'Enregistrer le plan (SVG, A4)')),
    ];
  }
  let open = false;
  const notes = (): HTMLElement => el('details', { class: 'rule', open, ontoggle: (e) => { open = (e.target as HTMLDetailsElement).open; } }, el('summary', {}, el('span', {}, 'Ce que vaut ce calcul')),
    ...[
      `Seuls les bâtiments, les arbres et le terrain chargés comptent : un carré de ${2 * HALF} m autour de la parcelle. Une vue peut continuer plus loin, ou être arrêtée par un bâtiment qui n’est pas chargé.`,
      'Ce calcul ne dit pas s’il y a covisibilité avec un monument : c’est l’architecte des Bâtiments de France (ABF) qui en juge.',
      'Fenêtres non connues : depuis un étage, l’œil est contre la façade, comme à un balcon ou à une fenêtre ouverte. De l’intérieur, on voit moins.',
      `${trees.words()}${trees.counted ? ' Houppiers en œufs, troncs et haies non comptés. Sans feuilles, un arbre laisse passer la moitié de la vue (hypothèse).' : ''}`,
      'Voitures, clôtures, mobilier urbain, enseignes : non comptés. Bâtiments en volumes simples.',
      ...(counted(o.now()).blocks ? [`${counted(o.now()).blocks} bâtiments sans hauteur connue ne cachent rien.`] : []),
      'Bâtiments : IGN BD TOPO. Toits et terrain : IGN LiDAR HD ou RGE ALTI. Licence Ouverte 2.0.',
    ].map((t) => el('p', { class: 'srcline' }, t)));

  // --- controls ------------------------------------------------------------------
  const body = el('div', { class: 'an' });
  const root = el('section', { class: 'an', 'data-analysis': 'vues' }, el('p', { class: 'eyebrow' }, TITLE), body);
  const strip = el('div', { class: 'vw-legend an-legend', hidden: true, role: 'group', 'aria-label': `Légende : ${TITLE}` });
  o.views.append(strip);
  /** The place of the parcel farthest from any wall, for whoever cannot tap the model. */
  function middle(): void {
    const n = o.now();
    const rings = [...n.blocks.map((b) => b.outline), ...n.models.map((m) => m.rings[0]), ...(n.site?.neighbours ?? []).filter((b) => !b.onParcel || n.showExisting).map((b) => b.ring)];
    const [xs, ys] = [o.parcel.map((p) => p[0]), o.parcel.map((p) => p[1])];
    let best: { p: Pt; d: number } | null = null;
    for (let x = Math.min(...xs) + 0.5; x < Math.max(...xs); x++) for (let y = Math.min(...ys) + 0.5; y < Math.max(...ys); y++) {
      const p: Pt = [x, y];
      if (!inside(p, o.parcel) || rings.some((r) => inside(p, r))) continue;
      const d = Math.min(1e3, ...rings.map((r) => toRing(p, r)));
      if (!best || d > best.d) best = { p, d };
    }
    if (!best) { failed = 'La parcelle n’a pas de sol libre. Touchez une rue, une cour ou un étage du projet.'; return draw(); }
    place = { kind: 'sol', at: best.p };
    ask();
  }

  function draw(): void {
    if (closed) return;
    if (!on) {
      strip.hidden = true;
      redraw(body, el('p', { class: 'srcline' }, 'Choisissez un point du sol ou un étage du projet : la maquette montre ce qu’un œil voit de là, parmi les bâtiments et les arbres chargés.'),
        el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', onclick: start }, 'Choisir un point')));
      return;
    }
    const p = place;
    redraw(body,
      el('p', { class: 'srcline' }, p ? where({ place: p, tall }) : 'Touchez ou cliquez, dans la vue 3D, le sol, un étage du projet ou son toit.'),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', onclick: middle }, 'Sol libre de la parcelle')),
      p?.kind === 'etage' && p.bands.length > 1 && chips('Étage, au même endroit', p.bands.map((b, i) => [String(i), b.name] as const), String(p.floor), (v) => { p.floor = Number(v); ask(); }),
      p && chips('Hauteur de l’œil', HEIGHTS, tall, (v) => { tall = v; ask(); }),
      p && trees.counted && chips('Arbres', [['avec', 'En feuilles'], ['sans', 'Sans feuilles']], leaf ? 'avec' : 'sans', (v) => { leaf = v === 'avec'; ask(); }),
      p?.kind === 'sol' && chips('Montrer', [['avec', 'Avec le projet'], ['actuel', 'Aujourd’hui']], project ? 'avec' : 'actuel', (v) => { project = v === 'avec'; ask(); }),
      failed ? el('div', { class: 'missing', role: 'status' }, failed) : el('p', { class: 'srcline', role: 'status', hidden: !status }, status),
      ...(seen && told ? result(seen) : []), notes(),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: 'btn', onclick: stop }, 'Retirer de la maquette')));
    tell();
    strip.hidden = false;
    const off = el('button', { type: 'button', class: 'btn an-off', onclick: stop }, 'Retirer');
    if (!seen || !told) return strip.replaceChildren(el('div', { class: 'an-title' }, el('strong', {}, TITLE), el('span', {}, failed || status || 'Touchez le sol, un étage du projet ou son toit.')), off);
    const [s, q] = [seen, told];
    const today = !q.project;
    strip.replaceChildren(
      el('div', { class: 'an-title' }, el('strong', {}, `Calcul de Polis. ${TITLE}`), el('span', {}, `${where(q)}${today ? ' · aujourd’hui, sans le projet' : ''}${s.coarse ? ' · première réponse, à gros traits' : ''}`)),
      el('ul', { class: 'an-rows' }, el('li', {}, el('span', { class: 'an-swatch', style: `background:${INK.seen}` }), 'Ce que l’œil voit : sol, façades, toits')),
      off,
      el('ul', { class: 'an-rows', 'aria-label': 'Part du tour d’horizon' }, ...(Object.keys(NAMES) as (keyof typeof NAMES)[]).filter((k) => s.shares[k] > 0).map((k) => el('li', {},
        el('span', { class: 'an-swatch', style: k === 'loin' ? 'background:repeating-linear-gradient(135deg,#fff 0 3px,#5f5a4c 3px 4px)' : `background:${INK[k]}` }), NAMES[k], el('span', { class: 'mono' }, s.shares[k] < 0.01 ? 'moins de 1 %' : `${fr(100 * s.shares[k])} %`)))),
      el('p', { class: 'an-foot' }, `Pourcentages : part du tour d’horizon, de ${UP}° vers le bas à ${UP}° vers le haut.${!trees.counted ? ` ${trees.words()}` : q.leaf ? ' Arbres en feuilles.' : ' Arbres sans feuilles. Vert pâle : vue filtrée par des branches nues, comptée pour moitié par arbre.'} Seuls comptent les bâtiments chargés, dans un carré de ${2 * HALF} m. Ne dit rien de la covisibilité avec un monument, que juge l’ABF.${today && !o.onState ? ' Le projet reste dessiné mais n’est pas compté.' : ''}`));
  }
  let state: 'avec' | 'actuel' = 'avec';
  function tell(): void {
    const next = on && !project && place?.kind === 'sol' ? 'actuel' : 'avec';
    if (next === state) return;
    state = next;
    o.onState?.(next);
  }
  function start(): void {
    if (on) return;
    o.onStart();
    on = true;
    trees.ask();
    sync();
    draw();
  }
  function stop(): void {
    if (!on) return;
    on = false;
    halt();
    wipe();
    place = null;
    failed = '';
    project = true;
    tell();
    draw();
  }
  const unwatch = watchView(o, {
    active: () => on,
    over() { /* a view is chosen by a click, not by passing over */ },
    out() { /* nothing beside the pointer */ },
    tap(x, y) {
      if (sync() === null) { failed = 'Bâtiments et terrain pas encore reçus : réessayez dans un instant.'; return draw(); }
      const { origin: a, direction: d } = rayAt(o.stage, x, y).ray;
      post({ type: 'pick', id: ++picked, o: [a.x, -a.z, a.y + o.stage.datum()], d: [d.x, -d.z, d.y], project: project || place?.kind !== 'sol' });
    },
  });

  draw();
  return {
    id: 'vues', title: TITLE, root, stop,
    refresh(): void {
      if (!on || closed) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => { if (trees.counted) trees.ask(); if (sync() !== null && owed && place) ask(); }, IDLE);
    },
    dispose(): void {
      stop();
      closed = true;
      releaseResult('vues');
      halt();
      unwatch();
      layer.dispose();
      strip.remove();
      root.remove();
    },
    withKey: (b: Blob | null) => keyed(strip, b),
    /** For browser tests. */
    state: () => ({ on, place, eye, leaf, project, status, failed, times, coarse: seen?.coarse, rays: seen?.rays, shares: seen?.shares, soil: seen?.soil.area, sides: seen && sides(seen), walls: seen?.walls.seen.length, trees: trees.got?.trees.length ?? null }),
  } as Analysis;
};
