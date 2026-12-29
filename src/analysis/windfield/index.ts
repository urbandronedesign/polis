/** « Vent entre les immeubles » in the workshop. Entry point: `createWindfield` (analysis/contract.ts). */

import { mainSectors, roseOf, SECTORS, windAt, type Rose, type WindData } from '../../data/wind';
import type { VectorField } from '../../particles/field';
import { clear, el } from '../../ui/dom';
import { uneven } from '../../volume/blocks';
import type { Pt } from '../../volume/frame';
import type { Analysis, AnalysisOptions } from '../contract';
import { createShell } from '../water/shell';
import { around } from './around';
import { CHANGE_WORDS, CHECKS, NOTES, read, streetMap, type View, type WindMap } from './map';
import { soilOf } from '../facades/site';
import { SHOWN, TERRAINS, type Job, type Terrain, type Wind } from './site';
import { LIMIT, streetWind } from './stream';
import type { Said } from './worker';

export interface WindfieldAnalysis extends Analysis {
  /**
   * For the particles (`Lent.streets` of src/particles/index.ts): wind FROM `from` degrees, `speed` m/s at 10 m in open
   * ground, around the project when there is one. Calculated on demand, kept while nothing moves.
   */
  streets(w: { from: number; speed: number }, signal: AbortSignal): Promise<VectorField>;
  /** An exported picture of the workshop, with this key under it. Unchanged when the analysis is off. */
  withKey(b: Blob | null): Promise<Blob | null>;
}
interface Pair { actuel: Wind; projet: Wind | null }
interface Ready { key: string; job: Job; terrain: Terrain; unknown: number }

/** Results kept: a table goes back and forth between a few directions. */
const KEPT = 6;
const VIEWS: [View, string][] = [['actuel', 'Aujourd’hui'], ['projet', 'Avec le projet'], ['ecart', 'Ce que le projet change']];
const fr = (v: number, d = 0) => v.toLocaleString('fr-FR', { maximumFractionDigits: d });

