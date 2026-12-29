/**
 * What « Le chemin à l’ombre » and « Un jour d’été en 2050 » share: streets and places, the walk chosen, its shade away
 * from the page, and the walk laid on the model. Nothing is asked before `start`.
 */

import { cityOf } from '../../data/cities';
import { loadExtract, loadOsm, loadWays, placesOf, why } from '../access/load';
import { createNet, type Net } from '../access/network';
import { walkTo, type FamilyId, type Reached } from '../access/places';
import { createTrees } from '../facades/kit';
import { earthKey } from '../../simulation/earth';
import { basisOf, type Basis } from '../facades/offer';
import { aroundOf, drawnOf, treesFor, type Options } from '../facades/site';
import { neighbourTriangles } from '../../simulation/shapes';
import { createOverlay, type Band } from '../form/overlay';
import { pathTo, pieces, type Path, type Piece } from './route';
import { sharesOf, type Answer, type Ask, type HourShare } from './shade';
import { LOOK, runs, UNKNOWN } from './view';
import type { Told } from './worker';

export const GOALS: { id: FamilyId; label: string; none: string }[] = [
  { id: 'arrets', label: 'Un arrêt', none: 'aucun arrêt trouvé' }, { id: 'parcs', label: 'Un parc', none: 'aucun parc trouvé' }, { id: 'ecoles', label: 'Une école', none: 'aucune école trouvée' },
];
/** Metres: fifteen minutes at 4 km/h. */
const FAR = 1000;
const OFFERED = 5;
const IDLE = 500;

interface On { is: 'on'; net: Net; places: Reached[]; lost: string[]; osmDay: string | null; bpeYear: string | null }
export type State = { is: 'off' } | { is: 'busy' } | { is: 'failed'; text: string } | On;

