/** « Où va l'eau » in the workshop: asks, calculates away from the page, shows. Entry point: `createWater` (analysis/contract.ts). */

import type { ContextData } from '../../context/data';
import type { Poly } from '../../context/geo';
import { inAny } from '../../context/themes/risques/shapes';
import type { Paths } from '../../particles/field';
import { clear, el } from '../../ui/dom';
import type { Pt } from '../../volume/frame';
import { overGround } from '../../volume/clear';
import { overlapArea, pathsArea } from '../../volume/shape';
import { earthKey } from '../../simulation/earth';
import { groundAt, type Ground } from '../../volume/site3d';
import { soilOf } from '../facades/site';
import type { Analysis, AnalysisOptions } from '../contract';
import { keepProof } from '../form/proof';
import { loadAround } from './load';
import { about, fr, NOTES, proofOf, sentences, water, where, type WaterData } from './map';
import { reliefOf } from './relief';
import { cellAt, placeOf, STEADY, toPaths, withEarth, type Answer, type Job } from './site';
import { createShell } from './shell';
import type { Said } from './worker';

export interface WaterAnalysis extends Analysis {
  /** Shows the map, for the drops. */
  show(): void;
  /** Ways of the water for the particles (particles/field.ts); null when nothing is shown. */
  paths(): Paths | null;
  /** Called each time the ways change. Returns how to stop. */
  onPaths(f: (p: Paths | null) => void): () => void;
  /** An exported picture of the workshop, with this key under it. Unchanged when the analysis is off. */
  withKey(b: Blob | null): Promise<Blob | null>;
}

const WARN = 'Pente du sol seule : égouts, caniveaux et murs ne sont pas connus. Pas une carte d’inondation.';

