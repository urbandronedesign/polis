/**
 * Realistic view: Google Photorealistic 3D Tiles through the user's Cesium ion key,
 * with the parcel outline and the student's volume on top. The volume is the workshop's
 * own model: it is edited here with the same tools, and both views always agree.
 *
 * Google's terms shape this screen: nothing is taken from the tiles (no measuring, no sun
 * calculation, no tracing: the tools only catch the parcel and the drawn volumes, no copy into documents) and never shares the screen with
 * another map, so it covers the whole window. Credits must stay visible.
 */

import type * as CesiumNS from 'cesium';
import { Mesh } from 'three';
import { el } from '../ui/dom';
import { cesiumSection } from '../ui/settings';
import { moveOldKey, readKey } from './key';
import { LASTS_MS, countOpening, limit, opened, usageText } from './quota';
import type { Frame, Pt } from '../volume/frame';
import { lowOf, uneven } from '../volume/blocks';
import { floorAreaOf, heightOf, type Model } from '../volume/model';
import { createPad } from '../volume/pad';
import { createToolbar } from '../volume/toolbar';
import { createTools, type Tools } from '../volume/tools3d';
import { plantMeshes } from '../volume/plant-geo';
import { planterOf } from '../volume/plant-tool';
import { createLayer, type Layer } from './layer';
import { formBar } from '../volume/forme/bar';
import { createForm, type FormSession } from '../volume/forme/session';
import type { Solid } from '../volume/forme/solid';
import { prism } from '../volume/mesh3d';
import { inside } from '../volume/shape';
import { TRIAL_EVENT, trialOn } from '../volume/trials';
import { showKeys } from '../ui/keys';
import { formStage } from './form-stage';
import { keep } from '../data/keep';
import { earthKey } from '../simulation/earth';
import { groundAt, type Ground, type Site3D } from '../volume/site3d';
import { FRESH, MAX_MARGIN, areasOf, cornersOf, createHistory, cutKey, hasBuildings, startMargin, startOutlines, storedCut, type Cut, type Outline } from './cut';
import { createCutEditor, type CutEditor } from './cutEditor';
import { geoidHeight } from './geoid';
import { LEVELS, errorFor, readQuality, saveQuality, scaleFor, type Quality } from './quality';

type Cesium = typeof CesiumNS;

/** Google Photorealistic 3D Tiles in Cesium ion. */
const GOOGLE_ASSET = 2275207;

export interface RealisticInput {
  title: string;
  frame: Frame;
  parcel: Pt[][];
  /** Other people's land inside the parcel. */
  enclaves: Pt[][];
  /** Buildings and ground around (IGN), once received. */
  site: Promise<Site3D>;
  /** The ground the project stands on: finished where the earth is moved, else IGN's. */
  ground?(): Ground | null;
  /** A point of the street side, when known: the view opens from there. */
  street?: Pt;
  /** Along the street, for the gizmo's axes (open data, never the tiles). */
  streetWay?: () => Promise<Pt | null>;
  /** The workshop's model, shared: an edit here is an edit there. */
  model: Model;
}

let library: Promise<Cesium> | null = null;
function loadCesium(): Promise<Cesium> {
  library ??= new Promise<Cesium>((resolve, reject) => {
    const w = window as unknown as { CESIUM_BASE_URL: string; Cesium?: Cesium };
    w.CESIUM_BASE_URL = '/cesium/';
    document.head.append(el('link', { rel: 'stylesheet', href: '/cesium/Widgets/widgets.css' }));
    document.head.append(el('script', {
      src: '/cesium/Cesium.js',
      onload: () => (w.Cesium ? resolve(w.Cesium) : reject(new Error('CesiumJS absent'))),
      onerror: () => reject(new Error('CesiumJS n’a pas pu être chargé')),
    }));
  }).catch((e) => {
    library = null;
    throw e;
  });
  return library;
}

/** Plain words for what Cesium ion answered. */
export function explainFailure(status: number | undefined, message = ''): string {
  if (status === 401) return 'Clé Cesium refusée. Vérifiez-la, avec le droit « assets:read ».';
  if (status === 403) return 'Accès refusé par Cesium : la clé n’autorise pas ces données, ou pas cette adresse web.';
  if (status === 404) return `Votre compte Cesium n’a pas accès aux tuiles 3D de Google (ressource ${GOOGLE_ASSET}). Ajoutez « Google Photorealistic 3D Tiles » à vos ressources sur ion.cesium.com.`;
  if (status === 429) return 'Quota Cesium atteint pour ce mois ou trop de demandes. Réessayez plus tard.';
  return `Vue réaliste indisponible${status ? ` (erreur ${status})` : ''}. ${message || 'Vérifiez la connexion internet.'}`;
}

