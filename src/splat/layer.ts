/** Panel section of the workshop: open a Gaussian splat scan of the site, place it, crop it. Something to look at, never to measure. */

import * as THREE from 'three';
import './splat.css';
import { deliberate } from '../ui/deliberate';
import { el } from '../ui/dom';
import type { Pt } from '../volume/frame';
import type { Stage3D } from '../volume/scene3d';
import { groundAt, type Ground, type Neighbour } from '../volume/site3d';
import { checkScan } from './check';
import { MAX_CROPS, MAX_POINTS, pack, shownBy, wrong, type Crop } from './crops';
import { ScanError, type Loaded, type SplatEngine } from './engine';
import { createHandles, type Mode } from './handles';
import { builtCells, extentOf, firstScale, guessUp, isSure, motion, oddSize, placed, scaleFor, SCALE, settle, showsBuilding, UPS, type Place, type Up, type V3 } from './place';
import { createPlanCrops, type PlanView } from './plan-crops';
import { createQuality } from './quality';
import { LEVELS, storeAside, storedAside, storedScan, storeScan, type Level, type SavedScan } from './saved';

export interface ScanOptions {
  stage: Stage3D;
  plan: PlanView;
  /** The drawn piece of the parcel, workshop metres. */
  parcel: Pt[];
  parcelId: string;
  /** Asked each time: it arrives after the workshop opens. */
  ground: () => Ground | null;
  /** Makes the plan visible, to draw a crop on it. */
  showPlan(): void;
  /** `hides` now answers differently: draw the neighbours again. */
  onHide(): void;
  /** While points are taken on the scan or a crop is drawn, a click draws nothing, picks nothing, and removes no building. */
  onAim(why: 'point' | 'crop', on: boolean): void;
  /** The project's own undo: Ctrl+Z goes to whichever was changed last. `state` is a new object after each change. */
  project: { state(): unknown; canUndo(): boolean; canRedo(): boolean; active(): boolean };
}

