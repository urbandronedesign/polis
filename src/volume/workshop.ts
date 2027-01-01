/** Volume workshop: 2D plan + 3D view of one building on one parcel. Prototype. */

import { el, clear } from '../ui/dom';
import { createPress, usesFingers } from '../ui/touch';
import type { ParcelDossier } from '../plu/fetch';
import { centroid } from '../data/geometry';
import { filetText } from '../plu/parisRules';
import { makeFrame, outerRings, polygons, signedArea, type Pt } from './frame';
import { startOutline } from './shape';
import { createModel, mendRoofs, oneBlock, upgrade, type Project } from './model';
import { outsideOf } from './blocks';
import { createToolbar } from './toolbar';
import { showKeys } from '../ui/keys';
import { formBar } from './forme/bar';
import { createForm, type FormSession } from './forme/session';
import { groundWith } from './terrain/grade';
import { createTerrain } from './terrain/panel';
import { loadRisks } from './terrain/risks';
import './terrain/terrain.css';
import { TRIAL_EVENT, trialOn } from './trials';
import { tool } from '../ui/shell';
import { createPad } from './pad';
import { openKept } from '../studies/kept';
import { EYE, eyePart } from '../studies/eye';
import { markOf, readSuns, sunsPart } from '../studies/suns';
import { figuresOf } from '../studies/table';
import { keptRules } from '../document/facts';
import { loadBrief } from '../brief/brief';
import { proposalsSection } from '../studies/list';
import { workKey } from '../project/pointer';
import { createWall } from '../studies/wall';
import { called, createShelf, withDrawn, type Drawn } from '../studies/shelf';
import { createCompare, createSunMemory } from './compare';
import { createWoods } from './plant';
import { createPlantLayer } from './plant-geo';
import { plantSection, planterOf } from './plant-tool';
import { fetchGround, fetchNeighbours, groundAt, HALF, withFine, type Ground, type Site3D } from './site3d';
import { keep } from '../data/keep';
import { dxfName, siteDxf } from '../dxf/site';
import { fetchSurvey, type Survey } from './roofs';
import { limit, opened, usageText } from '../realistic/quota';
import { setWorkshopHandle, STEP_EVENT, type WorkStep } from './handle';
import { createPlan } from './plan2d';
import { testAsks } from './recul';
import { createReculPlu } from './recul-panel';
import { createScene } from './scene3d';
import { describeRoof, measuredShare, roofsFor } from './roof-data';
import { importSection } from '../import/section';
import { scanSection } from '../splat/layer';
import { createTransit } from './transit';
import { createSimulation } from '../simulation/simulation';
import { createAnalyses } from '../analysis/host';
import { attach } from '../dataviz3d';
import { setTitleBlock, TITLE_EVENT, TITLE_FIELDS, titleBlock } from '../context/titleblock';
import { DRAWING_SCALES, RELIEFS, CONVENTION, planMasse, sectionBody, siteSection, type DrawingScale } from './drawings';
import { solidsOf } from './shade';
import { buildingAt, joined, standingOn } from './groups';
import { createCutPanel } from './cut-panel';
import { createVolumePanel, fact, n } from './volume-panel';
import { facing } from './section';
import { parcelAtPoint } from '../data/apicarto';
import { printSvg, saveSvg } from '../context/output';
import type { Format } from '../context/geo';
import { decorNote, loadDecor, paintBase, treesOf, type Decor, type Tree } from './maquette';
import { sourcesOf } from '../data/trees';
import { loadProtections } from '../data/trees/protected';
import { bareSeason, codesOf, existing } from './tree-draw';
import { cardOver, treePanel } from './tree-panel';
import { parisTime, sunPosition, sunVector } from './sunpos';
import { hoursAt, type SunGrid } from './sunhours';

const STYLE = 'polis.volume-style';
const today = () => new Date().toLocaleDateString('sv');

/** `lost`: sloped roofs that could not be read. `moved`: the cadastre has changed the parcel's corners since; the drawing is kept, its position is to be checked. */
function loadProject(key: string, corners: string): { project: Project; moved: boolean; lost: number } | null {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? 'null') as { corners: string; project: Project } | null;
    if (!s) return null;
    const { project, lost } = mendRoofs(upgrade(s.project));
    // The test rule names sides of the old outline.
    return s.corners === corners ? { project, moved: false, lost } : { project: { ...project, testRule: false, testSides: [] }, moved: true, lost };
  } catch {
    return null;
  }
}