/** Kept while the page is open: a new viewer would spend another session of the monthly quota. */
let kept: { at: number; box: HTMLElement; C: Cesium; viewer: CesiumNS.Viewer; tiles: CesiumNS.Cesium3DTileset } | null = null;

/** Arrived but not shown yet, because the view was left meanwhile or could not start: used next time instead of another request. */
let spare: { at: number; tiles: CesiumNS.Cesium3DTileset } | null = null;
let asked: Promise<void> | null = null;

/** One request at a time, whoever waits for it. */
function ask(C: Cesium): Promise<void> {
  return (asked ??= (async () => {
    if (!countOpening()) throw new Error('Polis ne peut pas noter cette ouverture : la mémoire du navigateur est pleine ou fermée. Rien n’a été demandé à Google.');
    const tiles = await C.Cesium3DTileset.fromIonAssetId(GOOGLE_ASSET, { showCreditsOnScreen: true });
    spare = { at: Date.now(), tiles };
  })().finally(() => { asked = null; }));
}
const full = () => `Limite atteinte : ${usageText()}. Pour la changer : Réglages ⚙, clé Cesium. L’atelier 3D reste utilisable sans limite.`;
const old = (x: { at: number } | null) => !!x && Date.now() - x.at > LASTS_MS;

/** What the workshop can still ask of this view. */
export interface Realistic {
  /** Half round, for the person opposite (table mode). */
  turn(): void;
  /** The workshop is left. */
  close(): void;
}