export const SCAN_NOTE = 'Scan placé à la main : pour regarder, pas pour mesurer.';
const FILES = /\.(ply|sog|webp|json)$/i;
const fr = (v: number, d = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const splatsText = (n: number) => (n >= 1e6 ? `${fr(n / 1e6, 1)} M` : `${fr(Math.round(n / 1000))} 000`.replace(/^0 000$/, 'moins de 1 000'));
const MODES: [Mode, string][] = [['move', 'Déplacer'], ['turn', 'Tourner'], ['scale', 'Échelle']];
const STEPS = 100;

/** `mark`: the project as it was when the step was made. */
interface Step { place: Place; crops: Crop[]; mark: unknown }
interface Kept { scan: SavedScan; files: File[] | null }
interface Shown { loaded: Loaded; name: string; files: File[] }
/** Splats above which opening takes about a minute on a school laptop. */
const LONG = 2_000_000;

/** SHA-256 of a file, out of the page's own thread. */
function hashOf(file: Blob, signal: AbortSignal): Promise<string> {
  return new Promise((yes, no) => {
    const w = new Worker(new URL('./hash.worker.ts', import.meta.url), { type: 'module' });
    const end = () => w.terminate();
    w.onmessage = (e: MessageEvent<string | null>) => { end(); if (e.data) yes(e.data); else no(new ScanError('Ce fichier n’a pas pu être lu.')); };
    w.onerror = () => { end(); no(new ScanError('Ce fichier n’a pas pu être lu.')); };
    signal.addEventListener('abort', () => { end(); no(new DOMException('cancelled', 'AbortError')); }, { once: true });
    w.postMessage(file);
  });
}
/** A parcel's outline with no more corners than a crop may have: the ones that change it least go first. */
export function thin(ring: Pt[], max = MAX_POINTS): Pt[] {
  const r = [...ring];
  while (r.length > max) {
    let [least, at] = [Infinity, 0];
    r.forEach((p, i) => {
      const [a, b] = [r[(i + r.length - 1) % r.length], r[(i + 1) % r.length]];
      const area = Math.abs((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
      if (area < least) [least, at] = [area, i];
    });
    r.splice(at, 1);
  }
  return r;
}

export function scanSection({ stage, plan, parcel, parcelId, ground, showPlan, onHide, onAim, project }: ScanOptions) {
  const abort = new AbortController();
  let engine: SplatEngine | null = null;
  let running: AbortController | null = null;
  let closed = false;
  let scan: SavedScan | null = storedScan(parcelId);
  let shown: Shown | null = null;
  /** Another file was given for a scan that waits for its own. */
  let other: File[] | null = null;
  /** Taken away or started again from zero a moment ago, and its file if it was open. */
  let removed: Kept | null = null;
  /** Of this PC, when a project made without them was opened here. */
  let aside = storedAside(parcelId);
  /** The height found is not to be trusted, or nobody could check it. */
  let doubt = '';
  let picked: number | null = null;
  let mode: Mode | null = null;
  /** The height was found without IGN's ground, and nobody has touched it. */
  let fresh = false;
  let past: Step[] = [];
  let ahead: Step[] = [];
  let before: Step | null = null;
  const quality = createQuality(scan?.level ?? 'auto');

  // --- file -------------------------------------------------------------------
  const picker = el('input', { type: 'file', accept: '.ply,.sog,.json,.webp', multiple: true, hidden: true, onchange: () => {
    const files = [...(picker.files ?? [])];
    picker.value = '';
    if (files.length) void open(files);
  } });
  const choose = el('button', { class: 'btn', type: 'button', 'aria-describedby': 'sc-formats', onclick: () => (running ? running.abort() : picker.click()) });
  const bar = el('progress', { max: 1, hidden: true, 'aria-label': 'Lecture du scan' });
  const status = el('p', { class: 'srcline', role: 'status' });
  const slow = el('p', { class: 'missing', hidden: true });
  const error = el('p', { class: 'vw-alert', role: 'alert', hidden: true });
  const zone = el('div', { class: 'sc-drop' }, choose, picker, bar,
    el('p', { class: 'srcline', id: 'sc-formats' }, '.ply ou .sog de splats gaussiens. Ou déposez le fichier ici ou sur la vue 3D. Il reste sur cet ordinateur.'), slow);
  const body = el('div', { class: 'sc-body' });
  const root = el('section', { class: 'sc' }, el('p', { class: 'eyebrow' }, 'Scan 3D (splats gaussiens)'), zone, status, error, body);
  const fail = (text: string) => { error.textContent = text; error.hidden = !text; };
  const idle = () => {
    choose.textContent = running ? 'Annuler la lecture' : shown ? 'Ouvrir un autre scan…' : scan ? 'Retrouver le fichier…' : 'Ouvrir un scan…';
    bar.hidden = !running;
    if (!running) slow.hidden = true;
    zone.toggleAttribute('aria-busy', !!running);
  };

  const holds = (e: DragEvent) => !!e.dataTransfer?.types.includes('Files');
  const over = (e: DragEvent) => { if (holds(e)) { e.preventDefault(); zone.classList.add('on'); } };
  const out = () => zone.classList.remove('on');
  const drop = (e: DragEvent) => {
    out();
    const files = [...(e.dataTransfer?.files ?? [])];
    // A Rhino or Blender model dropped on the 3D view is for the section beside this one.
    if (!files.length || (e.currentTarget !== root && !files.every((f) => FILES.test(f.name)))) return;
    e.preventDefault();
    e.stopPropagation();
    void open(files);
  };
  for (const t of [root, stage.host]) {
    t.addEventListener('dragover', over, { signal: abort.signal });
    t.addEventListener('dragleave', out, { signal: abort.signal });
    t.addEventListener('drop', drop, { signal: abort.signal, capture: true });
  }

  /** `anew`: forget what was remembered and start with this file. `trust`: another file in the same place. */
  async function open(files: File[], how: 'ask' | 'anew' | 'trust' = 'ask'): Promise<void> {
    if (running) return fail('Un scan est déjà en cours de lecture.');
    fail('');
    other = null;
    const stop = (running = new AbortController());
    idle();
    draw();
    /** The file that stands for the scan: meta.json when a SOG is in separate files. */
    const main = files.find((f) => f.name.toLowerCase() === 'meta.json') ?? files[0];
    const waiting = !shown && scan && how !== 'anew' ? scan : null;
    try {
      status.textContent = 'Vérification du fichier…';
      bar.removeAttribute('value');
      const checked = await checkScan(files);
      if (stop.signal.aborted) throw new DOMException('cancelled', 'AbortError');
      const heavy = checked.count > LONG;
      slow.hidden = !heavy;
      if (heavy) slow.textContent = `Grand scan (${splatsText(checked.count)} splats) : l’ouverture prend une minute environ. La prochaine fois, réduisez-le ou enregistrez-le en .sog avec 0 ou 1 bande d’harmoniques (SH).`;
      // Its fingerprint first when it must be the one we remember; else while the scan is being read.
      const hash = hashOf(main, stop.signal);
      hash.catch(() => {});
      if (waiting && how === 'ask' && (main.size !== waiting.file.size || (await hash) !== waiting.file.sha256)) {
        other = files;
        status.textContent = '';
        return;
      }
      engine ??= (await import('./spark')).createSparkEngine(stage);
      if (closed || stop.signal.aborted) throw new DOMException('cancelled', 'AbortError');
      engine.onTime = (ms) => { if (quality.time(ms)) applyLooks(); };
      const loaded = await engine.load(checked, (step, done) => {
        status.textContent = step === 'read' ? `Lecture : ${splatsText(checked.count)} splats` : 'Calcul des niveaux de détail… Quelques dizaines de secondes pour un grand scan.';
        if (step === 'read') bar.value = done; else bar.removeAttribute('value');
      }, stop.signal);
      if (closed) return;
      const sha256 = await hash;
      if (closed) return;
      const file = { name: main.name, size: main.size, sha256 };
      if (!waiting && scan) removed = { scan, files: shown?.files ?? null };
      shown = { loaded, name: main.name, files };
      doubt = '';
      if (waiting) scan = { ...waiting, file };
      else {
        const g = ground();
        scan = {
          file, source: '', date: '', place: firstPlace(loaded.sample),
          // Crops belong to the site: a better scan of the same place keeps them.
          crops: how === 'anew' ? [] : (scan?.crops ?? []), visible: true, opacity: 1, level: scan?.level ?? 'auto', hideBlocks: scan?.hideBlocks ?? false,
        };
        fresh = !g;
        if (g) scan.place = trusted(scan.place) ?? scan.place;
      }
      past = [];
      ahead = [];
      quality.set(scan.level);
      applyLooks();
      engine.opacity(scan.opacity);
      engine.show(scan.visible);
      apply();
      save();
      status.textContent = '';
      if (how === 'ask' && waiting) status.textContent = 'Fichier reconnu : placement et découpes retrouvés.';
    } catch (e) {
      if (closed) return;
      status.textContent = '';
      if (stop.signal.aborted) status.textContent = 'Lecture annulée.';
      else {
        fail(e instanceof ScanError ? e.message : 'Ce scan n’a pas pu être ouvert.');
        if (!(e instanceof ScanError)) console.error(e);
      }
    } finally {
      // Also ends a fingerprint still being computed after a refusal.
      stop.abort();
      running = null;
      if (!closed) { idle(); draw(); }
    }
  }

  // --- state --------------------------------------------------------------------
  function save(): void {
    if (scan && !storeScan(parcelId, scan)) fail('Placement non enregistré : la mémoire du navigateur est pleine.');
  }
  function applyLooks(): void {
    const { moving, still } = quality.looks();
    engine?.looks(moving, still);
  }
  function sceneMatrix(p: Place): THREE.Matrix4 {
    const { m: [x, y, z], from, to } = motion(p);
    const at = (r: V3, t: number) => t - r[0] * from[0] - r[1] * from[1] - r[2] * from[2];
    return new THREE.Matrix4().set(x[0], x[1], x[2], at(x, to[0]), z[0], z[1], z[2], at(z, to[2]) - stage.datum(), -y[0], -y[1], -y[2], -at(y, to[1]), 0, 0, 0, 1);
  }
  /** Place and crops as they are now, on screen. */
  function apply(): void {
    if (!scan || !shown || !engine) return;
    engine.place(sceneMatrix(scan.place));
    engine.crop(pack(scan.crops, stage.datum()));
    rehide();
  }
  let ends: [number, number] = [0, 10];
  let cells: Set<string> | null = null;
  let hidden = '';
  function rehide(): void {
    cells = null;
    if (scan && shown) {
      const points = placed(shown.loaded.sample, motion(scan.place));
      const zs = points.filter((_, i) => i % 3 === 2).sort();
      ends = [zs[Math.floor(zs.length * 0.02)], zs[Math.floor(zs.length * 0.98)]];
      if (scan.hideBlocks && scan.visible) {
        const left: number[] = [];
        for (let i = 0; i < points.length; i += 3) if (shownBy(scan.crops, [points[i], points[i + 1]], points[i + 2]) > 0) left.push(points[i], points[i + 1], points[i + 2]);
        cells = builtCells(new Float32Array(left), ground(), scan.place.z);
      }
    }
    const now = cells ? [...cells].sort().join() : '';
    if (now === hidden) return;
    hidden = now;
    onHide();
  }
  function settled(p: Place): { place: Place; sure: boolean } | null {
    const g = ground();
    const found = g && shown && settle(placed(shown.loaded.sample, motion(p)), g);
    return found ? { place: { ...p, z: p.z + found.dz }, sure: isSure(found) } : null;
  }
  /** For a height nobody asked for: only when the scan's ground is clear. Otherwise its foot stays on IGN's ground, and that is said. */
  function trusted(p: Place): Place | null {
    const found = settled(p);
    doubt = found?.sure ? '' : 'Hauteur incertaine, vérifiez : le sol du scan n’est pas net. Comparez le pied des murs avec les blocs, puis réglez « Pied du scan ».';
    return found?.sure ? found.place : null;
  }

  /** Changes seen at once; `done` then makes them one step to undo. */
  function live(next: { place?: Partial<Place>; crops?: Crop[] }): void {
    if (!scan) return;
    before ??= { place: scan.place, crops: scan.crops, mark: project.state() };
    fresh = false;
    if (next.place?.z !== undefined) doubt = '';
    if (next.place && engine && shown) {
      scan.place = { ...scan.place, ...next.place };
      engine.place(sceneMatrix(scan.place));
    }
    if (next.crops) {
      scan.crops = next.crops;
      engine?.crop(pack(scan.crops, stage.datum()));
    }
    syncs.forEach((f) => f());
    syncCrop();
    planCrops.draw();
    handles.draw();
  }
  function done(): void {
    if (!before || !scan) return;
    past = [...past, before].slice(-STEPS);
    before = null;
    ahead = [];
    rehide();
    save();
    handles.letGo();
    syncs.forEach((f) => f());
    syncCrop();
  }
  const change = (next: { place?: Partial<Place>; crops?: Crop[] }) => { live(next); done(); };
  function step(from: 'past' | 'ahead'): void {
    const list = from === 'past' ? past : ahead;
    const to = list.pop();
    if (!to || !scan) return;
    (from === 'past' ? ahead : past).push({ place: scan.place, crops: scan.crops, mark: project.state() });
    scan = { ...scan, place: to.place, crops: to.crops };
    if (!scan.crops.some((c) => c.id === picked)) picked = null;
    apply();
    save();
    drawCrops();
    syncs.forEach((f) => f());
    syncCrop();
    planCrops.draw();
    handles.draw();
  }

  // --- handles on the 3D view, crops on the plan ----------------------------------
  const handles = createHandles(stage, {
    place: () => scan!.place,
    live: (place) => live({ place }),
    height: (which, z) => setCrop({ [which]: Math.round(z * 100) / 100 }, false),
    done,
  });
  const [side] = parcel.map((p, i) => { const q = parcel[(i + 1) % parcel.length]; return { len: Math.hypot(q[0] - p[0], q[1] - p[1]), d: [q[0] - p[0], q[1] - p[1]] }; }).sort((a, b) => b.len - a.len);
  const planCrops = createPlanCrops(plan, side?.len ? [side.d[0] / side.len, side.d[1] / side.len] : [1, 0], {
    crops: () => scan?.crops ?? [],
    picked: () => picked,
    pick: (id) => pick(id),
    drawn: (ring) => add(ring),
    live: (id, ring) => { if (scan) live({ crops: scan.crops.map((c) => (c.id === id ? { ...c, ring } : c)) }); },
    done,
    drawing: (on) => onAim('crop', on),
    stopped: () => root.querySelector<HTMLElement>('[data-draw]')?.focus({ preventScroll: true }),
  });
  function setMode(next: Mode | null): void {
    mode = shown ? next : null;
    if (mode) pick(null);
    if (mode) measure(false);
    handles.mode(mode);
    syncs.forEach((f) => f());
  }
  /** Shows height handles, unless the crop has been turned off. */
  function syncCrop(): void {
    const c = scan?.crops.find((k) => k.id === picked);
    handles.crop(c && c.on && shown ? { crop: c, low: c.low ?? ends[0], high: c.high ?? ends[1] } : null);
  }
  function pick(id: number | null): void {
    picked = id;
    if (id !== null && mode) setMode(null);
    planCrops.show(id !== null);
    syncCrop();
    for (const d of body.querySelectorAll<HTMLDetailsElement>('details[data-crop]')) d.open = Number(d.dataset.crop) === id;
  }
  function setCrop(next: Partial<Crop>, end = true): void {
    if (!scan || picked === null) return;
    const crops = scan.crops.map((c) => (c.id === picked ? { ...c, ...next } : c));
    const c = crops.find((k) => k.id === picked)!;
    if (c.low !== null && c.high !== null && c.high - c.low < 0.1) return;
    live({ crops });
    if (end) done();
  }
  function add(ring: Pt[], name?: string, as?: Crop['mode']): void {
    if (!scan) return;
    const id = 1 + Math.max(0, ...scan.crops.map((c) => c.id));
    const crop: Crop = { id, name: name ?? `Découpe ${id}`, mode: as ?? (scan.crops.some((c) => c.mode === 'keep') ? 'remove' : 'keep'), ring, low: null, high: null, on: true };
    change({ crops: [...scan.crops, crop] });
    drawCrops();
    pick(id);
  }

  // --- scale from a known distance ---------------------------------------------------
  let points: THREE.Vector3[] | null = null;
  const dots = el('div', { class: 'sc-dots', 'aria-hidden': 'true' });
  stage.host.append(dots);
  const real = el('input', { class: 'inp mono', type: 'number', min: 0.1, max: 1000, step: 0.01, id: 'sc-real', onkeydown: (e) => { if ((e as KeyboardEvent).key === 'Enter') rescale(); } });
  const said = el('p', { class: 'srcline', role: 'status' });
  const ruler = el('div', { class: 'sc-ruler', hidden: true }, said,
    el('div', { class: 'vw-field' }, el('label', { for: 'sc-real' }, 'Distance réelle'), real, el('span', { class: 'muted' }, 'm')),
    el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => rescale() }, 'Mettre à l’échelle'),
      el('button', { class: 'btn', type: 'button', onclick: () => measure(false) }, 'Abandonner')));
  const say = () => {
    const n = points?.length ?? 0;
    said.textContent = n < 2 ? `Sur la vue 3D, touchez ${n ? 'l’autre bout' : 'un bout'} d’une longueur connue du scan (porte, façade, mètre posé au sol).`
      : `Distance dans le scan : ${fr(points![0].distanceTo(points![1]), 2)} m. Tapez la vraie, ou touchez un nouveau point pour recommencer.`;
  };
  function measure(on: boolean): void {
    if (on) { setMode(null); pick(null); if (planCrops.drawing) planCrops.tool(null); }
    points = on && shown ? [] : null;
    onAim('point', !!points);
    ruler.hidden = !points;
    stage.host.classList.toggle('sc-aim', !!points);
    real.value = '';
    say();
    drawDots();
  }
  function drawDots(): void {
    const w = stage.canvas.clientWidth;
    const h = stage.canvas.clientHeight;
    dots.replaceChildren(...(points ?? []).map((p, i) => {
      const v = p.clone().project(stage.camera);
      const d = el('span', { hidden: v.z > 1 }, String(i + 1));
      d.style.transform = `translate(${((v.x + 1) / 2) * w - 11}px, ${((1 - v.y) / 2) * h - 11}px)`;
      return d;
    }));
  }
  const stopDots = stage.onDraw(() => { if (points) drawDots(); });
  let press: { id: number; x: number; y: number } | null = null;
  // While aiming, one press on the view is a point of the scan and nothing else; two fingers and a drag still turn it.
  stage.host.addEventListener('pointerdown', (e) => {
    press = points && e.isPrimary && !e.button && e.target === stage.canvas ? { id: e.pointerId, x: e.clientX, y: e.clientY } : null;
  }, { signal: abort.signal, capture: true });
  stage.host.addEventListener('pointerup', (e) => {
    if (!press || press.id !== e.pointerId || !points || Math.hypot(e.clientX - press.x, e.clientY - press.y) > (e.pointerType === 'touch' ? 10 : 4)) return;
    const p = engine?.pick(e.clientX, e.clientY);
    if (!p) { said.textContent = 'Pas de scan à cet endroit : touchez une partie visible.'; return; }
    if (points.length === 2) points = [];
    points.push(p);
    say();
    drawDots();
    if (points.length === 2) real.focus();
  }, { signal: abort.signal, capture: true });
  function rescale(): void {
    if (!scan || points?.length !== 2) return say();
    const [a, b] = points.map((p): V3 => [p.x, p.y, p.z]);
    const next = scaleFor(scan.place.scale, a, b, real.valueAsNumber);
    if (!next) { said.textContent = 'Tapez une distance en mètres, plus grande que zéro.'; return; }
    change({ place: { scale: next } });
    measure(false);
    status.textContent = `Échelle : × ${fr(next, 4)}.`;
  }

  // --- panel --------------------------------------------------------------------------
  let syncs: (() => void)[] = [];
  const cropsBox = el('div', {});
  let ids = 0;
  const field = (label: string, control: HTMLElement, unit?: string) => {
    control.id = `sc-f${ids++}`;
    return el('div', { class: 'vw-field' }, el('label', { for: control.id }, label), control, unit === undefined ? null : el('span', { class: 'muted' }, unit));
  };
  const number = (label: string, unit: string, digits: number, [min, max]: readonly [number, number], stepBy: number, get: () => number, set: (v: number) => void) => {
    const input = el('input', { class: 'inp mono', type: 'number', min, max, step: stepBy, onchange: () => {
      const v = input.valueAsNumber;
      if (v >= min && v <= max) set(v); else syncs.forEach((f) => f());
    } });
    syncs.push(() => { input.value = String(+get().toFixed(digits)); });
    return field(label, input, unit);
  };
  const button = (label: string, onclick: () => void, more: Record<string, string> = {}) => el('button', { class: 'btn', type: 'button', onclick, ...more }, label);
  const text = (label: string, max: number, hint: string, get: () => string, set: (v: string) => void) => {
    const input = el('input', { class: 'inp', type: 'text', maxlength: max, placeholder: hint, value: get(), onchange: () => { set(input.value.trim()); save(); } });
    const f = field(label, input);
    f.classList.add('sc-text');
    return f;
  };

  function draw(): void {
    syncs = [];
    if (!scan) {
      return body.replaceChildren(...back());
    }
    if (!shown) {
      const { file, crops } = scan;
      return body.replaceChildren(...(other
        ? [el('div', { class: 'vw-alert' }, el('p', {}, `« ${other[0].name} » n’est pas le fichier enregistré (« ${file.name} », ${fr(file.size / 1e6, 1)} Mo).`),
          el('div', { class: 'actions' }, button('Garder le placement', () => void open(other!, 'trust')), button('Repartir de zéro', () => void open(other!, 'anew'))))]
        : running ? [] : [el('p', { class: 'missing' }, `Ce projet utilise le scan « ${file.name} » (${fr(file.size / 1e6, 1)} Mo). Le scan n’est pas dans Polis : redonnez le fichier pour le revoir. Son placement${crops.length ? ' et ses découpes sont gardés' : ' est gardé'}.`),
          el('div', { class: 'actions' }, remover('Oublier ce scan'))]), ...back());
    }
    const { loaded, name } = shown;
    const p = () => scan!.place;
    const size = el('span', { class: 'v' });
    const odd = el('div', { class: 'vw-alert' });
    const oddText = el('p', {});
    odd.append(oddText, el('div', { class: 'actions' }, button('Mettre à l’échelle…', () => measure(true))));
    syncs.push(() => {
      const s = extentOfNow().map((v) => v * p().scale) as V3;
      size.textContent = `${s.map((v) => fr(v, v < 10 ? 1 : 0)).join(' × ')} m`;
      const guess = firstScale(extentOfNow());
      const why = guess !== 1 && p().scale === guess
        ? `Ce fichier n’indique pas de taille réelle : Polis l’a agrandi ${fr(guess, guess < 10 ? 1 : 0)} fois pour qu’on le voie. Donnez une longueur connue.` : oddSize(s);
      odd.hidden = !why;
      oddText.textContent = why ?? '';
    });
    const unsure = el('p', { class: 'vw-alert', role: 'status' });
    syncs.push(() => { unsure.textContent = doubt; unsure.hidden = !doubt; });
    const undo = button('Annuler', () => step('past'), { title: 'Ctrl+Z annule le dernier changement, du scan ou du dessin' });
    const redo = button('Rétablir', () => step('ahead'), { title: 'Ctrl+Y' });
    syncs.push(() => { undo.disabled = !past.length; redo.disabled = !ahead.length; });
    const modes = MODES.map(([m, label]) => {
      const b = el('button', { class: 'chip', type: 'button', onclick: () => setMode(mode === m ? null : m) }, label);
      syncs.push(() => { b.classList.toggle('on', mode === m); b.setAttribute('aria-pressed', String(mode === m)); });
      return b;
    });
    const up = el('select', { class: 'inp', onchange: () => {
      const next = up.value as Up;
      const e = extentOf(loaded.sample, next);
      change({ place: { up: next, foot: e.foot, north: 0, east: 0 } });
      lay();
    } }, ...UPS.map(([v, t]) => el('option', { value: v }, t)));
    syncs.push(() => { up.value = p().up; });
    const tick = (label: string, on: boolean, set: (on: boolean) => void) => {
      const input = el('input', { type: 'checkbox', onchange: () => { set(input.checked); save(); } });
      input.checked = on;
      return el('label', { class: 'sc-check' }, input, label);
    };
    const seen = el('span', { class: 'muted' }, '');
    const opacity = el('input', { type: 'range', min: 10, max: 100, step: 5, value: Math.round(scan.opacity * 100), oninput: () => {
      scan!.opacity = opacity.valueAsNumber / 100;
      seen.textContent = `${opacity.value} %`;
      engine?.opacity(scan!.opacity);
    }, onchange: save });
    seen.textContent = `${opacity.value} %`;
    const level = el('select', { class: 'inp', onchange: () => {
      scan!.level = level.value as Level;
      quality.set(scan!.level);
      applyLooks();
      save();
    } }, ...LEVELS.map(([v, t]) => el('option', { value: v }, t)));
    level.value = scan.level;
    const lean = el('details', { class: 'rule' }, el('summary', {}, 'Scan penché ou à l’envers'),
      field('Haut du scan', up),
      number('Incliné au nord', '°', 2, [-90, 90], 0.1, () => p().north, (v) => change({ place: { north: v } })),
      number('Incliné à l’est', '°', 2, [-90, 90], 0.1, () => p().east, (v) => change({ place: { east: v } })));
    lean.addEventListener('toggle', () => { handles.lean(lean.open); if (lean.open && shown) setMode('turn'); });
    const kv = (k: string, v: HTMLElement | string) => el('div', { class: 'kv' }, el('span', { class: 'k' }, k), typeof v === 'string' ? el('span', { class: 'v' }, v) : v);
    drawCrops();
    body.replaceChildren(...back(),
      el('p', { class: 'missing' }, SCAN_NOTE),
      kv('Fichier', el('span', { class: 'v sc-name', title: name }, name)),
      kv('Splats', `${splatsText(loaded.splats)}${loaded.nodes ? '' : ', sans niveaux de détail'}`),
      kv('Taille', size), odd, unsure,
      tick('Afficher le scan', scan.visible, (on) => { scan!.visible = on; engine?.show(on); rehide(); }),
      tick('Masquer les blocs IGN que le scan montre', scan.hideBlocks, (on) => { scan!.hideBlocks = on; rehide(); }),
      el('p', { class: 'srcline' }, 'Un bloc masqué n’a plus d’ombre dans la vue 3D ; le plan, la coupe et l’étude du soleil le gardent.'),
      el('div', { class: 'vw-field' }, el('label', { for: (opacity.id = 'sc-opacity') }, 'Opacité'), opacity, seen),
      field('Détail', level),
      el('p', { class: 'eyebrow' }, 'Placer le scan'),
      el('div', { class: 'vw-group sc-modes', role: 'group', 'aria-label': 'Poignées sur la vue 3D' }, ...modes),
      number('Vers l’est', 'm', 2, [-2000, 2000], 0.1, () => p().at[0], (v) => change({ place: { at: [v, p().at[1]] } })),
      number('Vers le nord', 'm', 2, [-2000, 2000], 0.1, () => p().at[1], (v) => change({ place: { at: [p().at[0], v] } })),
      number('Pied du scan', 'NGF', 2, [-500, 9000], 0.05, () => p().z, (v) => change({ place: { z: v } })),
      number('Rotation', '°', 2, [-360, 360], 1, () => p().turn, (v) => change({ place: { turn: v } })),
      number('Échelle', '×', 4, SCALE, 0.01, () => p().scale, (v) => change({ place: { scale: v } })),
      lean,
      el('div', { class: 'actions' }, button('Poser sur le sol IGN', lay), button('Échelle par une distance…', () => measure(true))), ruler,
      el('div', { class: 'actions' }, undo, redo, button('Placement de départ', reset)),
      el('p', { class: 'eyebrow' }, 'Découper le scan'), cropsBox,
      el('p', { class: 'eyebrow' }, 'Écrit sous l’image'),
      text('Source', 120, 'Qui a fait ce scan ?', () => scan!.source, (v) => { scan!.source = v; }),
      text('Date', 40, 'mars 2026', () => scan!.date, (v) => { scan!.date = v; }),
      el('p', { class: 'srcline' }, 'Le scan ne reçoit pas les ombres du soleil et n’en projette pas : les siennes sont celles du jour de la prise de vue.'),
      el('div', { class: 'actions' }, remover('Retirer ce scan')));
    syncs.forEach((f) => f());
  }
  let known: { up: Up; size: V3 } | null = null;
  const extentOfNow = (): V3 => {
    if (known?.up !== scan!.place.up) known = { up: scan!.place.up, size: extentOf(shown!.loaded.sample, scan!.place.up).size };
    return known.size;
  };
  function lay(): void {
    const next = scan && settled(scan.place);
    status.textContent = next ? (next.sure ? '' : 'Posé au mieux : hauteur incertaine, vérifiez.') : ground() ? 'Hauteur du sol introuvable dans ce scan : réglez « Pied du scan ».' : 'Terrain IGN non reçu : réglez « Pied du scan ».';
    if (next) change({ place: next.place });
  }
  function firstPlace(sample: Float32Array): Place {
    const up = guessUp(sample);
    const { foot, size } = extentOf(sample, up);
    const g = ground();
    return { up, foot, at: [0, 0], z: g ? groundAt(g, [0, 0]) : stage.datum(), turn: 0, north: 0, east: 0, scale: firstScale(size) };
  }
  function reset(): void {
    if (!shown) return;
    const first = firstPlace(shown.loaded.sample);
    const place = trusted(first) ?? first;
    const said = doubt;
    change({ place });
    doubt = said;
    syncs.forEach((f) => f());
  }
  const remover = (label: string) => deliberate(el('button', { class: 'btn', type: 'button' }, label), `${label} : son placement et ses découpes partent avec lui`, forget);
  /** Ways back to a placement that is no longer the one in use. */
  function back(): HTMLElement[] {
    if (running) return [];
    return [
      ...(removed ? [el('div', { class: 'actions' }, button(scan ? 'Rétablir le placement d’avant' : 'Rétablir le scan retiré', () => bring(removed!)))] : []),
      ...aside.map((a) => el('div', { class: 'missing' }, el('p', {}, `Scan « ${a.file.name} » mis de côté : un projet qui ne le contient pas a été ouvert sur cette parcelle.`),
        el('div', { class: 'actions' }, button('Remettre ce scan', () => {
          aside = aside.filter((x) => x !== a);
          bring({ scan: a, files: null });
          storeAside(parcelId, aside);
        })))),
    ];
  }
  /** Back to this one; the one in use takes its place among the ways back. */
  function bring(kept: Kept): void {
    if (running) return;
    const now = scan && { scan, files: shown?.files ?? null };
    const { files } = kept;
    clear();
    scan = kept.scan;
    removed = now ?? (kept === removed ? null : removed);
    quality.set(scan.level);
    save();
    status.textContent = '';
    idle();
    draw();
    if (files) void open(files);
  }
  function clear(): void {
    running?.abort();
    setMode(null);
    measure(false);
    pick(null);
    planCrops.tool(null);
    engine?.dispose();
    engine = null;
    scan = shown = other = known = null;
    doubt = '';
    past = [];
    ahead = [];
    rehide();
    stage.render();
  }
  function forget(): void {
    const now = scan && { scan, files: shown?.files ?? null };
    clear();
    removed = now;
    storeScan(parcelId, null);
    idle();
    draw();
    status.textContent = 'Scan retiré de Polis. Votre fichier n’est pas touché.';
    choose.focus();
  }

  function drawCrops(): void {
    if (!scan) return;
    const full = scan.crops.length >= MAX_CROPS;
    const start = (what: 'box' | 'poly') => { setMode(null); measure(false); showPlan(); planCrops.tool(what); };
    const onParcel = thin(parcel);
    cropsBox.replaceChildren(
      el('div', { class: 'actions' },
        button('Rectangle', () => start('box'), { 'data-draw': '', ...(full ? { disabled: '' } : {}) }), button('Polygone', () => start('poly'), full ? { disabled: '' } : {}),
        button('Retirer sur la parcelle', () => add(onParcel, 'Parcelle', 'remove'), full || wrong(onParcel) ? { disabled: '' } : {})),
      el('p', { class: 'srcline' }, full ? `${MAX_CROPS} découpes au plus.` : 'Se dessinent sur le plan et restent à leur place sur le site quand le scan bouge. Le fichier n’est jamais modifié.'),
      ...scan.crops.map(cropBox));
  }
  function cropBox(first: Crop): HTMLElement {
    const id = first.id;
    const now = () => scan!.crops.find((c) => c.id === id) ?? first;
    const set = (next: Partial<Crop>) => { picked = id; setCrop(next); };
    const state = el('span', { class: 'rstatus' });
    const on = el('input', { type: 'checkbox', onchange: () => set({ on: on.checked }) });
    const how = el('select', { class: 'inp', onchange: () => set({ mode: how.value as Crop['mode'] }) }, el('option', { value: 'keep' }, 'garder l’intérieur'), el('option', { value: 'remove' }, 'retirer l’intérieur'));
    const height = (label: string, which: 'low' | 'high') => {
      const input = el('input', { class: 'inp mono', type: 'number', min: -1000, max: 10000, step: 0.1, placeholder: 'libre', onchange: () => {
        const v = input.value === '' ? null : input.valueAsNumber;
        set({ [which]: v });
        sync();
      } });
      return { input, row: field(label, input, 'NGF') };
    };
    const [low, high] = [height('Bas', 'low'), height('Haut', 'high')];
    const sync = () => {
      const c = now();
      on.checked = c.on;
      how.value = c.mode;
      low.input.value = c.low === null ? '' : String(+c.low.toFixed(2));
      high.input.value = c.high === null ? '' : String(+c.high.toFixed(2));
      state.textContent = c.on ? (c.mode === 'keep' ? 'garde' : 'retire') : 'arrêtée';
    };
    syncs.push(sync);
    sync();
    const summary = el('summary', {}, el('span', { class: 'sc-name' }, first.name), state);
    // Opened by us only, so that the panel, the plan and the 3D view agree on the crop being set.
    summary.addEventListener('click', (e) => { e.preventDefault(); pick(picked === id ? null : id); });
    const box = el('details', { class: 'rule', 'data-crop': id }, summary,
      field('Effet', how), high.row, low.row,
      el('label', { class: 'sc-check' }, on, 'Découpe active'),
      el('div', { class: 'actions' }, button('Sans limite de hauteur', () => set({ low: null, high: null })), button('Supprimer', () => {
        pick(null);
        change({ crops: scan!.crops.filter((c) => c.id !== id) });
        drawCrops();
        planCrops.draw();
      })),
      el('p', { class: 'srcline' }, 'Coins et côtés se tirent sur le plan ; haut et bas, sur la vue 3D.'));
    box.open = picked === id;
    return box;
  }

  const keys = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && (mode || points)) { setMode(null); measure(false); e.stopPropagation(); }
  };
  /** Ctrl+Z undoes the last thing changed, here or in the drawing: a step is ours while the project is as it was then. */
  const history = (e: KeyboardEvent) => {
    const k = e.key.toLowerCase();
    if (!(e.ctrlKey || e.metaKey) || (k !== 'z' && k !== 'y') || !scan || !project.active() || before) return;
    if ((e.target as Element | null)?.closest?.('textarea, [contenteditable], input:not([type=checkbox], [type=range])')) return;
    const from = k === 'y' || e.shiftKey ? 'ahead' : 'past';
    const last = (from === 'past' ? past : ahead).at(-1);
    if (!last || !(last.mark === project.state() || !(from === 'past' ? project.canUndo() : project.canRedo()))) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    step(from);
  };
  window.addEventListener('keydown', history, { signal: abort.signal, capture: true });
  root.addEventListener('keydown', keys);
  for (const host of [stage.host, plan.host]) {
    host.addEventListener('keydown', (e) => { if ((e.target as HTMLElement).closest('.sc-handles, .sc-grips')) keys(e); }, { signal: abort.signal });
  }

  idle();
  draw();

  return {
    root,
    /** Is this press the business of the scan: points being taken, a crop drawn or reshaped, a handle? */
    takes: (e: Event): boolean => !!points || planCrops.drawing !== null || !!(e.target as Element).closest?.('.sc-handles, .sc-plan, .sc-grips, .sc-bar'),
    aiming: (): boolean => !!points || planCrops.drawing !== null,
    /** The finest image is on screen, or will not come. Before keeping a picture. */
    ready: async (): Promise<void> => { if (scan?.visible) await engine?.finest(); },
    /** Leave this neighbour out of the 3D view: the scan shows it. */
    hides: (n: Neighbour): boolean => !!cells && showsBuilding(cells, n.ring),
    /** For the line under an image; null when no scan is seen. */
    credit: (): string | null => (scan && shown && scan.visible ? `scan : ${[scan.source || 'source non indiquée', scan.date].filter(Boolean).join(', ')}, placé à la main` : null),
    /** After the terrain or the datum has changed. */
    refresh(): void {
      if (!scan || !shown) return;
      if (fresh && ground()) {
        fresh = false;
        const next = trusted(scan.place);
        if (next) { scan.place = next; save(); }
      }
      apply();
      syncs.forEach((f) => f());
      syncCrop();
    },
    /** What is on screen (browser tests). */
    engine: () => engine,
    dispose(): void {
      closed = true;
      running?.abort();
      abort.abort();
      stopDots();
      handles.dispose();
      planCrops.dispose();
      dots.remove();
      stage.host.classList.remove('sc-aim');
      engine?.dispose();
      root.remove();
    },
  };
}
export type ScanSection = ReturnType<typeof scanSection>;
