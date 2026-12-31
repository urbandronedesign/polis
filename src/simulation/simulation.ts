/**
 * "Soleil et climat" in the workshop: the date and hour, the maps laid on the site in 3D, their key, and what one point
 * receives. The calculations are in engine.ts and run away from the page; this file only asks, shows and says.
 */

import type { Plant } from '../volume/plant';
import '../styles/simulation.css';
import { inside } from '../volume/shape';
import type { Pt, Frame } from '../volume/frame';
import type { Block } from '../volume/blocks';
import type { Tree } from '../volume/maquette';
import type { Stage3D } from '../volume/scene3d';
import { groundAt, HALF, type Ground, type Neighbour, type Site3D } from '../volume/site3d';
import type { SunReading } from '../volume/handle';
import { type SunGrid } from '../volume/sunhours';
import { el, clear } from '../ui/dom';
import { seasonChips, WIND_LIMIT, windView } from '../ui/wind';
import { dayChart, feltLines, fr, rangeText, sunBars, yearCarpet, type Limits } from './charts';
import { classIn, isGap, scaleOf, valueIn, warningOf, type Scale, type View } from './classes';
import { felt, GROUNDS, radiant, SHELTER, STRESS, windDecides, type GroundKind } from './comfort';
import { clock, daySun, dayText, LOWEST, PERIODS, STEP, type PeriodId } from './days';
import { hourAt, READ_WITHIN, type Job, type MapKind, type PointReading, type ProjectShape, type Surroundings } from './engine';
import { hourOf, PARTS } from './hour';
import { groundSun } from './sunread';
import { createLayer3D, type Hit } from './layer3d';
import { neighbourTriangles, prismTriangles, projectSolidsOf, type SimSolid, type SimTree } from './shapes';
import { farRelief } from './site-load';
import { clearSky, LINKE } from './sky';
import { createTimeBar } from './timebar';
import { clearMean, dayFor, hoursOf, KEYS, unpack, valueAt, type Weather } from './weather';
import { createPress, isTouch } from '../ui/touch';
import { gatewayKey } from '../data/gateway';
import type { WeatherAnswer, WeatherReady } from './weather.worker';
import type { Answer, Ask, Sent } from './worker';

export interface SiteNow {
  /** Null until IGN has answered. */
  site: Site3D | null;
  /** Buildings of the parcel (or taken away) are standing. */
  showExisting: boolean;
  baseZ: number;
  blocks: Block[];
  /** Planted in the drawing shown. */
  plants?: Plant[];
  /** Imported models, as prisms. */
  models: { rings: Pt[][]; base: number; top: number; model?: string; standing?: boolean }[];
  /** The ground once the project is built, when the earth is moved (volume/terrain/); null when it is left as it is. */
  finished?: Ground | null;
}
export interface SimulationOptions {
  frame: Frame;
  stage: Stage3D;
  views: HTMLElement;
  parcel: Pt[];
  codeInsee: string;
  day: string;
  minutes: number;
  now(): SiteNow;
  trees(): Promise<{ trees: Tree[]; missing: string[] }>;
  onTime(day: string, minutes: number): void;
  /** What the map on screen counts, so that the view shows the same: the project, today's buildings, or neither. */
  onState?(state: 'avec' | 'actuel' | 'sans'): void;
  /** The ground's colours for the 2D plan. */
  onPlan?(m: { grid: SunGrid; url: string; /** A value in words; null where the plan alone can't tell (two winds). */ words(v: number): string | null } | null): void;
  /** True while a click in the view means something else (drawing, choosing a building). */
  busy?(): boolean;
  /** A map goes on: a theme of the model (src/dataviz3d) must leave it. */
  onMap?(): void;
  /** Is a map on the ground? */
  onShown?(on: boolean): void;
}

const MAPS: [MapKind | '', string][] = [
  ['', 'Aucune'], ['jour', 'Heures de soleil possibles, ce jour'], ['saison', 'Heures de soleil possibles, saison ou année'], ['ciel', 'Part de ciel visible'],
  ['rayonnement', 'Rayonnement reçu (kWh/m²)'], ['ressenti', 'Confort : soleil ou ombre (heure choisie)'],
];
const IDLE = 250;

/** Smallest distance between a building and the parcel's edge; 0 when they overlap. */
function away(b: Neighbour, parcel: Pt[]): number {
  if (b.ring.some((p) => inside(p, parcel)) || parcel.some((p) => inside(p, b.ring))) return 0;
  let best = Infinity;
  const near = (from: Pt[], to: Pt[]) => from.forEach((p) => to.forEach((a, i) => {
    const c = to[(i + 1) % to.length];
    const [dx, dy] = [c[0] - a[0], c[1] - a[1]];
    const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
    best = Math.min(best, Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy));
  }));
  near(b.ring, parcel);
  near(parcel, b.ring);
  return best;
}

type Meteo = { state: 'none' } | { state: 'loading'; kind: Weather['kind']; lines: number } | { state: 'failed'; kind: Weather['kind']; text: string }
  | { state: 'ok'; w: Weather; real: WeatherReady['real']; sky: WeatherReady['sky']; winds: WeatherReady['winds']; limits: Limits };

