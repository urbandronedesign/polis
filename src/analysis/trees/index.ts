/**
 * « Arbres vus, couvert, parc » : three readings inspired by the 3-30-300 rule, side by side, never added up nor graded.
 * Entry point: `createTreesAnalysis` (analysis/contract.ts).
 */

import './trees.css';
import type { Analysis, AnalysisOptions } from '../contract';
import { essences, PRIVATE_TREES, sourcesOf, type TreeRecord } from '../../data/trees';
import { inLeaf } from '../../simulation/days';
import { dayOfYear } from '../../simulation/sky';
import { el } from '../../ui/dom';
import { polygons } from '../../volume/frame';
import { HALF } from '../../volume/site3d';
import type { Tree } from '../../volume/maquette';
import { treeCard } from '../../volume/tree-panel';
import { HALF as WALK, why } from '../access/load';
import { BANDS, walkMap } from '../access/map';
import { SPEEDS, minutesFor } from '../access/places';
import { earthKey } from '../../simulation/earth';
import { basisOf, dropResult, keepResult, releaseResult, type Basis } from '../facades/offer';
import { chips, fr, keyed, redraw, watchView } from '../facades/kit';
import { rayAt } from '../facades/layer';
import { aroundOf, drawnOf, sideOf, the, soilOf, treesFor, type Options, type Trees } from '../facades/site';
import { SCREEN } from '../form/draw';
import { createOverlay } from '../form/overlay';
import { button, chart, notes, onPaper } from '../form/parts';
import { keepProof } from '../form/proof';
import { barSvg } from '../ground';
import { REACH } from '../ground/cover';
import { createReader, type Loaded } from '../ground/load';
import { pct } from '../ground/map';
import { CANOPY, createTrees3D, SEEN } from './layer';
import { loadParks, type Park, type Parks } from './parks';
import { beside, ENOUGH, FAR, type FloorSeen } from './seen';
import { floorStations, GAP, neighbourBands, placeStations, sized, targetsOf, type Place } from './stations';
import type { Answer, Ask } from './worker';

