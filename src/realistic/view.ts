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
import { el } from '../ui/dom';
import { cesiumSection } from '../ui/settings';
import { moveOldKey, readKey } from './key';
import { LASTS_MS, countOpening, limit, opened, usageText } from './quota';
import type { Frame, Pt } from '../volume/frame';
import { floorAreaOf, heightOf, type Model } from '../volume/model';
import { createToolbar } from '../volume/toolbar';
import { createTools, type Tools } from '../volume/tools3d';
import { createLayer, type Layer } from './layer';
import { widen } from '../volume/shape';
import { geoidHeight } from './geoid';

type Cesium = typeof CesiumNS;

/** Google Photorealistic 3D Tiles in Cesium ion. */
const GOOGLE_ASSET = 2275207;

export interface RealisticInput {
  title: string;
  frame: Frame;
  parcel: Pt[][];
  /** A point of the street side, when known: the view opens from there. */
  street?: Pt;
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

export function openRealistic(input: RealisticInput, onClose: () => void): void {
  let closed = false;
  let offset = 0;
  let showVolume = true;
  const { model } = input;
  let layer: Layer | null = null;
  let tools: Tools | null = null;
  let seen = { baseZ: NaN };
  let clearSite = true;
  // Google's walls rarely stand exactly on the cadastral line: without a margin, slivers remain.
  let margin = 0.5;
  /** Metres around the parcel; 0 = the whole city. */
  let radius = 100;

  const status = el('p', { class: 'rv-status', role: 'status' }, 'Chargement de la vue 3D…');
  const host = el('div', { class: 'rv-host' });
  const check = (label: string, value: boolean, apply: (v: boolean) => void) =>
    el('label', { class: 'rv-check' },
      el('input', { type: 'checkbox', ...(value ? { checked: true } : {}), onchange: (e) => { apply((e.target as HTMLInputElement).checked); draw(); } }), label);
  const marginInput = el('input', { id: 'rv-margin', class: 'inp mono', type: 'number', step: 0.5, min: 0, max: 10, value: margin, oninput: (e) => {
    margin = Math.min(10, Math.max(0, Number((e.target as HTMLInputElement).value) || 0));
    draw();
  } });
  const usage = el('p', { class: 'srcline' });
  const reach = el('select', { id: 'rv-radius', class: 'inp', onchange: () => { radius = Number(reach.value); near(); } },
    ...[[50, '50 m'], [100, '100 m'], [200, '200 m'], [0, 'Toute la ville']].map(([v, t]) => el('option', { value: v, ...(v === radius ? { selected: true } : {}) }, String(t))));
  const controls = el('div', { class: 'rv-panel', hidden: true },
    el('div', { class: 'vw-field' }, el('label', { for: 'rv-radius' }, 'Voisins jusqu’à'), reach),
    check('Mon volume', showVolume, (v) => { showVolume = v; }),
    check('Vider la parcelle', clearSite, (v) => { clearSite = v; marginInput.disabled = !v; }),
    el('div', { class: 'vw-field' },
      el('label', { for: 'rv-margin' }, 'Marge autour'), marginInput, el('span', { class: 'muted' }, 'm')),
    el('p', { class: 'srcline' }, 'Augmentez la marge s’il reste des morceaux de l’ancien bâtiment. Elle peut entamer les voisins.'),
    el('div', { class: 'vw-field' },
      el('label', { for: 'rv-offset' }, 'Décalage vertical'),
      el('input', { id: 'rv-offset', class: 'inp mono', type: 'number', step: 0.5, min: -20, max: 20, value: 0, oninput: (e) => {
        offset = Number((e.target as HTMLInputElement).value) || 0;
        draw();
      } }),
      el('span', { class: 'muted' }, 'm')),
    el('p', { class: 'srcline' }, 'Votre volume se modifie ici comme dans l’atelier. Ne mesurez pas et ne recopiez pas les bâtiments de Google. Les conditions de Google interdisent aussi d’en copier l’image dans un document, imprimé ou numérique. La date des images n’est pas indiquée.'), usage);
  const toolbar = createToolbar(model);
  toolbar.root.classList.add('rv-tools');
  toolbar.root.hidden = true;
  const undo = el('button', { class: 'btn', title: 'Ctrl+Z', onclick: () => model.undo() }, 'Annuler');
  const redo = el('button', { class: 'btn', title: 'Ctrl+Y', onclick: () => model.redo() }, 'Rétablir');
  const facts = el('span', { class: 'mono', 'aria-live': 'polite' });
  const back = el('button', { class: 'btn', onclick: () => close() }, 'Retour à l’atelier');
  const root = el('div', { class: 'rv', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Vue réaliste' },
    el('header', { class: 'vw-bar' }, back, el('strong', {}, `Vue réaliste — ${input.title}`), el('span', { class: 'vw-open' }, 'Volume non vérifié au PLU'), facts, el('span', { style: 'flex:1' }), undo, redo),
    el('div', { class: 'rv-stage' }, host, controls, toolbar.root, status));
  document.body.append(root);
  back.focus();

  const say = (text: string) => { status.textContent = text; status.hidden = !text; };
  const keys = (e: KeyboardEvent) => {
    e.stopPropagation(); // not twice: the workshop underneath listens too
    if (toolbar.key(e)) e.preventDefault();
  };
  // On the document: after a click in the 3D view, no element of this screen has the focus.
  document.addEventListener('keydown', keys, { capture: true });

  const n = geoidHeight(input.frame.lon0, input.frame.lat0);

  /** Only what an edit changes, drawn at once: it runs on every step of a drag. */
  function drawVolume(): void {
    const p = model.project;
    undo.disabled = !model.canUndo();
    redo.disabled = !model.canRedo();
    facts.textContent = `H ${heightOf(p).toFixed(2).replace('.', ',')} m · planchers ${floorAreaOf(p).toFixed(0)} m²`;
    if (!kept || closed || n === null) return;
    if (p.baseZ !== seen.baseZ) return draw();
    layer?.setVolumes(showVolume ? p.blocks : [], model.selected);
    tools?.refresh();
  }

  /** Keeps only what is near the parcel: Cesium does not download what lies wholly outside. */
  function near(): void {
    if (!kept || closed) return;
    const { C, viewer, tiles } = kept;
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
    // Fewer buildings leave room for finer ones.
    tiles.maximumScreenSpaceError = radius && radius <= 200 ? 8 : 16;
    viewer.scene.requestRender();
  }

  function draw(): void {
    if (!kept || closed) return;
    const { C, viewer, tiles } = kept;
    seen = { baseZ: model.project.baseZ };
    const at = (r: Pt[], h: number) => r.map((p) => C.Cartesian3.fromDegrees(...input.frame.toLonLat(p), h));
    viewer.entities.removeAll();
    const cut = clearSite && C.ClippingPolygonCollection.isSupported(viewer.scene) ? widen(input.parcel, margin) : [];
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
      // Clearing the parcel also removes Google's ground: put a plain one back, at the workshop's level.
      for (const ring of cut) {
        viewer.entities.add({
          name: 'Sol de la parcelle',
          polygon: {
            hierarchy: new C.PolygonHierarchy(at(ring, 0)), height: base - 4, extrudedHeight: base - 0.05,
            material: C.Color.fromCssColorString('#CFC8B8'), arcType: C.ArcType.GEODESIC,
          },
        });
      }
    }
    drawVolume();
    tiles.clippingPolygons = new C.ClippingPolygonCollection({ polygons: cut.map((r) => new C.ClippingPolygon({ positions: at(r, 0) })) });
    viewer.scene.requestRender();
  }

  function frameCamera(): void {
    const { C, viewer } = kept!;
    const s = input.street;
    const h = model.project.baseZ + (n ?? 45) + heightOf(model.project) / 2;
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
    } else host.append(kept.box);
    kept.viewer.resize();
    near();
    frameCamera();
    if (n !== null) {
      layer = createLayer(kept.C, kept.viewer, input.frame);
      const view = layer;
      tools = createTools({ ...view.stage, model, parcel: input.parcel[0], volumes: () => (showVolume ? view.stage.volumes() : []), hooks: { ...toolbar.hooks, onHover: () => {} } });
      toolbar.connect(tools);
      toolbar.root.hidden = false;
    }
    draw();
    if (import.meta.env.DEV) Object.assign(window, { __realistic: { layer, viewer: kept.viewer } });
    controls.hidden = false;
    usage.textContent = `${usageText()}. Le total exact est dans votre compte Cesium.`;
    say(expired && !renew && opened() >= limit() ? `Cette ouverture a plus de trois heures : des parties de la ville peuvent manquer. ${full()}` : n === null ? 'Altitudes non calées ici (hors France continentale) : parcelle et volume non affichés.' : kept.C.ClippingPolygonCollection.isSupported(kept.viewer.scene) ? '' : 'Cette carte graphique ne permet pas de vider la parcelle : le bâtiment existant reste visible.');
    const { tiles } = kept;
    const failed = tiles.tileFailed.addEventListener(() => {
      if (!closed) say(old(kept) ? (opened() < limit() ? 'Cette ouverture de Google a plus de trois heures : des parties de la ville manquent. Revenez à l’atelier et rouvrez la vue pour en demander une autre.' : `Cette ouverture a plus de trois heures : des parties de la ville manquent. ${full()}`) : 'Certaines parties du modèle n’ont pas été reçues : l’image est incomplète.');
    });
    stop = () => failed();
  }
  let stop = () => {};

  function close(): void {
    if (closed) return;
    closed = true;
    stop();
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
  // The model outlives this screen, so the listener only acts while it is open.
  model.subscribe(() => { if (!closed) drawVolume(); });
  drawVolume();
  run();
}