export function createSimulation(o: SimulationOptions) {
  const [lon, lat] = o.frame.toLonLat([0, 0]);
  const inParis = o.codeInsee.startsWith('75');
  let { day, minutes } = o;
  let closed = false;
  let map: MapKind | '' = '';
  let view: View = 'avec';
  let period: PeriodId = 'annee';
  let ground: GroundKind = 'pave';
  let withTrees = true;
  let realSky = true;
  let meteo: Meteo = { state: 'none' };
  /** What the maps are missing or are doing, in words. */
  let working = '';
  let failed = '';

  // --- the calculation -------------------------------------------------------
  let worker: Worker | null = null;
  let [siteStale, projectStale] = [true, true];
  let id = 0;
  let last: Sent | null = null;
  let lastJob: Job | null = null;
  /** A quick step is under way; another is wanted after it. */
  let [flying, again] = [false, false];
  let idle = 0;
  let rebuild = 0;
  const layer = createLayer3D(o.stage);
  const timing: Record<string, number> = {};

  let horizon: Float32Array | null | undefined; // undefined = not asked for yet
  let grown: { trees: Tree[]; missing: string[] } | null = null;
  let growing: Promise<void> | null = null;

  const post = (a: Ask) => {
    if (!worker) {
      worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data }: MessageEvent<Answer>) => { if (!closed) heard(data); };
      worker.onerror = () => { working = ''; failed = 'Calcul interrompu par le navigateur.'; flying = false; draw(); };
    }
    worker.postMessage(a);
  };

  function treesAround(ground0: Site3D['ground'], flatZ: number, list = grown?.trees): SimTree[] {
    if (!withTrees || !grown || !list) return [];
    // A tree of unknown size casts no shade, as it is drawn without a crown.
    return list.flatMap((t) => (t.crown && t.known ? [{
      at: t.at, z: ground0 ? groundAt(ground0, t.at) : flatZ, height: t.height, radius: t.crown.radius, evergreen: t.record?.cycle?.value === 'persistant', ...(t.planted ? { planted: true as const } : {}),
    }] : []));
  }

  /** Buildings on the parcel, or taken away: the present state is then another thing than an empty parcel. */
  const hasOld = (): boolean => !!o.now().site?.neighbours.some((b) => b.onParcel);
  /** What stands around, without the parcel's own trees: they go with the project. */
  function surroundings(n: SiteNow): Surroundings {
    const [solids, existing]: SimSolid[][] = [[], []];
    for (const b of n.site!.neighbours) {
      const tri = neighbourTriangles(b);
      if (tri) (b.onParcel ? existing : solids).push({ tri, read: away(b, o.parcel) <= READ_WITHIN });
    }
    return { parcel: o.parcel, lon, lat, solids, existing, stands: n.showExisting, ground: n.site!.ground, flatZ: n.baseZ, trees: treesAround(n.site!.ground, n.baseZ).filter((t) => !t.planted && !inside(t.at, o.parcel)), horizon: horizon ?? null };
  }
  /** `list`: the trees round this drawing, when it is not the one shown. */
  function project(n: SiteNow, list?: Tree[]): ProjectShape {
    const models = n.models.map((m) => ({ read: true, tri: prismTriangles(m.rings, m.base, m.top, true) }));
    const all = treesAround(n.site!.ground, n.baseZ, list);
    const treesBefore = all.filter((t) => !t.planted && inside(t.at, o.parcel));
    const under = [...n.blocks.map((b) => b.outline), ...n.models.map((m) => m.rings[0])];
    // With the project, its trees stand on the finished ground.
    const later = n.finished ? treesAround(n.finished, n.baseZ, list) : all;
    return {
      finished: n.finished?.patches?.at(-1) ?? null, solids: [...projectSolidsOf(n.blocks, n.baseZ), ...models], treesBefore, trees: later.filter((t) => t.planted || (inside(t.at, o.parcel) && !under.some((r) => inside(t.at, r)))),
    };
  }
  /** Sends what has changed. False while the site is not there. */
  function sync(): boolean {
    const n = o.now();
    if (!n.site) return false;
    if (siteStale) { layer.forget(); post({ type: 'site', site: surroundings(n) }); }
    if (siteStale || projectStale) post({ type: 'project', project: project(n) });
    siteStale = projectStale = false;
    return true;
  }

  /** The job for what is chosen, or why there is none. */
  function jobNow(live: boolean): Job | string {
    const job: Job = { id: ++id, map: map as MapKind, day, period, sky: null, hour: null, ground, live };
    if (map !== 'rayonnement' && map !== 'ressenti') return job;
    if (map === 'rayonnement' && !realSky) return { ...job, sky: clearMean((a, d) => clearSky(a, d, o.now().baseZ), lon, lat) };
    if (meteo.state !== 'ok') return meteo.state === 'failed' ? '' : 'Météo en cours de chargement…';
    if (map === 'rayonnement') return meteo.sky ? { ...job, sky: meteo.sky } : 'Rayonnement non mesuré assez souvent à cette station : choisissez « Ciel sans nuage » ou le modèle météo.';
    const real = dayFor(meteo.w, meteo.real, day);
    const hour = real && hourOf(meteo.w, real.day, day, minutes, lon, lat);
    if (!hour) return 'Une valeur manque à cette heure dans les données météo : pas de carte.';
    const h = hourAt(hour, daySun(day, lon, lat), lon, lat);
    if (h.altitude <= LOWEST) return `Soleil couché ou à moins de ${LOWEST}° : pas d’estimation. La chaleur que le sol et les murs rendent la nuit n’est pas calculée.`;
    if (windDecides(h, ground)) {
      const all = [1, 0].flatMap((s) => felt(h, radiant(h, s, 1, 0.5, ground)) ?? []);
      return all.length ? `À cette heure le vent compte autant ou plus que le soleil et l’ombre : pas de carte. Indice UTCI estimé sur un sol dégagé : ${rangeText([Math.min(...all), Math.max(...all)])}.` : 'Hors des limites du calcul à cette heure (vent, froid ou chaleur extrêmes) : pas d’estimation.';
    }
    return { ...job, hour };
  }

  function ask(live = false): void {
    // A quick step must not cancel the fine map waiting for the end of the drag.
    if (!live) { clearTimeout(idle); again = false; }
    if (closed) return;
    if (!map) return draw();
    if ((map === 'ressenti' || (map === 'rayonnement' && realSky)) && meteo.state === 'none') loadMeteo(inParis ? 'mesure' : 'modele');
    if (withTrees && !grown) void grow();
    if (horizon === undefined) lookFar();
    if (live && flying) { again = true; return; }
    if (!sync()) { working = 'En attente des bâtiments voisins et du terrain (IGN)…'; return draw(); }
    const job = jobNow(live);
    failed = '';
    if (typeof job === 'string') {
      working = job;
      put();
      return draw();
    }
    flying = live;
    lastJob = job;
    working = live ? '' : 'Calcul…';
    post({ type: 'job', job });
    if (!live) draw();
  }
  /** Something moves: a coarse map at once, the fine one when it stops. */
  function touch(): void {
    if (!map) return;
    clearTimeout(idle);
    ask(true);
    idle = window.setTimeout(() => { if (!bar.playing) ask(); readPoint(); }, IDLE);
  }

  function heard(a: Answer): void {
    if (a.type === 'point') { if (a.id === asked) showPoint(a.reading); return; }
    if (a.type === 'error') {
      flying = false;
      if (a.id === lastJob?.id) { working = ''; failed = `Calcul non abouti (${a.text}).`; draw(); }
      return;
    }
    if (a.type === 'done') { if (a.id === lastJob?.id) { working = ''; draw(); } return; }
    // Of several answers, only the one to the last question is shown.
    if (a.result.id !== lastJob?.id || !map) return;
    flying = false;
    timing[`${lastJob.map} ${a.result.coarse ? 'gros' : 'fin'}`] = Math.round(a.result.ms);
    last = a.result;
    if (!paint()) return;
    if (!a.result.coarse) working = '';
    if (again) { again = false; ask(true); }
    draw();
  }

  const scale = (): Scale => scaleOf(map as MapKind, view, period, day);
  function paint(): boolean {
    if (!last || !map) return false;
    if (!layer.show(last.layers, scale(), view)) return false;
    const flat = planMap();
    const s = scale();
    const [two, gap] = [map === 'ressenti', isGap(view)];
    o.onPlan?.(flat && { ...flat, words: (v) => (two ? null : gap ? changeText([v], s) : `${fr(v, s.digits)} ${s.unit}`) });
    return true;
  }
  function put(): void {
    last = null;
    layer.hide();
    tip.hidden = true;
    o.onPlan?.(null);
  }
  /** The ground's cells as the plan takes them: north at the top. */
  function planMap(): { grid: SunGrid; url: string } | null {
    const l = last?.layers.find((x) => x.group === 'sol');
    const r = l && layer.cells(l.key);
    if (!l || !r) return null;
    const cv = document.createElement('canvas');
    [cv.width, cv.height] = [r.w, r.h];
    const ctx = cv.getContext('2d')!;
    const s = scale();
    for (let i = 0; i < l.values.length; i++) {
      let v = shownValue(l, i);
      // As in 3D: no gap along the walls.
      if (Number.isNaN(v)) for (const j of [i - 1, i + 1, i - r.w, i + r.w]) if (j >= 0 && j < l.values.length && !Number.isNaN(shownValue(l, j))) { v = shownValue(l, j); break; }
      if (Number.isNaN(v)) continue;
      ctx.fillStyle = s.colours[classIn(s, v)];
      ctx.fillRect(i % r.w, r.h - 1 - Math.floor(i / r.w), 1, 1);
    }
    const [x0, y0] = [r.pos[0] - r.cell / 2, r.pos[1] - r.cell / 2];
    return { grid: { x0, y1: y0 + r.h * r.cell, cell: r.cell, cols: r.w, rows: r.h, hours: l.values, max: 0 }, url: cv.toDataURL() };
  }
  const shownValue = (l: Sent['layers'][number], i: number) => valueIn(l, view, i);

  // --- what is loaded besides the site ---------------------------------------
  function grow(): Promise<void> {
    return (growing ??= o.trees().catch(() => null).then((got) => {
      growing = null;
      if (closed) return;
      if (!got) { failedTrees = true; return draw(); }
      failedTrees = got.missing.length > 0;
      grown = got;
      changedSite();
    }));
  }
  let failedTrees = false;
  let askedFar = false;
  let far: Promise<void> | null = null;
  function lookFar(): void {
    if (askedFar || !o.now().site) return;
    askedFar = true;
    far = farRelief(o.frame, o.now().baseZ).then((h) => {
      if (closed) return;
      horizon = h;
      if (h) changedSite(); else draw();
    });
  }

  let loader: Worker | null = null;
  function loadMeteo(kind: Weather['kind']): void {
    loader?.terminate();
    meteo = { state: 'loading', kind, lines: 0 };
    drawMeteo();
    const w = new Worker(new URL('./weather.worker.ts', import.meta.url), { type: 'module' });
    loader = w;
    const end = (m: Meteo) => {
      w.terminate();
      if (closed || loader !== w) return;
      loader = null;
      meteo = m;
      drawMeteo();
      readPoint();
      if (map === 'rayonnement' || map === 'ressenti') ask(); else draw();
    };
    w.onerror = () => end({ state: 'failed', kind, text: 'lecture interrompue' });
    w.onmessage = ({ data }: MessageEvent<WeatherAnswer>) => {
      if ('lines' in data) {
        if (meteo.state === 'loading') meteo.lines = data.lines;
        return drawMeteo();
      }
      if ('error' in data) return end({ state: 'failed', kind, text: data.error });
      const got = unpack(data.ready.bytes);
      if (!got) return end({ state: 'failed', kind, text: 'données illisibles' });
      const { real, sky, winds } = data.ready;
      bar.landmarks([
        ...(real.hottest ? [{ name: 'Le plus chaud', day: real.hottest.day }] : []),
        ...(real.coldest ? [{ name: 'Le plus froid', day: real.coldest.day }] : []),
      ]);
      end({ state: 'ok', w: got, real, sky, winds, limits: limitsOf(got) });
    };
    const z = o.now().site?.ground ? o.now().baseZ : null;
    w.postMessage({ kind, key: gatewayKey(), at: { lon, lat, alt: z, codeInsee: o.codeInsee } });
  }
  function limitsOf(w: Weather): Limits {
    const out = {} as Limits;
    for (const k of KEYS) {
      if (k === 'dir') continue;
      let [lo, hi] = [0, 1];
      for (let i = 0; i < w.n; i++) { const v = valueAt(w, k, i); if (v < lo) lo = v; if (v > hi) hi = v; }
      const step = { ta: 5, rh: 100, wind: 5, ghi: 500, rain: 5 }[k];
      out[k] = [Math.floor(lo / step) * step, Math.ceil(hi / step) * step];
    }
    return out;
  }

  // --- controls --------------------------------------------------------------
  const bar = createTimeBar({
    lon, lat, day, minutes,
    onTime(d, m, playing) {
      const other = d !== day;
      [day, minutes] = [d, m];
      o.onTime(day, minutes);
      timeMoved(other, playing);
    },
  });
  function timeMoved(otherDay: boolean, playing: boolean): void {
    for (const f of moving) f(day, minutes);
    if (otherDay && !playing) { drawMeteo(); readPoint(); }
    const matters = map === 'ressenti' || (otherDay && (map === 'jour' || map === 'ciel'));
    if (matters) touch(); else if (!playing && map) draw();
  }
  /** Cursors of the charts on screen. */
  let moving: ((day: string, minutes: number) => void)[] = [];
  let weatherMoves: typeof moving = [];
  let pointMoves: typeof moving = [];
  const mergeMoves = () => { moving = [...weatherMoves, ...pointMoves]; };

  const field = (label: string, input: HTMLElement) => { input.id ||= `sm-${label.replace(/\W+/g, '-').toLowerCase()}`; return el('div', { class: 'vw-field' }, el('label', { for: input.id }, label), input); };
  const choice = <T extends string>(list: readonly (readonly [T, string])[], value: T, on: (v: T) => void) => {
    const s: HTMLSelectElement = el('select', { class: 'inp', onchange: () => on(s.value as T) }, ...list.map(([v, t]) => el('option', { value: v }, t)));
    s.value = value;
    return s;
  };
  const mapBox = choice(MAPS, '', (v) => setMap(v));
  mapBox.setAttribute('aria-label', 'Carte sur le site');
  const VIEWS: Record<View, string> = { avec: 'Avec le projet', actuel: 'État actuel', sans: 'Parcelle vide', 'ecart-actuel': 'Changement : projet et état actuel', ecart: 'Changement : projet et parcelle vide' };
  const viewBox = choice<View>([], 'avec', (v) => { view = v; tellState(); paint(); draw(); });
  let told = 'avec';
  function tellState(): void {
    const state = map && (view === 'actuel' || view === 'sans') ? view : 'avec';
    if (state === told) return;
    told = state;
    o.onState?.(state);
  }
  /** Without buildings on the parcel, the present state is the empty parcel: one choice then, not two alike. */
  function fillViews(): void {
    const list = (Object.keys(VIEWS) as View[]).filter((v) => hasOld() || !v.endsWith('actuel'));
    if (viewBox.options.length === list.length) return;
    if (!list.includes(view)) view = view === 'actuel' ? 'sans' : 'ecart';
    viewBox.replaceChildren(...list.map((v) => el('option', { value: v }, VIEWS[v])));
    viewBox.value = view;
    tellState();
  }
  const periodBox = choice(PERIODS.map((p) => [p.id, p.name] as const), 'annee', (v) => { period = v; ask(); });
  const skyBox = choice([['reel', 'Avec les nuages'], ['degage', 'Ciel sans nuage']] as const, 'reel', (v) => { realSky = v === 'reel'; ask(); });
  const groundBox = choice((Object.keys(GROUNDS) as GroundKind[]).map((k) => [k, GROUNDS[k].name] as const), 'pave', (v) => { ground = v; ask(); readPoint(); });
  const [viewField, periodField, skyField, groundField] = [field('Montrer', viewBox), field('Période', periodBox), field('Ciel', skyBox), field('Sol', groundBox)];
  const treesBox = el('input', { type: 'checkbox', checked: true, onchange: () => { withTrees = treesBox.checked; changedSite(); } });
  const status = el('p', { class: 'srcline sm-status', role: 'status' });
  const facts = el('div', {});
  const notes = el('details', { class: 'rule' });
  const mapSection = el('section', {},
    el('p', { class: 'eyebrow' }, 'Soleil et climat (simulation)'),
    el('div', { class: 'sm-map' }, mapBox), viewField, periodField, skyField, groundField,
    el('label', { class: 'rv-check' }, treesBox, 'Compter les arbres'), status, facts, notes);

  const pointBody = el('div', {}, el('p', { class: 'srcline' }, 'Cliquez un point du sol, d’un mur ou d’un toit sur la carte 3D.'));
  const pointSection = el('section', {}, el('p', { class: 'eyebrow' }, 'Un point du site'), pointBody,
    el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => pinMiddle() }, 'Lire le sol libre de la parcelle')));
  const meteoSection = el('section', {});
  const windBox = el('section', { hidden: true });
  const root = el('div', { class: 'sm' }, mapSection, pointSection, meteoSection, windBox);

  const strip = el('div', { class: 'vw-legend sm-legend', hidden: true, role: 'group', 'aria-label': 'Légende de la simulation' });
  o.views.append(strip);
  const tip = el('div', { class: 'vw-tip mono', hidden: true });
  o.stage.host.append(tip);

  function setMap(v: MapKind | ''): void {
    if (v) o.onMap?.();
    map = v;
    mapBox.value = v;
    o.onShown?.(!!v);
    tellState();
    put();
    if (!v) { clearTimeout(idle); worker?.postMessage({ type: 'stop' } satisfies Ask); working = failed = ''; draw(); return; }
    ask();
  }

  // --- words and figures -----------------------------------------------------
  const kv = (k: string, v: string) => el('div', { class: 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));
  const whenText = (): string => (map === 'jour' ? `journée du ${dayText(day)}`
    : map === 'ressenti' ? `${dayText(day)} à ${clock(minutes)}, heure légale`
      : map === 'ciel' ? 'toute la voûte du ciel' : PERIODS.find((p) => p.id === period)!.name.toLowerCase());

  /** Means of the cells kept by `keep`, in words, for the three states: each over what is there in that state. */
  function meanOf(group: string, keep: (i: number, pos: Float32Array, nrm: Float32Array) => boolean): { now: string; current: string; before: string; mean: [number, number, number]; shares: number[] } | null {
    const l = last?.layers.find((x) => x.group === group);
    const r = l && layer.cells(l.key);
    if (!l || !r) return null;
    const s = scale();
    const sums = [l, l.calm].map((t) => t && (['avec', 'actuel', 'sans'] as const).map((v) => ({ t, v, n: 0, sum: 0 })));
    let told = 0;
    const shares = s.from.map(() => 0);
    for (let i = 0; i < l.values.length; i++) {
      if (!keep(i, r.pos, r.nrm)) continue;
      for (const m of sums.flatMap((x) => x ?? [])) { const v = valueIn(m.t, m.v, i); if (!Number.isNaN(v)) { m.n++; m.sum += v; } }
      const v = shownValue(l, i);
      if (!Number.isNaN(v)) { told++; shares[classIn(s, v)]++; }
    }
    if (!sums[0]!.some((m) => m.n)) return null;
    const [wind, calm] = sums.map((x) => x?.map((m) => m.sum / m.n));
    const said = (k: number) => {
      const digits = map === 'ciel' ? 0 : s.digits;
      const [a, b] = [wind![k], calm?.[k] ?? wind![k]].map((v) => fr(v, digits));
      return Number.isNaN(wind![k]) ? '—' : a === b ? a : [wind![k], calm![k]].sort((x, y) => x - y).map((v) => fr(v, digits)).join(' à ');
    };
    return { now: said(0), current: said(1), before: said(2), mean: wind as [number, number, number], shares: shares.map((x) => x / (told || 1)) };
  }

  function draw(): void {
    if (closed) return;
    viewField.hidden = !map;
    fillViews();
    periodField.hidden = map !== 'saison' && map !== 'rayonnement';
    skyField.hidden = map !== 'rayonnement';
    groundField.hidden = map !== 'ressenti';
    const need = map === 'ressenti' || (map === 'rayonnement' && realSky);
    const wrong = failed || (need && meteo.state === 'failed' ? `Météo : non récupérée (${meteo.text}).` : '');
    status.className = wrong ? 'missing sm-status' : 'srcline sm-status';
    status.textContent = wrong || working || (map ? '' : 'Une carte colore le sol, les murs et les toits à moins de 20 m de la parcelle, et suit le projet pendant que vous le dessinez.');
    const s = map ? scale() : null;
    const has = !!last && !!s;
    strip.hidden = !has;
    clear(facts);
    if (has) {
      const free = meanOf('sol', (i, p) => inside([p[3 * i], p[3 * i + 1]], o.parcel));
      const around = meanOf('sol', (i, p) => !inside([p[3 * i], p[3 * i + 1]], o.parcel));
      const walls = meanOf('voisins', (i, _, n) => Math.abs(n[3 * i + 2]) < 0.2);
      const mine = meanOf('projet', (i, _, n) => Math.abs(n[3 * i + 2]) < 0.2);
      const roofs = meanOf('projet', (i, _, n) => n[3 * i + 2] > 0.5);
      const unit = map === 'ciel' ? '%' : s!.unit;
      const old = hasOld();
      const rows = ([['Sol libre de la parcelle', free], ['Sol autour (20 m)', around], ['Façades voisines', walls], ['Façades du projet', mine], ['Toits du projet', roofs]] as const).filter((x) => x[1]);
      if (rows.length) facts.append(el('table', { class: 'wr-table sm-means' },
        el('thead', {}, el('tr', {}, ...[`Moyennes calculées, ${unit}`, 'avec projet', ...(old ? ['état actuel'] : []), 'parcelle vide'].map((h) => el('th', { scope: 'col' }, h)))),
        el('tbody', {}, ...rows.map(([name, m]) => el('tr', {}, el('th', { scope: 'row' }, name), el('td', {}, m!.now), old ? el('td', {}, m!.current) : '', el('td', {}, m!.before))))));
      if (free) facts.append(el('p', { class: 'srcline' }, 'Sol libre : ce qui n’est pas bâti dans chaque état. Sa surface change donc d’une colonne à l’autre.'));
      const shares = free?.shares ?? null;
      strip.replaceChildren(
        el('div', { class: 'sm-title' }, el('strong', {}, `Simulation. ${s!.title}`), el('span', { class: 'mono' }, `${whenText()} · ${viewBox.selectedOptions[0].text.toLowerCase()}${last!.coarse ? ' · aperçu' : ''}`)),
        el('ul', { class: 'sm-classes', 'aria-label': 'Classes, et part du sol libre de la parcelle' }, ...s!.from.flatMap((_, i) => {
          // Felt temperature has 14 classes: those absent from this map are left out, their limits do not move.
          if (map === 'ressenti' && !isGap(view) && !present(s!, i)) return [];
          return [el('li', {}, el('span', { class: 'vw-swatch', style: `background:${s!.colours[i]}` }), s!.labels[i], shares && !isGap(view) ? el('span', { class: 'mono' }, ` ${fr(100 * shares[i])} %`) : '')];
        })),
        el('p', { class: 'sm-foot' }, isGap(view) ? '' : 'Pourcentages : sol libre de la parcelle. ', footWords()));
    }
    if (!lastJob?.live || !has) drawNotes();
    if (pin) layer.mark(pinAt());
  }
  /** What must be read with the map, on the screen as under an exported picture. */
  function footWords(): string {
    const warning = warningOf(map as MapKind);
    return `${warning ? `${warning} ` : ''}${isGap(view) && map !== 'ressenti' ? 'Gain ou perte de ce que reçoit chaque point. ' : ''}Arbres ${withTrees && grown ? 'comptés' : 'non comptés'}. ${weatherWords()}Valeurs calculées, non mesurées.`;
  }
  /** The weather behind the map: often another day than the one of the sun. */
  function weatherWords(): string {
    if (map === 'rayonnement') return realSky && meteo.state === 'ok' ? `Rayonnement ${meteo.w.kind === 'mesure' ? 'mesuré' : 'modélisé'} de ${meteo.w.from} à ${meteo.w.to}. ` : 'Ciel sans nuage. ';
    if (map !== 'ressenti' || meteo.state !== 'ok') return '';
    const real = dayFor(meteo.w, meteo.real, day);
    return real ? `Météo ${meteo.w.kind === 'mesure' ? 'mesurée' : 'modélisée'} du ${dayText(real.day)}. ` : '';
  }
  function present(s: Scale, i: number): boolean {
    return !!last?.layers.some((l) => l.values.some((_, k) => { const v = shownValue(l, k); return !Number.isNaN(v) && classIn(s, v) === i; }));
  }

  /** Method, assumptions, sources: what the figures are worth. */
  function drawNotes(): void {
    notes.hidden = !map;
    if (!map) return;
    const n = o.now();
    const flat = n.site?.neighbours.filter((b) => (b.height === null || !Number.isFinite(b.groundZ)) && !(b.roof && b.roof.method !== 'bloc')).length ?? 0;
    const roofed = n.site?.neighbours.filter((b) => b.roof && b.roof.method !== 'bloc').length ?? 0;
    const counted = grown?.trees.filter((t) => t.crown && t.known) ?? [];
    const known = counted.filter((t) => t.record?.cycle).length;
    const text: string[] = [];
    if (map === 'jour') text.push(`Soleil calculé toutes les ${STEP} minutes, au-dessus de ${LOWEST}° de hauteur, ciel sans nuage.`);
    if (map === 'saison') text.push(`Le 15 de chaque mois vaut pour le mois entier, toutes les 30 minutes, au-dessus de ${LOWEST}°, ciel sans nuage.`);
    if (map === 'ciel') text.push('256 directions réparties également dans le ciel. Pour une façade, 50 % est le maximum : l’autre moitié est derrière elle. Ce n’est pas le facteur de lumière du jour d’une pièce.');
    if (map === 'rayonnement') {
      text.push('Soleil direct et lumière du ciel, le 15 de chaque mois valant pour le mois.');
      // Half of the ground seen by an open wall, 20 % of the light sent back: 0.1 × the yearly total on level ground.
      const back = meteo.state === 'ok' && meteo.sky ? ` : environ ${fr(Math.round(meteo.sky.total / 100) * 10)} kWh/m² par an de plus pour un mur dégagé devant un sol qui renvoie 20 % de la lumière` : '';
      text.push(`Lumière renvoyée par le sol et les façades NON comptée. L’écart est important pour les murs${back}. À Paris, cela ferait environ 15 % de plus au sud et 50 % de plus au nord.`);
      text.push(realSky ? 'La part directe est estimée à partir du rayonnement total (Erbs 1982 ; Hay et Davies 1980).' : `Ciel sans nuage selon le modèle ESRA, trouble de Linke ${fr(LINKE, 1)} (hypothèse). C’est un maximum, jamais atteint sur une saison.`);
    }
    if (map === 'ressenti') {
      text.push('Indice UTCI, pour une personne qui marche lentement. Il réunit la température, l’humidité, le vent et le rayonnement.');
      text.push(`Couleurs : vent de la station, en site dégagé. Entre des bâtiments il est souvent plus faible, et personne ne l’a mesuré ici : chaque valeur est donc donnée entre deux vents, celui de la station et ${fr(100 * SHELTER)} % de celui-ci (0,5 m/s au moins, « presque sans vent »).`);
      text.push(`Classes officielles, nommées seulement quand les deux vents donnent la même : ${STRESS.slice(4).map((c) => `${c.name} à partir de ${fr(c.from)} °C`).join(' ; ')} ; sous −13 °C, froid fort ou plus.`);
      text.push('Température du sol et des murs estimée d’après la hauteur du soleil (équations de SOLWEIG, UMEP 2021), non mesurée. Pas de fraîcheur due à l’évaporation des arbres ni à l’eau.');
      text.push(`De jour seulement, soleil au-dessus de ${LOWEST}°. Pas de carte quand le vent pèse autant que le soleil et l’ombre.`);
    }
    text.push(`« Parcelle vide » : sans projet, sans bâtiment existant sur la parcelle${n.site?.neighbours.some((b) => b.onParcel) ? ' et sans ceux que vous avez retirés. « État actuel » : ces bâtiments debout, sans projet' : ''} ; avec ses arbres.${n.showExisting && hasOld() ? ' « Avec le projet » compte aussi les bâtiments revus, puisqu’ils sont affichés.' : ''}`);
    if (map !== 'ciel') text.push(`Bâtiments au-delà de ${HALF} m non comptés : soleil bas surestimé sur un site dégagé.`);
    text.push(`Bâtiments : ${roofed} avec leur toit mesuré, les autres en blocs à toit plat (IGN BD TOPO, LiDAR HD).${flat ? ` ${flat} sans hauteur connue : sans ombre.` : ''}`);
    text.push(n.site?.ground ? (n.finished ? 'Terrain IGN compté ; avec le projet, le terrain fini.' : 'Terrain IGN compté.') : 'Terrain non récupéré : sol plat.',
      horizon === undefined ? `Relief au-delà de ${HALF} m : en cours de lecture.` : horizon ? 'Relief compté jusqu’à 8 km.' : `Relief au-delà de ${HALF} m : non récupéré, donc non compté.`);
    if (!withTrees) text.push('Arbres non comptés.');
    else if (!grown) text.push(failedTrees ? 'Arbres : non récupérés, donc non comptés.' : 'Arbres : en cours de lecture, pas encore comptés.');
    else {
      text.push(`${counted.length} arbres comptés sur ${grown.trees.length}${counted.length < grown.trees.length ? ' ; les autres, de taille inconnue, sont sans ombre' : ''}. Hypothèse : en feuilles du 1er avril au 14 novembre, comme sur le dessin. Une couronne laisse alors passer 3 % du soleil ; sans feuilles, 50 % (valeurs publiées, non mesurées ici) : une heure de soleil sous un arbre nu compte donc pour une demi-heure.`);
      text.push(`Feuillage caduc ou persistant connu pour ${known} arbres ; les autres sont supposés perdre leurs feuilles.`);
      if (failedTrees) text.push('Une partie des arbres n’a pas été récupérée.');
    }
    notes.replaceChildren(el('summary', {}, el('span', {}, 'Méthode, hypothèses et sources')), ...text.map((t) => el('p', { class: 'srcline' }, t)),
      ...((map === 'rayonnement' && realSky) || map === 'ressenti' ? [sourceLine()] : []));
  }

  function sourceLine(): HTMLElement {
    if (meteo.state !== 'ok') return el('p', {});
    const { w } = meteo;
    const where = w.station ? `Mesures de la station ${w.station.name}, à ${fr(w.station.km, 1)} km, ${fr(w.station.alt)} m d’altitude${w.sunStation ? ` ; rayonnement mesuré à ${w.sunStation.name}, à ${fr(w.sunStation.km, 1)} km` : ''}. `
      : 'Valeurs d’un modèle météo sur une maille d’environ 25 km, pas des mesures. ';
    return el('p', { class: 'srcline' }, where, el('a', { href: w.url, target: '_blank', rel: 'noreferrer' }, w.source), `, ${w.from} à ${w.to}.`);
  }

  // --- weather ---------------------------------------------------------------
  let season: number | null = null;
  let part = 0;
  const SIZE: Record<string, string> = { 75: '9', 69: '24', 84: '33' };
  function drawMeteo(): void {
    if (closed) return;
    weatherMoves = [];
    const m = meteo;
    const other = (kind: Weather['kind']) => el('button', { class: 'btn', type: 'button', onclick: () => loadMeteo(kind) },
      kind === 'mesure' ? `Lire les mesures Météo-France (${SIZE[o.codeInsee.slice(0, 2)] ? `${SIZE[o.codeInsee.slice(0, 2)]} Mo` : '10 à 80 Mo'})` : 'Prendre le modèle ERA5');
    const head = (t: string) => el('p', { class: 'eyebrow' }, t);
    windBox.hidden = m.state !== 'ok';
    if (m.state === 'none') {
      meteoSection.replaceChildren(head('Météo heure par heure'), el('p', { class: 'srcline' }, 'Température, humidité, vent, rayonnement et pluie d’une journée réelle.'),
        el('div', { class: 'actions' }, other('mesure'), inParis ? '' : other('modele')));
    } else if (m.state === 'loading') {
      meteoSection.replaceChildren(head('Météo heure par heure'), el('p', { class: 'srcline', role: 'status' }, m.kind === 'mesure' ? `Lecture des mesures de Météo-France… ${m.lines ? `${fr(m.lines)} heures lues` : ''}` : 'Chargement du modèle ERA5…'));
    } else if (m.state === 'failed') {
      meteoSection.replaceChildren(head('Météo heure par heure'), el('p', { class: 'missing', role: 'status' }, `Météo : non récupérée (${m.text}).`),
        el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => loadMeteo(m.kind) }, 'Réessayer'), other(m.kind === 'mesure' ? 'modele' : 'mesure')));
    } else {
      const real = dayFor(m.w, m.real, day);
      meteoSection.replaceChildren(head(m.w.kind === 'mesure' ? 'Météo mesurée heure par heure' : 'Météo modélisée heure par heure'));
      if (!real) meteoSection.append(el('p', { class: 'missing' }, 'Trop de valeurs manquent pour ce mois : pas de journée type.'));
      else {
        meteoSection.append(el('p', { class: 'srcline' }, real.own ? `Journée du ${dayText(real.day)}, telle que ${m.w.kind === 'mesure' ? 'la station l’a mesurée' : 'le modèle la reconstitue'}.`
          : `Pas de données pour le ${dayText(day)}. À la place : le ${dayText(real.day)}, la journée ${m.w.kind === 'mesure' ? 'mesurée' : 'du modèle'} la plus proche de la moyenne du mois.`));
        const c = dayChart(hoursOf(m.w, real.day, day), m.limits, minutes);
        weatherMoves.push((_, min) => c.at(min));
        meteoSection.append(c.node);
      }
      meteoSection.append(sourceLine(), el('div', { class: 'actions' }, other(m.w.kind === 'mesure' ? 'modele' : 'mesure')));
      drawWind();
    }
    mergeMoves();
  }
  function drawWind(): void {
    if (meteo.state !== 'ok') return;
    const { w, winds } = meteo;
    const v = windView({ measured: w.kind === 'mesure', source: w.source, url: w.url, period: `${w.from}-${w.to}`, distanceKm: w.station?.km, complete: winds[part].complete, seasons: winds[part].seasons });
    const chips = seasonChips((s) => { season = s; chips.mark(s); v.show(s); });
    const partBox = choice(PARTS.map((p, i) => [String(i), p.name] as const), String(part), (x) => { part = Number(x); drawWind(); windBox.querySelector('select')?.focus(); });
    v.node.querySelector('h3')!.after(field('Moment', partBox), chips.node);
    chips.mark(season);
    v.show(season);
    // The same warning as elsewhere is already under the rose.
    windBox.replaceChildren(v.node, ...(v.node.textContent!.includes(WIND_LIMIT.slice(0, 30)) ? [] : [el('p', { class: 'srcline' }, WIND_LIMIT)]));
  }

  // --- one point -------------------------------------------------------------
  let pin: { p: Hit['p']; n: Hit['n']; group: Hit['group'] } | null = null;
  let asked = 0;
  let reading: PointReading | null = null;
  /** On the ground of the state shown: the earth moved under it. */
  const pinAt = (): Hit['p'] | null => {
    if (!pin || pin.group !== 'sol') return pin?.p ?? null;
    const { site, finished } = o.now();
    const g = (view === 'avec' || isGap(view) ? finished : null) ?? site?.ground;
    return g ? [pin.p[0], pin.p[1], groundAt(g, [pin.p[0], pin.p[1]]) + 0.1] : pin.p;
  };
  const setPin = (h: typeof pin) => {
    pin = h;
    layer.mark(pinAt());
    readPoint();
  };
  function pinMiddle(): void {
    const n = o.now();
    if (!n.site) { pointBody.replaceChildren(el('p', { class: 'srcline' }, 'En attente du terrain et des voisins (IGN)…')); return; }
    const middle = [0, 1].map((k) => o.parcel.reduce((s, p) => s + p[k], 0) / o.parcel.length) as Pt;
    // The open ground nearest to the middle: under the building there is nothing to read.
    const taken = [...n.blocks.map((b) => b.outline), ...n.models.map((m) => m.rings[0]), ...n.site.neighbours.filter((b) => !b.onParcel || n.showExisting).map((b) => b.ring)];
    // 1.5 m from the walls when there is room.
    const near = (p: Pt) => [[0, 0], [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5]].filter(([x, y]) => taken.some((r) => inside([p[0] + x, p[1] + y], r))).length;
    let [c, best] = [middle, Infinity];
    for (let x = -60; x <= 60; x += 1.5) for (let y = -60; y <= 60; y += 1.5) {
      const p: Pt = [middle[0] + x, middle[1] + y];
      if (!inside(p, o.parcel) || taken.some((r) => inside(p, r))) continue;
      const d = Math.hypot(x, y) + (near(p) ? 1000 : 0);
      if (d < best) [c, best] = [p, d];
    }
    const z = (n.site.ground ? groundAt(n.finished ?? n.site.ground, c) : n.baseZ) + 0.1;
    setPin({ p: [c[0], c[1], z], n: [0, 0, 1], group: 'sol' });
  }
  function readPoint(): void {
    if (!pin || closed || bar.playing) return;
    if (!sync()) return;
    const m = meteo;
    const real = m.state === 'ok' && pin.group === 'sol' ? dayFor(m.w, m.real, day) : null;
    const hours = real && m.state === 'ok' ? Array.from({ length: 24 }, (_, h) => { const min = h * 60 + 30; const x = hourOf(m.w, real.day, day, min, lon, lat); return x && { ...x, min }; }) : null;
    asked = ++id;
    post({ type: 'point', id: asked, q: { p: pin.p, n: pin.n, floor: pin.group === 'sol', day, ground, hours } });
  }
  function showPoint(r: PointReading): void {
    reading = r;
    pointMoves = [];
    if (!pin) return;
    const face = pin.n[2] > 0.5 ? (pin.group === 'sol' ? 'Sol' : 'Toit') : `Façade ${['nord', 'nord-est', 'est', 'sud-est', 'sud', 'sud-ouest', 'ouest', 'nord-ouest'][Math.round((((Math.atan2(pin.n[0], pin.n[1]) * 180) / Math.PI + 360) % 360) / 45) % 8]}`;
    const whose = pin.group === 'sol' ? '' : pin.group === 'projet' ? ' du projet' : pin.group === 'existant' ? ' d’un bâtiment de la parcelle' : ' d’un voisin';
    const covered = r.sky < 0.005 && r.steps.every((s) => !s.sun);
    const bars = sunBars(r.steps.filter((s) => s.alt > LOWEST), STEP, minutes, hasOld() && !r.within ? 'current' : 'bare');
    const carpet = yearCarpet(r.year, day, minutes);
    pointMoves.push((_, m) => bars.at(m), carpet.at);
    pointBody.replaceChildren(
      kv(`${face}${whose}`, `${fr(pinAt()![2], 1)} m NGF`), kv('Part de ciel visible', `${fr(100 * r.sky)} %`),
      el('p', { class: 'eyebrow' }, `Soleil direct possible le ${dayText(day)}, calculé`), bars.node, ...(r.within ? [el('p', { class: 'srcline' }, 'Dans l’état actuel, un bâtiment occupe ce point.')] : []),
      ...(covered ? [el('p', { class: 'srcline' }, 'Ce point est maintenant sous le bâtiment, ou contre lui : plus rien à lire ici.')] : [el('p', { class: 'eyebrow' }, 'Soleil direct possible dans l’année, calculé'), carpet.node]));
    if (covered) { /* neither sun nor weather there */ } else if (r.felt) {
      const f = feltLines(r.felt, minutes);
      pointMoves.push((_, m) => f.at(m));
      pointBody.append(el('p', { class: 'eyebrow' }, 'Confort de jour (indice UTCI, estimation)'), f.node, el('p', { class: 'srcline' }, `Sol : ${GROUNDS[ground].name.toLowerCase()}. « Presque sans vent » : ${fr(100 * SHELTER)} % du vent de la station, 0,5 m/s au moins. ${warningOf('ressenti')}`));
    } else if (pin.group === 'sol' && meteo.state !== 'ok') pointBody.append(el('p', { class: 'srcline' }, 'Pour l’indice de confort, chargez la météo ci-dessous.'));
    pointBody.append(el('button', { class: 'btn', type: 'button', onclick: () => { setPin(null); reading = null; pointMoves = []; mergeMoves(); pointBody.replaceChildren(el('p', { class: 'srcline' }, 'Cliquez un point du sol, d’un mur ou d’un toit sur la carte 3D.')); } }, 'Oublier ce point'));
    mergeMoves();
  }

  // --- pointer ---------------------------------------------------------------
  const { canvas, host } = o.stage;
  let hover = 0;
  let spot: [number, number] | null = null;
  let down = false;
  const click = createPress();
  /** What is taken away (positive) or added, the word taken from the sign; several winds, one range. */
  const changeText = (list: number[], s: Scale): string => {
    const [lo, hi] = [Math.min(...list), Math.max(...list)].map((v) => Number(v.toFixed(s.digits)));
    if (!lo && !hi) return 'Sans changement';
    if (lo < 0 && hi > 0) return 'Le sens du changement dépend du vent';
    const [a, b] = [Math.abs(lo), Math.abs(hi)].sort((x, y) => x - y).map((v) => fr(v, s.digits));
    return `${a === b ? a : `${a} à ${b}`} ${s.unit} ${hi > 0 ? 'en moins' : 'en plus'}${list.length > 1 ? ' selon le vent' : ''}`;
  };
  const overAt = (x: number, y: number) => {
    const h = map && last && !down ? layer.pick(x, y) : null;
    tip.hidden = !h;
    if (!h) return;
    const s = scale();
    tip.textContent = h.calm !== null ? (isGap(view) ? changeText([h.value, h.calm], s) : rangeText([h.value, h.calm])) : isGap(view) ? changeText([h.value], s) : `${fr(h.value, s.digits)} ${s.unit}`;
    const b = host.getBoundingClientRect();
    tip.style.transform = `translate(${Math.min(x - b.left + 14, host.clientWidth - tip.offsetWidth - 6)}px, ${Math.max(4, y - b.top - 34)}px)`;
  };
  const move = (e: PointerEvent) => {
    spot = [e.clientX, e.clientY];
    hover ||= requestAnimationFrame(() => { hover = 0; if (spot && !closed) overAt(...spot); });
  };
  const leave = (e?: PointerEvent) => { if (e && isTouch(e)) return; spot = null; tip.hidden = true; };
  // Asked before and after: the last click of a drawing leaves no tool at work behind it.
  const press = (e: PointerEvent) => { click.down(e, !o.busy?.()); down = e.button === 0 && !o.busy?.(); if (isTouch(e)) tip.hidden = true; };
  const lift = (e: PointerEvent) => {
    const still = click.up(e);
    down = false;
    if (!still || !map || !last || o.busy?.()) return;
    // A finger does not pass over the map: its tap says the value there too.
    if (isTouch(e)) overAt(e.clientX, e.clientY);
    const h = layer.pick(e.clientX, e.clientY);
    // The felt-temperature map is read at a person's middle, 1 m over the other ground cells.
    if (h) setPin({ p: map === 'ressenti' ? [h.p[0], h.p[1], h.p[2] - 1] : h.p, n: h.n, group: h.group });
  };
  canvas.addEventListener('pointermove', move);
  canvas.addEventListener('pointerleave', leave);
  canvas.addEventListener('pointerdown', press, true);
  window.addEventListener('pointerup', lift, true);

  /** `trees`: they were measured again, or others were found. */
  function changedSite(trees = false): void {
    if (trees) grown = null;
    siteStale = projectStale = true;
    clearTimeout(rebuild);
    // Trees, far relief and roofs arrive one after the other: one new start for those that come together.
    rebuild = window.setTimeout(() => { if (closed) return; if (map) ask(); readPoint(); }, 60);
  }

  const limitsNow = () => `« Sans le projet » : ${hasOld() ? 'état actuel, bâtiments de la parcelle debout' : 'parcelle vide'}. Soleil au-dessus de ${LOWEST}°. Bâtiments au-delà de ${HALF} m non comptés. Arbres ${withTrees && grown ? `comptés (feuilles du 1er avril au 14 novembre, hypothèse)${failedTrees ? ', relevé incomplet' : ''}` : 'non comptés'}.${horizon === null ? ' Relief lointain non récupéré, non compté.' : ''}`;
  const gapsNow = () => [withTrees && (!grown || failedTrees) && 'arbres', !horizon && 'relief lointain'].filter(Boolean).join(', ');
  drawMeteo();
  draw();
  return {
    /** Date and hour, to put where every view can be seen with it. */
    bar: bar.root,
    /** Panel section. */
    root,
    /** Neighbours, terrain, roofs or buildings taken away have changed. */
    changedSite,
    /** The project has moved: call it on every step of a drag. */
    changedProject(): void {
      projectStale = true;
      if (map) touch();
      else if (pin) { clearTimeout(idle); idle = window.setTimeout(readPoint, IDLE); }
    },
    /** Stops the player. */
    pause: () => bar.stop(),
    /** Date or hour chosen elsewhere. */
    set(d: string, m: number): void {
      const other = d !== day;
      [day, minutes] = [d, m];
      bar.set(d, m);
      timeMoved(other, false);
    },
    setMap,
    /** One line for an exported picture; empty without a map. */
    caption: (): string => (map && last ? `Simulation : ${scale().title}, ${whenText()}, ${viewBox.selectedOptions[0].text.toLowerCase()}. ${weatherWords()}`.trim() : ''),
    /** For the assistant: the day's hours on the ground, in the form it already reads. Only a finished map is told. */
    sun(): SunReading {
      if (map !== 'jour') return { state: 'off', day };
      const l = last?.layers.find((x) => x.group === 'sol');
      const r = l && layer.cells(l.key);
      if (!l || !r || last!.coarse || last!.id !== lastJob?.id || working || failed) return { state: 'waiting', day };
      return { state: 'ready', day, ...groundSun(l, r.pos, o.parcel, hasOld()), limits: limitsNow() };
    },
    /** Whether trees are to be counted, as chosen here. */
    counts: () => withTrees,
    /**
     * One day's sun hours for several drawings, one after the other, beside the map on screen and by the same calculation.
     * Each is asked for when its turn comes: finished grounds are big.
     */
    async forAll(d: string, list: (() => { now: SiteNow; trees: Tree[] })[], each: (i: number, r: SunReading) => void, signal: AbortSignal): Promise<void> {
      // What did not come is asked for again.
      if (withTrees && (!grown || failedTrees)) await grow();
      if (!horizon) { if (horizon === null) askedFar = false; lookFar(); await far; }
      if (closed || signal.aborted || !list.length) return;
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      const post = (a: Ask) => w.postMessage(a);
      const cells = new Map<string, Float32Array>();
      try {
        for (const [i, one] of list.entries()) {
          const { now, trees } = one();
          if (!now.site) return;
          if (!i) post({ type: 'site', site: surroundings(now) });
          const got = await new Promise<Sent | null>((yes, no) => {
            let fine: Sent | null = null;
            signal.addEventListener('abort', () => yes(null), { once: true });
            w.onerror = () => no(new Error('interrompu par le navigateur'));
            w.onmessage = ({ data }: MessageEvent<Answer>) => {
              if (data.type === 'error') no(new Error(data.text));
              else if (data.type === 'result') {
                for (const l of data.result.layers) if (l.receivers) cells.set(l.key, l.receivers.pos);
                if (!data.result.coarse) fine = data.result;
              } else if (data.type === 'done') yes(fine);
            };
            post({ type: 'project', project: project(now, trees) });
            post({ type: 'job', job: { id: i + 1, map: 'jour', day: d, period, sky: null, hour: null, ground, live: false } });
          });
          if (closed || signal.aborted) return;
          const l = got?.layers.find((x) => x.group === 'sol');
          const pos = l && cells.get(l.key);
          if (!l || !pos) throw new Error('pas de sol à cet endroit');
          each(i, { state: 'ready', day: d, ...groundSun(l, pos, o.parcel, hasOld()), limits: limitsNow(), gaps: gapsNow() });
        }
      } finally { w.terminate(); }
    },
    /** An exported picture with the colour key under it: outside Polis the strip is gone. Unchanged without a map. */
    async withKey(blob: Blob | null): Promise<Blob | null> {
      if (!blob || !map || !last) return blob;
      const s = scale();
      const shown = s.from.flatMap((_, i) => (map !== 'ressenti' || isGap(view) || present(s, i) ? [i] : []));
      const title = `Simulation. ${s.title}, ${whenText()}, ${viewBox.selectedOptions[0].text.toLowerCase()}`;
      const img = await createImageBitmap(blob);
      const cv = document.createElement('canvas');
      const ctx = cv.getContext('2d')!;
      const u = img.width / 100;
      const font = `${1.15 * u}px "Segoe UI", system-ui, sans-serif`;
      ctx.font = font;
      // Rows of classes, as wide as the picture allows.
      const at: { i: number; x: number; row: number }[] = [];
      let [x, row] = [1.5 * u, 0];
      for (const i of shown) {
        const w = 2.4 * u + ctx.measureText(s.labels[i]).width + 2 * u;
        if (x + w > img.width && x > 1.5 * u) { x = 1.5 * u; row++; }
        at.push({ i, x, row });
        x += w;
      }
      const foot = footWords().split(' ').reduce<string[]>((lines, word) => {
        const longer = lines.length ? `${lines[lines.length - 1]} ${word}` : word;
        if (lines.length && ctx.measureText(longer).width <= img.width - 3 * u) lines[lines.length - 1] = longer; else lines.push(word);
        return lines;
      }, []);
      const tall = 4.8 + 2 * row + 1.8 * foot.length;
      [cv.width, cv.height] = [img.width, Math.ceil(img.height + tall * u)];
      ctx.fillStyle = '#fcfbf8';
      ctx.fillRect(0, 0, cv.width, cv.height);
      ctx.drawImage(img, 0, 0);
      img.close();
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#1c1b16';
      ctx.font = `600 ${font}`;
      ctx.fillText(title, 1.5 * u, img0(1.4));
      ctx.font = font;
      for (const c of at) {
        const y = img0(3.4 + 2 * c.row);
        ctx.fillStyle = s.colours[c.i];
        ctx.fillRect(c.x, y - 0.6 * u, 1.7 * u, 1.2 * u);
        ctx.strokeStyle = '#928b79';
        ctx.strokeRect(c.x, y - 0.6 * u, 1.7 * u, 1.2 * u);
        ctx.fillStyle = '#1c1b16';
        ctx.fillText(s.labels[c.i], c.x + 2.4 * u, y);
      }
      ctx.fillStyle = '#615c4d';
      foot.forEach((line, i) => ctx.fillText(line, 1.5 * u, img0(5.4 + 2 * row + 1.8 * i)));
      return new Promise((done) => { cv.toBlob(done, 'image/png'); });
      function img0(line: number): number { return cv.height - tall * u + line * u; }
    },
    /** For browser tests. */
    state: () => ({ map, view, day, minutes, working, failed, timing, meteo: meteo.state, layers: layer.shown(), coarse: last?.coarse, reading, trees: grown?.trees.length ?? null, horizon: horizon === undefined ? undefined : horizon && Math.max(...horizon), sun: daySun(day, lon, lat).noon }),
    dispose(): void {
      closed = true;
      clearTimeout(idle);
      clearTimeout(rebuild);
      cancelAnimationFrame(hover);
      worker?.terminate();
      loader?.terminate();
      canvas.removeEventListener('pointermove', move);
      canvas.removeEventListener('pointerleave', leave);
      canvas.removeEventListener('pointerdown', press, true);
      window.removeEventListener('pointerup', lift, true);
      layer.dispose();
      bar.dispose();
      root.remove();
      strip.remove();
      tip.remove();
    },
  };
}
