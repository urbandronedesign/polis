/**
 * « Flux animés » in the workshop: the wind above the roofs, the vehicles of the public transport, those counted in the streets and the rain water,
 * as moving particles over the 3D view, with their key. Follows src/analysis/contract.ts. Only what truly flows is here.
 */

import './particles.css';
import type { Analysis, AnalysisOptions } from '../analysis/contract';
import { NotCovered } from '../context/theme';
import { SECTORS, SEASONS, type Rose } from '../data/wind';
import { PARTS } from '../simulation/hour';
import type { WeatherInfo } from '../simulation/weather';
import type { WeatherAnswer, WeatherReady } from '../simulation/weather.worker';
import { unpack } from '../simulation/weather';
import { clear, el } from '../ui/dom';
import { seasonChips } from '../ui/wind';
import { every, hourText, HOURS, rate, REACH } from '../volume/transit-data';
import { topOf } from '../volume/blocks';
import { riseOf } from '../volume/pitch';
import { groundAt, HALF, type Ground, type Site3D } from '../volume/site3d';
import { arrowMesh, dropArrows, fieldArrows, paceAt, pathArrows, type Arrow, type Pace } from './arrows';
import { ranked, roseFor, towards, turnAt, type Part, type Which } from './breeze';
import { createStream, type Stream } from './engine';
import type { Credit, Paths, VectorField } from './field';
import { classNames, groundOf, RAMP, screen } from './ink';
import { withKey, type Key } from './picture';
import { DAYS, loadRoads, monthsText, ROAD_LIMITS, ROAD_NAMES, ROAD_RAMP, ROAD_SPEED, roadClass, roadPaths, WAYS, type RoadCounts } from './roads';
import { airAbove, skylineOf, windOver, type Skyline, type Solid } from './skyline';
import { scaleFor, Swarm, Traffic, type Trails } from './trails';
import { lifter, loadService, SPEED, vehiclePaths, type Service } from './vehicles';

export type FlowId = 'vent' | 'transports' | 'routes' | 'eau';

/** What other parts of the workshop may lend. Each is optional: what is not lent is not offered. */
export interface Lent {
  /** The transport lines of the 3D view (volume/transit.ts): shown under the vehicles, put back as they were afterwards. */
  lines?: { readonly on: boolean; set(want: boolean): void };
  /** The analysis « Où va l'eau » (src/analysis/water). The drops run over its map, so they do not ask it to stop. */
  water?: { paths(): Paths | null; onPaths(f: (p: Paths | null) => void): () => void; /** Shows its map, so that the drops have ways to follow; the other parts must let the flows go on. */ show?(): void; stop?(): void };
  /** Wind between the buildings (src/analysis/windfield) for a wind FROM `from` degrees at `speed` m/s above the roofs. */
  streets?: (w: { from: number; speed: number }, signal: AbortSignal) => Promise<VectorField>;
}

export interface Flows extends Analysis {
  readonly shown: FlowId | null;
  /** Shows one flow, or none. */
  set(id: FlowId | null): void;
  /** Before a picture of the view: the particles give way to still arrows. Call what it returns when the picture is made. */
  pose(): () => void;
  /** Adds the key of the flow under a saved picture; gives it back untouched when nothing is shown. */
  withKey(blob: Blob | null): Promise<Blob | null>;
  /** For browser tests. */
  state(): Record<string, unknown>;
}

const NAMES: Record<FlowId, string> = { vent: 'Vent', transports: 'Passages des transports', routes: 'Véhicules comptés', eau: 'Eau de pluie' };
/** Seconds of the data shown in one second; the first is chosen at the start. */
const SPEEDS: Record<FlowId, [number, number, number]> = { vent: [5, 1, 20], transports: [20, 5, 60], routes: [20, 5, 60], eau: [5, 1, 20] };
/** Seconds of travel in a trail. */
const TRAIL: Record<FlowId, number> = { vent: 4, transports: 8, routes: 5, eau: 3 };
/** Drawn at once: more would hide the model. The engine itself keeps up with 10 000 (Iris Xe). */
const MANY = { few: 2000, many: 6000 };
const DROPS = 700;
const WHITE = '#ffffff';
const KIND = { fer: 'Train', metro: 'Métro', tram: 'Tram', autre: 'Ligne', bus: 'Bus' };
/** Height (m) given to drops, which their maker lays exactly on the ground. */
const OVER_GROUND = 0.8;

const PLAY = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5z"/></svg>';
const PAUSE = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>';
const fr = (v: number, d = 1) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const why = (e: unknown): string => {
  const x = e as Error;
  return x.name === 'TimeoutError' ? 'le service ne répond pas' : x instanceof TypeError ? 'connexion impossible' : x.message;
};