export function openRealistic(input: RealisticInput, onClose: () => void): Realistic {
  let closed = false;
  let offset = 0;
  let showVolume = true;
  const { model } = input;
  let layer: Layer | null = null;
  let tools: Tools | null = null;
  /** « Forme », as in the workshop: same model, same code. */
  let form: FormSession | null = null;
  let shape: { id: number; solid: Solid } | null = null;
  let seen = { baseZ: NaN };
  const land = [...input.parcel, ...input.enclaves];
  const corners = cornersOf(land);
  const saved = storedCut(input.title);
  const cut = createHistory<Cut>(saved?.cut ?? FRESH);
  /** The cadastre has changed the parcel since the cut was drawn. */
  const elsewhere = !!saved && saved.corners !== corners;
  /** True as long as the outline is still that one. */
  const moved = () => elsewhere && cut.value.start === 'drawn' && cut.value.outlines === saved!.cut.outlines;
  let site: Site3D | null = null;
  let editor: CutEditor | null = null;
  /** Metres around the parcel; 0 = the whole city. */
  let radius = 100;
  let quality = readQuality();

  const status = el('p', { class: 'rv-status', role: 'status' }, 'Chargement de la vue 3D…');
  const host = el('div', { class: 'rv-host' });
  const check = (label: string, value: boolean, apply: (v: boolean) => void) =>
    el('label', { class: 'rv-check' },
      el('input', { type: 'checkbox', ...(value ? { checked: true } : {}), onchange: (e) => { apply((e.target as HTMLInputElement).checked); draw(); } }), label);
  const marginInput = el('input', { id: 'rv-margin', class: 'inp mono', type: 'number', step: 0.5, min: 0, max: MAX_MARGIN, value: cut.value.margin, 'aria-describedby': 'rv-cut-note',
    oninput: () => {
      cut.live({ ...cut.value, margin: Math.min(MAX_MARGIN, Math.max(0, Number(marginInput.value) || 0)) });
      cutChanged();
    },
    onchange: () => {
      cut.commit();
      marginInput.value = String(cut.value.margin);
    } });
  const clearBox = el('input', { type: 'checkbox', onchange: () => {
    if (!clearBox.checked) editCut(false);
    cut.set({ ...cut.value, on: clearBox.checked });
    cutChanged();
  } });
  const choice = (v: Cut['start'], text: string) => el('option', { value: v }, text);
  const drawnChoice = choice('drawn', 'Contour modifié');
  const ownChoice = choice('buildings', 'Bâtiments');
  const startInput = el('select', { id: 'rv-start', class: 'inp', 'aria-describedby': 'rv-cut-note', onchange: () => {
    const start = startInput.value as Cut['start'];
    cut.set(start === 'drawn' ? { ...cut.value, on: true, start, outlines: outlines() } : { on: true, start, margin: startMargin(start), outlines: [] });
    cutChanged();
  } }, choice('parcel', 'Parcelle'), ownChoice, drawnChoice);
  const cutButton = el('button', { class: 'btn', type: 'button', 'aria-pressed': 'false', onclick: () => editCut(!editor) }, 'Modifier la découpe');
  const cutNote = el('p', { id: 'rv-cut-note', class: 'srcline', role: 'status' });
  const usage = el('p', { class: 'srcline' });
  const reach = el('select', { id: 'rv-radius', class: 'inp', onchange: () => { radius = Number(reach.value); near(); } },
    ...[[50, '50 m'], [100, '100 m'], [200, '200 m'], [0, 'Toute la ville']].map(([v, t]) => el('option', { value: v, ...(v === radius ? { selected: true } : {}) }, String(t))));
  const finer = el('select', { id: 'rv-quality', class: 'inp', title: 'Agit surtout sur « Toute la ville » : près de la parcelle, Google n’a pas d’images plus fines. Plus fine : plus de téléchargement et de mémoire.', onchange: () => { quality = finer.value as Quality; saveQuality(quality); sharpen(); } },
    ...Object.entries(LEVELS).map(([v, l]) => el('option', { value: v, ...(v === quality ? { selected: true } : {}) }, l.label)));
  const controls = el('div', { class: 'rv-panel', hidden: true },
    el('div', { class: 'vw-field' }, el('label', { for: 'rv-radius' }, 'Voisins jusqu’à'), reach),
    el('div', { class: 'vw-field' }, el('label', { for: 'rv-quality' }, 'Qualité'), finer),
    check('Mon volume', showVolume, (v) => { showVolume = v; }),
    el('label', { class: 'rv-check' }, clearBox, 'Vider la parcelle'),
    el('div', { class: 'vw-field' }, el('label', { for: 'rv-start' }, 'Découpe'), startInput),
    el('div', { class: 'vw-field' },
      el('label', { for: 'rv-margin' }, 'Marge autour'), marginInput, el('span', { class: 'muted' }, 'm')),
    cutNote, cutButton,
    el('div', { class: 'vw-field' },
      el('label', { for: 'rv-offset' }, 'Décalage vertical'),
      el('input', { id: 'rv-offset', class: 'inp mono', type: 'number', step: 0.5, min: -20, max: 20, value: 0, oninput: (e) => {
        offset = Number((e.target as HTMLInputElement).value) || 0;
        draw();
      } }),
      el('span', { class: 'muted' }, 'm')),
    el('p', { class: 'srcline' }, 'Votre volume se modifie ici comme dans l’atelier. Ne mesurez pas et ne recopiez pas les bâtiments de Google. Les conditions de Google interdisent aussi d’en copier l’image dans un document, imprimé ou numérique. La date des images n’est pas indiquée.'), usage);
  const toolbar = createToolbar(model, input.parcel[0], land);
  toolbar.root.classList.add('rv-tools');
  toolbar.root.hidden = toolbar.turn.hidden = true;
  const formBox = el('div', { class: 'rv-panel rv-form', hidden: true });
  const undo = el('button', { class: 'btn', title: 'Ctrl+Z', onclick: () => step('undo') }, 'Annuler');
  const redo = el('button', { class: 'btn', title: 'Ctrl+Y', onclick: () => step('redo') }, 'Rétablir');
  const facts = el('span', { class: 'mono', 'aria-live': 'polite' });
  const back = el('button', { class: 'btn', onclick: () => close() }, 'Retour à l’atelier');
  const root = el('div', { class: 'rv', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Vue réaliste' },
    el('header', { class: 'vw-bar' }, back, el('strong', {}, `Vue réaliste — ${input.title}`), el('span', { class: 'vw-open' }, 'Volume non vérifié au PLU'), facts, el('span', { style: 'flex:1' }), undo, redo),
    el('div', { class: 'rv-stage' }, host, controls, formBox, toolbar.root, toolbar.turn, status));
  document.body.append(root);
  back.focus();

  const say = (text: string) => { status.textContent = text; status.hidden = !text; };
  const press = (e: KeyboardEvent) => (trialOn('form') && !!form?.key(e)) || toolbar.key(e);
  /** A window or a menu lies over this screen: the keys are for it. */
  const elsewhereKeys = () => !!document.querySelector('dialog:modal, .menu:popover-open');
  /** A field or a handle hears its own keys first (Entrée, arrows); the rest is done as it leaves this screen (`late`). */
  const hearsFirst = (e: KeyboardEvent) => !editor && !!(e.target as Element).closest?.('.rv :is(input, select, textarea, .gz *)');
  /** Only the keys used here stop here: Ctrl+S, Ctrl+K or Alt+1 are for the rest of Polis. */
  const used = (e: KeyboardEvent) => { e.preventDefault(); e.stopPropagation(); };
  const keys = (e: KeyboardEvent) => {
    if (elsewhereKeys() || hearsFirst(e)) return;
    if (editor) {
      const k = e.key.toLowerCase();
      const way = !(e.ctrlKey || e.metaKey) || e.altKey ? null : k === 'z' && !e.shiftKey ? 'undo' : k === 'y' || k === 'z' ? 'redo' : null;
      if (way) step(way);
      if (way || editor.key(e)) used(e);
      return;
    }
    if (press(e)) used(e);
  };
  const late = (e: KeyboardEvent) => {
    if (!e.defaultPrevented && !elsewhereKeys() && hearsFirst(e) && press(e)) used(e);
  };
  root.addEventListener('keydown', late);
  // On the document: after a click in the 3D view, no element of this screen has the focus.
  document.addEventListener('keydown', keys, { capture: true });

  const n = geoidHeight(input.frame.lon0, input.frame.lat0);

  const drawBlocks = () => layer?.setVolumes(showVolume ? model.project.blocks : [], form?.on() ? null : model.selected, shape);
  /** Only what an edit changes, drawn at once: it runs on every step of a drag. */
  function drawVolume(): void {
    const p = model.project;
    const steps = editor ? cut : model;
    undo.disabled = !steps.canUndo();
    redo.disabled = !steps.canRedo();
    facts.textContent = `H ${heightOf(p).toFixed(2).replace('.', ',')} m${uneven(p.blocks) ? ' depuis la plateforme la plus basse' : ''} · planchers ${floorAreaOf(p).toFixed(0)} m²`;
    if (!kept || closed || n === null) return;
    if (p.baseZ !== seen.baseZ) return draw(true);
    drawBlocks();
    drawTrees();
    tools?.refresh();
    // The plain ground is long to draw: ten times a second at most.
    if (soil() !== laid) later();
  }
  let laid: Ground | null = null;
  let settling = 0;
  const later = () => { settling ||= window.setTimeout(() => { settling = 0; drawCut(); }, 100); };

  /** The student's trees, on IGN's ground or the finished one, never on Google's. In leaf: this view has no date. */
  let grown = '';
  function drawTrees(): void {
    const p = model.project;
    const list = showVolume ? planterOf(model).trees() : [];
    const g = soil();
    const key = JSON.stringify([!!g, earthKey(g), p.baseZ, list.map((t) => [t.at, t.height, t.crown?.radius, t.record?.shape])]);
    if (!layer || key === grown) return;
    grown = key;
    layer.setTrees(() => (list.length ? plantMeshes(list, g, model.project.baseZ, false) : null));
  }

  /** Keeps only what is near the parcel: Cesium does not download what lies wholly outside. */
  function near(): void {
    if (!kept || closed) return;
    const { C, tiles } = kept;
    const origin = (tiles as unknown as { clippingPlanesOriginMatrix: CesiumNS.Matrix4 }).clippingPlanesOriginMatrix;
    const here = C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(input.frame.lon0, input.frame.lat0));
    // One collection for good, changed in place: Cesium's renderer fails when it is replaced while tiles are drawn.
    let planes = tiles.clippingPlanes;
    if (!planes) {
      planes = tiles.clippingPlanes = new C.ClippingPlaneCollection({
        unionClippingRegions: true,
        planes: Array.from({ length: 16 }, (_, i) => new C.ClippingPlane(new C.Cartesian3(-Math.cos((i * Math.PI) / 8), -Math.sin((i * Math.PI) / 8), 0), 100)),
      });
    }
    planes.modelMatrix = C.Matrix4.multiply(C.Matrix4.inverse(origin, new C.Matrix4()), here, new C.Matrix4());
    for (let i = 0; i < planes.length; i++) planes.get(i).distance = radius || 1e7;
    sharpen();
  }

  /** Applies the chosen quality, also to a view kept from an earlier opening. */
  function sharpen(): void {
    if (!kept || closed) return;
    const { viewer, tiles } = kept;
    tiles.maximumScreenSpaceError = errorFor(quality, radius);
    tiles.cacheBytes = LEVELS[quality].memory * 1024 * 1024;
    // Cesium's own default ignores the system's enlargement, and the picture is blurred.
    viewer.useBrowserRecommendedResolution = false;
    viewer.resolutionScale = scaleFor(quality, window.devicePixelRatio);
    viewer.scene.requestRender();
  }

  /** `moving`: only the level of the building changed, while a hand may be on it. */
  function draw(moving = false): void {
    if (!kept || closed) return;
    const { C, viewer } = kept;
    seen = { baseZ: model.project.baseZ };
    const at = (r: Pt[], h: number) => r.map((p) => C.Cartesian3.fromDegrees(...input.frame.toLonLat(p), h));
    viewer.entities.removeAll();
    if (n !== null) {
      const base = model.project.baseZ + n + offset;
      layer?.setBase(base);
      const line = C.Color.fromCssColorString('#FFD23F');
      for (const ring of input.parcel) {
        const closedRing = [...ring, ring[0]];
        viewer.entities.add({
          name: 'Parcelle',
          polyline: { positions: at(closedRing, base + 0.3), width: 3, arcType: C.ArcType.NONE, material: line, depthFailMaterial: line.withAlpha(0.45) },
        });
      }
    }
    drawVolume();
    if (moving) later(); else drawCut();
    viewer.scene.requestRender();
  }

  // --- the cut -----------------------------------------------------------------
  /** Metres above the lowest floor, from IGN's ground; flat until it is received. */
  const soil = (): Ground | null => input.ground?.() ?? site?.ground ?? null;
  const height = (p: Pt) => { const g = soil(); return g ? groundAt(g, p) - model.project.baseZ : 0; };

  let computed: { key: string; list: Outline[] } | null = null;
  function outlines(): Outline[] {
    const c = cut.value;
    if (c.start === 'drawn') return c.outlines;
    const around = site?.neighbours ?? [];
    const start = c.start === 'buildings' && hasBuildings(land, around) ? 'buildings' : 'parcel';
    const key = `${start} ${c.margin} ${around.length}`;
    if (computed?.key !== key) computed = { key, list: startOutlines(start, land, around, c.margin) };
    return computed.list;
  }

  let masked = '';
  /** Hides the city inside the cut, and puts a plain ground at IGN's heights where Google's is gone. */
  function drawCut(): void {
    if (!kept || closed) return;
    const { C, viewer, tiles } = kept;
    const able = C.ClippingPolygonCollection.isSupported(viewer.scene);
    laid = soil();
    const areas = cut.value.on && able ? areasOf(outlines()) : [];
    if (n !== null) layer?.setGround(areas, height);
    const key = JSON.stringify(areas);
    if (able && key !== masked) {
      masked = key;
      const at = (r: Pt[]) => r.map((p) => C.Cartesian3.fromDegrees(...input.frame.toLonLat(p)));
      // Replaced, not changed in place, unlike the planes: polygons hold nothing on the graphics card,
      // and a collection changed in place keeps every polygon it ever had, slower at each step of a drag.
      tiles.clippingPolygons = new C.ClippingPolygonCollection({ polygons: areas.map((a) => new C.ClippingPolygon({ positions: at(a.outline), holes: a.holes.map(at) })) });
    }
    viewer.scene.requestRender();
  }

  function cutPanel(): void {
    const c = cut.value;
    const around = site?.neighbours ?? [];
    clearBox.checked = c.on;
    drawnChoice.hidden = drawnChoice.disabled = c.start !== 'drawn';
    ownChoice.disabled = !!site && !hasBuildings(land, around);
    startInput.value = c.start;
    startInput.disabled = !c.on;
    marginInput.disabled = !c.on || c.start === 'drawn';
    if (document.activeElement !== marginInput) marginInput.value = String(c.margin);
    cutNote.textContent = [
      !c.on ? 'La ville de Google est entière.'
        : c.start === 'drawn' ? 'Contour fait à la main : la marge ne s’y ajoute pas.'
          : !site ? 'Bâtiments IGN en cours de chargement…'
            : !around.length ? 'Bâtiments IGN absents ou non reçus : la marge peut entamer les voisins.'
              : `${c.start === 'parcel' ? 'Parcelle, et ce que ses bâtiments ont au-dehors.' : 'Bâtiments de la parcelle seuls (IGN) : cour et jardin restent.'} La marge s’arrête aux bâtiments voisins. S’il reste des morceaux, modifiez la découpe.`,
      c.on ? 'Sol uni : altitudes IGN, pas une image de Google.' : '',
      moved() ? 'Limites cadastrales modifiées depuis : vérifiez ce contour.' : '',
      unsaved ? 'Découpe non enregistrée : mémoire du navigateur pleine.' : '',
    ].filter(Boolean).join(' ');
  }

  let unsaved = false;
  let stored = cut.value;
  let queued = false;
  /** After any change of the cut: drawn once per image, saved with it. */
  function cutChanged(): void {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      saveCut();
      if (closed) return;
      cutPanel();
      drawCut();
      editor?.refresh();
      drawVolume();
    });
  }
  function saveCut(): void {
    if (cut.value === stored) return;
    stored = cut.value;
    unsaved = !keep(cutKey(input.title), JSON.stringify({ corners: moved() ? saved!.corners : corners, cut: cut.value }));
  }

  function step(way: 'undo' | 'redo'): void {
    if (!editor) return void (form?.on() ? form.step(way === 'undo') : model[way]());
    cut[way]();
    cutChanged();
  }

  let following = () => {};
  function editCut(on: boolean): void {
    if (on === !!editor || !kept || !layer) return;
    if (on) {
      const view = layer;
      const { viewer } = kept;
      form?.leave();
      tools?.setTool('push');
      model.select(null);
      if (!cut.value.on) {
        cut.set({ ...cut.value, on: true });
        cutChanged();
      }
      const put = (list: Outline[]) => ({ ...cut.value, start: 'drawn' as const, outlines: list });
      editor = createCutEditor({
        canvas: viewer.scene.canvas,
        ground: (x, y) => view.onGround(x, y, height),
        screen: (p) => view.screen(p, height(p)),
        outlines,
        live: (list) => { cut.live(put(list)); cutChanged(); },
        commit: () => { cut.commit(); cutChanged(); },
        reach: 200 + Math.max(...input.parcel.flat().map((p) => Math.hypot(...p))),
        topView,
        reset: () => { cut.set(FRESH); cutChanged(); },
        finish: () => editCut(false),
      });
      root.querySelector('.rv-stage')!.append(editor.bar, editor.over);
      following = viewer.scene.postRender.addEventListener(editor.place);
      editor.refresh();
    } else {
      following();
      editor?.dispose();
      editor = null;
      cutButton.focus();
    }
    toolbar.root.hidden = toolbar.turn.hidden = on;
    cutButton.textContent = on ? 'Terminer la découpe' : 'Modifier la découpe';
    cutButton.setAttribute('aria-pressed', String(on));
    cutButton.classList.toggle('on', on);
    drawVolume();
  }

  function topView(): void {
    const { C, viewer } = kept!;
    const far = Math.max(20, ...outlines().flatMap((o) => o.ring).map((p) => Math.hypot(...p)));
    viewer.camera.setView({
      destination: C.Cartesian3.fromDegrees(input.frame.lon0, input.frame.lat0, model.project.baseZ + (n ?? 45) + offset + far * 4.5),
      orientation: { heading: 0, pitch: -C.Math.PI_OVER_TWO, roll: 0 },
    });
    viewer.scene.requestRender();
  }

  /**
   * IGN's buildings as plain blocks, never drawn: only what is behind them cannot be picked by accident. Those that the
   * picture does not show (too far, or in the emptied parcel) hide nothing. Google's own are never asked.
   */
  let town: { site: Site3D | null; key: string; list: Mesh[] } = { site: null, key: '', list: [] };
  function around(): Mesh[] {
    const areas = cut.value.on && kept!.C.ClippingPolygonCollection.isSupported(kept!.viewer.scene) ? areasOf(outlines()) : [];
    const { baseZ } = model.project;
    const key = JSON.stringify([baseZ, radius, areas]);
    if (town.site === site && town.key === key) return town.list;
    town.list.forEach((m) => m.geometry.dispose());
    const gone = (p: Pt) => (radius > 0 && Math.hypot(...p) > radius) || areas.some((a) => inside(p, a.outline) && !a.holes.some((h) => inside(p, h)));
    town = { site, key, list: (site?.neighbours ?? [])
      .filter((b) => b.height !== null && Number.isFinite(b.groundZ) && b.ring.filter(gone).length * 2 < b.ring.length)
      .map((b) => new Mesh(prism(b.ring, b.groundZ - baseZ - 1, b.groundZ - baseZ + b.height!, b.holes))) };
    return town.list;
  }

  /** « Forme », once the tools are there. */
  function addForm(view: Layer): void {
    const made = form = createForm({
      stage: formStage(kept!.viewer, host, view.eye, () => model.project.baseZ), model, parcel: input.parcel[0], land,
      neighbours: () => site?.neighbours ?? [],
      show: (s) => { shape = s; drawBlocks(); },
      before: () => [...(view.stage.volumes() as Mesh[]).filter((m) => m.userData.block !== shape?.id), ...around()],
      rest: (on) => tools?.setAiming('form', on),
      say: (text, bad) => toolbar.say(text, bad),
      changed: () => showForm(),
      off: () => (editor ? 'Terminez d’abord la découpe.' : toolbar.busy() ? 'Terminez d’abord l’outil en cours.' : !showVolume ? 'Affichez d’abord « Mon volume ».' : null),
      keys: () => showKeys('forme'),
    });
    const bar = formBar(made, () => showKeys('forme'), 'rv-');
    toolbar.row.append(bar.open);
    toolbar.row.after(bar.row);
    formBox.append(bar.panel);
    const showForm = () => {
      const on = made.on();
      if (on === bar.row.hidden) {
        bar.row.hidden = bar.panel.hidden = formBox.hidden = !on;
        toolbar.row.hidden = controls.hidden = toolbar.turn.hidden = on;
        if (on) toolbar.shut();
        drawBlocks(); // the picked volume is no longer lit, or is again
      }
      bar.open.hidden = !trialOn('form');
      bar.refresh();
    };
    trial = () => { if (!trialOn('form')) made.leave(); showForm(); };
    document.addEventListener(TRIAL_EVENT, trial);
    showForm();
  }

  /** Half round, about what is in the middle of the picture. */
  function turn(): void {
    if (!kept || closed) return;
    const { C, viewer: { camera } } = kept;
    // The parcel's own axes: x east, y north, z up from the lowest floor.
    const place = C.Transforms.eastNorthUpToFixedFrame(C.Cartesian3.fromDegrees(input.frame.lon0, input.frame.lat0, model.project.baseZ + (n ?? 45) + offset));
    const back = C.Matrix4.inverseTransformation(place, new C.Matrix4());
    const at = C.Matrix4.multiplyByPoint(back, camera.positionWC, new C.Cartesian3());
    const ahead = C.Matrix4.multiplyByPointAsVector(back, camera.directionWC, new C.Cartesian3());
    const up = C.Matrix4.multiplyByPointAsVector(back, camera.upWC, new C.Cartesian3());
    // Where the eye meets the lowest floor; towards the sky, or very far: above the parcel.
    const t = ahead.z < -0.05 ? -at.z / ahead.z : Infinity;
    const [x, y] = t > 0 && t < 600 ? [at.x + ahead.x * t, at.y + ahead.y * t] : [0, 0];
    const round = (v: CesiumNS.Cartesian3) => C.Matrix4.multiplyByPointAsVector(place, new C.Cartesian3(-v.x, -v.y, v.z), new C.Cartesian3());
    // By the eye's own directions: straight down, a heading alone says nothing.
    camera.setView({
      destination: C.Matrix4.multiplyByPoint(place, new C.Cartesian3(2 * x - at.x, 2 * y - at.y, at.z), new C.Cartesian3()),
      orientation: { direction: round(ahead), up: round(up) },
    });
    const { viewer } = kept;
    viewer.scene.requestRender();
  }

  function frameCamera(): void {
    const { C, viewer } = kept!;
    const s = input.street;
    const h = model.project.baseZ + (n ?? 45) + lowOf(model.project.blocks) + heightOf(model.project) / 2;
    const target = C.Cartesian3.fromDegrees(input.frame.lon0, input.frame.lat0, h);
    viewer.camera.lookAt(target, new C.HeadingPitchRange(s && Math.hypot(...s) > 1 ? Math.atan2(-s[0], -s[1]) : C.Math.toRadians(20), C.Math.toRadians(-50), 130));
    viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);
  }

  /** No key, or a refused one: ask for it here, where it is needed. */
  function askKey(why = ''): void {
    say('');
    const form = el('div', { class: 'rv-key' },
      el('h2', {}, 'Collez votre clé Cesium ion'),
      why ? el('p', { role: 'alert' }, why) : null,
      cesiumSection(() => {
        form.remove();
        say('Chargement de la vue 3D…');
        run();
      }).box);
    root.querySelector('.rv-stage')!.append(form);
    form.querySelector('input')?.focus();
  }

  async function start(): Promise<void> {
    await moveOldKey();
    const token = (await readKey()).key;
    if (closed) return;
    if (!token) return askKey();
    if (old(spare)) { spare!.tiles.destroy(); spare = null; }
    const expired = kept && old(kept);
    const renew = expired && opened() < limit() && confirm(`Cette ouverture de Google a plus de trois heures : les nouvelles parties de la ville risquent de ne plus se charger. En demander une autre ? (${usageText()})`);
    if (!kept || renew) {
      if (!spare && !asked && opened() >= limit()) return say(full());
      const C = await loadCesium();
      if (closed) return;
      C.Ion.defaultAccessToken = token;
      if (!spare) await ask(C);
      if (closed || !spare) return;
      const { at, tiles } = spare;
      const box = el('div', { class: 'rv-host' });
      host.append(box);
      const viewer = new C.Viewer(box, {
        globe: false, baseLayer: false, skyBox: false, skyAtmosphere: false, geocoder: false, baseLayerPicker: false, homeButton: false, sceneModePicker: false,
        navigationHelpButton: false, animation: false, timeline: false, fullscreenButton: false, infoBox: false, selectionIndicator: false,
        requestRenderMode: true, maximumRenderTimeChange: Infinity,
        // Otherwise Cesium cuts shapes at longitude 180°, and takes the parcel's own axes for the globe's.
        scene3DOnly: true,
      });
      viewer.scene.backgroundColor = C.Color.fromCssColorString('#CFDDE8');
      viewer.scene.primitives.add(tiles);
      spare = null;
      // The older one goes only now: had the request failed, it would still be there.
      kept?.viewer.destroy();
      kept?.box.remove();
      kept = { at, box, C, viewer, tiles };
      masked = ''; // these tiles are whole
    } else host.append(kept.box);
    kept.viewer.resize();
    near();
    frameCamera();
    if (n !== null) {
      layer = createLayer(kept.C, kept.viewer, input.frame);
      grown = '';
      const view = layer;
      tools = createTools({ ...view.stage, model, parcel: input.parcel[0], land, volumes: () => (showVolume && !editor ? view.stage.volumes() : []),
        hooks: { ...toolbar.hooks, onHint: (t) => { if (!form?.on()) toolbar.hooks.onHint(t); } },
        over: host, screen: view.screen, onDraw: (f) => kept!.viewer.scene.postRender.addEventListener(f),
        // IGN's buildings, never Google's; and nothing of Google's picture is measured.
        neighbours: () => site?.neighbours ?? [], street: input.streetWay, ownOnly: true });
      toolbar.connect(tools);
      toolbar.root.hidden = toolbar.turn.hidden = false;
      addForm(view);
    }
    controls.hidden = false;
    cutButton.disabled = n === null;
    cutButton.title = n === null ? 'Altitudes non calées ici : le contour ne peut pas être posé au sol.' : '';
    draw();
    if (import.meta.env.DEV) Object.assign(window, { __realistic: { form, layer, viewer: kept.viewer, cut, outlines, height, tiles: kept.tiles } });
    usage.textContent = `${usageText()}. Le total exact est dans votre compte Cesium.`;
    say(expired && !renew && opened() >= limit() ? `Cette ouverture a plus de trois heures : des parties de la ville peuvent manquer. ${full()}` : n === null ? 'Altitudes non calées ici (hors France continentale) : parcelle et volume non affichés.' : kept.C.ClippingPolygonCollection.isSupported(kept.viewer.scene) ? '' : 'Cette carte graphique ne permet pas de vider la parcelle : le bâtiment existant reste visible.');
    const { tiles } = kept;
    const failed = tiles.tileFailed.addEventListener(() => {
      if (!closed) say(old(kept) ? (opened() < limit() ? 'Cette ouverture de Google a plus de trois heures : des parties de la ville manquent. Revenez à l’atelier et rouvrez la vue pour en demander une autre.' : `Cette ouverture a plus de trois heures : des parties de la ville manquent. ${full()}`) : 'Certaines parties du modèle n’ont pas été reçues : l’image est incomplète.');
    });
    stop = () => failed();
  }
  let stop = () => {};
  let trial = () => {};
  let unhear = () => {};
  const unpad = createPad(root);

  function close(): void {
    if (closed) return;
    editor?.dispose(); // ends a drag, so that it is saved
    if (queued) saveCut();
    closed = true;
    clearTimeout(settling);
    following();
    stop();
    unhear();
    document.removeEventListener(TRIAL_EVENT, trial);
    form?.dispose();
    town.list.forEach((m) => m.geometry.dispose());
    toolbar.dispose();
    unpad();
    document.removeEventListener('keydown', keys, { capture: true });
    tools?.dispose();
    layer?.dispose();
    kept?.viewer.entities.removeAll();
    kept?.box.remove();
    root.remove();
    onClose();
  }

  function run(): void {
    start().catch((e: { statusCode?: number; message?: string }) => {
      if (closed) return;
      const why = explainFailure(e?.statusCode, e?.statusCode ? '' : e?.message);
      if (e?.statusCode === 401) askKey(why);
      else say(why);
    });
  }
  // The model outlives this screen: the listener goes with it.
  unhear = model.subscribe(() => { if (!closed) drawVolume(); });
  void input.site.then((s) => {
    if (closed) return;
    site = s;
    cutPanel();
    drawCut();
    drawTrees();
    editor?.refresh();
  });
  cutPanel();
  drawVolume();
  run();
  return { turn, close };
}