export function openWorkshop(dossier: ParcelDossier, onClose: () => void, onSave: () => void, address = '', at: WorkStep = 'volume'): void {
  const [lon, lat] = centroid(dossier.parcel.geometry);
  const frame = makeFrame(lon, lat);
  const parts = outerRings(dossier.parcel.geometry, frame).sort((a, b) => signedArea(b) - signedArea(a));
  const parcel = parts[0];
  /** All of it: other people's land inside it is outside. */
  const land = [...parts, ...polygons(dossier.parcel.geometry, frame).flatMap((p) => p.holes)];
  if (!parcel) return onClose();
  const filets = (dossier.paris?.filets ?? []).map((f) => ({ line: f.line.map((p) => frame.toLocal(p)), name: filetText(f).split(' :')[0] }));
  const streetPoint = filets.find((f) => f.line.length)?.line[0];

  const key = `polis.volume.${dossier.parcel.id}`;
  const corners = parcel.map((p) => p.map((v) => v.toFixed(2)).join()).join(' ');
  const saved = loadProject(key, corners);
  const kept = openKept(dossier.parcel.id, key, corners, saved?.project ?? {
    blocks: oneBlock(startOutline(parcel), 4, 3), baseZ: 0, testRule: false, testSides: [],
  }, at === 'volume');
  const { start } = kept;
  const model = createModel(start);
  /** « Volume » and the proposals: the model shows one of them. */
  const shelf = createShelf(model, kept.opened, kept.closed, kept.shown);
  /** The one that is having its picture taken for « Études ». */
  let posed: Drawn | null = null;
  const beside = () => posed ?? shelf.beside()?.drawn ?? null;

  const notice = el('span', { class: 'vw-notice', role: 'status' }, saved?.moved ? 'Limites cadastrales modifiées : vérifiez la position du dessin' : saved?.lost ? 'Un toit en pente illisible a été remplacé par un toit plat : refaites-le si besoin' : '');

  // --- screen ----------------------------------------------------------------
  const planBox = el('div', { class: 'vw-view vw-plan paper' });
  const sceneBox = el('div', { class: 'vw-view vw-scene' });
  const views = el('div', { class: 'vw-views', 'data-mode': 'both' }, planBox, sceneBox);
  const panel = el('aside', { class: 'vw-panel', 'aria-label': 'Détails de l’objet choisi' });
  const list = el('aside', { class: 'vw-list list-scroll', 'aria-label': 'Objets de l’atelier' });
  /** « Forme »: one volume by its vertices, edges and faces (a trial, on unless switched off in Réglages). */
  let form: FormSession | null = null;
  /** A building of the site is being chosen, to take it away or read its roof. */
  let picking = false;
  const undo = tool('Annuler', 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3', () => (form?.on() ? form.step(true) : model.undo()), { class: 'tb small', title: 'Annuler (Ctrl+Z)', 'aria-label': 'Annuler' });
  const redo = tool('Rétablir', 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h3', () => (form?.on() ? form.step(false) : model.redo()), { class: 'tb small', title: 'Rétablir (Ctrl+Y)', 'aria-label': 'Rétablir' });
  const modes = ([['plan', 'Plan'], ['both', '2D + 3D'], ['scene', '3D']] as const).map(([m, label]) =>
    el('button', {
      type: 'button', class: m === 'both' ? 'on' : '', 'aria-pressed': String(m === 'both'),
      onclick: (e) => {
        views.dataset.mode = m;
        if (m === 'plan') form?.leave();
        for (const b of modes) {
          b.classList.toggle('on', b === e.currentTarget);
          b.setAttribute('aria-pressed', String(b === e.currentTarget));
        }
      },
    }, label));
  // The count is on the button: opening Google's city spends a monthly allowance.
  const googleCount = el('small', {});
  let city: { turn(): void; close(): void } | null = null;
  const google = tool('Vue réaliste', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', () => {
    if (covered) return;
    form?.leave();
    model.preview(null);
    covered = true;
    const back = () => {
      covered = false;
      city = null;
      countOnButton();
    };
    void import('../realistic/view').then((m) => {
      if (closed) return; // left while it was loading
      // Same model: what is changed there is changed here. This screen is hidden meanwhile, so it is redrawn once, on return.
      city = m.openRealistic({ title: dossier.parcel.id, frame, parcel: parts, enclaves: land.slice(parts.length), site: siteReady, ground: () => terrain.ground(), street: streetPoint, streetWay, model }, () => {
        back();
        refresh();
        google.focus();
      });
    }).catch((err: Error) => {
      back();
      alert(`Vue Google indisponible : ${err.message}`);
    });
  }, { 'aria-haspopup': 'dialog' });
  /** The same, in the list of the workshop, with the count of the month. */
  const googleRow = el('button', { class: 'it', type: 'button', onclick: () => google.click() }, el('span', {}, 'Vue réaliste'), googleCount);
  const countOnButton = () => {
    googleCount.textContent = `Google, à regarder : ${opened()} sur ${limit()} ce mois`;
    google.title = googleRow.title = `Ville 3D de Google, avec votre clé Cesium. ${usageText()}.`;
  };
  countOnButton();
  const toolsPlace = el('div', { class: 'act-tools' });
  const cutToggle = tool('Coupe', null, () => { cut.toggle(); if (cut.on()) go('coupe'); }, { 'aria-pressed': 'false', title: 'Couper le site, sur la maquette et sous les vues' });
  const title = el('h1', {}, 'Volume');
  const toWall = tool('Études', 'M4 5h7v6H4zM13 5h7v6h-7zM4 13h7v6H4zM13 13h7v6h-7z', () => goStep('studies'), { class: 'tb small', hidden: '', title: 'Études : revenir au mur' });
  const root = el('div', { id: 'workshop', class: 'vw', role: 'region', 'aria-label': 'Atelier volume' },
    el('header', { class: 'act vw-bar', role: 'toolbar', 'aria-label': 'Actions du volume' },
      toWall, title, toolsPlace, undo, redo, tool('Enregistrer', 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', () => onSave(), { class: 'tb small', title: 'Enregistrer le projet (Ctrl+S)', 'aria-label': 'Enregistrer' }), el('span', { class: 'vw-gap' }),
      el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Vues' }, ...modes), google, cutToggle),
    list, views, panel);
  views.append(notice);
  const dxf = (): void => {
    model.preview(null);
        if (!site) {
          notice.textContent = 'Voisins et terrain en cours de chargement : réessayez dans quelques secondes.';
          return;
        }
        const text = siteDxf({ parcelId: dossier.parcel.id, frame, parcel: polygons(dossier.parcel.geometry, frame), site: seen!, project: model.project, finished: terrain.finished(), date: new Date() });
        const url = URL.createObjectURL(new Blob([text], { type: 'application/dxf' }));
        el('a', { href: url, download: dxfName(dossier.parcel.id) }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  document.body.append(root);
  const unpad = createPad(root);

  let closed = false;
  let covered = false;
  let site: Site3D | null = null;
  /** The site as studied: buildings taken away count like the existing one on the parcel. */
  let seen: Site3D | null = null;
  let seenFor: string[] | undefined;
  let siteVersion = 0;
  function look(): void {
    seenFor = model.project.hidden;
    const gone = new Set(seenFor);
    siteVersion++;
    wall?.refresh();
    seen = site && (gone.size ? { ...site, neighbours: site.neighbours.map((b) => (b.id && gone.has(b.id) ? { ...b, onParcel: true } : b)) } : site);
  }
  let siteArrived = (_: Site3D): void => {};
  const siteReady = new Promise<Site3D>((done) => { siteArrived = done; });
  const ending = new AbortController();
  let roofNote = '';
  let siteNote = 'Chargement des voisins et du terrain (IGN)…';
  // Hover value, shared by both views.
  let grid: SunGrid | null = null;
  let words: (v: number) => string | null = () => null;
  const tipFor = (host: HTMLElement) => {
    const tip = el('div', { class: 'vw-tip mono', hidden: true });
    host.append(tip);
    return (p: Pt | null, x: number, y: number) => {
      const h = p && grid ? hoursAt(grid, p) : null;
      const text = h === null ? null : words(h);
      tip.hidden = text === null;
      if (text === null) return;
      tip.textContent = text;
      tip.style.transform = `translate(${Math.min(x + 14, host.clientWidth - 130)}px, ${Math.max(4, y - 34)}px)`;
    };
  };
  /** The setbacks that were confirmed, along the limits the person marks (a trial). */
  const reculPlu = createReculPlu({
    dossier, model, parcel, corners, changed: () => { aimWalls(); refresh(); },
    showScene: () => { if (views.dataset.mode === 'plan') modes[1].click(); },
    showPlan: () => { if (views.dataset.mode === 'scene') modes[1].click(); },
    say: (text) => { notice.textContent = text; },
  });
  /** While walls are marked, a touch marks: the tools rest. */
  function aimWalls(): void {
    const on = !!reculPlu.bay();
    scene.tools.setAiming('baies', on);
    views.classList.toggle('picking', picking || on);
  }
  const plan = createPlan(planBox, model, {
    recul: reculPlu,
    parcel,
    land,
    get site() { return seen; },
    soil: () => soilNow(),
    filets,
    many: () => toolbar.many(),
  }, tipFor(planBox));
  /** Along the street before the parcel: the published façade line, else the street itself (OpenStreetMap). For the gizmo's axes. */
  const streetWay = async (): Promise<Pt | null> => {
    const mid: Pt = [0, 1].map((i) => (Math.min(...parcel.map((p) => p[i])) + Math.max(...parcel.map((p) => p[i]))) / 2) as Pt;
    const at = facing(mid, filets.map((f) => f.line)) ?? facing(mid, (await getDecor()).streets.map((s) => s.line));
    const d = at ? Math.hypot(at[0] - mid[0], at[1] - mid[1]) : 0;
    return at && d > 0.1 ? [-(at[1] - mid[1]) / d, (at[0] - mid[0]) / d] : null;
  };
  const toolbar = createToolbar(model, parcel, land, { open: (what) => go(what === 'plant' ? 'plantes' : 'projet') });
  toolsPlace.append(toolbar.row);
  // The tools draw in the 3D view: choosing one brings it back.
  toolbar.row.addEventListener('click', () => { if (views.dataset.mode === 'plan') modes[1].click(); }, true);
  sceneBox.append(toolbar.root, toolbar.turn);
  let scene: ReturnType<typeof createScene>;
  try {
    scene = createScene(sceneBox, model, parcel, streetPoint, { ...toolbar.hooks, onHint: (t) => { if (!form?.on()) toolbar.hooks.onHint(t); } }, streetWay, land, () => reculPlu.asks(), () => reculPlu.bay());
    toolbar.connect(scene.tools);
  } catch {
    plan.dispose();
    root.remove();
    alert('La vue 3D n’a pas pu démarrer : WebGL est indisponible dans ce navigateur.');
    return onClose();
  }

  /** Roofs around as measured by IGN, for the sun map only; null until received, or where there are none. */
  let survey: Survey | null = null;

  /** Existing buildings that stay beside the project. */
  const staying = (): Pt[][] => (seen?.neighbours ?? []).filter((b) => showExisting || !b.onParcel).map((b) => b.ring);
  /** The ground answers to the building (a trial, on unless switched off in Réglages). */
  const terrain = createTerrain({
    parcelId: dossier.parcel.id, model, land, view: sceneBox, ground: () => site?.ground ?? null,
    beside,
    changed: () => { plantLayer.update(); scene.update(); cut.refresh(); compare.refresh(); groundChanged(); },
    kept: staying,
    risks: () => loadRisks(dossier.parcel.id, { frame, lon, lat, parcel: polygons(dossier.parcel.geometry, frame), codeInsee: dossier.parcel.codeInsee ?? null }),
    look({ p, z }) {
      if (views.dataset.mode === 'plan') modes[1].click();
      const { camera, orbit, datum, render } = scene.stage;
      const from = camera.position.clone().sub(orbit.target);
      orbit.target.set(p[0], z - datum(), -p[1]);
      camera.position.copy(orbit.target).add(from.clampLength(orbit.minDistance, 60));
      orbit.update();
      render();
    },
    seen({ p, z }) {
      if (!standsHere()) return null;
      const { camera, orbit, datum } = scene.stage;
      const v = orbit.target.clone().set(p[0], z - datum(), -p[1]).project(camera);
      return Math.abs(v.z) < 1 && Math.abs(v.x) < 1 && Math.abs(v.y) < 1 ? { x: ((v.x + 1) / 2) * sceneBox.clientWidth, y: ((1 - v.y) / 2) * sceneBox.clientHeight } : null;
    },
  });
  const unfollow = scene.stage.onDraw(terrain.follow);

  // Trees planted by the student (plant.ts): in every style of the 3D view, on IGN's ground.
  const plantLayer = createPlantLayer(scene.stage, model, (mine) => terrain.ground(mine), beside);
  planterOf(model).setSite({ land, ground: () => terrain.ground(), buildings: staying });

  // --- panel -----------------------------------------------------------------
  let wall: ReturnType<typeof createWall> | null = null;
  let day = today();
  let minutes = 12 * 60;
  let showExisting = false;
  /** The view shows what the simulation counts. */
  let stateShown: 'avec' | 'actuel' | 'sans' = 'avec';
  const standing = () => (stateShown === 'avec' ? showExisting : stateShown === 'actuel');
  let sunFrame = 0;
  function applySun(): void {
    const s = sunPosition(parisTime(day, minutes), lon, lat);
    plantLayer.setWinter(bareSeason(day)); // before the shadows are drawn
    scene.setSun(sunVector(s));
    drawWoods();
    cancelAnimationFrame(sunFrame);
    sunFrame = requestAnimationFrame(() => { if (!closed) drawPlanStyle(); });
    wall?.refresh();
  }
  // --- style of the 3D view --------------------------------------------------
  let decor: Decor | null = null;
  let asked: Promise<Decor> | null = null;
  /** One request at a time for the streets, parks and trees; asked again only when something was missing. */
  const getDecor = (): Promise<Decor> => {
    if (decor) return Promise.resolve(decor);
    asked ??= loadDecor(frame).then((got) => {
      if (!got.missing.length) decor = got;
      return got;
    }).finally(() => { asked = null; });
    return asked;
  };
  let grown: { decor: Decor; survey: Survey | null; ground: Ground | null; trees: Tree[] } | null = null;
  const withPlanted = createWoods();
  /** Existing trees, then those planted in the drawing shown (`Tree.planted`). */
  const grownNow = (of: Decor, ground: Ground | null): Tree[] => {
    if (grown?.decor !== of || grown.survey !== survey || grown.ground !== ground) grown = { decor: of, survey, ground, trees: treesOf(of.trees, survey, ground) };
    return grown.trees;
  };
  const treesNow = (of: Decor): Tree[] => withPlanted(grownNow(of, site?.ground ?? null), model.project);
  // --- trees: species shown, pointed at, read ---------------------------------
  let essencesOn = false;
  let species: string | null = null;
  /** Colours, species pointed at and season, in the 3D view. */
  let season: boolean | null = null;
  function drawWoods(): void {
    const winter = bareSeason(day);
    scene.setWoods({ essences: essencesOn, pick: species, winter });
    if (winter !== season && shown && cardOn) cardNote.textContent = `${decorNote(shown, treesNow(shown), !!survey)}${winterNote()}`;
    season = winter;
  }
  const treeBox = treePanel({
    load: () => {
      treeBox.say('Arbres : chargement…');
      askProtected();
      void getDecor().then((got) => { if (!closed) treeBox.set(got, treesNow(got)); });
    },
    pick: (key) => { species = key; drawWoods(); drawPlanStyle(); cut.drawStrip(); },
    essences: (shown) => { essencesOn = shown; drawWoods(); },
    roots: (shown) => { rootsOn = shown; drawPlanStyle(); },
  });
  let rootsOn = false;
  let guarded = false;
  function askProtected(): void {
    if (guarded) return;
    guarded = true;
    treeBox.setProtected(null);
    const [[w, s], [e, n]] = [frame.toLonLat([-HALF, -HALF]), frame.toLonLat([HALF, HALF])];
    void loadProtections({ w, s, e, n }, dossier.parcel.geometry).then((p) => { guarded = !p.failed.length; if (!closed) treeBox.setProtected(p); });
  }
  {
    const [onPlan, onScene] = [cardOver(planBox), cardOver(sceneBox)];
    let frameOf = 0;
    const find = (e: PointerEvent): Tree | null => {
      const t = e.target as Element;
      return sceneBox.contains(t) && t.tagName === 'CANVAS' ? scene.treeAt(e.clientX, e.clientY) : planBox.contains(t) ? plan.treeAt(e.clientX, e.clientY) : null;
    };
    const off = () => { cancelAnimationFrame(frameOf); onPlan(null, 0, 0); onScene(null, 0, 0); };
    views.addEventListener('pointermove', (e) => {
      if (!shown || !cardOn || e.pointerType === 'touch') return;
      if (e.buttons) return off();
      cancelAnimationFrame(frameOf);
      frameOf = requestAnimationFrame(() => {
        if (closed) return;
        const t = find(e);
        for (const [host, say] of [[planBox, onPlan], [sceneBox, onScene]] as const) {
          const b = host.getBoundingClientRect();
          say(host.contains(e.target as Element) ? t : null, e.clientX - b.left, e.clientY - b.top);
        }
      });
    });
    views.addEventListener('pointerleave', off);
    views.addEventListener('wheel', off, { passive: true });
    const read = createPress();
    views.addEventListener('pointerdown', (e) => read.down(e, !picking && !reculPlu.bay() && !scan.takes(e)), true);
    // A click keeps the card in the panel; on a touch screen it is the only way to read a tree.
    views.addEventListener('pointerup', (e) => {
      if (!read.up(e) || !shown || !cardOn) return;
      const t = find(e);
      if (t) treeBox.read(t);
    }, true);
  }
  let shown: Decor | null = null; // what the card model shows now, even incomplete
  let coded: { of: Tree[]; codes: Map<string, string> } | null = null;
  const codesNow = (of: Decor): Map<string, string> => {
    const trees = treesNow(of);
    if (coded?.of !== trees) coded = { of: trees, codes: codesOf(trees) };
    return coded.codes;
  };
  /** The plan follows the same style, date and hour as the 3D view. */
  function drawPlanStyle(): void {
    if (!shown || !cardOn) return plan.setArt(null);
    plan.setArt({ models: modelsNow(), solids: solidsOf(seen, showExisting), decor: shown, trees: treesNow(shown), sun: sunVector(sunPosition(parisTime(day, minutes), lon, lat)),
      codes: codesNow(shown), pick: species, winter: bareSeason(day), roots: rootsOn });
  }
  let cardOn = false;
  let cardRun = 0;
  const cardNote = el('p', { class: 'srcline', role: 'status' });
  const winterNote = () => (bareSeason(day) ? ' De mi-novembre à fin mars, les arbres caducs sont dessinés sans feuilles ; leur ombre est celle du tronc et des branches. Feuillage inconnu : couronne pâle et ombre plus claire, l’arbre peut être nu.' : '');
  const credit = el('p', { class: 'vw-credit', hidden: true }, 'IGN BD TOPO, LiDAR HD · © contributeurs OpenStreetMap');
  sceneBox.append(credit);
  const styles = ([[false, 'Étude'], [true, 'Maquette']] as const).map(([on, label]) =>
    el('button', { class: 'chip', onclick: () => {
      if (on === cardOn) return;
      cardOn = on;
      keep(STYLE, on ? 'maquette' : 'etude');
      void drawStyle();
    } }, label));
  const shootWith = (use: (blob: Blob) => void | Promise<void>): void => {
    shoot.disabled = toPages.disabled = true;
    const scanned = scan.credit();
    const text = `Parcelle ${dossier.parcel.id} · ${scanned ? `${scanned} · ` : ''}${credit.hidden ? 'IGN BD TOPO' : credit.textContent} · ${new Date().toLocaleDateString('fr-FR')} · volume non vérifié au PLU`;
    const move = { back: (): void => undefined };
    // Handles, picked roof and pointed value belong to the screen, not to a board.
    const picked = model.selected;
    model.select(null);
    const unhush = data.hush();
    void scan.ready().then(() => new Promise((r) => { requestAnimationFrame(() => requestAnimationFrame(r)); })).then(() => {
      move.back = analyses.pose();
      return scene.picture(2400, text);
    }).finally(() => move.back()).then((blob) => simulation.withKey(blob)).then((blob) => data.withKey(blob)).then((blob) => analyses.withKey(blob)).then((blob) => {
      if (closed) return;
      if (!blob) {
        cardNote.textContent = 'Image abandonnée : le dessin a changé pendant l’enregistrement. Recommencez.';
        return;
      }
      return use(blob);
    }).catch((e: Error) => { cardNote.textContent = `Image non enregistrée : ${e.message || 'la carte graphique a refusé cette taille'}.`; })
      .finally(() => {
        shoot.disabled = toPages.disabled = false;
        unhush();
        if (!closed && !model.selected) model.select(picked);
      });
  };
  /** The finished ground, only where the project is shown. */
  const standsHere = () => (stateShown === 'avec' && !compare.isOpen() ? terrain.finished() : null);
  const shoot = el('button', { class: 'btn', onclick: () => shootWith((blob) => {
    const url = URL.createObjectURL(blob);
    el('a', { href: url, download: `${cardOn ? 'maquette' : 'volume'}-${dossier.parcel.id}.png` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }) }, 'Enregistrer l’image');
  /** What the state on screen stands on: finished with the project, else as IGN measured it. */
  const soilNow = (): Ground | null => (stateShown === 'avec' ? terrain.ground() : site?.ground ?? null);
  /** Polis's own model only: the « Vue réaliste » is another view, and its images never go in a document. */
  const toPages = el('button', { class: 'btn', onclick: () => shootWith(async (blob) => {
    const { addToDocument } = await import('../document/pictures');
    const read = analyses.title();
    await addToDocument(dossier.parcel.id, blob, {
      title: read || (cardOn ? 'Maquette du site et du projet' : 'Volume étudié'),
      caption: `${read ? 'Calcul de Polis sur la maquette. ' : ''}Vue 3D du ${new Date().toLocaleDateString('fr-FR')}, sans échelle. Volume non vérifié au PLU.`,
      source: [scan.credit(), credit.hidden ? 'IGN BD TOPO' : credit.textContent].filter(Boolean).join(' · '),
    });
    cardNote.textContent = 'Vue ajoutée au dossier d’analyse.';
  }) }, 'Ajouter au dossier d’analyse');
  const styleBox = el('section', {}, el('p', { class: 'eyebrow' }, 'Rendu du plan et de la 3D'),
    el('div', { class: 'vw-group', role: 'group', 'aria-label': 'Rendu du plan et de la 3D' }, ...styles), cardNote, el('div', { class: 'actions' }, shoot, toPages));

  // --- drawings at scale -----------------------------------------------------
  const pick = <T extends string>(label: string, options: [T, string][], value: T): HTMLSelectElement => {
    const s = el('select', { id: `vw-${label.replace(/\W+/g, '-')}`, class: 'inp' }, ...options.map(([v, t]) => el('option', { value: v }, t)));
    s.value = value;
    return s;
  };
  const kindBox = pick('Dessin', [['plan', 'Plan masse'], ['coupe', 'Coupe']], 'plan');
  const formatBox = pick('Feuille', [['A4', 'A4'], ['A3', 'A3']], 'A3');
  const scaleBox = pick('Échelle', DRAWING_SCALES.map((s): [string, string] => [String(s), `1:${s}`]), '500');
  const reliefBox = pick('Hauteurs', RELIEFS.map((r): [string, string] => [String(r), r === 1 ? 'Vraies' : `Multipliées par ${r}`]), '1');
  const shadeBox = pick('Ombres', [['soleil', 'Soleil, date et heure choisies'], ['convention', 'Convention : 45°, nord-ouest']], 'soleil');
  /** Existing buildings taken away: shown dashed on the drawings. */
  const goneNow = () => (showExisting ? [] : solidsOf(seen, true).filter((s) => s.own));
  reliefBox.onchange = () => cut.drawStrip();

  // --- section ---------------------------------------------------------------
  const reculNow = () => (trialOn('recul') ? { parcel, asks: reculPlu.asks() ?? testAsks(model.project, parcel) } : undefined);
  const cut = createCutPanel({
    key: `polis.volume-cut.${dossier.parcel.id}`, parcel, land, facades: filets.map((f) => f.line), street: streetPoint, scene, plan, relief: reliefBox,
    floor: () => model.project.baseZ,
    solids: () => solidsOf(seen, showExisting),
    streets: () => (decor?.streets ?? []).map((s) => s.line),
    loadStreets: async () => (await getDecor()).streets.map((s) => s.line),
    picture: (line, box, mm, ex) => sectionBody({ label: '', parcel: parts, project: model.project, solids: solidsOf(seen, showExisting), decor: shown, trees: shown ? treesNow(shown) : [], ground: site?.ground ?? null, finished: standsHere(), sun: [0, 0, 1], hour: '', models: modelsNow(), gone: goneNow(), pick: species, recul: reculNow() }, line, box, mm, 5, ex),
    closed: () => closed,
    toggled: (on) => {
      cutToggle.setAttribute('aria-pressed', String(on));
      if (on) kindBox.value = 'coupe';
    },
  });
  views.append(cut.strip);
  const drawNote = el('p', { class: 'srcline', role: 'status' });
  async function drawing(use: (svg: string, name: string, format: Format) => void): Promise<void> {
    if (!site) {
      drawNote.textContent = 'Voisins et terrain en cours de chargement : réessayez dans quelques secondes.';
      return;
    }
    drawNote.textContent = decor ? '' : 'Rues, parcs et arbres : chargement…';
    const got = await getDecor();
    if (closed) return;
    drawNote.textContent = got.missing.length ? `Non récupéré : ${got.missing.join(', ')}.` : '';
    const format = formatBox.value as Format;
    const input = {
      format, scale: Number(scaleBox.value) as DrawingScale, label: dossier.parcel.id, parcel: parts, project: model.project, solids: solidsOf(seen, showExisting),
      decor: got, trees: treesNow(got), ground: site.ground, finished: standsHere(), sun: shadeBox.value === 'convention' ? CONVENTION : sunVector(sunPosition(parisTime(day, minutes), lon, lat)),
      place: address, ...titleBlock, models: modelsNow(), gone: goneNow(), cut: cut.on() ? cut.line() : null, recul: reculNow(), winter: bareSeason(day), mono: monoBox.checked, roots: rootsOn,
      hour: shadeBox.value === 'convention' ? null : `${new Date(`${day}T12:00`).toLocaleDateString('fr-FR')} à ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}, heure légale`,
    };
    const svg = kindBox.value === 'plan' ? planMasse(input) : siteSection(input, cut.line(), Number(reliefBox.value));
    use(svg, `${kindBox.value === 'plan' ? 'plan-masse' : 'coupe'}-${dossier.parcel.id}-${scaleBox.value}-${format}`.replace(/[^\w]+/g, '-').toLowerCase(), format);
  }
  const monoBox = el('input', { type: 'checkbox' }) as HTMLInputElement;
  // The same title block as on the maps.
  const titleFields = TITLE_FIELDS.map(([key, label]) => {
    const input = el('input', { id: `vw-title-${key}`, class: 'inp', maxlength: 80, autocomplete: 'off', value: titleBlock[key], oninput: () => setTitleBlock(key, input.value) });
    document.addEventListener(TITLE_EVENT, () => { if (input.value !== titleBlock[key]) input.value = titleBlock[key]; }, { signal: ending.signal });
    return el('div', { class: 'vw-field' }, el('label', { for: input.id }, label), input);
  });
  const drawBox = el('section', {}, el('p', { class: 'eyebrow' }, 'Plan masse et coupe à l’échelle'),
    ...([['Dessin', kindBox], ['Feuille', formatBox], ['Échelle', scaleBox], ['Ombres', shadeBox]] as const).map(([label, s]) => el('div', { class: 'vw-field' }, el('label', { for: s.id }, label), s)),
    el('p', { class: 'eyebrow' }, 'Cartouche'), ...titleFields,
    el('label', { class: 'rv-check' }, monoBox, 'Une seule encre (noir et gris)'),
    el('p', { class: 'srcline' }, 'La coupe ouverte est marquée sur le plan masse.'),
    el('div', { class: 'actions' },
      el('button', { class: 'btn', onclick: () => void drawing((svg, name, format) => printSvg(svg, name, format, root)) }, 'Imprimer ou PDF'),
      el('button', { class: 'btn', onclick: () => void drawing(saveSvg) }, 'SVG')), drawNote);
  async function drawStyle(): Promise<void> {
    const run = ++cardRun;
    styles.forEach((b, i) => {
      b.classList.toggle('on', !!i === cardOn);
      b.setAttribute('aria-pressed', String(!!i === cardOn));
    });
    if (!cardOn) {
      credit.hidden = true;
      cardNote.textContent = 'Volumes et terrain seuls, pour dessiner.';
      drawPlanStyle();
      scene.setCard(null);
      return showData();
    }
    cardNote.textContent = 'Rues, parcs et arbres : chargement…';
    const got = await getDecor();
    if (closed || run !== cardRun) return;
    const trees = treesNow(got);
    scene.setCard({ base: paintBase(got, 3072), trees: existing(trees) });
    showData();
    credit.textContent = ['IGN BD TOPO, LiDAR HD', ...new Set([...sourcesOf(trees.flatMap((t) => t.record ?? [])).map((s) => s.split(',')[0].replace(' (ODbL)', '')), ...(got.greens.length ? ['© contributeurs OpenStreetMap'] : [])])].join(' · ');
    credit.hidden = false;
    shown = got;
    drawWoods();
    treeBox.set(got, trees);
    askProtected();
    drawPlanStyle();
    cut.drawStrip();
    cardNote.textContent = `${decorNote(got, trees, !!survey)}${winterNote()}`;
  }
  const volumes = createVolumePanel({
    model, parcel, land, many: () => toolbar.many(), go: () => go('projet'), say: (text) => { notice.textContent = text; },
    drawn: () => {
      steps();
      terrain.refresh();
    },
    levelElsewhere: () => trialOn('terrain'), footing: (b) => terrain.footing(b), plu: reculPlu,
  });
  function steps(): void {
    const s = form?.on() ? form.state() : { canUndo: model.canUndo(), canRedo: model.canRedo() };
    undo.disabled = !s.canUndo;
    redo.disabled = !s.canRedo;
  }
  const siteBox = el('section', {});
  const transit = createTransit({
    frame, stage: scene.stage, views,
    // On a narrow screen half the height is too little for a district.
    wide: () => { if (views.dataset.mode !== 'scene' && matchMedia('(max-width: 820px)').matches) modes[2].click(); },
  });
  let importFrame = 0;
  const imports = importSection({
    stage: scene.stage, frame, parcel, parcelId: dossier.parcel.id, ground: () => site?.ground ?? null, baseZ: () => model.project.baseZ,
    // Typing or holding an arrow moves a model many times a second: the plan, the cut and the sun follow once a frame.
    onChange: () => {
      if (closed) return;
      scene.update();
      cancelAnimationFrame(importFrame);
      importFrame = requestAnimationFrame(() => {
        if (closed) return;
        drawPlanStyle();
        cut.refresh();
        simulation.changedProject();
        analyses.refresh();
      });
    },
  });
  /** A Gaussian splat scan of the site, to look at only. */
  const scan = scanSection({
    stage: scene.stage, plan: { host: planBox, at: plan.at }, parcel, parcelId: dossier.parcel.id, ground: () => site?.ground ?? null,
    showPlan: () => { if (views.dataset.mode === 'scene') modes[1].click(); },
    onHide: () => { if (!closed) showSite(); },
    onAim: (why, on) => scene.tools.setAiming(why, on),
    project: { state: () => model.project, canUndo: model.canUndo, canRedo: model.canRedo, active: () => !covered && !closed && !model.busy() },
  });
  /** Blocks that the scan shows leave the 3D view only: plan, section and sun keep them. */
  function showSite(): void {
    scene.setSite(seen && { ...seen, neighbours: seen.neighbours.filter((n) => !scan.hides(n)) }, standing());
    showData();
  }
  /** The ground once the project is built; null when the earth is left as it is. */
  const finishedNow = (): Ground | null => { const g = terrain.finished(); return g && groundWith(g); };
  const modelsNow = () => imports.models().filter((m) => m.placement().visible);
  const simulation = createSimulation({
    frame, stage: scene.stage, views, parcel, codeInsee: dossier.parcel.codeInsee, day, minutes,
    now: () => ({ site: seen, showExisting, baseZ: model.project.baseZ, blocks: model.project.blocks, plants: model.project.plants, models: modelsNow().flatMap((m) => m.solids()), finished: finishedNow() }),
    trees: async () => {
      const got = await getDecor();
      return { trees: treesNow(got), missing: got.missing };
    },
    onTime(d, m) {
      [day, minutes] = [d, m];
      applySun();
    },
    onPlan: (m) => {
      grid = m?.grid ?? null;
      if (m) words = m.words;
      plan.setSunMap(m);
    },
    onState(state) {
      stateShown = state;
      plantLayer.setAbsent(state !== 'avec');
      scene.setAbsent(state !== 'avec');
      planBox.classList.toggle('no-project', state !== 'avec');
      showSite();
      cut.refresh();
      groundChanged(); // the plan's contours are those of the state shown
    },
    busy: () => picking || !!reculPlu.bay() || scan.aiming() || toolbar.busy(),
    onShown: (on) => scene.setMapped(on),
    onMap: () => {
      compare.close(); // a map would cover both halves
      data.set('');
      analyses.stop();
    },
  });
  views.append(simulation.bar);
  // One line under the views: what is set once goes to the details of « Soleil ».
  const paceBox = el('section', {}, el('p', { class: 'eyebrow' }, 'Faire défiler, dates repères'), el('div', { class: 'actions' }, ...simulation.bar.querySelectorAll<HTMLElement>('.sm-what, .sm-marks')));
  /** Data on the model (src/dataviz3d): one theme at a time. */
  const data = attach({
    frame, stage: scene.stage, views, dossier, transit,
    busy: () => picking || !!reculPlu.bay() || scan.aiming() || toolbar.busy(),
    onTheme: () => {
      compare.close();
      simulation.setMap('');
      analyses.stop();
    },
    picked: () => !!model.selected,
  });
  /** Analyses of the site (src/analysis): fetched when chosen, one at a time. */
  const analyses = createAnalyses({
    frame, stage: scene.stage, views, dossier, parcel,
    now: () => ({ site: seen, showExisting, baseZ: model.project.baseZ, blocks: model.project.blocks, plants: model.project.plants, models: modelsNow().flatMap((m) => m.solids()), finished: finishedNow() }),
    busy: () => picking || !!reculPlu.bay() || scan.aiming() || toolbar.busy(),
    onStart: () => {
      compare.close();
      data.set('');
      simulation.setMap('');
    },
    lines: transit,
    trees: async () => { const got = await getDecor(); return { trees: treesNow(got), missing: got.missing }; },
    onState(state) {
      stateShown = state;
      plantLayer.setAbsent(state !== 'avec');
      scene.setAbsent(state !== 'avec');
      planBox.classList.toggle('no-project', state !== 'avec');
      showSite();
      cut.refresh();
      groundChanged(); // the plan's contours are those of the state shown
    },
  });
  const sunMemory = createSunMemory(model, () => simulation.sun(), terrain.key);
  const compare = createCompare({
    host: sceneBox, model, shelf, scene, land, moved: terrain.worked,
    // Worked out for all of them, for the day of the bar; else what was read on the map of each.
    sun: { ...sunMemory, of(blocks, trees, z = model.project.baseZ) {
      const t = wall?.suns.of(null, { blocks, z, plants: trees ?? [] }, day);
      return t && !t.old ? { state: 'ready', day, limits: t.limits, parcel: t.parcel === null ? null : { shares: [], mean: t.parcel }, around: t.around === null ? null : { with: t.around, without: NaN } } : sunMemory.of(blocks, trees, z);
    } },
    changed: () => { plantLayer.update(); scene.update(); },
    onOpen: () => {
      const was = views.dataset.mode;
      form?.leave();
      modes[2].click();
      data.set('');
      simulation.setMap('');
      analyses.stop();
      requestAnimationFrame(() => { if (!closed) cut.refresh(); });
      return () => { requestAnimationFrame(() => { if (!closed) cut.refresh(); }); if (!closed && views.dataset.mode === 'scene') modes[was === 'plan' ? 0 : was === 'both' ? 1 : 2].click(); };
    },
  });
  const shaping = form = createForm({
    stage: scene.stage, model, parcel, land,
    neighbours: () => seen?.neighbours ?? [],
    show: scene.setForm,
    before: scene.before,
    rest: (on) => scene.tools.setAiming('form', on),
    say: (text, bad) => toolbar.say(text, bad),
    changed: () => showForm(),
    keys: () => showKeys('forme'),
    off: () => (picking || reculPlu.bay() || scan.aiming() || toolbar.busy() ? 'Terminez d’abord l’outil en cours.' : compare.isOpen() ? 'Fermez d’abord la comparaison.' : null),
  });
  const bar = formBar(shaping, () => showKeys('forme'));
  toolsPlace.append(bar.open, bar.row);
  const groundBox = el('div', {}, terrain.root);
  const modify = el('section', {}, el('p', { class: 'eyebrow' }, 'Modifier'), toolbar.list);
  function showForm(): void {
    const on = shaping.on();
    if (on === bar.row.hidden) {
      // One thing at a time: whole volumes are changed outside this mode.
      toolbar.row.hidden = modify.hidden = volumes.top.hidden = volumes.rest.hidden = groundBox.hidden = on;
      bar.row.hidden = bar.panel.hidden = !on;
      if (on) { go('projet'); if (views.dataset.mode === 'plan') modes[1].click(); }
    }
    bar.open.hidden = on || !trialOn('form');
    bar.refresh();
    steps();
  }
  const ground = { on: trialOn('terrain') };
  const trial = () => {
    if (!trialOn('form')) shaping.leave();
    if (trialOn('terrain') !== ground.on) {
      ground.on = !ground.on;
      terrain.toggle();
      void refine();
    }
    scene.setSoil(trialOn('terrain') ? terrain : null);
    cut.refresh();
    showForm();
    volumes.draw();
  };
  document.addEventListener(TRIAL_EVENT, trial);
  const proposals = proposalsSection(model, shelf, {
    note: kept.note, compare: () => compare.open(),
    leaving: () => leavingDrawing(),
  });
  const plants = plantSection(model);

  // --- « Études »: the wall, over the views -----------------------------------
  const clockNow = () => `${new Date(`${day}T12:00`).toLocaleDateString('fr-FR')} à ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
  /** The drawing changes hands: what was worked out for it is kept, what was begun is put away. */
  const leavingDrawing = () => { sunMemory.keep(); form?.leave(); };
  const eyeSlot = eyePart.slot(dossier.parcel.id);
  const wallWoods = createWoods();
  /** Even when some of it did not come: then it is asked again the next time. */
  let lastDecor: Decor | null = null;
  /** Which streets and trees the pictures were drawn with. */
  const decorSeen = new WeakMap<Decor, number>();
  let decors = 0;
  const decorNo = (): number => { const d = decor ?? lastDecor; if (!d) return 0; if (!decorSeen.has(d)) decorSeen.set(d, ++decors); return decorSeen.get(d)!; };
  let lost: string[] = [];
  /** Neighbours and their roofs are there, or will not come: from here on the sun is worked out on the whole site. */
  let whole = false;
  const sunSlot = sunsPart.slot(dossier.parcel.id);
  /** An imported model as it stands: another file at the same place is another one. */
  const bodies = new WeakMap<object, { at: string; mark: string }>();
  const modelMarks = () => modelsNow().map((m) => {
    const at = JSON.stringify(m.placement());
    let had = bodies.get(m);
    if (had?.at !== at) bodies.set(m, had = { at, mark: markOf(at + JSON.stringify(m.solids().map((s) => [s.rings, s.top - s.base]), (_, v) => (typeof v === 'number' ? Math.round(v * 100) : v))) });
    return had.mark;
  });
  const measured = new WeakMap<Drawn['blocks'], { key: string; got: ReturnType<typeof figuresOf> }>();
  /** What stands round the parcel, for the pictures. */
  const aroundNow = async () => {
     if (!site) return null;
     const got = lastDecor = await getDecor();
     return { parcel: parts, solids: solidsOf(seen, showExisting), decor: got, ground: site.ground, sun: sunVector(sunPosition(parisTime(day, minutes), lon, lat)), winter: bareSeason(day), models: modelsNow() };
  };
  const shownFor = (d: Drawn) => {
    const project = withDrawn(model.settled, d);
    const ground = site?.ground ?? null;
    const old = decor ?? lastDecor;
    return { project, finished: terrain.worked(d.blocks, d.z), trees: wallWoods(old ? grownNow(old, ground) : NO_TREES, project) };
  };
  const studies = wall = createWall({
    model, shelf, parcel: parts, note: kept.note,
    around: aroundNow,
    shown: shownFor,
    table: {
      figures(d) {
        const key = JSON.stringify([d.z, d.plants.length, terrain.key(), siteVersion]);
        const had = measured.get(d.blocks);
        if (had?.key === key) return had.got;
        const got = figuresOf(model.settled, d, land, (x) => terrain.worked(x.blocks, x.z));
        measured.set(d.blocks, { key, got });
        return got;
      },
      asked: () => { const b = loadBrief(dossier.parcel.id); return { floors: b?.targetGfaM2 ?? null, storeys: b?.targetStoreys ?? null, height: b?.targetHeightM ?? null }; },
      rules: () => keptRules(dossier).map((k) => k.fact),
    },
    suns: {
      read() { try { return readSuns(JSON.parse(localStorage.getItem(sunSlot) ?? 'null')); } catch { return null; } },
      keep: (s) => keep(sunSlot, JSON.stringify(s)),
      site: () => (!whole || !seen ? null : markOf(JSON.stringify([seen.neighbours.length, seen.neighbours.filter((b) => b.roof).length, seen.ground && [seen.ground.source, seen.ground.n, seen.ground.half, seen.ground.patches?.length ?? 0], !!survey, model.settled.hidden ?? [], showExisting, terrain.key(), simulation.counts(), modelMarks()]))),
      async run(d, list, each, signal) {
        lastDecor = await getDecor();
        await simulation.forAll(d, list.map((x) => () => {
          const s = shownFor(x);
          return { now: { site: seen, showExisting, baseZ: x.z, blocks: x.blocks, plants: x.plants, models: modelsNow().flatMap((m) => m.solids()), finished: s.finished && groundWith(s.finished) }, trees: s.trees };
        }), each, signal);
      },
    },
    drafts: {
      read: () => { try { return sessionStorage.getItem(`polis.etudes-brouillon.${workKey(dossier.parcel.id)}`); } catch { return null; } },
      keep: (text) => { try { sessionStorage.setItem(`polis.etudes-brouillon.${workKey(dossier.parcel.id)}`, text); } catch { /* full: the words stay on the page */ } },
    },
    missing: () => ({ again: (decor ?? lastDecor)?.missing ?? [], lost }),
    day: () => day,
    setDay(d) { simulation.pause(); day = d; simulation.set(d, minutes); applySun(); },
    eyeLevel: (p) => (site?.ground ? groundAt(site.ground, p) : model.project.baseZ) + EYE,
    stamp: () => JSON.stringify([siteVersion, decorNo(), showExisting, !!survey, day, minutes, cut.line(), terrain.key(), modelMarks()]),
    when: clockNow,
    cut: async () => { await cut.aimed(); return cut.line(); },
    moveCut() { workOn(); if (!cut.on()) cut.toggle(); go('coupe'); },
    streets: () => ((decor ?? lastDecor)?.streets ?? []).map((s) => s.line),
    walls: staying,
    trunks: () => { const d = decor ?? lastDecor; return d ? grownNow(d, site?.ground ?? null).map((t) => t.at) : []; },
    eye: {
      read() { try { return eyePart.read(JSON.parse(localStorage.getItem(eyeSlot) ?? 'null')); } catch { return null; } },
      keep(e) { if (!keep(eyeSlot, JSON.stringify(e))) notice.textContent = 'Point de vue non enregistré : mémoire du navigateur pleine'; },
    },
    async poses() {
      // What was put on the model for one drawing would pass for the others.
      data.set('');
      simulation.setMap('');
      analyses.stop();
      model.select(null);
      const card = cardOn ? null : await getDecor();
      if (closed) return null;
      if (card) scene.setCard({ base: paintBase(card, 2048), trees: existing(treesNow(card)) });
      const view = scene.poses();
      const done = () => { if (card && !cardOn) scene.setCard(null); };
      if (!view) { done(); return null; }
      return {
        take(d, { at: p, to }, half) {
          posed = d;
          plantLayer.update();
          return view.take(d, p, to, (site?.ground ? groundAt(site.ground, p) : model.project.baseZ) + EYE, half, 960, 720);
        },
        end() { posed = null; view.end(); done(); plantLayer.update(); },
      };
    },
    leaving: leavingDrawing,
    work: () => workOn(),
    compare(a, b) {
      leavingDrawing();
      const [one, other] = [Math.min(a, b), Math.max(a, b)];
      if (shelf.show(one)) return;
      workOn();
      compare.open(other, () => { if (!closed) goStep('studies'); });
    },
    turned(on) {
      root.toggleAttribute('data-wall', on);
      if (on) {
        model.preview(null);
        simulation.pause(); // the player goes faster than twelve pictures
        leavingDrawing();
        compare.close();
        go('etude');
        planBox.inert = sceneBox.inert = true;
      } else {
        planBox.inert = sceneBox.inert = false;
        go('projet');
        refresh();
      }
      naming();
    },
  });
  views.append(studies.root);
  root.querySelector('.vw-bar > .vw-gap')!.after(studies.tools);
  /** From the wall to the drawing itself. */
  const workOn = () => studies.close();
  const stepNow = (): WorkStep => (studies.on() ? 'studies' : shelf.open === null ? 'volume' : 'study');
  function goStep(step: WorkStep): void {
    city?.close();
    if (step === 'studies') { compare.close(); return studies.open(); }
    const want = step === 'volume' ? null : shelf.last;
    if (want !== shelf.open) {
      compare.close();
      studies.flush();
      leavingDrawing();
      const wrong = shelf.show(want);
      if (wrong) { notice.textContent = wrong; return; }
    }
    studies.close();
    naming();
  }
  function showData(): void {
    data.setSite({ site: seen && { ...seen, ground: soilNow() }, shown: (n) => (standing() || !n.onParcel) && !scan.hides(n), card: cardOn });
  }
  let simulated: Project | null = null;
  /** What is worked out from the ground, after it changed: the neighbours' shadows on the plan too, once the hand rests. */
  let restTimer = 0;
  let stoodOn: Ground | null = null;
  let builtOn: Ground | null = null;
  function groundChanged(told = false): void {
    // Calculations hold both states: they follow the project's ground, whichever state is on screen.
    if (builtOn !== terrain.ground()) {
      builtOn = terrain.ground();
      if (!told) {
        simulation.changedProject();
        analyses.refresh();
      }
    }
    if (stoodOn === soilNow()) return;
    stoodOn = soilNow();
    clearTimeout(restTimer);
    restTimer = window.setTimeout(() => { if (closed) return; drawPlanStyle(); if (data.theme) showData(); }, 250);
  }
  let level = model.project.baseZ;
  let levelFrame = 0;
  // --- list on the left, one subject at a time on the right ------------------
  drawBox.append(el('div', { class: 'actions' }, el('button', { class: 'btn', title: 'Parcelle, voisins, terrain et volume pour Rhino ou AutoCAD, en mètres', onclick: dxf }, 'Exporter en DXF')));
  type Page = [id: string, name: string, said: string, parts: HTMLElement[]];
  const GROUPS: [string, Page[]][] = [
    ['Projet', [
      ['projet', '', '', [bar.panel, volumes.top, groundBox, modify, volumes.rest]],
      ['propositions', 'Propositions', ' ', [proposals.root]],
      ['etude', '', '', [studies.panel]],
      ['plantes', 'Arbres plantés', '', [toolbar.trees, plants.root]]]],
    ['Modèles et scans', [
      ['modeles', 'Modèles importés', 'Rhino, Blender', [imports.root]],
      ['scan', 'Scan 3D', 'Splats gaussiens, pour regarder', [scan.root]]]],
    ['Site', [
      ['voisins', 'Bâtiments et terrain', 'Voir, enlever, lire un toit', [siteBox]],
      ['arbres', 'Arbres existants', 'Essences, protections', [treeBox.root]],
      ['transports', 'Transports', '', [transit.button, transit.root]]]],
    ['Thème de la maquette', [
      ['donnees', 'Données sur la maquette', 'Un thème à la fois', [data.root]],
      ['rendu', 'Rendu et images', 'Étude ou maquette', [styleBox]]]],
    ['Étudier', [
      ['soleil', 'Soleil, vent et climat', 'À la date et à l’heure choisies', [simulation.root, paceBox]],
      ['analyses', 'Analyses du site', 'Calculées une à la fois', [analyses.root]],
      ['coupe', 'Coupe et relief', '', [cut.root]],
      ['dessins', 'Dessins à l’échelle', 'Plan masse, coupe, DXF', [drawBox]]]],
  ];
  const pages = new Map<string, HTMLElement>();
  const rows = new Map<string, HTMLElement>();
  let page = '';
  function go(id: string): void {
    if (id !== 'etude') studies.close();
    if (id !== 'projet') model.preview(null); // elsewhere, it would pass for the project
    if (id !== page) panel.scrollTop = 0;
    page = id;
    for (const [k, box] of pages) box.hidden = k !== id;
    for (const [k, row] of rows) if (k === id) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
    volumes.rows.classList.toggle('off', id !== 'projet');
    if (id === 'propositions') proposals.draw();
  }
  for (const [title, group] of GROUPS) {
    list.append(el('h2', { class: 'eyebrow' }, title));
    for (const [id, name, said, parts] of group) {
      const box = el('div', { class: 'vw-page', hidden: true }, ...parts);
      pages.set(id, box);
      panel.append(box);
      if (id === 'etude') continue; // beside the wall only
      if (id === 'projet') { list.append(volumes.rows); continue; }
      const row = el('button', { class: 'it', type: 'button', onclick: () => go(id) }, el('span', {}, name), said ? el('small', {}, said) : null);
      rows.set(id, row);
      list.append(row);
    }
  }
  list.append(googleRow);
  go('projet');
  if (trialOn('terrain')) scene.setSoil(terrain);
  showForm();
  // One volume: it is the one that is worked on, so its operations are ready.
  if (!model.selected && model.project.blocks.length === 1) model.select({ block: model.project.blocks[0].id });
  let lastPicked = model.selected?.block;
  /** A volume taken on a view is what the details speak of. */
  function followPick(): void {
    const now = model.selected?.block;
    if (now !== undefined && now !== lastPicked && !studies.on()) go('projet');
    lastPicked = now;
  }

  // --- buildings taken away --------------------------------------------------
  const scopeBox = pick('Enlever', [['toit', 'Lire son toit'], ['un', 'Enlever ce bâtiment'], ['parcelle', 'Enlever ceux de sa parcelle'], ['ilot', 'Enlever ceux qui se touchent']], 'toit');
  let roofRead: [string, string][] = [];
  scopeBox.onchange = () => { roofRead = []; drawSite(); };
  let pickNote = 'Le bâtiment existant de la parcelle est enlevé d’office.';
  /** Everything that shows or counts the surroundings. */
  function changedSite(): void {
    look();
    showSite();
    drawPlanStyle();
    plan.refresh();
    cut.refresh();
    drawSite();
    simulation.changedSite();
    analyses.refresh();
  }
  async function take(p: Pt): Promise<void> {
    if (!site) return;
    const say = (text: string) => { pickNote = text; drawSite(); };
    const all = site.neighbours;
    const i = buildingAt(all, p);
    roofRead = [];
    if (i < 0) return say('Pas de bâtiment ici.');
    if (scopeBox.value === 'toit') {
      roofRead = describeRoof(all[i].roof);
      return say('');
    }
    let list = [i];
    let what = '';
    if (scopeBox.value === 'ilot') list = joined(all, i);
    if (scopeBox.value === 'parcelle') {
      say('Recherche de la parcelle (cadastre)…');
      const [x, y] = frame.toLonLat(p);
      const got = await parcelAtPoint(x, y).catch(() => null);
      if (closed) return;
      if (!got || got.distanceM) return say('Parcelle non récupérée (cadastre) : réessayez, ou enlevez ce bâtiment seul.');
      list = [...new Set([i, ...standingOn(all, outerRings(got.geometry, frame))])];
      what = ` sur la parcelle ${got.id}`;
    }
    const ids = list.flatMap((k) => all[k].id ?? []);
    if (!ids.length) return say('Bâtiment sans identifiant IGN : il ne peut pas être enlevé.');
    const now = new Set(model.project.hidden);
    // A second click on what is gone puts it back.
    const back = now.has(all[i].id ?? '');
    for (const id of ids) if (back) now.delete(id); else now.add(id);
    pickNote = `${ids.length} bâtiment${ids.length > 1 ? 's' : ''}${what} ${back ? 'remis' : 'enlevé'}${ids.length > 1 ? 's' : ''}${usesFingers() ? '. « Annuler » pour revenir.' : '. Ctrl+Z pour annuler.'}`;
    model.edit({ hidden: now.size ? [...now] : undefined });
  }
  const pressed = createPress();
  views.addEventListener('pointerdown', (e) => pressed.down(e, (picking || !!reculPlu.bay()) && !scan.takes(e)), true);
  views.addEventListener('pointerup', (e) => {
    if (!pressed.up(e)) return;
    const t = e.target as Element;
    if (reculPlu.bay()) { if (sceneBox.contains(t) && t.tagName === 'CANVAS') reculPlu.touch(scene.wallAt(e.clientX, e.clientY)); return; }
    const p = sceneBox.contains(t) && t.tagName === 'CANVAS' ? scene.pointAt(e.clientX, e.clientY) : planBox.contains(t) ? plan.at(e.clientX, e.clientY) : null;
    if (p) void take(p);
  }, true);

  function drawSite(): void {
    clear(siteBox);
    siteBox.append(el('p', { class: 'eyebrow' }, 'Site'), el('p', { class: 'srcline' }, siteNote));
    const own = seen?.neighbours.filter((b) => b.onParcel).length ?? 0;
    if (own) {
      siteBox.append(el('button', { class: 'btn', onclick: () => {
        showExisting = !showExisting;
        changedSite();
      } }, `${showExisting ? 'Masquer de nouveau' : 'Revoir'} les bâtiments enlevés (${own})`));
    }
    const mine = model.project.hidden?.length ?? 0;
    siteBox.append(
      el('div', { class: 'vw-field' }, el('label', { for: scopeBox.id }, 'Au clic'), scopeBox),
      el('div', { class: 'actions' },
        el('button', { class: `btn${picking ? ' on' : ''}`, 'aria-pressed': String(picking), onclick: () => {
          picking = !picking;
          if (picking) reculPlu.rest();
          views.classList.toggle('picking', picking || !!reculPlu.bay());
          drawSite();
        } }, picking ? 'Terminer' : 'Choisir sur le plan ou la 3D'),
        mine ? el('button', { class: 'btn', onclick: () => model.edit({ hidden: undefined }) }, `Tout remettre (${mine})`) : null),
      el('div', { role: 'status' }, pickNote ? el('p', { class: 'srcline' }, pickNote) : null, ...roofRead.map(([k, v]) => fact(k, v))),
      ...(roofNote ? [el('p', { class: 'srcline' }, roofNote)] : []));
    if (site?.ground) {
      const zs = parcel.map((p) => groundAt(site!.ground!, p));
      const [lo, hi] = [Math.min(...zs), Math.max(...zs)];
      siteBox.append(fact('Terrain, aux angles de la parcelle', `${n(lo, 1)} à ${n(hi, 1)} m NGF`), fact('Dénivelé', `${n(hi - lo, 1)} m`));
    }
    if (parts.length > 1) siteBox.append(el('p', { class: 'vw-alert' }, `Parcelle en ${parts.length} morceaux.`));
  }

  /** Planted, moved, or covered by a volume: the plan's shadows follow at once, the calculations when it has settled. */
  const NO_TREES: Tree[] = [];
  const ownTrees = createWoods();
  let planted = ownTrees(NO_TREES, model.project);
  let plantFrame = 0;
  let plantTimer = 0;
  function followTrees(): void {
    plantLayer.update();
    const now = ownTrees(NO_TREES, model.project);
    if (now === planted) return;
    planted = now;
    cancelAnimationFrame(plantFrame);
    plantFrame = requestAnimationFrame(() => { if (!closed) drawPlanStyle(); });
    clearTimeout(plantTimer);
    plantTimer = window.setTimeout(() => {
      if (closed) return;
      simulation.changedSite(true);
      analyses.refresh();
    }, 400);
  }

  // The panel holds inputs: rebuild it at most once per frame during a drag.
  let queued = false;
  function refresh(): void {
    if (model.project.baseZ !== level) {
      level = model.project.baseZ;
      // It may follow the hand: once an image is enough.
      cancelAnimationFrame(levelFrame);
      levelFrame = requestAnimationFrame(() => { if (!closed) imports.refresh(); });
    }
    if (covered || closed) return;
    if (model.project.hidden !== seenFor) changedSite();
    followTrees(); // before scene.update, which draws the shadows
    scene.update();
    cut.refresh();
    plan.update();
    if (model.project !== simulated) {
      simulated = model.project;
      simulation.changedProject();
      analyses.refresh();
      groundChanged(true);
    }
    followPick();
    if (volumes.quiet() || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      volumes.draw();
    });
  }
  let saving = false;
  /** The browser is full: what is on screen is written nowhere. */
  let unsaved = false;
  let era = model.era;
  function saveNow(): void {
    if (!saving) return;
    saving = false;
    unsaved = !kept.save(shelf.now(), model.settled);
    if (unsaved) notice.textContent = 'Dessin non enregistré : mémoire du navigateur pleine';
    else if (!saved?.moved) notice.textContent = '';
  }
  model.subscribe(() => {
    const first = !saving;
    saving = true;
    // Another drawing is shown: written at once, with the one that is left.
    if (model.era !== era) {
      era = model.era;
      saveNow();
    } else if (first) requestAnimationFrame(saveNow);
    refresh(); // last: a fault in the drawing must not stop the saving
  });
  /** Which one is under the hand: always in sight. */
  const naming = (): void => {
    const name = called(shelf.card(shelf.open)!);
    title.textContent = studies.on() ? 'Études' : name;
    title.title = name;
    toWall.hidden = studies.on() || shelf.open === null;
    const small = rows.get('propositions')?.querySelector('small');
    tellStep();
    if (small) small.textContent = shelf.cards().length > 1 ? `Affiché : ${name}` : 'En essayer plusieurs, et les comparer';
  };
  /** The step of the rail follows the drawing, whoever changed it. */
  let told = '';
  const tellStep = () => { const now = `${stepNow()} ${shelf.cards().length}`; if (told !== now) { told = now; document.dispatchEvent(new Event(STEP_EVENT)); } };
  naming();
  shelf.subscribe(() => { saving = true; saveNow(); naming(); });

  // --- site data -------------------------------------------------------------
  /** IGN's ground every 2.5 m: what is left when the parcel is not asked finer. */
  let rough: Ground | null = null;
  const finer = async (g: Ground | null): Promise<Ground | null> => (g && trialOn('terrain') ? withFine(frame, g, land) : g);
  /** « Terrain » was switched on or off after the ground had come. */
  async function refine(): Promise<void> {
    const on = trialOn('terrain');
    const next = await finer(rough);
    // Switched again meanwhile: the other call answers.
    if (closed || !site || !next || on !== trialOn('terrain')) return;
    if (next !== site.ground) {
      site = { ...site, ground: next };
      look();
      showSite();
      transit.setSite(site);
      simulation.changedSite();
      imports.refresh();
      scan.refresh();
      if (cardOn) void drawStyle();
    }
    terrain.arrived();
    plantLayer.update();
    scene.update();
    plan.refresh();
    cut.refresh();
    analyses.refresh();
    drawSite();
    volumes.draw();
  }
  void Promise.allSettled([fetchNeighbours(frame, parcel), fetchGround(frame).then((g) => { rough = g; return finer(g); })]).then(([a, b]) => {
    if (closed) return;
    const ground = b.status === 'fulfilled' ? b.value : null;
    site = { neighbours: a.status === 'fulfilled' ? a.value : [], ground };
    siteArrived(site);
    lost = [...(a.status === 'fulfilled' ? [] : ['bâtiments voisins (IGN)']), ...(ground ? [] : ['relief (IGN)'])];
    look();
    const flat = site.neighbours.filter((x) => x.height === null).length;
    siteNote = [
      a.status === 'fulfilled'
        ? `${site.neighbours.length} bâtiments BD TOPO, hauteurs approximatives en 3D (écart de plusieurs mètres possible${flat ? ` ; ${flat} sans hauteur, dessinés à plat` : ''}).`
        : 'Voisins indisponibles (service IGN) : les ombres des voisins manquent.',
      ground ? `Terrain ${ground.source}.` : 'Terrain indisponible : sol dessiné plat.',
      'Cadastre indicatif, ce n’est pas un bornage.',
    ].join(' ');
    if (ground) {
      const z = Math.round((parcel.reduce((s, p) => s + groundAt(ground, p), 0) / parcel.length) * 20) / 20;
      scene.setDatum(z);
      // Not an edit: the first altitude comes from the ground, there is nothing to undo.
      shelf.level(z);
    } else if (site.neighbours.length) {
      const zs = site.neighbours.map((x) => x.groundZ).filter(Number.isFinite).sort((x, y) => x - y);
      const z = zs[Math.floor(zs.length / 2)] ?? 0;
      scene.setDatum(z);
      shelf.level(z);
    }
    model.forgetDrag();
    terrain.arrived();
    // Without the outlines, no roof could be told from a tree, and nothing would cast shade.
    const complete = () => { whole = true; wall?.refresh(); };
    if (!ground || !site.neighbours.length) complete();
    else {
      void fetchSurvey(frame, site.neighbours, ground).catch(() => null).then((r) => {
        if (closed) return;
        if (!r) return complete();
        survey = r;
        simulation.changedSite(true);
        analyses.refresh();
        if (cardOn) void drawStyle();
        cut.refresh();
        roofNote = 'Toits : calcul des pans…';
        drawSite();
        void roofsFor(site!.neighbours, r, ground, ending.signal).then((roofs) => {
          if (closed || !site) return;
          site = { ...site, neighbours: site.neighbours.map((b, i) => ({ ...b, roof: roofs[i] })) };
          roofNote = `Toits : ${measuredShare(site.neighbours)} sur ${site.neighbours.length} bâtiments dessinés d’après le relevé IGN LiDAR HD, sans cheminées ni lucarnes. Les autres restent des blocs plats.`;
          look();
          showSite();
          simulation.changedSite();
          analyses.refresh();
          drawPlanStyle();
          plan.refresh();
          cut.refresh();
          drawSite();
          complete();
        }).catch(() => {
          if (closed) return;
          complete();
          roofNote = 'Toits : calcul non abouti, bâtiments dessinés en blocs plats.';
          drawSite();
        });
      });
    }
    showSite();
    cut.refresh();
    transit.setSite(site);
    simulation.changedSite();
    analyses.refresh();
    imports.refresh();
    scan.refresh();
    if (cardOn) void drawStyle();
    plantLayer.update();
    scene.update();
    plan.refresh();
    drawSite();
    volumes.draw();
  });

  const keys = (e: KeyboardEvent) => {
    if (!covered && !studies.on() && !root.inert && !document.querySelector('dialog:modal') && ((trialOn('form') && form?.key(e)) || toolbar.key(e))) e.preventDefault(); // inert: a page lies over the drawing
  };
  document.addEventListener('keydown', keys);

  setWorkshopHandle({
    parcelId: dossier.parcel.id,
    model,
    kept: () => kept.textsOf(shelf.now(), model.settled),
    proposals: () => ({ open: shelf.card(shelf.open)!, all: shelf.cards() }),
    drawing: () => {
      const { volume } = shelf.now();
      const { plants: _, ...project } = model.settled;
      return { corners: saved?.moved && model.settled === start && shelf.now() === kept.opened ? '' : corners, project: { ...project, blocks: volume.blocks, baseZ: volume.z } };
    },
    sunOf: (c) => { const t = wall?.suns.of(c.id, c.drawn, day); return t && { day, parcel: t.parcel, around: t.around, limits: t.limits, old: t.old }; },
    judged: () => shelf.judged(),
    async report() {
      studies.flush();
      const s = shelf.judged();
      if (!s || !(s.list.length || s.unread?.length)) return null;
      const around = await aroundNow();
      if (!around || closed) return null;
      await cut.aimed();
      return {
        studies: shelf.judged() ?? s, base: model.settled, land, around, shown: shownFor, cut: cut.line(), day, when: clockNow(), sited: true, missing: [...lost, ...(around.decor?.missing ?? [])],
        moved: (d) => terrain.worked(d.blocks, d.z), sun: (p) => wall?.suns.of(p.id, p, day) ?? null,
        // Only what came is credited.
        credit: [...(lost.length < 2 ? ['IGN BD TOPO et LiDAR HD, Licence Ouverte 2.0'] : []), ...new Set([...sourcesOf(around.decor?.trees ?? []), ...(Object.entries(around.decor ?? {}).some(([k, v]) => k !== 'missing' && Array.isArray(v) && v.length) ? ['© contributeurs OpenStreetMap, ODbL'] : [])])].join(' ; '),
      };
    },
    outside: () => outsideOf(model.project.blocks, land),
    sun: () => simulation.sun(),
    step: stepNow,
    goStep,
    showAnalysis: async (id) => {
      go('analyses');
      await analyses.show(id);
    },
    go,
    turn: () => {
      if (studies.on()) return studies.turn();
      if (city) return city.turn();
      const { camera, orbit } = scene.stage;
      camera.position.set(2 * orbit.target.x - camera.position.x, camera.position.y, 2 * orbit.target.z - camera.position.z);
      orbit.update();
    },
    google: () => { studies.close(); google.click(); },
    dxf,
    flush: () => studies.flush(),
    unsaved: () => unsaved,
    close,
  });

  function close(): void {
    city?.close(); // it draws on this model
    studies.flush();
    saving ||= unsaved;
    saveNow(); // first: what follows reads what is written here
    compare.close();
    proposals.dispose();
    studies.dispose();
    // Saved while the drawing is still here (main.ts).
    document.dispatchEvent(new CustomEvent('polis:workshop-leaving'));
    closed = true;
    ending.abort();
    setWorkshopHandle(null);
    cancelAnimationFrame(sunFrame);
    cut.dispose();
    document.removeEventListener('keydown', keys);
    document.removeEventListener(TRIAL_EVENT, trial);
    form?.dispose();
    unfollow();
    terrain.dispose();
    plan.dispose();
    data.dispose();
    analyses.dispose();
    transit.dispose();
    simulation.dispose();
    cancelAnimationFrame(importFrame);
    imports.dispose();
    scan.dispose();
    plantLayer.dispose();
    scene.dispose();
    clearTimeout(plantTimer);
    clearTimeout(restTimer);
    plants.dispose();
    toolbar.dispose();
    unpad();
    root.remove();
    onClose();
  }

  scene.setSite(null, false);
  scene.update();
  applySun();
  volumes.draw();
  drawSite();
  cardOn = localStorage.getItem(STYLE) === 'maquette';
  void drawStyle();
  if (at === 'studies') studies.open();
  if (import.meta.env.DEV) {
    Object.assign(window, { __volume: { wall: studies, form: shaping, terrain, data, analyses, simulation, model, plan, scene, transit, parcel, setSun: scene.setSun, ready: () => site !== null, frame, site: () => site, survey: () => survey } });
  }
}

export type { Pt };