export function createFlows(o: AnalysisOptions, lent: Lent = {}): Flows {
  const { codeInsee } = o.dossier.parcel;
  const inParis = codeInsee.startsWith('75');
  const [lon, lat] = o.frame.toLonLat([0, 0]);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  let closed = false;
  let shown: FlowId | null = null;
  let run = 0;
  let stream: Stream | null = null;
  let arrows: ReturnType<typeof arrowMesh> | null = null;
  let posing = false;
  /** Key of the still arrows of the last pose: the picture is given its key after the particles have come back. */
  let posed: Key | null = null;
  /** Size of the arrows, from how far one looks. */
  let pace: Pace = paceAt(0);
  /** The graphics card refused the second canvas: arrows instead, and it is said. */
  let refused = false;
  /** Asked for by the reader: arrows that do not move. */
  let fixed = false;
  let again = 0;
  /** What is on screen, whichever form it has. */
  let now: { still: (p: Pace) => Arrow[]; tint?: (path: number) => string; trails: () => Trails; look: Parameters<Stream['use']>[1]; key: () => Key } | null = null;
  let status: { text: string; bad?: boolean; retry?: () => void; /** Written on the button instead of « Réessayer ». */ act?: string } | null = null;
  let many: keyof typeof MANY = 'few';
  const speeds = { vent: SPEEDS.vent[0], transports: SPEEDS.transports[0], routes: SPEEDS.routes[0], eau: SPEEDS.eau[0] };

  // --- panel -----------------------------------------------------------------
  const pick = Object.fromEntries((['vent', 'transports', 'routes', ...(lent.water ? ['eau'] as const : [])] as FlowId[]).map((id) =>
    [id, el('button', { class: 'chip', type: 'button', 'aria-pressed': 'false', onclick: () => set(shown === id ? null : id) }, NAMES[id])])) as Partial<Record<FlowId, HTMLElement>>;
  const said = el('div', { role: 'status' });
  const box = el('div', { class: 'pt-box' });
  const root = el('section', { class: 'pt' }, el('h3', { class: 'eyebrow' }, 'Flux animés'),
    el('div', { class: 'pt-chips', role: 'group', 'aria-label': 'Flux à montrer dans la 3D' }, ...Object.values(pick)), said, box);
  const strip = el('div', { class: 'vw-legend pt-key', hidden: true, role: 'group', 'aria-label': 'Légende du flux animé' });
  o.views.append(strip);

  function tell(next: typeof status): void {
    status = next;
    said.replaceChildren(...(next ? [el('p', { class: next.bad ? 'missing' : 'srcline' }, next.text), ...(next.retry ? [el('button', { class: 'btn', type: 'button', onclick: next.retry }, next.act ?? 'Réessayer')] : [])] : []));
  }

  // --- showing ---------------------------------------------------------------
  const still = () => calm.matches || refused || fixed;
  function dropStill(): void {
    if (!arrows) return;
    dropArrows(arrows);
    arrows = null;
  }
  const paceNow = () => paceAt(o.stage.camera.position.distanceTo(o.stage.orbit.target));
  function putStill(): void {
    dropStill();
    if (!now) return;
    pace = paceNow();
    arrows = arrowMesh(now.still(pace), o.stage.datum() - (now.look.lift ?? 0), groundOf(o.stage.scene), now.tint);
    o.stage.scene.add(arrows);
  }
  function put(): void {
    if (!shown || !now) return;
    if (still()) {
      stream?.dispose();
      stream = null;
      putStill();
      o.stage.render();
    } else {
      dropStill();
      try {
        stream ??= createStream(o.stage, () => { refused = true; put(); });
      } catch {
        refused = true;
        return put();
      }
      stream.speed = speeds[shown];
      stream.use(now.trails(), now.look);
    }
    drawKey();
  }
  // Nearer or farther, the arrows would be giants or dust: they are laid again, and the key says for how many seconds.
  const near = o.stage.onDraw(() => {
    if (!arrows || posing || paceNow().gap === pace.gap) return;
    putStill();
    o.stage.render();
    drawKey();
  });
  /** Back to the model as it was. */
  function empty(): void {
    now = null;
    stream?.dispose();
    stream = null;
    if (arrows) { dropStill(); o.stage.render(); }
    strip.hidden = true;
    clear(strip);
  }

  /** Moving or still: the wind's own choices depend on it. */
  function reform(): void {
    if (!now) return;
    if (shown === 'vent') showWind(); else put();
  }

  // --- key under the views ---------------------------------------------------
  let sub: HTMLElement | null = null;
  function drawKey(): void {
    clear(strip);
    strip.hidden = !now;
    if (!now || !shown) return;
    const id = shown;
    const k = now.key();
    sub = el('span', {}, k.sub);
    strip.append(el('div', { class: 'pt-title' }, el('strong', {}, k.title), sub));
    if (k.rows.length) strip.append(el('ul', { class: 'pt-rows' }, ...k.rows.map((r) => el('li', {}, el('i', { style: `background:${r.colour};height:${r.width}px` }), r.label))));
    const tools = el('div', { class: 'pt-tools' });
    strip.append(tools);
    // Nothing to choose when the computer, or the graphics card, has already chosen.
    if (!calm.matches && !refused) {
      tools.append(el('div', { class: 'pt-chips', role: 'group', 'aria-label': 'Forme du flux' }, ...([[false, 'Animé'], [true, 'Flèches fixes']] as const).map(([v, label]) =>
        el('button', { class: `chip${fixed === v ? ' on' : ''}`, type: 'button', 'aria-pressed': String(fixed === v), onclick: () => { if (fixed === v) return; fixed = v; reform(); } }, label))));
    }
    if (!still()) {
      const pause = el('button', { class: 'btn pt-pause', type: 'button', onclick: () => { stream?.pause(!stream.paused); mark(); } });
      const mark = () => { pause.innerHTML = stream?.paused ? `${PLAY}<span>Reprendre</span>` : `${PAUSE}<span>Pause</span>`; };
      mark();
      tools.append(pause, el('div', { class: 'pt-chips', role: 'group', 'aria-label': 'Vitesse du temps' }, el('span', {}, 'Temps'),
        ...[...SPEEDS[id]].sort((a, b) => a - b).map((v) => el('button', { class: `chip${speeds[id] === v ? ' on' : ''}`, type: 'button', 'aria-pressed': String(speeds[id] === v),
          'aria-label': v === 1 ? 'Temps réel' : `Temps accéléré ${v} fois`, onclick: () => { speeds[id] = v; if (stream) stream.speed = v; drawKey(); } }, v === 1 ? 'réel' : `× ${v}`))));
    }
    // Always in sight: where the values come from, and the one thing not to believe.
    strip.append(el('p', { class: 'pt-foot' }, `${howRead(id)}${k.warn} ${k.source}`),
      el('details', { class: 'pt-foot' }, el('summary', {}, 'À savoir'), ...k.notes.map((n) => el('p', {}, n))));
  }
  const howRead = (id: FlowId): string => (still()
    ? (refused ? 'Flèches fixes : la carte graphique n’a pas pu animer. ' : calm.matches ? 'Flèches fixes : votre ordinateur demande moins de mouvement. ' : '')
    : `${speeds[id] === 1 ? 'Temps réel. ' : `Temps accéléré ${speeds[id]} fois. `}`);

  // --- wind ------------------------------------------------------------------
  type Meteo = { info: WeatherInfo; winds: WeatherReady['winds'] };
  let meteo: Meteo | null = null;
  let loader: Worker | null = null;
  let season: number | null = null;
  let part: Part = 'tout';
  let which: Which | null = null;
  let where: 'toits' | 'rues' = 'toits';
  let clock = 0;
  let sky: { of: Site3D; existing: boolean; line: Skyline } | null = null;
  let asked: AbortController | null = null;

  function loadWind(kind: WeatherInfo['kind']): void {
    const mine = run;
    loader?.terminate();
    tell({ text: kind === 'mesure' ? 'Lecture des mesures de Météo-France…' : 'Chargement du modèle ERA5…' });
    const w = new Worker(new URL('../simulation/weather.worker.ts', import.meta.url), { type: 'module' });
    loader = w;
    const fail = (text: string) => {
      w.terminate();
      if (loader !== w) return;
      loader = null;
      if (closed || mine !== run) return;
      tell({ text: `Vent : non récupéré (${text}).`, bad: true, retry: () => loadWind(kind) });
      drawWindBox();
    };
    w.onerror = () => fail('lecture interrompue');
    w.onmessage = ({ data }: MessageEvent<WeatherAnswer>) => {
      if ('lines' in data) { if (!closed && mine === run) tell({ text: `Lecture des mesures de Météo-France… ${data.lines.toLocaleString('fr-FR')} heures lues` }); return; }
      if ('error' in data) return fail(data.error);
      w.terminate();
      if (loader !== w) return;
      loader = null;
      const info = unpack(data.ready.bytes);
      if (!info) return fail('fichier illisible');
      const { kind: k, source, url, station, sunStation, from, to } = info;
      meteo = { info: { kind: k, source, url, station, sunStation, from, to }, winds: data.ready.winds };
      if (closed || mine !== run) return;
      tell(null);
      showWind();
    };
    const g = o.now().site?.ground;
    w.postMessage({ kind, at: { lon, lat, alt: g ? groundAt(g, [0, 0]) : null, codeInsee } });
  }

  const credit = (): Credit => {
    const { kind, source, station, from, to } = meteo!.info;
    return { kind: kind === 'mesure' ? 'mesuré' : 'modèle', source: `${source}${station ? `, station ${station.name}, à ${fr(station.km, 0)} km` : ''}, ${from}-${to}` };
  };
  /** Roofs and project as they stand now. */
  function skyline(site: Site3D): Skyline {
    const n = o.now();
    if (sky?.of !== site || sky.existing !== n.showExisting) {
      const solids: Solid[] = site.neighbours.flatMap((b) => (b.height !== null && Number.isFinite(b.groundZ) && (n.showExisting || !b.onParcel) ? [{ rings: [b.ring, ...b.holes], top: b.groundZ + b.height }] : []));
      sky = { of: site, existing: n.showExisting, line: skylineOf(solids, HALF) };
    }
    return skylineOf([...n.blocks.map((b) => ({ rings: [b.outline, ...(b.holes ?? [])], top: n.baseZ + topOf(b) + riseOf(b) })), ...n.models.map((m) => ({ rings: m.rings, top: m.top }))], HALF, sky.line);
  }
  /** Null while IGN has not answered: without the roofs, « above » has no meaning. */
  function windField(rose: Rose, k: number | null): VectorField | null {
    const n = o.now();
    if (!n.site) return null;
    const line = skyline(n.site);
    const bounds = airAbove(line, n.site.ground ? groundAt(n.site.ground, [0, 0]) : n.baseZ);
    return windOver(line, bounds, k === null ? [0, 0, 0] : towards(k, rose.sectors[k].meanMs), credit());
  }
  const sentence = (rose: Rose, k: number | null): string => (k === null
    ? `Calme (moins de 1 m/s) : ${fr(rose.calm, 0)} % du temps`
    : `Vent de ${SECTORS[k]} : ${fr(rose.sectors[k].meanMs)} m/s (${fr(rose.sectors[k].meanMs * 3.6, 0)} km/h) en moyenne, ${fr(rose.sectors[k].share, 0)} % du temps`);

  function showWind(): void {
    asked?.abort();
    asked = null;
    drawWindBox();
    if (!meteo) return;
    const rose = roseFor(meteo.winds, part, season);
    if (!rose) { empty(); return tell({ text: 'Trop d’heures manquent pour ce moment : pas de vent affiché.', bad: true }); }
    const best = ranked(rose)[0];
    // Still arrows show one wind; so does the calculation between the buildings.
    if (which === null || (which === 'tour' && (still() || where === 'rues')) || (typeof which === 'number' && !rose.sectors[which].share)) { which = best; drawWindBox(); }
    const first = () => (which === 'tour' ? turnAt(rose, clock) : which as number);
    if (where === 'rues' && lent.streets) return streets(rose, which as number);
    if (!windField(rose, first())) { empty(); return tell({ text: 'En attente des bâtiments voisins et du terrain (IGN)…' }); }
    tell(null);
    let k = first();
    let swarm: Swarm | null = null;
    now = {
      trails: () => (swarm = new Swarm(windField(rose, k)!, MANY[many], TRAIL.vent)),
      still: (p) => fieldArrows(windField(rose, k)!, p),
      look: {
        width: 1.6, spread: 0.6, spare: true,
        each(s) {
          if (which !== 'tour') return;
          clock += s;
          const next = turnAt(rose, clock);
          if (next === k) return;
          k = next;
          const f = windField(rose, k);
          if (f) swarm?.setField(f);
          if (sub) sub.textContent = now?.key().sub ?? '';
        },
      },
      key: () => windKey(credit(), sentence(rose, k), meteo!.info.kind === 'mesure' ? 'Vent de la station (mesuré), au-dessus des toits' : 'Vent d’un modèle météo, au-dessus des toits',
        'Il ne dit rien de la rue ni de la cour.',
        [`Un seul vent pour tout le site, celui ${meteo!.info.kind === 'mesure' ? 'de la station, en terrain dégagé' : 'd’un modèle météo, pour une maille d’environ 25 km'}. En vrai, les immeubles le dévient, le freinent ou l’accélèrent.`,
          ...(which === 'tour' ? ['Chaque direction reste à l’écran en proportion de sa fréquence : une minute pour toutes les heures choisies.'] : ['La vitesse est la moyenne des heures où il souffle de ce côté.'])]),
    };
    put();
  }
  function windKey(c: Credit, sub0: string, place: string, warn: string, notes: string[]): Key {
    const ramp = RAMP[groundOf(o.stage.scene)];
    const moment = `${season === null ? 'année' : SEASONS[season].toLowerCase()}, ${PARTS.find((p) => p.id === part)!.name.toLowerCase()}`;
    return {
      title: place, sub: `${sub0} · ${moment}`,
      rows: classNames.map((label, i) => ({ label, colour: ramp[i], width: 3 + 2 * i })),
      warn,
      notes: [`Couleur et épaisseur : vitesse. Longueur ${arrows ? `d’une flèche : chemin fait en ${pace.seconds} seconde${pace.seconds > 1 ? 's' : ''}` : `d’un trait : chemin fait en ${TRAIL.vent} secondes`}. Le nombre de traits ne mesure rien.`, ...notes],
      source: `Source : ${c.source}.${c.limit ? ` ${c.limit}` : ''}`,
    };
  }
  /** The calculated wind between the buildings, made elsewhere. */
  function streets(rose: Rose, k: number): void {
    const mine = run;
    const ask = new AbortController();
    asked = ask;
    // The wind shown before is not the one asked for: it goes, unless the answer is already there.
    const late = window.setTimeout(() => { if (asked === ask && mine === run) empty(); }, 150);
    ask.signal.addEventListener('abort', () => clearTimeout(late));
    const w = { from: k * 22.5, speed: rose.sectors[k].meanMs };
    tell({ text: 'Calcul du vent entre les immeubles…' });
    lent.streets!(w, ask.signal).finally(() => clearTimeout(late)).then((f) => {
      if (closed || mine !== run || ask.signal.aborted) return;
      const g = o.now().site?.ground;
      const first = new Swarm(f, MANY[many], TRAIL.vent);
      // An empty view would pass for no wind at all.
      if (!first.any()) { empty(); return tell({ text: 'Vent entre les immeubles : le calcul ne donne aucune valeur ici.', bad: true }); }
      tell(null);
      now = {
        trails: () => new Swarm(f, MANY[many], TRAIL.vent),
        // At a height where one walks.
        still: (p) => fieldArrows(f, { ...p, gap: Math.min(p.gap, 20) / 2 }, 1.5, (x, y) => (g ? groundAt(g, [x, y]) : o.now().baseZ)),
        look: { width: 1.6, spread: 0.6, spare: true },
        key: () => windKey(f, sentence(rose, k), `Vent entre les immeubles : ${f.kind}`, 'Ordre de grandeur, pas une étude de vent.', [`Vent d’entrée : ${credit().source} (${credit().kind}).`]),
      };
      put();
    }).catch((e: unknown) => {
      if (closed || mine !== run || ask.signal.aborted) return;
      empty();
      tell({ text: `Vent entre les immeubles : non calculé (${why(e)}).`, bad: true, retry: showWind });
    });
  }

  function drawWindBox(): void {
    if (shown !== 'vent') return;
    clear(box);
    if (!meteo) return;
    const chips = seasonChips((s) => { season = s; showWind(); });
    chips.mark(season);
    const parts = el('select', { class: 'inp', 'aria-label': 'Moment de la journée', onchange: () => { part = parts.value as Part; showWind(); } },
      ...PARTS.map((p) => el('option', { value: p.id, selected: p.id === part }, p.name)));
    const rose = roseFor(meteo.winds, part, season);
    box.append(chips.node, el('label', { class: 'pt-field' }, 'Moment', parts));
    if (rose) {
      const dirs = el('select', { class: 'inp', 'aria-label': 'Direction du vent', onchange: () => { which = dirs.value === 'tour' ? 'tour' : Number(dirs.value); clock = 0; showWind(); } },
        ...ranked(rose).map((k, i) => el('option', { value: k, selected: which === k }, `${SECTORS[k]}, ${fr(rose.sectors[k].share, 0)} % du temps${i ? '' : ' (le plus fréquent)'}`)),
        still() || where === 'rues' ? null : el('option', { value: 'tour', selected: which === 'tour' }, 'Toutes, l’une après l’autre'));
      box.append(el('label', { class: 'pt-field' }, 'Vient de', dirs));
    }
    if (lent.streets) {
      const at = el('select', { class: 'inp', 'aria-label': 'Où montrer le vent', onchange: () => { where = at.value as typeof where; showWind(); } },
        el('option', { value: 'toits', selected: where === 'toits' }, 'Au-dessus des toits'), el('option', { value: 'rues', selected: where === 'rues' }, 'Entre les immeubles (calcul approché)'));
      box.append(el('label', { class: 'pt-field' }, 'Où', at));
    }
    if (!still()) {
      const more = el('input', { type: 'checkbox', checked: many === 'many', onchange: () => { many = more.checked ? 'many' : 'few'; put(); } });
      box.append(el('label', { class: 'dv-check pt-check' }, more, 'Plus de traits'));
    }
    const other: WeatherInfo['kind'] = meteo.info.kind === 'mesure' ? 'modele' : 'mesure';
    if (!inParis) box.append(el('button', { class: 'btn', type: 'button', onclick: () => loadWind(other) }, other === 'mesure' ? 'Lire les mesures Météo-France (10 à 80 Mo)' : 'Prendre le modèle ERA5'));
  }

  // --- vehicles --------------------------------------------------------------
  let service: Service | null = null;
  let hour: number | null = null;
  let buses = true;
  /** The lines were off before the vehicles: they go off with them. */
  let lit = false;
  let inner: Ground | null = null;

  async function loadVehicles(): Promise<void> {
    const mine = run;
    if (lent.lines && !lent.lines.on) { lent.lines.set(true); lit = true; }
    if (!service) {
      tell({ text: 'Chargement des lignes et de leur fréquence…' });
      try {
        service = await loadService(o.frame);
      } catch (e) {
        if (closed || mine !== run) return;
        return tell(e instanceof NotCovered ? { text: `${e.message} Sans fréquence publiée, aucun véhicule n’est animé.` }
          : { text: `Passages des transports : non récupérés (${why(e)}).`, bad: true, retry: () => void loadVehicles() });
      }
      if (closed || mine !== run) return;
    }
    tell(null);
    showVehicles();
  }
  function showVehicles(): void {
    if (!service) return;
    const s = service;
    drawTransitBox();
    const n = o.now();
    inner = n.site?.ground ?? null;
    // Beyond the workshop's own ground there is nothing under them, unless the lines bring their district.
    const wide = !!lent.lines?.on;
    const { paths, silent, counted } = vehiclePaths(s.routes, s.freq, hour, wide ? REACH : HALF, lifter(inner, s.ground, n.baseZ), buses);
    if (!paths.length) {
      empty();
      return tell({ text: hour === null ? `Aucune ligne à fréquence connue ne passe à moins de ${wide ? REACH : HALF} m.` : `Aucun véhicule de ${hourText(hour)} à moins de ${wide ? REACH : HALF} m, selon l’offre publiée.` });
    }
    tell(null);
    const trails = new Traffic(paths, TRAIL.transports);
    // The colour of a line is that of its ribbon: a vehicle of the same colour would be lost on it.
    const tint = new Float32Array(3 * trails.size).fill(1);
    const rails = counted.filter((r) => r.mode !== 'bus');
    const f = s.freq;
    now = {
      trails: () => trails, still: (p) => pathArrows(paths, 3 * p.gap, p.gap), tint: () => WHITE, look: { width: 8, rim: 2, tint },
      key: () => ({
        title: 'Passages des transports (offre publiée)', sub: `${arrows ? 'Flèches blanches : sens de passage, leur nombre ne compte rien' : 'Un point blanc = un véhicule'} · en semaine, ${hour === null ? 'moyenne de 7 h à 19 h' : hourText(hour)}`,
        rows: [...rails.map((r) => ({ label: `${KIND[r.mode]} ${r.name} : ${every(rate(r, f, hour), hour)}`, colour: r.color, width: 7 })), ...(counted.length > rails.length ? [{ label: 'bus', colour: paths.find((p) => p.name === counted.find((r) => r.mode === 'bus')!.name)!.colour!, width: 7 }] : [])],
        warn: 'Le rythme est réel, la vitesse et la place des véhicules sont dessinées.',
        notes: [`Entre deux véhicules d’une ligne passe le temps publié, à l’arrêt le mieux servi du secteur, dans chaque sens. Vitesse dessinée : ${fr(SPEED * 3.6, 0)} km/h pour tous, car aucune source ouverte lue ici ne la donne. Ce n’est pas la position réelle des véhicules.`,
          'Chaque ligne est dessinée dans les deux sens, même dans une rue à sens unique, et avec le même rythme sur ses branches. Métro et trains souterrains sont posés sur le sol. Taille des points sans échelle.',
          ...(silent.length ? [`Fréquence inconnue à ce moment, sans animation : ${[...new Set(silent)].join(', ')}.`] : []),],
        source: `Source : Île-de-France Mobilités (Licence Ouverte 2.0 et ODbL)${f.service.year ? `, offre ${f.service.year}` : ''}.`,
      }),
    };
    put();
  }
  function drawTransitBox(): void {
    clear(box);
    const at = el('select', { class: 'inp', 'aria-label': 'Heure de la journée', onchange: () => { hour = at.value ? Number(at.value) : null; showVehicles(); } },
      el('option', { value: '', selected: hour === null }, 'Moyenne de 7 h à 19 h'), ...HOURS.map((h) => el('option', { value: h, selected: hour === h }, hourText(h))));
    const bus = el('input', { type: 'checkbox', checked: buses, onchange: () => { buses = bus.checked; showVehicles(); } });
    box.append(el('label', { class: 'pt-field' }, 'En semaine', at), el('label', { class: 'dv-check pt-check' }, bus, 'Avec les bus'));
  }

  // --- vehicles counted in the streets ---------------------------------------
  let roads: RoadCounts | null = null;
  let day = 0;
  let from = 8;
  let side: number | null = null;
  let under: Ground | null = null;

  async function loadStreets(): Promise<void> {
    const mine = run;
    if (!inParis) {
      return tell({ text: codeInsee.startsWith('44') ? 'Nantes Métropole publie le trafic du moment, sans historique heure par heure : aucun véhicule n’est animé.' : 'Aucun comptage heure par heure n’est lu pour cette commune : aucun véhicule n’est animé.' });
    }
    if (!roads) {
      tell({ text: 'Chargement des comptages…' });
      try {
        roads = await loadRoads();
      } catch (e) {
        if (!closed && mine === run) tell({ text: `Comptages : non lus (${why(e)}).`, bad: true, retry: () => void loadStreets() });
        return;
      }
      if (closed || mine !== run) return;
      if (!roads) return tell({ text: 'Les comptages de la Ville de Paris ne sont pas encore préparés dans Polis : aucun véhicule n’est animé.' });
    }
    tell(null);
    showStreets();
  }
  function showStreets(): void {
    if (!roads) return;
    const d = roads;
    drawStreetBox();
    const n = o.now();
    under = n.site?.ground ?? null;
    const { paths, counts, silent, counted } = roadPaths(d, o.frame, day, from, side, HALF, lifter(under, null, n.baseZ));
    const when = `${DAYS[day].toLowerCase()}, ${hourText(from)}`;
    const none = silent.length ? ` Tronçons non comptés : ${silent.join(', ')}.` : '';
    if (!paths.length) {
      empty();
      return tell({ text: !counted ? `Aucun tronçon compté à moins de ${HALF} m à ce moment. Cela ne veut pas dire « aucun véhicule ».${none}` : `Aucun véhicule compté ${side === null ? '' : `vers ${WAYS[side]} `}à moins de ${HALF} m : ${when}.` });
    }
    tell(null);
    const trails = new Traffic(paths, TRAIL.routes);
    const inks = ROAD_RAMP.map(screen);
    const tint = new Float32Array(3 * trails.size);
    trails.path.forEach((p, i) => inks[roadClass(counts[p])].toArray(tint, 3 * i));
    now = {
      trails: () => trails, still: (p) => pathArrows(paths, 1.5 * p.gap, p.gap), tint: (p) => paths[p].colour!, look: { width: 7, rim: 2, tint },
      key: () => ({
        title: 'Véhicules comptés dans les rues (mesuré)', sub: `${arrows ? 'Flèches : sens de circulation, leur nombre ne compte rien' : 'Un point = un véhicule'} · ${when}${side === null ? '' : ` · vers ${WAYS[side]}`}`,
        rows: ROAD_LIMITS.map((_, i) => ({ label: ROAD_NAMES[i], colour: ROAD_RAMP[i], width: 7 })),
        warn: 'Une rue sans point n’est pas une rue vide : elle n’est pas comptée. La vitesse est dessinée.',
        notes: [`Moyenne des comptages ${monthsText(d.months)}, par tronçon et par heure, jours fériés et vacances compris. Entre deux points passe le temps moyen entre deux véhicules ; en vrai, ils arrivent par groupes.`,
          `Vitesse dessinée : ${fr(ROAD_SPEED * 3.6, 0)} km/h pour tous, car les comptages ne la donnent pas. Le tronçon est dessiné comme la Ville le publie, souvent en ligne droite, dans son sens de circulation.`,
          'La Ville date chaque comptage à la fin de son heure : « 9 h » veut dire de 8 h à 9 h. C’est cette heure entière qui est écrite ici.',
          ...(silent.length ? [`Non comptés à ce moment, sans animation : ${silent.join(', ')}.`] : []), 'Les autres rues n’ont pas de compteur dans ces données.'],
        source: `Source : ${d.source} (${d.licence}), du ${new Date(`${d.from}T12:00:00Z`).toLocaleDateString('fr-FR')} au ${new Date(`${d.to}T12:00:00Z`).toLocaleDateString('fr-FR')}.`,
      }),
    };
    put();
  }
  function drawStreetBox(): void {
    clear(box);
    const list = (label: string, options: [string, string][], value: string, set: (v: string) => void) => {
      const s = el('select', { class: 'inp', 'aria-label': label, onchange: () => { set(s.value); showStreets(); } }, ...options.map(([v, t]) => el('option', { value: v, selected: v === value }, t)));
      return el('label', { class: 'pt-field' }, label, s);
    };
    box.append(list('Jour', DAYS.map((t, i) => [String(i), t]), String(day), (v) => { day = Number(v); }),
      list('Heure', Array.from({ length: 24 }, (_, h) => [String(h), hourText(h)]), String(from), (v) => { from = Number(v); }),
      list('Sens', [['', 'Tous les sens'], ...WAYS.map((t, i): [string, string] => [String(i), `Vers ${t}`])], side === null ? '' : String(side), (v) => { side = v ? Number(v) : null; }));
  }

  // --- water -----------------------------------------------------------------
  /** The map of the water was put on from here: it goes off with the drops. */
  let wet = false;
  function showWater(): void {
    const water = lent.water!;
    const w = water.paths();
    if (!w) {
      empty();
      return tell(water.show ? {
        text: wet ? 'Calcul du chemin de l’eau… Les gouttes partent dès qu’il est prêt.' : 'Les gouttes suivent les chemins calculés par « Où va l’eau ».',
        act: wet ? 'Relancer le calcul' : 'Calculer le chemin de l’eau',
        retry: () => { wet = true; showWater(); water.show!(); },
      } : { text: 'Affichez d’abord « Où va l’eau » : les gouttes suivent les chemins qu’elle calcule.' });
    }
    const scale = scaleFor(w, DROPS);
    if (!scale) { empty(); return tell({ text: 'Aucun écoulement à montrer ici.' }); }
    tell(null);
    const trails = new Traffic(w.paths, TRAIL.eau, scale);
    now = {
      trails: () => trails, still: (p) => pathArrows(w.paths, 1.2 * p.gap, p.gap / 2), tint: () => WHITE,
      look: { width: 5, rim: 1.5, lift: OVER_GROUND, tint: new Float32Array(3 * trails.size).fill(1) },
      key: () => ({
        title: `Eau de pluie sur le sol : ${w.kind}`, sub: arrows ? 'Flèches : sens de l’écoulement, leur nombre ne compte rien' : `Plus de gouttes = plus de ${w.unit}`, rows: [],
        warn: w.limit ?? 'Chemins tirés de la pente du sol.',
        notes: [w.speedIsDrawn ? 'La vitesse des gouttes est dessinée : elle ne se lit pas.' : `Longueur d’une goutte : chemin fait en ${TRAIL.eau} secondes.`],
        source: `Source : ${w.source}.`,
      }),
    };
    put();
  }

  // --- on and off ------------------------------------------------------------
  function off(): void {
    run++;
    clearTimeout(again);
    asked?.abort();
    asked = null;
    loader?.terminate();
    loader = null;
    shown = null;
    empty();
    tell(null);
    clear(box);
    if (lit) { lit = false; lent.lines?.set(false); }
    if (wet) { wet = false; lent.water?.stop?.(); }
    for (const b of Object.values(pick)) { b.setAttribute('aria-pressed', 'false'); b.classList.remove('on'); }
  }
  function set(id: FlowId | null): void {
    if (closed || id === shown || (id && !pick[id])) return;
    // The drops lie on the water's own map: it stays.
    if (id && id !== 'eau') o.onStart();
    off();
    if (!id) return;
    shown = id;
    refused = false;
    pick[id]!.setAttribute('aria-pressed', 'true');
    pick[id]!.classList.add('on');
    if (id === 'vent') { if (meteo) showWind(); else loadWind(inParis ? 'mesure' : 'modele'); }
    else if (id === 'transports') void loadVehicles();
    else if (id === 'routes') void loadStreets();
    else showWater();
  }
  calm.addEventListener('change', reform);
  const unwater = lent.water?.onPaths(() => { if (shown === 'eau') showWater(); });

  return {
    id: 'flux', title: 'Flux animés', root,
    get shown() { return shown; },
    set,
    stop: () => set(null),
    refresh(): void {
      if (!shown) return;
      clearTimeout(again);
      // A drag calls this many times a second.
      again = window.setTimeout(() => {
        if (closed || !shown) return;
        if (shown === 'vent') { if (meteo) showWind(); }
        else if (shown === 'routes') { if (roads && (o.now().site?.ground ?? null) !== under) showStreets(); }
        else if (shown === 'transports') { if (service && (o.now().site?.ground ?? null) !== inner) showVehicles(); else if (arrows) { putStill(); o.stage.render(); } }
      }, 250);
    },
    pose(): () => void {
      posed = null;
      if (!now || posing || still()) return () => {};
      posing = true;
      stream?.show(false);
      putStill();
      posed = now.key();
      return () => {
        posing = false;
        if (!still()) dropStill();
        stream?.show(true);
        o.stage.render();
      };
    },
    withKey(blob) {
      const k = posed ?? now?.key();
      posed = null;
      return blob && k ? withKey(blob, k) : Promise.resolve(blob);
    },
    state: () => ({ shown, status: status?.text ?? null, still: !!arrows, arrows: arrows ? (arrows.children[0] as unknown as { count: number }).count : 0, stream: stream?.state() ?? null, paused: stream?.paused ?? null, which, season, part, key: now?.key() ?? null }),
    dispose(): void {
      if (closed) return;
      off();
      closed = true;
      near();
      calm.removeEventListener('change', reform);
      unwater?.();
      root.remove();
      strip.remove();
    },
  };
}