const TITLE = 'Arbres vus, couvert, parc';
const NAME = 'arbres';
const LIMITS = [['30', '30 m'], ['50', '50 m'], [String(FAR), `${FAR} m`]] as const;
const ROUTE = '#b4530f';
/** Names standing on the model at the same time: one a species. */
const NAMES = 8;
const RULE = 'https://pmc.ncbi.nlm.nih.gov/articles/PMC11090249';
const IDLE = 300;
const day = (d: Date): string => d.toLocaleDateString('fr-FR');
const metres = (m: number): string => (m < 1000 ? `${fr(Math.max(10, Math.round(m / 10) * 10))} m` : `${fr(m / 1000, 1)} km`);
const surface = (a: number): string => (a >= 10_000 ? `environ ${fr(a / 10_000, 1)} ha` : `environ ${fr(Math.max(100, Math.round(a / 100) * 100))} m²`);
const some = (n: number, word: string): string => `${fr(n)} ${word}${n > 1 ? 's' : ''}`;
/** Parts of the inventory whose loss changes the count; a missing planting date does not. */
const lossOf = (t: Trees): string[] => t.missing.filter((m) => /^(registre des arbres|arbres \()/.test(m));

type Part<T> = { is: 'off' } | { is: 'busy' } | { is: 'failed'; text: string } | { is: 'on'; got: T };

export function createTreesAnalysis(o0: AnalysisOptions): Analysis & { withKey(b: Blob | null): Promise<Blob | null> } {
  const o = o0 as Options;
  const id = o.dossier.parcel.id;
  const code = o.dossier.parcel.codeInsee;
  let [on, closed] = [false, false];
  /** Goes up at each start and stop: an answer from before is dropped. */
  let run = 0;
  let woodsOf: Part<Trees & { at: Date }> = { is: 'off' };
  let cover: Part<Loaded> = { is: 'off' };
  let parks: Part<Parks> = { is: 'off' };
  const layer = createTrees3D(o.stage);
  const ways = createOverlay(o.stage);

  // --- choices -------------------------------------------------------------------
  /** Null: every façade of the project. */
  let place: Place | null = null;
  let floor = 0;
  let limit: (typeof LIMITS)[number][0] = '50';
  let leaf = inLeaf(dayOfYear(new Date()));
  let state: 'avec' | 'actuel' = 'avec';
  let tapping: 'facade' | 'arbre' = 'facade';
  let sights = false;
  let names = true;
  let edge = false;
  let card: Tree | null = null;

  // --- 1. trees seen -------------------------------------------------------------
  let worker: Worker | null = null;
  let [siteSent, drawnSent] = ['', ''];
  let siteRef: unknown = null;
  let siteCount = 0;
  let turn = 0;
  let picked = 0;
  let timer = 0;
  let [status, failed] = ['', ''];
  let step = '';
  let basis: Basis | null = null;
  let woods: Tree[] = [];
  let targets: ReturnType<typeof targetsOf> = [];
  let found: { avec: FloorSeen[] | null; actuel: FloorSeen[] | null } = { avec: null, actuel: null };

  const hasProject = (): boolean => { const n = o.now(); return n.blocks.length > 0 || n.models.length > 0; };
  const post = (a: Ask): void => {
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
    turn++;
    picked++;
    status = step = '';
  }
  function wipe(): void { found = { avec: null, actuel: null }; card = null; dropResult(NAME); }
  /** Null while the site or the trees are not there; true when something new was sent. */
  function sync(): boolean | null {
    const n = o.now();
    if (!n.site || woodsOf.is !== 'on') return null;
    const { got } = woodsOf;
    if (n.site !== siteRef) { siteRef = n.site; siteCount++; }
    const site = JSON.stringify([siteCount, n.showExisting, got.trees.length, n.site.neighbours.filter((b) => b.roof).length, n.site.ground ? 0 : n.baseZ]);
    const drawn = JSON.stringify([n.baseZ, n.blocks, n.models, earthKey(n.finished)]);
    if (site === siteSent && drawn === drawnSent) return false;
    const all = treesFor(o, got);
    if (site !== siteSent) post({ type: 'site', site: aroundOf(o, n, all, true) });
    post({ type: 'project', project: drawnOf(o, n, all) });
    [siteSent, drawnSent] = [site, drawn];
    woods = sized(got.trees);
    targets = targetsOf(woods, n, o.parcel);
    return true;
  }
  function count(): void {
    clearTimeout(timer);
    if (!on || closed) return;
    failed = '';
    wipe();
    if (woodsOf.is !== 'on') { status = ''; return draw(); }
    if (sync() === null) { status = 'En attente des bâtiments voisins et du terrain (IGN)…'; return draw(); }
    const n = o.now();
    const stations = place ? placeStations(place) : floorStations(n);
    if (!stations.length) { status = ''; turn++; return draw(); }
    floor = Math.min(floor, stations.length - 1);
    const states = place?.who === 'voisin' ? (hasProject() ? [false, true] : [false]) : [true];
    if (!states.includes(state === 'avec')) state = states[0] ? 'avec' : 'actuel';
    basis = basisOf(n);
    status = 'Calcul des arbres vus…';
    step = '';
    post({ type: 'count', id: ++turn, stations, targets, leaf, states });
    draw();
  }
  function heard(a: Answer): void {
    if (a.type === 'pick') return void (a.id === picked && on && take(a.hit));
    if (!on || (a.id && a.id !== turn)) return;
    if (a.type === 'step') {
      step = `${a.done} sur ${a.all}`;
      const line = root.querySelector('.tr-step');
      if (line) line.textContent = `${status} ${step}`;
      return;
    }
    if (a.type === 'error') { wipe(); status = ''; failed = `Calcul non abouti (${a.text}).`; return draw(); }
    found[a.project ? 'avec' : 'actuel'] = a.floors;
    if (place?.who !== 'voisin' || !hasProject() || a.project) { status = ''; offer(); }
    draw();
  }
  function take(h: Extract<Answer, { type: 'pick' }>['hit']): void {
    if (!h) return;
    const l = Math.hypot(h.n[0], h.n[1]);
    if (h.kind === 'sol' || h.kind === 'toit' || l < 0.5) { failed = 'Touchez une façade : un mur du projet ou d’un voisin.'; return draw(); }
    const n: [number, number] = [h.n[0] / l, h.n[1] / l];
    const bands = h.kind === 'projet' ? h.bands : neighbourBands(o.now(), h.at, n);
    if (!bands?.length) { failed = 'Hauteur de ce bâtiment inconnue : choisissez une autre façade.'; return draw(); }
    place = { who: h.kind === 'projet' ? 'projet' : 'voisin', at: [h.at[0], h.at[1]], n, bands };
    floor = Math.max(0, bands.findIndex((b) => h.at[2] >= b.z0 - 0.01 && h.at[2] < b.z1 + 0.01));
    count();
  }

  // --- reading the answer ----------------------------------------------------------
  const shown = (): FloorSeen[] | null => found[state];
  const within = (v: number): boolean => v <= Number(limit);
  const seenOn = (f: FloorSeen): number[] => woods.flatMap((_, i) => (within(f.from[i]) ? [i] : []));
  const hiddenOn = (f: FloorSeen): number[] => woods.flatMap((_, i) => (within(f.near[i]) && !within(f.from[i]) ? [i] : []));
  const records = (list: number[]): TreeRecord[] => list.flatMap((i) => woods[i].record ?? []);
  const where = (): string => (!place ? 'Toutes les façades du projet' : `${place.who === 'projet' ? 'Façade du projet' : 'Façade voisine'} tournée vers ${the(sideOf(...place.n))}, au point choisi`);
  const speciesText = (list: number[]): string => {
    const all = essences(records(list));
    const laser = list.filter((i) => !woods[i].record).length;
    return [...all.map((e) => `${e.key === '?' ? 'essence non renseignée' : e.name} ${fr(e.count)}`), ...(laser ? [`vus par le LiDAR seul, essence inconnue ${fr(laser)}`] : [])].join(', ');
  };
  const treeSource = (): string => {
    if (woodsOf.is !== 'on') return '';
    const { trees, at } = woodsOf.got;
    return [...sourcesOf(trees.flatMap((t) => t.record ?? [])), ...(trees.some((t) => t.lidar || !t.record) ? ['IGN LiDAR HD (date du vol non affichée)'] : []), ...(trees.length ? [] : ['aucun arbre reçu'])].join(' ; ') + `. Données reçues le ${day(at)}.`;
  };
  /** For the document: the project's own floors only, one sentence. */
  function offer(): void {
    const list = found.avec;
    if (place || !basis || !list?.length || woodsOf.is !== 'on') return;
    const lost = lossOf(woodsOf.got);
    keepResult(o, basis, {
      id: NAME, title: 'Arbres vus depuis le projet',
      text: `Arbres recensés ou relevés, vus d’une façade au moins, à moins de ${limit} m, ${leaf ? 'en feuilles' : 'sans feuilles'} : ${list.map((f) => `${f.name} ${f.open ? fr(seenOn(f).length) : 'sans vue'}`).join(', ')}.${lost.length ? ` Non récupéré : ${lost.join(', ')} ; il peut y en avoir plus.` : ''} Les arbres privés manquent souvent.`,
      source: `Calcul de Polis. Arbres : ${treeSource()} Bâtiments : IGN BD TOPO`,
    });
  }

  // --- loading -----------------------------------------------------------------------
  const reader = createReader();
  async function askTrees(): Promise<void> {
    const mine = run;
    if (!o.trees) { woodsOf = { is: 'failed', text: 'la maquette ne les a pas transmis' }; return; }
    woodsOf = { is: 'busy' };
    draw();
    let next: Part<Trees & { at: Date }>;
    try {
      const got = await o.trees();
      const lost = lossOf(got);
      // Nothing came because a source failed: that is not « no tree ».
      next = !got.trees.length && lost.length ? { is: 'failed', text: lost.join(', ') } : { is: 'on', got: { ...got, at: new Date() } };
    } catch (e) { next = { is: 'failed', text: why(e) }; }
    if (closed || mine !== run) return;
    woodsOf = next;
    count();
  }
  async function askCover(): Promise<void> {
    const mine = run;
    cover = { is: 'busy' };
    draw();
    let next: Part<Loaded>;
    try { next = { is: 'on', got: await reader.load(o.frame, polygons(o.dossier.parcel.geometry, o.frame), code) }; } catch (e) { next = { is: 'failed', text: why(e) }; }
    if (closed || mine !== run) return;
    cover = next;
    tellProof();
    draw();
  }
  async function askParks(): Promise<void> {
    const mine = run;
    parks = { is: 'busy' };
    draw();
    let next: Part<Parks>;
    try { next = { is: 'on', got: await loadParks(o.frame, o.parcel, code, () => mine === run && !closed) }; } catch (e) { next = { is: 'failed', text: why(e) }; }
    if (closed || mine !== run) return;
    parks = next;
    tellProof();
    draw();
  }
  const latest = (l: Loaded) => { const k = l.editions.length - 1; return { when: l.editions[k].when, now: l.editions[k].now, shares: l.counted.dates[k].shares, second: l.editions[k].now ? l.counted.second : null }; };
  const ZONES = [['ilot', 'Îlot'], ['autour', `${REACH} m autour`]] as const;
  function tellProof(): void {
    const c = cover.is === 'on' ? latest(cover.got) : null;
    const p = parks.is === 'on' && parks.got.state === 'ok' ? parks.got : null;
    keepProof(id, NAME, [
      // An older date is not the site of today.
      ...(c?.now ? ZONES.flatMap(([z, name]) => { const s = c.shares[z]; return s ? [{ id: `couvert-${z}`, title: `Couvert des arbres, ${name.toLowerCase()}`, text: `${name} : ${pct(s.m2.arbres, s.area)} du sol sous des arbres vus d’avion.`, kind: 'modele' as const, source: 'IGN, CoSIA (photos aériennes lues par un programme)', date: c.when }] : []; }) : []),
      ...(p?.list[0] ? [{ id: 'parc-proche', title: 'Parc public le plus proche', text: `${nameOfPark(p.list[0])} : ${metres(p.list[0].m)} à pied, en suivant les rues.`, kind: 'contribue' as const, source: 'Calcul de Polis d’après OpenStreetMap (ODbL) et les rues de l’IGN', date: p.day }] : []),
    ]);
  }
  const nameOfPark = (p: Park): string => p.name ?? 'Parc ou jardin sans nom dans la source';

  // --- on the model --------------------------------------------------------------------
  function paint(): void {
    if (!on) return;
    const n = o.now();
    const ground = soilOf(n, state === 'avec');
    const here = targets.map((t) => beside(t, state === 'avec'));
    const f = shown()?.[floor];
    const seen = f ? seenOn(f) : [];
    const groups = new Map<string, number[]>();
    for (const i of seen) { const r = woods[i].record; if (r?.taxon && !r.doubtful) { const [e] = essences([r]); groups.set(e.name, [...(groups.get(e.name) ?? []), i]); } }
    layer.show({
      targets: here, seen, hidden: f ? hiddenOn(f) : [], eyes: f?.eyes ?? [],
      sights: sights && f ? seen.map((i) => [f.eyes[f.eye[i]], here[i].c]) : [],
      // One name a species, on the nearest tree of it.
      labels: names && f ? [...groups].sort((a, b) => b[1].length - a[1].length).slice(0, NAMES).map(([name, l]) => {
        const i = l.reduce((a, b) => (f.from[b] < f.from[a] ? b : a));
        const { c, half } = here[i];
        return { at: [c[0], c[1], c[2] + half + 1.5], text: l.length > 1 ? `${name} × ${l.length}` : name };
      }) : [],
      canopy: edge && cover.is === 'on' ? cover.got.counted.dates[cover.got.editions.length - 1].areas.arbres : null,
      ground, flat: n.baseZ, dark: false, // the model stays on light paper
    });
    const p = parks.is === 'on' && parks.got.state === 'ok' ? parks.got : null;
    ways.set(n.site, p && p.route.length > 1 ? [{ pts: p.route, color: ROUTE, width: 2.2 }] : [], p?.list[0] ? [{ at: p.list[0].at, color: ROUTE, tall: 14 }] : []);
  }

  // --- panel -------------------------------------------------------------------------------
  const line = (t: string) => el('p', { class: 'srcline' }, t);
  const waiting = (t: string) => el('p', { class: 'srcline', role: 'status' }, t);
  const lost = (what: string, text: string, again: () => void) => el('div', { class: 'missing', role: 'status' }, `${what} : non récupéré (${text}). `, button('Réessayer', again));

  function seenPart(): (HTMLElement | null | false)[] {
    if (woodsOf.is === 'off' || woodsOf.is === 'busy') return [waiting('Arbres : chargement…')];
    if (woodsOf.is === 'failed') return [lost('Arbres', woodsOf.text, () => void askTrees())];
    const { got } = woodsOf;
    const gone = lossOf(got);
    const list = shown();
    const f = list?.[floor];
    const both = place?.who === 'voisin' && hasProject();
    const cell = (l: FloorSeen[] | null, k: number) => { const x = l?.[k]; return el('td', {}, !x ? '…' : x.open ? `${gone.length ? 'au moins ' : ''}${fr(seenOn(x).length)}` : 'sans vue'); };
    const cut = targets.filter((t) => t.gone).length;
    const unknown = got.trees.filter((t) => !(t.crown && t.known) && !t.record?.doubtful).length;
    const seen = f ? seenOn(f) : [];
    return [
      gone.length > 0 && el('div', { class: 'missing' }, `Non récupéré : ${gone.join(', ')}. Les nombres ci-dessous sont donc des minimums. `, button('Réessayer', () => void askTrees())),
      chips('Toucher la vue 3D sert à', [['facade', 'Choisir une façade'], ['arbre', 'Lire un arbre']], tapping, (v) => { tapping = v; draw(); }),
      el('p', {}, place || hasProject() ? where() : 'Aucun volume dessiné. Touchez la façade d’un voisin, ou dessinez un projet.'),
      place && hasProject() && el('div', { class: 'actions' }, button('Toutes les façades du projet', () => { place = null; floor = 0; state = 'avec'; count(); })),
      failed ? el('div', { class: 'missing', role: 'status' }, failed) : null,
      status ? el('div', { class: 'actions' }, el('p', { class: 'srcline tr-step', role: 'status' }, `${status} ${step}`), turn && worker ? button('Arrêter le calcul', () => { halt(); wipe(); failed = 'Calcul arrêté.'; draw(); }) : null) : null,
      !list && !status && failed ? el('div', { class: 'actions' }, button('Recalculer', count)) : null,
      ...(list?.length ? [
        chips('Arbres comptés jusqu’à', LIMITS, limit, (v) => { limit = v; offer(); draw(); }),
        chips('Feuillage', [['avec', 'En feuilles'], ['sans', 'Sans feuilles']], leaf ? 'avec' : 'sans', (v) => { leaf = v === 'avec'; count(); }),
        both && chips('Montrer sur la maquette', [['actuel', 'Aujourd’hui'], ['avec', 'Avec le projet']], state, (v) => { state = v; draw(); }),
        el('div', { class: 'fx-scroll' }, el('table', { class: 'fx-table' }, el('caption', {}, `Arbres vus à moins de ${limit} m, par ${place?.who === 'voisin' ? 'tranche de 3 m de hauteur' : 'étage'}`),
          el('thead', {}, el('tr', {}, ...[place?.who === 'voisin' ? 'Hauteur' : 'Étage', ...(both ? ['Aujourd’hui', 'Avec le projet'] : ['Vus', 'Cachés'])].map((h) => el('th', { scope: 'col' }, h)))),
          el('tbody', {}, ...list.map((x, k) => el('tr', {},
            el('th', { scope: 'row' }, el('button', { type: 'button', class: 'fx-pick', id: `tr-etage-${k}`, 'aria-pressed': String(k === floor), onclick: () => { floor = k; card = null; draw(); } }, `${k === floor ? '● ' : ''}${x.name}`)),
            ...(both ? [cell(found.actuel, k), cell(found.avec, k)] : [cell(list, k), el('td', {}, x.open ? fr(hiddenOn(x).length) : '—')])))))),
        !!f && f.open > 0 && el('p', {}, seen.length ? `${f.name} : ${speciesText(seen)}.` : `${f.name} : aucun arbre connu n’est vu à moins de ${limit} m. Un arbre privé peut manquer dans les sources.`),
        !!f && !f.open && el('p', {}, `${f.name} : pas de vue. La façade est collée à un autre bâtiment, sous le terrain, ou a changé depuis votre choix.`),
        el('div', { class: 'an-chips', role: 'group', 'aria-label': 'Dessiner sur la maquette' }, el('span', {}, 'Dessiner sur la maquette'),
          ...([['Lignes de vue', sights, () => { sights = !sights; }], ['Noms des essences', names, () => { names = !names; }]] as const).map(([t, v, f0]) => el('button', { type: 'button', class: `chip${v ? ' on' : ''}`, 'aria-pressed': String(v), onclick: () => { f0(); draw(); } }, t))),
      ] : []),
      card && el('div', { class: 'an-read', role: 'status' }, treeCard(card)),
      cut > 0 && line(`${some(cut, 'arbre')} de la parcelle sous le projet : compté${cut > 1 ? 's' : ''} aujourd’hui, plus avec le projet.`),
      unknown > 0 && line(`${some(unknown, 'arbre')} sans taille connue : ${unknown > 1 ? 'leurs places sont marquées, ils ne sont pas comptés' : 'sa place est marquée, il n’est pas compté'}.`),
      line(PRIVATE_TREES),
      line(`Sources : ${treeSource()} Calcul de Polis, le ${day(new Date())}.`),
      notes('Ce que « vu » veut dire', [
        `Un arbre est « vu » quand au moins ${ENOUGH} points de sa couronne sur 5 (milieu, haut, bas, deux côtés) sont visibles d’un même point de la façade, à 1,60 m du plancher, sans bâtiment ni relief devant.`,
        `Pour un étage entier, Polis regarde depuis un point tous les ${GAP} m environ, le long des façades : il suffit qu’un seul point voie l’arbre. Les fenêtres ne sont pas connues : d’une pièce, on en voit moins.`,
        'Une couronne en feuilles cache ce qui est derrière elle. Sans feuilles, elle laisse passer la moitié de la vue (hypothèse) : deux couronnes de suite cachent.',
        `Distance mesurée à plat, de la façade au tronc. Les limites de 30, 50 et ${FAR} m sont un choix de Polis.`,
        'Couronnes simplifiées en forme d’œuf, souvent de largeur estimée. Un sommet vu par le LiDAR seul peut être un grand arbuste.',
        `Seuls comptent les bâtiments et les arbres chargés, dans un carré de ${2 * HALF} m. Étages des voisins inconnus : tranches de 3 m.`,
      ]),
    ];
  }
  function coverPart(): (HTMLElement | null | false)[] {
    if (cover.is === 'off' || cover.is === 'busy') return [waiting('Couvert des arbres : chargement et comptage…')];
    if (cover.is === 'failed') return [lost('Couvert des arbres', cover.text, () => void askCover())];
    const l = cover.got;
    const c = latest(l);
    const right = c.shares.autour?.right.arbres;
    return [
      ...ZONES.map(([z, name]) => {
        const s = c.shares[z];
        const other = c.second?.[z].arbres ?? null;
        if (!s) return el('p', {}, `${name} : ${z === 'ilot' ? (l.streets ? 'non déterminé, îlot plus grand que le carré lu ou non fermé par des rues.' : 'non déterminé, rues non récupérées.') : 'carte incomplète ici, non compté.'}`);
        return el('div', { class: 'an-bar' }, el('p', { class: 'tr-big' }, el('strong', {}, `${name} : ${pct(s.m2.arbres, s.area)}`), ' du sol sous des arbres'),
          el('div', { html: barSvg([{ v: s.m2.arbres, fill: SEEN, mark: 'dots' }, { v: s.area - s.m2.arbres, fill: '#ede9de' }], `${name} : ${pct(s.m2.arbres, s.area)} sous des arbres`) }),
          line(other === null ? 'Relevé laser LiDAR HD : non récupéré, ou incomplet ici.' : `Autre source, relevé laser LiDAR HD : ${other > 0 && other < 1 ? 'moins de 1' : fr(other)} % de végétation de 3 m et plus.`));
      }),
      !c.now && el('p', { class: 'missing' }, `Photos les plus récentes non récupérées : ces chiffres datent de ${c.when}.`),
      el('div', { class: 'actions' }, el('button', { type: 'button', class: `chip${edge ? ' on' : ''}`, 'aria-pressed': String(edge), onclick: () => { edge = !edge; draw(); } }, 'Contour du couvert sur la maquette')),
      line(`Source : IGN, CoSIA (photos aériennes lues par un programme), photos de ${c.when}, Licence Ouverte 2.0.${right ? ` Sur 100 m² nommés « arbres », environ ${right} le sont vraiment, d’après l’IGN.` : ''} Cours et jardins privés compris.`),
      line('C’est l’état d’aujourd’hui : le projet et les arbres qu’il remplace ne sont pas retirés. Les deux sources ne mesurent pas la même chose ; un vol laser d’hiver voit moins de feuilles.'),
    ];
  }
  function parkPart(): (HTMLElement | null | false)[] {
    if (parks.is === 'off' || parks.is === 'busy') return [waiting('Parcs et rues : chargement…')];
    if (parks.is === 'failed') return [lost('Distance au parc', parks.text, () => void askParks())];
    const p = parks.got;
    if (p.state === 'uncovered') return [el('p', {}, 'Non déterminé : Polis n’a préparé les parcs que pour Paris et Nantes Métropole.')];
    const tail = line(`Sources : parcs, © contributeurs OpenStreetMap (ODbL), état du ${p.day.split('-').reverse().join('/')} ; rues, IGN BD TOPO, Licence Ouverte 2.0, reçues le ${day(p.at)}. Calcul de Polis.`);
    const first = p.list[0];
    if (!first) return [el('p', {}, 'Aucun parc atteint par les rues chargées (environ 1 km autour). Cela ne prouve pas qu’il n’y en a pas : à vérifier sur place.'), tail];
    const half = Math.min(WALK, Math.max(250, ...p.route.map((q) => Math.max(Math.abs(q[0]), Math.abs(q[1])) + 60)));
    const map = walkMap(p.net.ways.map((w) => w.line), [p.route.length > 1 ? [p.route] : []], o.parcel, p.list.filter((q) => Math.max(Math.abs(q.at[0]), Math.abs(q.at[1])) < half), first, half, 340, 1, SCREEN, BANDS);
    return [
      el('p', { class: 'tr-big' }, el('strong', {}, `${metres(first.m)} à pied`), `, environ ${minutesFor(first.m, SPEEDS[0].kmh)} min à ${SPEEDS[0].kmh} km/h : ${nameOfPark(first)}, ${surface(first.area)}.`),
      onPaper(chart(`Chemin vers ${nameOfPark(first)}, ${metres(first.m)}.`, 340, 340, map.svg)),
      line('Trait large : le chemin. Losanges : entrées possibles des parcs ; jaune, la plus proche.'),
      p.list.length > 1 && el('ul', { class: 'fx-list', 'aria-label': 'Parcs suivants' }, ...p.list.slice(1, 4).map((q) => el('li', {}, el('span', {}, `${nameOfPark(q)}, ${surface(q.area)}`), el('span', { class: 'mono' }, metres(q.m))))),
      line(`Mesuré depuis la rue la plus proche de la parcelle jusqu’au premier endroit où une rue touche le bord du parc : la vraie entrée peut être plus loin. Pentes, feux et horaires non comptés.${Math.max(Math.abs(first.at[0]), Math.abs(first.at[1])) > HALF ? ` La maquette s’arrête à ${HALF} m : le parc est sur le plan seulement.` : ''}`),
      tail,
    ];
  }

  const body = el('div', { class: 'an fx tr' });
  const root = el('section', { 'data-analysis': NAME }, el('p', { class: 'eyebrow' }, TITLE), body);
  const strip = el('div', { class: 'vw-legend an-legend', hidden: true, role: 'group', 'aria-label': `Légende : ${TITLE}` });
  o.views.append(strip);
  const part = (title: string, children: (HTMLElement | null | false)[]) => el('div', { class: 'tr-part' }, el('h4', {}, title), ...children);

  function draw(): void {
    if (closed) return;
    if (!on) {
      strip.hidden = true;
      return redraw(body, line('Trois constats séparés : les arbres vus depuis un étage, la part du sol sous des arbres, le chemin à pied jusqu’au parc le plus proche. Aucune note.'), el('div', { class: 'actions' }, button('Commencer', start)));
    }
    const open = [...body.querySelectorAll('details')].map((d) => d.open);
    redraw(body,
      part('1. Arbres vus', seenPart()), part('2. Sol sous les arbres', coverPart()), part('3. Chemin jusqu’au parc', parkPart()),
      notes('D’où viennent ces trois constats', [
        'De la règle « 3-30-300 », proposée par Cecil Konijnendijk, spécialiste de la forêt en ville : voir 3 arbres de chez soi, 30 % de couvert dans le quartier, un espace vert à 300 m.',
        'C’est un repère de recherche. Ce n’est ni une règle française, ni une règle du PLU. Le « 3 » est le chiffre le moins étayé.',
        'Polis ne dit donc pas « réussi » ou « raté », et n’additionne pas les trois.',
      ]),
      el('p', { class: 'srcline' }, el('a', { href: RULE, target: '_blank', rel: 'noopener' }, 'Article scientifique sur cette règle (en anglais)')),
      line('Planter dans le projet : pas encore possible, le dessin de Polis ne garde que des volumes. Ces constats ne comptent donc aucun arbre futur.'),
      el('div', { class: 'actions' }, button('Retirer de la maquette', stop)));
    // The notes stay open when a figure changes; their number may differ while a part is loading.
    const now = [...body.querySelectorAll('details')];
    if (now.length === open.length) now.forEach((d, i) => { d.open = open[i]; });
    legend();
    tell();
    paint();
  }
  function legend(): void {
    const f = shown()?.[floor];
    const p = parks.is === 'on' && parks.got.state === 'ok' && parks.got.route.length > 1;
    const row = (style: string, text: string, value = '') => el('li', {}, el('span', { class: 'an-swatch', style }), text, value ? el('span', { class: 'mono' }, value) : null);
    strip.hidden = false;
    strip.replaceChildren(
      el('div', { class: 'an-title' }, el('strong', {}, `Calcul de Polis. ${TITLE}`),
        el('span', {}, f ? `${where()} · ${f.name} · arbres ${leaf ? 'en feuilles' : 'sans feuilles'}, jusqu’à ${limit} m${place?.who === 'voisin' ? (state === 'avec' ? ' · avec le projet' : ' · aujourd’hui, sans le projet') : ''}` : failed || status || (woodsOf.is === 'failed' ? 'Arbres non récupérés.' : woodsOf.is === 'on' ? 'Touchez une façade.' : 'Chargement…'))),
      el('ul', { class: 'an-rows' },
        ...(f ? [row(`background:${SEEN}`, 'Arbre vu : couronne pleine', fr(seenOn(f).length)), row('background:repeating-linear-gradient(135deg,#fff 0 3px,#4a4638 3px 4px)', 'Arbre caché : contour seul', fr(hiddenOn(f).length))] : []),
        ...(edge && cover.is === 'on' ? [row(`background:${CANOPY}`, 'Trait fin au sol : bord du couvert')] : []),
        ...(p ? [row(`background:${ROUTE}`, 'Bande au sol : chemin vers le parc')] : [])),
      button('Retirer', stop, { class: 'btn an-off tr-off' }),
      el('p', { class: 'an-foot' }, `Les arbres privés peuvent manquer, sans essence connue. Repère de recherche, pas une règle française.${!o.onState && state === 'actuel' && hasProject() ? ' Le projet reste dessiné mais n’est pas compté.' : ''}${f ? ` Arbres : ${treeSource()} Bâtiments : IGN, BD TOPO.` : ''}${edge && cover.is === 'on' ? ` Couvert : IGN, CoSIA, photos de ${latest(cover.got).when}.` : ''}${p ? ' Parcs : © contributeurs OpenStreetMap (ODbL) ; rues : IGN, BD TOPO.' : ''}`));
  }
  let told: 'avec' | 'actuel' = 'avec';
  /** The model shows the state that is counted. */
  function tell(): void {
    const next = on && place?.who === 'voisin' && state === 'actuel' ? 'actuel' : 'avec';
    if (next === told) return;
    told = next;
    o.onState?.(next);
  }

  function start(): void {
    if (on) return;
    o.onStart();
    on = true;
    run++;
    if (woodsOf.is !== 'on') void askTrees(); else count();
    if (cover.is !== 'on') void askCover();
    if (parks.is !== 'on') void askParks();
    draw();
  }
  function stop(): void {
    if (!on) return;
    on = false;
    run++;
    halt();
    reader.stop();
    // What had come is kept; what was on its way is asked for again next time.
    if (woodsOf.is !== 'on') woodsOf = { is: 'off' };
    if (cover.is !== 'on') cover = { is: 'off' };
    if (parks.is !== 'on') parks = { is: 'off' };
    found = { avec: null, actuel: null };
    place = null;
    floor = 0;
    state = 'avec';
    card = null;
    failed = '';
    layer.hide();
    ways.clear();
    tell();
    draw();
  }
  const unwatch = watchView(o, {
    active: () => on,
    over() { /* nothing is told on hover only */ },
    out() { /* idem */ },
    tap(x, y) {
      if (tapping === 'arbre') {
        const i = layer.pick(x, y);
        if (i === null) return;
        card = woods[i] ?? null;
        return draw();
      }
      const sent = sync();
      if (sent === null) { failed = woodsOf.is === 'on' ? 'Bâtiments et terrain pas encore reçus : réessayez dans un instant.' : 'Les arbres ne sont pas encore là : réessayez dans un instant.'; return draw(); }
      const { origin: a, direction: d } = rayAt(o.stage, x, y).ray;
      // Something had moved: the answer on show is redone before the finger's own.
      if (sent) count();
      post({ type: 'pick', id: ++picked, o: [a.x, -a.z, a.y + o.stage.datum()], d: [d.x, -d.z, d.y], project: state === 'avec' });
    },
  });

  draw();
  return {
    id: NAME, title: TITLE, root, stop,
    refresh(): void {
      if (!on || closed) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => { if (sync() === false && shown()) paint(); else if (woodsOf.is === 'on') count(); }, IDLE);
    },
    withKey: (b) => keyed(strip, b),
    dispose(): void {
      stop();
      closed = true;
      releaseResult(NAME);
      unwatch();
      layer.dispose();
      ways.dispose();
      strip.remove();
      root.remove();
    },
  };
}