export function createWindfield(o: AnalysisOptions): WindfieldAnalysis {
  let closed = false;
  let on = false;
  let rose: { state: 'loading' } | { state: 'failed' } | { state: 'ok'; data: WindData; year: Rose } | null = null;
  let sector: number | null = null;
  /** What is asked; without a project only today can be shown. The model shows the project, so its wind comes first. */
  let view: View = 'projet';
  let shown: { key: string; map: WindMap } | null = null;
  let running: { stop: AbortController; share: number } | null = null;
  let failed = '';
  let stale = false;
  let wait = 0;
  let at = new Date();
  const kept = new Map<string, Promise<Pair>>();

  const shell = createShell(o, { id: 'vent-rues', read: (p: Pt) => (shown ? read(shown.map, p) : null), stop });
  const body = el('div', { class: 'an' });
  const root = el('section', {}, el('p', { class: 'eyebrow' }, 'Vent entre les immeubles'), body);

  // --- the calculation -------------------------------------------------------
  function ready(from: number): Ready | null {
    const a = around(o.now());
    if (!a) return null;
    const { prisms, project, terrain, unknown } = a;
    // Moving a volume and putting it back asks for nothing.
    const key = JSON.stringify([from, terrain, prisms.map((p) => [p.top, p.rings[0][0], p.rings.length]), project && project.length - prisms.length, project?.slice(-60)]);
    return { key, job: { prisms, project, terrain, from }, terrain, unknown };
  }
  function run(r: Ready, signal: AbortSignal, share: (v: number) => void = () => {}): Promise<Pair> {
    const known = kept.get(r.key);
    if (known) return known;
    return new Promise<Pair>((done, fail) => {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      const got: Partial<Pair> = {};
      const end = (f: () => void) => { w.terminate(); signal.removeEventListener('abort', halt); f(); };
      const halt = () => end(() => fail(new DOMException('arrêté', 'AbortError')));
      if (signal.aborted) return halt();
      signal.addEventListener('abort', halt);
      w.onerror = () => end(() => fail(new Error('calcul interrompu par le navigateur')));
      w.onmessage = ({ data }: MessageEvent<Said>) => {
        if (data.type === 'share') share(data.share);
        else if (data.type === 'wind') got[data.state] = data.wind;
        else if (data.type === 'error') end(() => fail(new Error(data.text)));
        else end(() => {
          const pair: Pair = { actuel: got.actuel!, projet: got.projet ?? null };
          kept.set(r.key, Promise.resolve(pair));
          if (kept.size > KEPT) kept.delete(kept.keys().next().value!);
          done(pair);
        });
      };
      w.postMessage(r.job);
    });
  }

  async function start(): Promise<void> {
    if (!on) { on = true; o.onStart(); }
    running?.stop.abort();
    running = null;
    failed = '';
    if (!rose || rose.state === 'failed') {
      rose = { state: 'loading' };
      draw();
      const [lon, lat] = o.frame.toLonLat([0, 0]);
      try {
        const data = await windAt(o.dossier.parcel.codeInsee, lon, lat);
        rose = { state: 'ok', data, year: roseOf(data, null) };
      } catch { rose = { state: 'failed' }; }
      if (closed || !on) return;
    }
    if (rose.state === 'loading') return;
    // Without a rose no direction may pass for the usual one: the person picks.
    sector ??= rose.state === 'ok' ? SECTORS.indexOf(mainSectors(rose.year, 1)[0].name) : null;
    if (sector === null) return draw();
    const r = ready(sector * 22.5);
    if (!r) { failed = 'Les bâtiments voisins ne sont pas encore là : réessayez dans un instant'; return draw(); }
    const name = SECTORS[sector];
    const mine = { stop: new AbortController(), share: 0 };
    running = mine;
    draw();
    try {
      const pair = await run(r, mine.stop.signal, (v) => { mine.share = v; bar(v); });
      if (closed || running !== mine) return;
      running = null;
      // The site or the project may have moved during the calculation.
      stale = ready(r.job.from)?.key !== r.key;
      at = new Date();
      const d = rose.state === 'ok' ? rose.data : null;
      shown = { key: r.key, map: { view: 'actuel', ...pair, name, from: r.job.from, terrain: r.terrain, unknown: r.unknown, rose: d && `${d.source}, ${d.period}` } };
      paint();
    } catch (e) {
      if (closed || running !== mine) return;
      running = null;
      if ((e as Error).name !== 'AbortError') failed = `Calcul non abouti (${(e as Error).message})`;
      draw();
    }
  }
  function paint(): void {
    if (shown) shown.map = { ...shown.map, view: shown.map.projet ? view : 'actuel' };
    const g = shown && soilOf(o.now(), shown.map.view === 'projet');
    if (on && shown && g) {
      shell.show({ map: streetMap, data: shown.map, at, around: null, warn: `${stale ? 'Le site ou le projet a changé depuis ce calcul. ' : ''}${shown.map.projet && view === 'actuel' ? 'Le volume dessiné n’est pas compté. ' : ''}${view !== 'actuel' && shown.map.projet && uneven(o.now().blocks) ? 'Calcul sur un terrain plat : chaque volume y est compté depuis son propre sol, sans les murs ni les marches entre plateformes. ' : ''}${LIMIT}` }, g);
    } else if (on && shown) failed = 'La maquette n’a pas encore son terrain : réessayez dans un instant';
    draw();
  }

  // --- panel -----------------------------------------------------------------
  let gauge: HTMLProgressElement | null = null;
  const bar = (v: number) => { if (gauge) gauge.value = v; };
  function pick(k: number): void {
    if (k === sector && shown?.map.from === k * 22.5 && !stale && !running) return;
    sector = k;
    void start();
  }
  function directions(): HTMLElement[] {
    const year = rose?.state === 'ok' ? rose.year : null;
    const main = year ? mainSectors(year, 4).filter((s) => s.share > 0).map((s) => SECTORS.indexOf(s.name)) : [];
    const label = (k: number) => `${SECTORS[k]}${year ? ` · ${fr(year.sectors[k].share)} %` : ''}`;
    const other = el('select', { class: 'inp', 'aria-label': 'Autre direction du vent', onchange: () => { if (other.value) pick(+other.value); } },
      el('option', { value: '' }, 'Autre direction…'), ...SECTORS.map((_, k) => el('option', { value: String(k), selected: k === sector && !main.includes(k) }, `Vent de ${label(k)}`)));
    return [
      el('div', { class: 'an-row', role: 'group', 'aria-label': 'Direction d’où vient le vent' }, el('span', { class: 'muted' }, 'Vent de'),
        ...main.map((k) => el('button', { class: `chip${k === sector ? ' on' : ''}`, type: 'button', 'aria-pressed': String(k === sector), onclick: () => pick(k) }, label(k)))),
      other,
      ...(rose?.state === 'ok' ? [el('p', { class: 'srcline' }, `Part du temps dans l’année. ${rose.data.source}, ${rose.data.period}.`)]
        : [el('p', { class: 'srcline' }, 'Rose des vents non récupérée : choisissez une direction, sans savoir si elle est fréquente ici. ', el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Réessayer'))]),
    ];
  }
  function draw(): void {
    clear(body);
    gauge = null;
    if (!on) {
      body.append(el('p', { class: 'srcline' }, `Où le vent accélère et où il est freiné, par grandes zones, à moins de ${SHOWN} m de la parcelle. ${LIMIT}`),
        el('div', { class: 'an-row' }, el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Calculer le vent dans les rues')));
      return;
    }
    if (rose?.state === 'loading') body.append(el('p', { class: 'srcline', role: 'status' }, 'Rose des vents : chargement…')); else body.append(...directions());
    if (running) {
      gauge = el('progress', { max: 1, value: running.share, 'aria-label': 'Avancement du calcul' }) as HTMLProgressElement;
      body.append(el('p', { class: 'srcline', role: 'status' }, 'Calcul du vent : une dizaine de secondes, plus sur un ordinateur occupé.'), gauge,
        el('div', { class: 'an-row' }, el('button', { class: 'btn', type: 'button', onclick: () => running?.stop.abort() }, 'Arrêter le calcul')));
    }
    if (failed) body.append(el('div', { class: 'missing', role: 'alert' }, `${failed}. `, el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Réessayer')));
    if (shown && !running && stale) body.append(el('div', { class: 'missing', role: 'status' }, 'Le site ou le projet a changé : cette carte n’est plus à jour. ', el('button', { class: 'btn', type: 'button', onclick: () => void start() }, 'Recalculer')));
    if (shown && !running) {
      if (shown.map.projet) {
        body.append(el('div', { class: 'an-row', role: 'group', 'aria-label': 'État montré' }, ...VIEWS.map(([v, text]) =>
          el('button', { class: `chip${v === view ? ' on' : ''}`, type: 'button', 'aria-pressed': String(v === view), onclick: () => { view = v; paint(); } }, text))));
      }
      if (shown.map.projet && view === 'actuel') body.append(el('p', { class: 'srcline' }, 'Site d’aujourd’hui : le volume bleu dessiné n’est pas compté.'));
      if (shown.map.view === 'ecart') body.append(el('p', { class: 'srcline' }, CHANGE_WORDS));
      body.append(el('details', {}, el('summary', {}, 'Comment lire, et ce que le calcul ne sait pas'), ...[...CHECKS, ...NOTES].map((n) => el('p', {}, n)),
        el('p', {}, `Vent d’arrivée : ${TERRAINS[shown.map.terrain].name}, d’après les bâtiments autour (catégories de l’Eurocode 1).${shown.map.unknown ? ` Bâtiments sans hauteur connue, non comptés : ${fr(shown.map.unknown)}.` : ''}`)));
    }
    body.append(el('div', { class: 'an-row' }, el('button', { class: 'btn', type: 'button', onclick: stop }, 'Retirer de la maquette')));
  }
  function stop(): void {
    if (!on) return;
    on = false;
    running?.stop.abort();
    running = shown = null;
    failed = '';
    stale = false;
    shell.hide();
    draw();
  }
  draw();

  return Object.assign({
    id: 'vent-rues', title: 'Vent entre les immeubles', root, stop,
    /** Ten seconds of the whole computer at each move would be too much: the person asks again. */
    refresh(): void {
      clearTimeout(wait);
      if (!on || !shown) return;
      // Called at each image while a volume is dragged: looked at once it rests.
      wait = window.setTimeout(() => {
        if (closed || !on || !shown) return;
        const was = stale;
        stale = ready(shown.map.from)?.key !== shown.key;
        // The key under the views says it too: it goes with a saved picture.
        if (was !== stale) paint();
      }, 300);
    },
    async streets(w: { from: number; speed: number }, signal: AbortSignal): Promise<VectorField> {
      const r = ready(w.from);
      if (!r) throw new Error('les bâtiments voisins ne sont pas encore là');
      const pair = await run(r, signal);
      const n = o.now();
      return streetWind(pair.projet ?? pair.actuel, w.speed, soilOf(n, !!pair.projet), n.baseZ, `Calcul de Polis ${pair.projet ? 'avec le projet' : 'sur le site d’aujourd’hui'}, bâtiments IGN BD TOPO`);
    },
    withKey: shell.keyed,
    dispose(): void { closed = true; clearTimeout(wait); stop(); kept.clear(); shell.dispose(); root.remove(); },
  }, { /** For browser tests. */ state: () => ({ on, running: running?.share ?? null, failed, stale, view, sector, shown, sheet: shell.sheet(), read: shell.read, start }) });
}