export function createWater(o: AnalysisOptions): WaterAnalysis {
  let closed = false;
  let on = false;
  let loaded: { ground: Ground; around: ContextData } | null = null;
  let loading: Promise<void> | null = null;
  let data: WaterData | null = null;
  let worker: Worker | null = null;
  let busy = '';
  let failed = '';
  let project = false;
  let levels = true;
  let sent = '';
  let wait = 0;
  let received = new Date();
  const timing: Record<string, number> = {};
  const subs = new Set<(p: Paths | null) => void>();

  const shell = createShell(o, {
    id: 'eau', stop,
    read,
    tools: () => [levelsBox()],
  });
  const body = el('div', { class: 'an' });
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Où va l’eau'), body);
  const levelsBox = () => {
    const box = el('input', { type: 'checkbox', onchange: () => { levels = box.checked; if (data) { data = { ...data, levels }; paint(); } } });
    box.checked = levels;
    return el('label', { class: 'dv-check' }, box, 'Altitudes et pentes');
  };

  // --- the calculation -------------------------------------------------------
  const hasProject = () => { const n = o.now(); return n.blocks.length > 0 || n.models.length > 0; };
  const own = (rings: Pt[][]) => overlapArea(rings, [o.parcel]) > 0.5 * pathsArea(rings);
  /** Buildings as they stand. A volume off the ground lets the water pass under it; so does an open shed. */
  function walls(): Poly[] {
    const n = o.now();
    const all = loaded!.around.buildings;
    const old = all.ok ? all.items.filter((b) => !b.light).flatMap((b) => b.polys).filter((p) => (project ? n.showExisting : true) || !own([p.ring])) : [];
    if (!project) return old;
    const over = overGround(n);
    return [...old, ...[...over.blocks, ...over.models].filter((x) => x.base === 0).map(({ rings }) => ({ ring: rings[0], holes: rings.slice(1) }))];
  }
  async function start(): Promise<void> {
    if (!on) { on = true; o.onStart(); }
    failed = '';
    if (!loaded) {
      busy = 'Relief et bâtiments : chargement…';
      draw();
      loading ??= loadAround(o.frame).then((got) => { loaded = got; received = new Date(); }).finally(() => { loading = null; });
      try { await loading; } catch (e) { busy = ''; failed = (e as Error).message; if (!closed) draw(); return; }
    }
    if (closed || !on) return;
    if (!o.now().site?.ground) { busy = ''; failed = 'La maquette n’a pas encore son terrain : réessayez dans un instant.'; return draw(); }
    if (project && !hasProject()) project = false;
    const { ground, around } = loaded!;
    const list = walls();
    // Moving a volume and putting it back asks for nothing.
    const n = o.now();
    const finished = project ? n.finished ?? null : null;
    const key = JSON.stringify([project, project ? list.slice(-60) : 0, list.length, earthKey(finished)]);
    if (key === sent && data) return paint();
    sent = key;
    const job: Job = {
      z: finished ? withEarth(ground, n.site!.ground!, finished) : ground.z, n: ground.n, half: ground.half, source: ground.source, walls: list, rivers: around.water.ok ? around.water.items : [], parcel: shell.parcel,
      streets: around.streets.ok ? around.streets.items.flatMap((s) => (s.name ? [{ name: s.name, line: s.line }] : [])) : [],
    };
    busy = 'Calcul du chemin de l’eau…';
    draw();
    worker?.terminate();
    const mine = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    worker = mine;
    const end = () => { mine.terminate(); if (worker === mine) worker = null; busy = ''; };
    mine.onerror = () => { end(); sent = ''; failed = 'Calcul interrompu par le navigateur.'; draw(); };
    mine.onmessage = ({ data: said }: MessageEvent<Said>) => {
      if (closed || worker !== mine) return;
      if (said.type === 'error') { end(); sent = ''; failed = `Calcul non abouti (${said.text}).`; return draw(); }
      timing[said.type] = Math.round(said.ms);
      if (said.type === 'map') {
        const site = o.now().site!.ground!;
        data = { a: said.answer, source: ground.source, relief: reliefOf(site, shell.parcel, job.streets, finished), project, levels, earth: !!finished };
        busy = 'Vérification : le même calcul avec l’erreur du relevé, 24 fois…';
      } else if (data) {
        data = { ...data, a: { ...data.a, ways: data.a.ways.map((w, i) => ({ ...w, sure: said.sure[i] })), catchment: { ...data.a.catchment, range: said.range } } };
        // Only the site as it is: the student's volume is not a fact of the site.
        if (!data.project) keepProof(o.dossier.parcel.id, 'eau', proofOf(data, received));
        end();
      }
      paint();
    };
    mine.postMessage(job);
  }
  function paint(): void {
    const g = data && soilOf(o.now(), data.project);
    if (!on || !data || !g) return draw();
    shell.show({ map: water, data, at: received, around: loaded!.around, warn: WARN }, g);
    tell();
    draw();
  }
  const paths = (): Paths | null => {
    const g = shell.shown ? shell.ground : null;
    return g && data ? toPaths(data.a, data.source, (p) => groundAt(g, p)) : null;
  };
  const tell = () => { if (subs.size) { const p = paths(); subs.forEach((f) => f(p)); } };

  // --- reading ---------------------------------------------------------------
  function read(p: Pt): string | null {
    if (!data || !shell.ground) return null;
    const { a } = data;
    const i = cellAt(p, a.n, a.half);
    if (i < 0) return null;
    const z = `sol à ${fr(groundAt(shell.ground, p), 1)} m NGF`;
    if (a.wall[i]) return `Bâtiment : ${z}, déduit et non mesuré.`;
    // The widest way within 3 m, as a finger is not a pencil.
    let best = i;
    for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) { const j = i + y * a.n + x; if (a.count[j] > a.count[best] && !a.wall[j]) best = j; }
    const way = a.count[best] >= 150 ? a.ways.find((w) => w.pts.some((q) => Math.hypot(q[0] - placeOf(best, a.n, a.half)[0], q[1] - placeOf(best, a.n, a.half)[1]) < 3)) : undefined;
    return `Ici passe l’eau d’environ ${a.open[best] ? 'au moins ' : ''}${about(a.count[best])} m² de sol (${z}${way && !(way.sure >= STEADY) ? (Number.isNaN(way.sure) ? ' ; tracé pas encore vérifié' : ' ; tracé incertain') : ''}). ${follow(a, best)}`.replace('d’environ au moins', 'd’au moins');
  }
  /** Where a drop fallen here goes. */
  function follow(a: Answer, i: number): string {
    let [j, long] = [i, 0];
    let hollow: number | null = null;
    const inHollow = new Map(a.lows.flatMap((l, k) => l.cells.map((c) => [c, k] as const)));
    while (a.to[j] >= 0) {
      const k = a.to[j];
      const [p, q] = [placeOf(j, a.n, a.half), placeOf(k, a.n, a.half)];
      long += Math.hypot(p[0] - q[0], p[1] - q[1]);
      hollow ??= inHollow.get(k) ?? null;
      j = k;
    }
    const crosses = a.above[i] > 0 && !inAny(placeOf(i, a.n, a.half), shell.parcel);
    const kept = a.stops.some((s) => s.i === j);
    const end = a.shut[j] ? 'une cour fermée par des bâtiments, sans sortie connue' : kept ? 'un bâtiment qui barre la pente : la suite n’est pas connue' : hollow !== null ? `un creux du sol d’environ ${fr(a.lows[hollow].depth, 1)} m, qui la retient` : `${where({ at: placeOf(j, a.n, a.half), street: null })}, hors du calcul, après ${about(long)} m`;
    return `Une goutte tombée ici irait vers ${end}${crosses ? ', en passant par la parcelle' : ''}.`;
  }

  // --- panel -----------------------------------------------------------------
  function draw(): void {
    clear(body);
    const intro = 'Le chemin que prend l’eau de pluie sur le sol, d’après la pente et les bâtiments.';
    if (!on) {
      body.append(el('p', { class: 'srcline' }, intro), el('div', { class: 'an-row' }, el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Montrer le chemin de l’eau')));
      return;
    }
    if (hasProject()) {
      const chip = (v: boolean, text: string) => el('button', { class: `chip${project === v ? ' on' : ''}`, type: 'button', 'aria-pressed': String(project === v), onclick: () => { if (project !== v) { project = v; void start(); } } }, text);
      body.append(el('div', { class: 'an-row', role: 'group', 'aria-label': 'État calculé' }, chip(false, 'Aujourd’hui'), chip(true, 'Avec le projet')));
    }
    if (project && o.now().finished) body.append(el('p', { class: 'srcline' }, 'Le terrain fini de la parcelle est compté : remblais, déblais et soutènements.'));
    if (busy) body.append(el('p', { class: 'srcline', role: 'status' }, busy));
    if (failed) body.append(el('div', { class: 'missing', role: 'alert' }, `${failed}. `.replace('..', '.'), el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Réessayer')));
    if (data && shell.shown) {
      const { total, facts } = sentences(data);
      body.append(el('p', { class: 'an-total' }, total), facts.length ? el('ul', { class: 'an-list' }, ...facts.map((f) => el('li', {}, f))) : '');
      if (data.relief?.slopes.length) {
        body.append(el('ul', { class: 'an-list' }, ...data.relief.slopes.map((s) => el('li', {}, `${s.name} : ${s.flat ? `presque plate sur ${fr(s.long)} m` : `pente d’environ ${fr(s.pct, s.pct < 3 ? 1 : 0)} % sur ${fr(s.long)} m, elle descend vers ${where({ at: [s.to[0] - s.from[0], s.to[1] - s.from[1]], street: null }).replace('côté ', 'le côté ')}`}.`))));
      }
      body.append(el('details', {}, el('summary', {}, 'Comment lire, et ce que le calcul ne sait pas'), ...NOTES.map((n) => el('p', {}, n)),
        el('p', {}, `Tracé plein : retrouvé dans au moins ${fr(STEADY * 100)} % de 24 calculs où les altitudes bougent de leur propre erreur. Tirets : moins souvent. Le calcul va jusqu’à 400 m de la parcelle ; ce qui vient de plus loin n’est pas compté.`)));
    }
    body.append(el('div', { class: 'an-row' }, el('button', { class: 'btn', type: 'button', onclick: stop }, 'Retirer de la maquette')));
  }
  function stop(): void {
    if (!on) return;
    on = false;
    clearTimeout(wait);
    worker?.terminate();
    worker = null;
    busy = failed = sent = '';
    data = null;
    shell.hide();
    subs.forEach((f) => f(null));
    draw();
  }
  draw();

  return Object.assign({
    id: 'eau', title: 'Où va l’eau', root, stop,
    refresh(): void {
      if (!on) return;
      clearTimeout(wait);
      // Several changes a second while a volume is dragged: one calculation when it rests.
      wait = window.setTimeout(() => { if (!closed) void start(); }, 400);
    },
    paths,
    show: () => void start(),
    onPaths(f: (p: Paths | null) => void) { subs.add(f); return () => { subs.delete(f); }; },
    withKey: shell.keyed,
    dispose(): void { closed = true; stop(); clearTimeout(wait); subs.clear(); shell.dispose(); root.remove(); },
  }, { /** For browser tests. */ state: () => ({ on, busy, failed, project, timing, a: data?.a ?? null, relief: data?.relief ?? null, sheet: shell.sheet(), read, start }) });
}