export function createWalk(o: Options, day0: string, changed: () => void) {
  const layer = createOverlay(o.stage);
  let state: State = { is: 'off' };
  let goal: FamilyId = 'arrets';
  let target: Reached | null = null;
  let path: Path | null = null;
  let cut: Piece[] = [];
  let day = day0;
  let project = o.now().blocks.length > 0 || o.now().models.length > 0;
  let hour = 14;
  let answer: Answer | null = null;
  let basis: Basis | null = null;
  let status = '';
  let failed = '';
  let turn = 0;
  let closed = false;
  let worker: Worker | null = null;
  let timer = 0;
  let sent = '';
  let siteRef: unknown = null;
  let siteCount = 0;
  const trees = createTrees(o, () => { if (!closed && state.is === 'on') compute(); });

  function halt(): void {
    clearTimeout(timer);
    worker?.terminate();
    worker = null;
    status = '';
    // What was under way did not arrive: it may be asked again.
    sent = '';
  }

  async function start(): Promise<void> {
    const mine = ++turn;
    o.onStart();
    state = { is: 'busy' };
    // Not in `compute`: trees that fail call it back, and would be asked for without end.
    trees.ask();
    changed();
    const code = o.dossier.parcel.codeInsee;
    const towns = cityOf(code)?.communes ?? [];
    const lost: string[] = [];
    const [ways, extract, osm] = await Promise.all([
      loadWays(o.frame).catch((e: unknown) => String(why(e))),
      loadExtract(code, towns).catch(() => { lost.push('écoles (Insee)'); return null; }),
      loadOsm(code, towns, o.frame).catch(() => { lost.push('arrêts et parcs (OpenStreetMap)'); return null; }),
    ]);
    if (mine !== turn || closed) return;
    const net = typeof ways === 'string' ? null : createNet(ways, o.parcel);
    if (!net) state = { is: 'failed', text: typeof ways === 'string' ? `rues de l’IGN : ${ways}` : 'aucune rue de l’IGN à moins de 80 m de la parcelle' };
    else {
      if (!extract && !osm && !lost.length) lost.push('les lieux : Polis n’a préparé que Paris et Nantes Métropole');
      const all = [...(osm?.places ?? []).filter((p) => p.family === 'arrets' || p.family === 'parcs'), ...(extract ? placesOf(extract, o.frame) : []).filter((p) => p.family === 'ecoles')];
      state = { is: 'on', net, places: all.flatMap((p) => walkTo(net, p) ?? []).filter((p) => p.m <= FAR).sort((a, b) => a.m - b.m), lost, osmDay: osm?.day ?? null, bpeYear: extract?.year ?? null };
      if (!offered().length) goal = GOALS.find((g) => offered(g.id).length)?.id ?? goal;
      choose(offered()[0] ?? null);
      return;
    }
    changed();
  }

  /** The nearest ones; for schools, the nearest of each kind. */
  function offered(of: FamilyId = goal): Reached[] {
    if (state.is !== 'on') return [];
    const all = state.places.filter((p) => p.family === of);
    return (of === 'ecoles' ? all.filter((p, i) => all.findIndex((q) => q.kind === p.kind) === i) : all).slice(0, OFFERED);
  }
  function choose(p: Reached | null): void {
    target = p;
    path = p && state.is === 'on' ? pathTo(state.net, p.at) : null;
    cut = path ? pieces(path.pts) : [];
    compute();
  }

  function compute(): void {
    halt();
    answer = null;
    failed = '';
    if (state.is !== 'on' || closed) return;
    if (!cut.length) { show(); changed(); return; }
    const n = o.now();
    if (!n.site) { status = 'En attente des bâtiments voisins et du terrain (IGN)…'; show(); changed(); return; }
    status = 'Calcul de l’ombre…';
    sent = signature();
    basis = basisOf(n);
    const all = treesFor(o, trees.got);
    const ask: Ask = { around: aroundOf(o, n, all), drawn: drawnOf(o, n, all), points: cut.map((p) => p.mid), day };
    const w = worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    const end = (f: () => void) => {
      if (w !== worker || closed) return;
      w.terminate();
      worker = null;
      status = '';
      f();
      show();
      changed();
    };
    w.onmessage = ({ data }: MessageEvent<Told>) => end(() => {
      if ('error' in data) { failed = `Calcul non abouti (${data.error}).`; return; }
      answer = data.ok;
      if (answer.hours.length && !answer.hours.some((h) => h.hour === hour)) hour = answer.hours.reduce((a, b) => (Math.abs(b.hour - hour) < Math.abs(a.hour - hour) ? b : a)).hour;
    });
    w.onerror = () => end(() => { failed = 'Calcul interrompu par le navigateur.'; });
    w.postMessage(ask);
    show();
    changed();
  }
  /** What the shade depends on, apart from the walk and the day. */
  function signature(): string {
    const n = o.now();
    if (n.site !== siteRef) { siteRef = n.site; siteCount++; }
    return JSON.stringify([siteCount, n.showExisting, n.baseZ, n.blocks, n.models, earthKey(n.finished), n.site?.neighbours.filter((b) => b.roof).length ?? 0, !!n.site?.ground]);
  }

  const row = (): Uint8Array | null => {
    const i = answer?.hours.findIndex((h) => h.hour === hour) ?? -1;
    return i < 0 ? null : answer![project ? 'project' : 'today'][i];
  };
  /** The model draws what is counted. */
  let drawn: 'avec' | 'actuel' = 'avec';
  function tell(next: 'avec' | 'actuel'): void {
    if (next === drawn) return;
    drawn = next;
    o.onState?.(next);
  }
  function show(): void {
    tell(state.is === 'on' && target && !project ? 'actuel' : 'avec');
    if (state.is !== 'on' || !target) return layer.clear();
    const bands = runs(cut, row()).flatMap(({ code, pts }): Band[] => {
      const { colour, width, dash } = LOOK[code];
      if (!dash) return [{ pts, color: colour, width }];
      // Dashes: every other piece of about 3 m, so that the state is read without its colour.
      return pieces(pts, code === UNKNOWN ? 2 : 3).filter((_, i) => i % 2 === 0).map((p) => ({ pts: p.pts, color: colour, width }));
    });
    layer.set(o.now().site, bands, [{ at: target.at, color: '#1c1b16', tall: 14 }]);
  }

  return {
    get state() { return state; },
    get goal() { return goal; },
    get target() { return target; },
    get path() { return path; },
    get pieces() { return cut; },
    get day() { return day; },
    get project() { return project; },
    get hour() { return hour; },
    get status() { return status; },
    get failed() { return failed; },
    get basis() { return basis; },
    trees,
    offered,
    start,
    choose,
    row,
    /** Hours and shares for the state chosen; null while nothing is calculated. */
    hours(): HourShare[] | null {
      const a = answer;
      return a && a.hours.map((h, i) => ({ hour: h.hour, parts: sharesOf(a[project ? 'project' : 'today'][i]) }));
    },
    /** Neighbours whose height nobody gives: they cast no shade. */
    blind: (): number => o.now().site?.neighbours.filter((b) => !neighbourTriangles(b)).length ?? 0,
    setGoal(g: FamilyId): void { goal = g; choose(offered()[0] ?? null); },
    setDay(d: string): void { day = d; compute(); },
    setProject(v: boolean): void { project = v; show(); changed(); },
    setHour(h: number): void { hour = h; show(); changed(); },
    retry(): void { trees.ask(); compute(); },
    /** The site or the project moved: done again once the hand rests, and only when something the shade depends on has changed. */
    refresh(): void {
      if (state.is !== 'on' || !cut.length) return;
      clearTimeout(timer);
      timer = window.setTimeout(() => { if (trees.counted) trees.ask(); if (!closed && state.is === 'on' && signature() !== sent) compute(); }, IDLE);
    },
    stop(): void {
      turn++;
      halt();
      if (state.is === 'off') return;
      state = { is: 'off' };
      target = path = answer = null;
      cut = [];
      tell('avec');
      layer.clear();
      changed();
    },
    dispose(): void { closed = true; turn++; halt(); tell('avec'); layer.dispose(); },
  };
}
export type Walk = ReturnType<typeof createWalk>;
