/** Volume workshop: 2D plan + 3D view of one building on one parcel. Prototype. */

import { el, clear } from '../ui/dom';
import { deliberate } from '../ui/deliberate';
import { createPress, usesFingers } from '../ui/touch';
import type { ParcelDossier } from '../plu/fetch';
import { centroid } from '../data/geometry';
import { filetText } from '../plu/parisRules';
import { makeFrame, outerRings, polygons, signedArea, type Pt } from './frame';
import { edge, setWallLength, startOutline, stepWall } from './shape';
import { MAX_LEVELS, createModel, eavesOf, floorAreaOf, footprintOf, heightOf, oneBlock, testLevels, upgrade, type Project } from './model';
import { type Block, areaOf, byId, floorsOf, isolate, outsideOf, remove, resize, ringsOf, setRing, tangled, topOf } from './blocks';
import { createToolbar } from './toolbar';
import { tool } from '../ui/shell';
import { OUT_M2 } from './refs';
import { togglePick } from './commands';
import { createPad } from './pad';
import { idsOf } from './ops';
import { createKeeper, drawingOf, variantsSection, withVariants } from './variants';
import { createCompare, createSunMemory } from './compare';
import { createWoods } from './plant';
import { createPlantLayer } from './plant-geo';
import { keepTrees, plantSection, planterOf, withTrees } from './plant-tool';
import { PITCH_NOTE, pitchText } from './pitch';
import { fetchGround, fetchNeighbours, groundAt, HALF, type Ground, type Site3D } from './site3d';
import { keep } from '../data/keep';
import { dxfName, siteDxf } from '../dxf/site';
import { fetchSurvey, type Survey } from './roofs';
import { limit, opened, usageText } from '../realistic/quota';
import { setWorkshopHandle } from './handle';
import { createPlan } from './plan2d';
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
import { createCutHandles } from './cut-handles';
import { allowedCut, axes, bearing, CUT_LENGTH, facing, firstCut, setCutBy, type Cut } from './section';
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

const n = (v: number, d = 2) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const STYLE = 'polis.volume-style';
const today = () => new Date().toLocaleDateString('sv');

/** `moved`: the cadastre has changed the parcel's corners since; the drawing is kept, its position is to be checked. */
function loadProject(key: string, corners: string): { project: Project; moved: boolean } | null {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? 'null') as { corners: string; project: Project } | null;
    if (!s) return null;
    const project = upgrade(s.project);
    // The test rule names sides of the old outline.
    return s.corners === corners ? { project, moved: false } : { project: { ...project, testRule: false, testSides: [] }, moved: true };
  } catch {
    return null;
  }
}

export function openWorkshop(dossier: ParcelDossier, onClose: () => void, onSave: () => void, address = ''): void {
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
  const start = withTrees(withVariants(saved?.project ?? {
    blocks: oneBlock(startOutline(parcel), 4, 3), baseZ: 0, testRule: false, testSides: [],
  }, dossier.parcel.id), dossier.parcel.id);
  const model = createModel(start);
  const keepWork = keepTrees(dossier.parcel.id, start, createKeeper(dossier.parcel.id, key, corners, start));

  const notice = el('span', { class: 'vw-notice', role: 'status' }, saved?.moved ? 'Limites cadastrales modifiées : vérifiez la position du dessin' : '');

  // --- screen ----------------------------------------------------------------
  const planBox = el('div', { class: 'vw-view vw-plan paper' });
  const sceneBox = el('div', { class: 'vw-view vw-scene' });
  const views = el('div', { class: 'vw-views', 'data-mode': 'both' }, planBox, sceneBox);
  const panel = el('aside', { class: 'vw-panel', 'aria-label': 'Détails de l’objet choisi' });
  const list = el('aside', { class: 'vw-list list-scroll', 'aria-label': 'Objets de l’atelier' });
  const undo = tool('Annuler', 'M9 7L4 12l5 5M4 12h11a5 5 0 0 1 0 10h-3', () => model.undo(), { class: 'tb small', title: 'Annuler (Ctrl+Z)', 'aria-label': 'Annuler' });
  const redo = tool('Rétablir', 'M15 7l5 5-5 5M20 12H9a5 5 0 0 0 0 10h3', () => model.redo(), { class: 'tb small', title: 'Rétablir (Ctrl+Y)', 'aria-label': 'Rétablir' });
  const modes = ([['plan', 'Plan'], ['both', '2D + 3D'], ['scene', '3D']] as const).map(([m, label]) =>
    el('button', {
      type: 'button', class: m === 'both' ? 'on' : '', 'aria-pressed': String(m === 'both'),
      onclick: (e) => {
        views.dataset.mode = m;
        for (const b of modes) {
          b.classList.toggle('on', b === e.currentTarget);
          b.setAttribute('aria-pressed', String(b === e.currentTarget));
        }
      },
    }, label));
  // The count is on the button: opening Google's city spends a monthly allowance.
  const googleCount = el('small', {});
  const google = tool('Vue réaliste', 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM3 12h18M12 3c3 3 3 15 0 18M12 3c-3 3-3 15 0 18', () => {
    if (covered) return;
    covered = true;
    const back = () => {
      covered = false;
      countOnButton();
    };
    void import('../realistic/view').then((m) => {
      // Same model: what is changed there is changed here. This screen is hidden meanwhile, so it is redrawn once, on return.
      m.openRealistic({ title: dossier.parcel.id, frame, parcel: parts, enclaves: land.slice(parts.length), site: siteReady, street: streetPoint, streetWay, model }, () => {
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
  const cutToggle = tool('Coupe', null, () => { cutButton.click(); if (cutOn) go('coupe'); }, { 'aria-pressed': 'false', title: 'Couper le site, sur la maquette et sous les vues' });
  const root = el('div', { id: 'workshop', class: 'vw', role: 'region', 'aria-label': 'Atelier volume' },
    el('header', { class: 'act vw-bar', role: 'toolbar', 'aria-label': 'Actions du volume' },
      el('h1', {}, 'Volume'), toolsPlace, undo, redo, tool('Enregistrer', 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6', () => onSave(), { class: 'tb small', title: 'Enregistrer le projet (Ctrl+S)', 'aria-label': 'Enregistrer' }), el('span', { class: 'vw-gap' }),
      el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Vues' }, ...modes), google, cutToggle),
    list, views, panel);
  views.append(notice);
  const dxf = (): void => {
        if (!site) {
          notice.textContent = 'Voisins et terrain en cours de chargement : réessayez dans quelques secondes.';
          return;
        }
        const text = siteDxf({ parcelId: dossier.parcel.id, frame, parcel: polygons(dossier.parcel.geometry, frame), site: seen!, project: model.project, date: new Date() });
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
  function look(): void {
    seenFor = model.project.hidden;
    const gone = new Set(seenFor);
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
  const plan = createPlan(planBox, model, {
    parcel,
    land,
    get site() { return seen; },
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
    scene = createScene(sceneBox, model, parcel, streetPoint, { ...toolbar.hooks }, streetWay, land);
    toolbar.connect(scene.tools);
  } catch {
    plan.dispose();
    root.remove();
    alert('La vue 3D n’a pas pu démarrer : WebGL est indisponible dans ce navigateur.');
    return onClose();
  }

  /** Roofs around as measured by IGN, for the sun map only; null until received, or where there are none. */
  let survey: Survey | null = null;

  // Trees planted by the student (plant.ts): in every style of the 3D view, on IGN's ground.
  const plantLayer = createPlantLayer(scene.stage, model, () => site?.ground ?? null);
  planterOf(model).setSite({ land, ground: () => site?.ground ?? null, buildings: () => (seen?.neighbours ?? []).filter((b) => showExisting || !b.onParcel).map((b) => b.ring) });

  // --- panel -----------------------------------------------------------------
  let day = today();
  let minutes = 12 * 60;
  let showExisting = false;
  /** The view shows what the simulation counts. */
  let stateShown: 'avec' | 'actuel' | 'sans' = 'avec';
  const standing = () => (stateShown === 'avec' ? showExisting : stateShown === 'actuel');
  const openLists = { floors: true, walls: false };

  const field = (label: string, value: string, attrs: Record<string, string | number>, apply: (v: number) => boolean, unit = 'm') => {
    const id = `vw-${label.replace(/\W+/g, '-')}`;
    const input = el('input', {
      id, class: 'inp mono', type: 'number', value, ...attrs,
      onchange: () => { if (!apply(Number(input.value))) draw(); },
    });
    return el('div', { class: 'vw-field' }, el('label', { for: id }, label), input, el('span', { class: 'muted' }, unit));
  };

  const fact = (k: string, v: string) => el('div', { class: 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));

  let sunFrame = 0;
  function applySun(): void {
    const s = sunPosition(parisTime(day, minutes), lon, lat);
    plantLayer.setWinter(bareSeason(day)); // before the shadows are drawn
    scene.setSun(sunVector(s));
    drawWoods();
    cancelAnimationFrame(sunFrame);
    sunFrame = requestAnimationFrame(() => { if (!closed) drawPlanStyle(); });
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
  /** Existing trees, then those planted in the variant shown (`Tree.planted`). */
  const treesNow = (of: Decor): Tree[] => {
    const ground = site?.ground ?? null;
    if (grown?.decor !== of || grown.survey !== survey || grown.ground !== ground) grown = { decor: of, survey, ground, trees: treesOf(of.trees, survey, ground) };
    return withPlanted(grown.trees, model.project);
  };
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
    pick: (key) => { species = key; drawWoods(); drawPlanStyle(); drawStrip(); },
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
    views.addEventListener('pointerdown', (e) => read.down(e, !picking && !scan.takes(e)), true);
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
  const shoot = el('button', { class: 'btn', onclick: () => shootWith((blob) => {
    const url = URL.createObjectURL(blob);
    el('a', { href: url, download: `${cardOn ? 'maquette' : 'volume'}-${dossier.parcel.id}.png` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }) }, 'Enregistrer l’image');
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
  reliefBox.onchange = () => drawStrip();

  // --- section ---------------------------------------------------------------
  const CUT = `polis.volume-cut.${dossier.parcel.id}`;
  const middle: Pt = [0, 1].map((i) => (Math.min(...parcel.map((p) => p[i])) + Math.max(...parcel.map((p) => p[i]))) / 2) as Pt;
  const front = facing(middle, filets.map((f) => f.line));
  let line: Cut = firstCut(middle, front ?? streetPoint);
  /** Still to be turned square to the street, once the streets are known: outside Paris no façade line is published. */
  let aim = !front;
  try {
    const kept = JSON.parse(localStorage.getItem(CUT) ?? 'null') as Cut | null;
    if (kept && [...kept.a, ...kept.b].every((v) => Number.isFinite(v) && Math.abs(v) < 1000)) { line = { a: kept.a, b: kept.b }; aim = false; }
  } catch { /* the first section again */ }
  let cutOn = false;
  const strip = el('figure', { class: 'vw-strip', hidden: true });
  views.append(strip);
  let stripFrame = 0;
  function drawStrip(): void {
    if (!cutOn) return;
    cancelAnimationFrame(stripFrame);
    stripFrame = requestAnimationFrame(() => {
      if (closed || !cutOn) return;
      const [w, h] = [strip.clientWidth, strip.clientHeight];
      const length = Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]);
      const ex = Number(reliefBox.value);
      // Whole length and usual heights in view.
      const mm = Math.min((w - 24) / length, (h - 62) / (45 * ex));
      const body = sectionBody({ label: '', parcel: parts, project: model.project, solids: solidsOf(seen, showExisting), decor: shown, trees: shown ? treesNow(shown) : [], ground: site?.ground ?? null, sun: [0, 0, 1], hour: '', models: modelsNow(), gone: goneNow(), pick: species },
        line, { x: 0, y: 0, w, h }, mm, 5, ex);
      strip.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Coupe sur le site, de A à A’">${body}</svg>`;
    });
  }
  const sizeStrip = new ResizeObserver(() => drawStrip());
  sizeStrip.observe(strip);
  function drawCut(): void {
    scene.setCut(cutOn ? line : null, solidsOf(seen, showExisting));
    drawStrip();
  }
  /** The lines before, last one first: the section is no part of the drawing, so « Annuler » of the workshop leaves it. */
  let before: Cut[] = [];
  let lastMove = 0;
  const moved = (next: Cut) => {
    // One gesture is one step back.
    if (performance.now() - lastMove > 700) before = [line, ...before].slice(0, 30);
    lastMove = performance.now();
    line = next;
    aim = false;
    keep(CUT, JSON.stringify(line));
    drawCut();
    showCutFields();
  };
  /** From the 3D view or the panel: the plan draws it too. */
  const movedHere = (next: Cut) => {
    moved(next);
    plan.setCut({ line, moved });
  };
  /** Typed: always a step of its own. */
  const setLine = (next: Cut): boolean => {
    lastMove = 0;
    if (!allowedCut(next)) {
      cutNote.textContent = `Impossible : la coupe doit traverser le site, sur ${CUT_LENGTH[0]} à ${Math.floor(CUT_LENGTH[1])} m.`;
      return false;
    }
    movedHere(next);
    lastMove = 0;
    return true;
  };
  const cutNote = el('p', { class: 'srcline', role: 'status' });
  const cutInput = (label: string, unit: string, max: number, apply: (v: number) => Cut) => {
    const input = el('input', { id: `vw-cut-${label.toLowerCase()}`, class: 'inp mono', type: 'number', min: 0, max, step: 1, onchange: () => {
      if (input.value === '' || !setLine(apply(Number(input.value)))) showCutFields(false);
    } });
    return { input, row: el('div', { class: 'vw-field' }, el('label', { for: input.id }, label), input, el('span', { class: 'muted' }, unit)) };
  };
  const lengthIn = cutInput('Longueur', 'm', Math.floor(CUT_LENGTH[1]), (v) => setCutBy(line, { length: v }));
  const bearingIn = cutInput('Direction', '°', 360, (v) => setCutBy(line, { to: v }));
  bearingIn.input.title = 'De A vers A’ : 0° au nord, 90° à l’est';
  const stepBack = el('button', { class: 'btn', onclick: () => {
    const last = before[0];
    if (!last) return;
    const rest = before.slice(1);
    movedHere(last);
    before = rest;
    lastMove = 0;
    showCutFields();
  } }, 'Coupe précédente');
  const startAgain = el('button', { class: 'btn', title: 'En travers de la rue, par le milieu de la parcelle', onclick: () => setLine(firstCut(middle, facing(middle, [...filets.map((f) => f.line), ...(decor?.streets ?? []).map((s) => s.line)]) ?? streetPoint)) }, 'Face à la rue');
  const cutFields = el('div', { hidden: true }, lengthIn.row, bearingIn.row, el('div', { class: 'actions' }, stepBack, startAgain), cutNote);
  function showCutFields(clearNote = true): void {
    lengthIn.input.value = String(Math.round(axes(line).length * 10) / 10);
    bearingIn.input.value = String(Math.round(bearing(line)) % 360);
    stepBack.disabled = !before.length;
    if (clearNote) cutNote.textContent = '';
  }
  let gripped = false;
  const cutHandles = createCutHandles(scene.stage, {
    line: () => (cutOn && scene.cutShown() ? line : null),
    rings: land,
    floor: () => model.project.baseZ,
    live: (next) => {
      if (gripped) lastMove = performance.now(); // held still for a while: the same gesture
      gripped = true;
      movedHere(next);
    },
    done: () => {
      gripped = false;
      lastMove = 0;
      if (before[0] && JSON.stringify(before[0]) === JSON.stringify(line)) before.shift(); // Escape: nothing to go back to
      showCutFields();
    },
  });
  const turn = el('button', { class: 'btn', hidden: true, onclick: () => {
    setLine({ a: line.b, b: line.a });
    scene.faceCut();
  } }, 'Regarder de l’autre côté');
  const face = el('button', { class: 'btn', hidden: true, onclick: () => scene.faceCut() }, 'Vue face à la coupe');
  const cutButton = el('button', { class: 'btn', 'aria-pressed': 'false', onclick: () => {
    cutOn = !cutOn;
    cutButton.textContent = cutOn ? 'Refermer le site' : 'Couper le site';
    cutButton.setAttribute('aria-pressed', String(cutOn));
    cutToggle.setAttribute('aria-pressed', String(cutOn));
    strip.hidden = turn.hidden = face.hidden = cutFields.hidden = !cutOn;
    showCutFields();
    plan.setCut(cutOn ? { line, moved } : null);
    if (cutOn) plan.widen(Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]) * 1.15);
    drawCut();
    if (cutOn) {
      scene.faceCut();
      kindBox.value = 'coupe';
      if (aim) void getDecor().then(({ streets }) => {
        const at = facing(middle, streets.map((s) => s.line));
        if (closed || !aim || !cutOn || !at) return;
        aim = false;
        line = firstCut(middle, at);
        plan.setCut({ line, moved });
        drawCut();
        showCutFields();
        scene.faceCut();
      });
    }
  } }, 'Couper le site');
  const cutBox = el('section', {}, el('p', { class: 'eyebrow' }, 'Coupe et relief'),
    el('p', { class: 'srcline' }, 'Sur la maquette ou sur le plan : tirez A ou A’, ou faites glisser la ligne. La poignée ronde de la maquette la tourne. Près d’une limite de parcelle, la coupe s’y aligne ; Alt l’en empêche. En 3D, les ombres restent celles du site entier.'),
    el('div', { class: 'vw-field' }, el('label', { for: reliefBox.id }, 'Hauteurs'), reliefBox),
    el('div', { class: 'actions' }, cutButton, turn, face), cutFields);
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
      decor: got, trees: treesNow(got), ground: site.ground, sun: shadeBox.value === 'convention' ? CONVENTION : sunVector(sunPosition(parisTime(day, minutes), lon, lat)),
      place: address, ...titleBlock, models: modelsNow(), gone: goneNow(), cut: cutOn ? line : null, winter: bareSeason(day), mono: monoBox.checked, roots: rootsOn,
      hour: shadeBox.value === 'convention' ? null : `${new Date(`${day}T12:00`).toLocaleDateString('fr-FR')} à ${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}, heure légale`,
    };
    const svg = kindBox.value === 'plan' ? planMasse(input) : siteSection(input, line, Number(reliefBox.value));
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
    drawStrip();
    cardNote.textContent = `${decorNote(got, trees, !!survey)}${winterNote()}`;
  }
  const projectBox = el('section', {});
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
        if (cutOn) drawCut();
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
  const modelsNow = () => imports.models().filter((m) => m.placement().visible);
  const simulation = createSimulation({
    frame, stage: scene.stage, views, parcel, codeInsee: dossier.parcel.codeInsee, day, minutes,
    now: () => ({ site: seen, showExisting, baseZ: model.project.baseZ, blocks: model.project.blocks, models: modelsNow().flatMap((m) => m.solids()) }),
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
    },
    busy: () => picking || scan.aiming() || toolbar.busy(),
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
    busy: () => picking || scan.aiming() || toolbar.busy(),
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
    now: () => ({ site: seen, showExisting, baseZ: model.project.baseZ, blocks: model.project.blocks, models: modelsNow().flatMap((m) => m.solids()) }),
    busy: () => picking || scan.aiming() || toolbar.busy(),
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
    },
  });
  const sunMemory = createSunMemory(model, () => simulation.sun());
  const compare = createCompare({
    host: sceneBox, model, scene, land, sun: sunMemory,
    onOpen: () => {
      const was = views.dataset.mode;
      modes[2].click();
      data.set('');
      simulation.setMap('');
      analyses.stop();
      return () => { if (!closed && views.dataset.mode === 'scene') modes[was === 'plan' ? 0 : was === 'both' ? 1 : 2].click(); };
    },
  });
  const variants = variantsSection(model, { compare: () => compare.open(), leaving: () => sunMemory.keep() });
  const plants = plantSection(model);
  function showData(): void {
    data.setSite({ site: seen, shown: (n) => (standing() || !n.onParcel) && !scan.hides(n), card: cardOn });
  }
  let simulated: Project | null = null;
  let level = model.project.baseZ;
  // --- list on the left, one subject at a time on the right ------------------
  const volumeRows = el('div', {});
  const restBox = el('section', {});
  drawBox.append(el('div', { class: 'actions' }, el('button', { class: 'btn', title: 'Parcelle, voisins, terrain et volume pour Rhino ou AutoCAD, en mètres', onclick: dxf }, 'Exporter en DXF')));
  type Page = [id: string, name: string, said: string, parts: HTMLElement[]];
  const GROUPS: [string, Page[]][] = [
    ['Projet', [
      ['projet', '', '', [projectBox, el('section', {}, el('p', { class: 'eyebrow' }, 'Modifier'), toolbar.list), restBox]],
      ['variantes', 'Variantes', 'A, B, C, et les comparer', [variants.root]],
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
      ['coupe', 'Coupe et relief', '', [cutBox]],
      ['dessins', 'Dessins à l’échelle', 'Plan masse, coupe, DXF', [drawBox]]]],
  ];
  const pages = new Map<string, HTMLElement>();
  const rows = new Map<string, HTMLElement>();
  let page = '';
  function go(id: string): void {
    if (id !== page) panel.scrollTop = 0;
    page = id;
    for (const [k, box] of pages) box.hidden = k !== id;
    for (const [k, row] of rows) if (k === id) row.setAttribute('aria-current', 'true'); else row.removeAttribute('aria-current');
    volumeRows.classList.toggle('off', id !== 'projet');
  }
  for (const [title, group] of GROUPS) {
    list.append(el('h2', { class: 'eyebrow' }, title));
    for (const [id, name, said, parts] of group) {
      const box = el('div', { class: 'vw-page', hidden: true }, ...parts);
      pages.set(id, box);
      panel.append(box);
      if (id === 'projet') { list.append(volumeRows); continue; }
      const row = el('button', { class: 'it', type: 'button', onclick: () => go(id) }, el('span', {}, name), said ? el('small', {}, said) : null);
      rows.set(id, row);
      list.append(row);
    }
  }
  list.append(googleRow);
  go('projet');
  // One volume: it is the one that is worked on, so its operations are ready.
  if (!model.selected && model.project.blocks.length === 1) model.select({ block: model.project.blocks[0].id });
  let lastPicked = model.selected?.block;
  /** A volume taken on a view is what the details speak of. */
  function followPick(): void {
    const now = model.selected?.block;
    if (now !== undefined && now !== lastPicked) go('projet');
    lastPicked = now;
  }


  function draw(): void {
    const p = model.project;
    const outside = outsideOf(p.blocks, land);
    const floors = floorsOf(p.blocks);
    const picked = model.selected ? byId(p.blocks, model.selected.block) : p.blocks.length === 1 ? p.blocks[0] : undefined;
    clear(projectBox);
    clear(restBox);
    projectBox.append(
      el('h2', {}, picked && p.blocks.length > 1 ? `Volume ${p.blocks.indexOf(picked) + 1}` : 'Bâtiment dessiné'),
      el('p', { class: 'srcline' }, 'Volume non vérifié au PLU'),
      ...(picked ? [blockTop(picked)] : []),
      ...(p.blocks.some((b) => b.roof) ? [fact('Hauteur au point le plus haut', `${n(heightOf(p))} m`), fact('Haut des murs (égout)', `${n(eavesOf(p))} m`)] : [fact('Hauteur', `${n(heightOf(p))} m`)]),
      fact('Emprise dessinée', `${n(footprintOf(p), 1)} m²`),
      fact('Somme des planchers', `${n(floorAreaOf(p), 1)} m²`),
      el('p', { class: 'srcline' }, 'Surfaces brutes du dessin : ce n’est ni la surface de plancher réglementaire, ni une capacité.'),
    );
    if (!p.blocks.length) projectBox.append(el('p', { class: 'srcline' }, 'Aucun volume. Choisissez Rectangle ou Polygone en haut et dessinez un premier étage sur le sol.'));
    if (outside > OUT_M2) projectBox.append(el('p', { class: 'vw-alert' }, `Le bâtiment dépasse la parcelle cadastrale de ${n(outside, 1)} m².`));
    if (tangled(p.blocks)) projectBox.append(el('p', { class: 'vw-alert' }, 'Deux volumes se traversent avec des planchers à des hauteurs différentes : leur partie commune compte deux fois dans la somme.'));

    const floorList = el('details', { class: 'rule', open: openLists.floors, ontoggle: (e) => { openLists.floors = (e.target as HTMLDetailsElement).open; } },
      el('summary', {}, el('span', {}, `Étages (${floors.length})`)));
    for (const f of [...floors].reverse()) floorList.append(fact(f.name, `${n(f.area, 1)} m²`));
    restBox.append(floorList);

    const chosen = idsOf(model.selected);
    const held = document.activeElement instanceof HTMLElement && volumeRows.contains(document.activeElement) ? document.activeElement.dataset.id : undefined;
    volumeRows.replaceChildren(...(p.blocks.length ? p.blocks.map((b, i) => el('button', {
      class: 'it', type: 'button', 'data-id': String(b.id), 'aria-pressed': String(chosen.includes(b.id)), title: '« Plusieurs », ou Maj + clic : en choisir plusieurs', onclick: (e) => {
        go('projet');
        if ((e as MouseEvent).shiftKey || toolbar.many()) togglePick(model, b.id);
        else model.select({ block: b.id });
      },
    }, el('span', {}, `Volume ${i + 1}`), el('small', {}, `${b.levels} niveau${b.levels > 1 ? 'x' : ''}, ${n(b.from, 1)} à ${n(topOf(b), 1)} m`), el('span', { class: 'n' }, `${n(areaOf(b), 1)} m²`)))
      : [el('button', { class: 'it', type: 'button', 'data-id': 'none', 'aria-pressed': 'true', onclick: () => go('projet') }, el('span', {}, 'Aucun volume'), el('small', {}, 'à dessiner'))]));
    if (held) volumeRows.querySelector<HTMLElement>(`[data-id="${held}"]`)?.focus();
    if (p.blocks.length > 1 && !picked) projectBox.append(el('p', { class: 'srcline' }, 'Choisissez un volume pour le régler au centimètre.'));
    if (picked) restBox.append(blockRest(picked));
    restBox.append(
      field('Sol fini (NGF)', p.baseZ.toFixed(2), { step: 0.05 }, (v) => {
        const ok = Number.isFinite(v) && v > -50 && v < 4000;
        if (ok) model.edit({ baseZ: v });
        return ok;
      }),
      el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn', disabled: model.busy() }, 'Repartir d’un rectangle'), 'Remplacer tout le dessin par un rectangle', () => model.edit({ blocks: oneBlock(startOutline(parcel), 4, 3) })),
        deliberate(el('button', { class: 'btn', disabled: !p.blocks.length || model.busy() }, 'Tout effacer'), 'Effacer tous les volumes', () => model.edit({ blocks: [] }))));

    const tests = testLevels(p, parcel);
    const test = el('details', { class: 'rule' }, el('summary', {}, el('span', {}, 'Cas d’essai de recul'), el('span', { class: 'rstatus' }, p.testRule ? 'affiché' : 'masqué')));
    test.open = p.testRule;
    test.append(
      el('p', { class: 'srcline' }, 'L ≥ H/2, minimum 3 m. Règle inventée pour tester l’outil : ce n’est pas le PLU de cette parcelle.'),
      el('button', { class: 'btn', onclick: () => model.edit({ testRule: !p.testRule }) }, p.testRule ? 'Masquer' : 'Afficher'),
    );
    if (p.testRule && !p.testSides.length) test.append(el('p', { class: 'srcline' }, 'Cliquez une limite de la parcelle sur le plan pour y appliquer le recul.'));
    for (const t of tests) test.append(fact(`${t.name} · recul ${n(t.setback)} m`, t.excess > 0.05 ? `dépasse de ${n(t.excess, 1)} m²` : 'tient dans l’essai'));
    restBox.append(test);

    undo.disabled = !model.canUndo();
    redo.disabled = !model.canRedo();
  }

  const apply = (blocks: Block[] | null) => {
    if (!blocks) return false;
    const done = model.edit({ blocks });
    if (!done) notice.textContent = model.why();
    return done;
  };
  const now = () => model.project.blocks;
  /** Exact values of one volume. */
  function blockTop(b: Block): HTMLElement {
    const box = el('div', {});
    box.append(
      field('Niveaux', String(b.levels), { min: 1, max: MAX_LEVELS, step: 1 }, (v) => apply(resize(now(), b.id, { levels: v })), ''),
      field('Hauteur d’étage', b.floorH.toFixed(2), { min: 2, max: 8, step: 0.05 }, (v) => apply(resize(now(), b.id, { floorH: v }))),
      fact('Surface d’un étage', `${n(areaOf(b), 1)} m²`));
    const slope = pitchText(b);
    if (slope) box.append(fact('Toit', slope), el('p', { class: 'srcline' }, PITCH_NOTE));
    return box;
  }
  /** Its walls, and what is done to it as a whole. */
  function blockRest(b: Block): HTMLElement {
    const box = el('div', {});
    const s = model.selected;
    const w = s?.wall;
    const ring = s?.ring ?? 0;
    const walls = el('details', { class: 'rule', open: openLists.walls, ontoggle: (e) => { openLists.walls = (e.target as HTMLDetailsElement).open; } },
      el('summary', {}, el('span', {}, `Murs (${b.outline.length})`)));
    ringsOf(b).forEach((r, k) => {
      if (k) walls.append(el('p', { class: 'srcline' }, `Cour ${k}`));
      r.forEach((_, i) => {
        const f = field(`Mur ${k ? `${k}.` : ''}${i + 1}`, edge(r, i).len.toFixed(2), { min: 0.5, step: 0.05 }, (v) => {
          const next = setWallLength(r, i, v);
          return apply(next && setRing(now(), b.id, k, next));
        });
        f.dataset.wall = `${k}/${i}`;
        f.classList.toggle('on', w === i && ring === k);
        f.querySelector('input')!.addEventListener('focus', () => queueMicrotask(() => markWall(b.id, k, i)));
        walls.append(f);
      });
    });
    box.append(walls, el('div', { class: 'actions' },
      el('button', { class: 'btn', disabled: w === undefined, onclick: () => {
        const next = w === undefined ? null : stepWall(ringsOf(b)[ring], w);
        if (!apply(next && setRing(now(), b.id, ring, next))) alert('Ce mur est trop court ou le bâtiment trop étroit pour un décroché de 2 m.');
      } }, w === undefined ? 'Décroché : choisissez un mur' : `Décroché sur le mur ${ring ? `${ring}.` : ''}${w + 1}`),
      b.levels > 1 ? el('button', { class: 'btn', title: 'Pour lui donner sa propre hauteur ou sa propre forme', onclick: () => {
        apply(isolate(now(), b.id, b.levels - 1));
      } }, 'Séparer le dernier étage') : null,
      el('button', { class: 'btn', title: 'Suppr', disabled: model.busy(), onclick: () => apply(remove(now(), b.id)) }, 'Supprimer ce volume')));
    return box;
  }

  /** Highlights without rebuilding the panel, so the focused field keeps its focus. */
  let quiet = false;
  function markWall(block: number, ring: number, wall: number): void {
    quiet = true;
    model.select({ block, ring, wall });
    quiet = false;
    restBox.querySelectorAll<HTMLElement>('[data-wall]').forEach((f) => f.classList.toggle('on', f.dataset.wall === `${ring}/${wall}`));
  }

  // --- buildings taken away --------------------------------------------------
  const scopeBox = pick('Enlever', [['toit', 'Lire son toit'], ['un', 'Enlever ce bâtiment'], ['parcelle', 'Enlever ceux de sa parcelle'], ['ilot', 'Enlever ceux qui se touchent']], 'toit');
  let roofRead: [string, string][] = [];
  scopeBox.onchange = () => { roofRead = []; drawSite(); };
  let picking = false;
  let pickNote = 'Le bâtiment existant de la parcelle est enlevé d’office.';
  /** Everything that shows or counts the surroundings. */
  function changedSite(): void {
    look();
    showSite();
    drawPlanStyle();
    plan.refresh();
    if (cutOn) drawCut();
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
  views.addEventListener('pointerdown', (e) => pressed.down(e, picking && !scan.takes(e)), true);
  views.addEventListener('pointerup', (e) => {
    if (!pressed.up(e)) return;
    const t = e.target as Element;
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
          views.classList.toggle('picking', picking);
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
      imports.refresh();
    }
    if (covered || closed) return;
    if (model.project.hidden !== seenFor) changedSite();
    followTrees(); // before scene.update, which draws the shadows
    scene.update();
    if (cutOn) drawCut();
    plan.update();
    if (model.project !== simulated) {
      simulated = model.project;
      simulation.changedProject();
      analyses.refresh();
    }
    followPick();
    if (quiet || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      draw();
    });
  }
  let saving = false;
  /** The browser is full: what is on screen is written nowhere. */
  let unsaved = false;
  let paired = model.project.variants;
  function saveNow(): void {
    if (!saving) return;
    saving = false;
    unsaved = !keepWork(model.project);
    if (unsaved) notice.textContent = 'Dessin non enregistré : mémoire du navigateur pleine';
    else if (!saved?.moved) notice.textContent = '';
  }
  model.subscribe(() => {
    const first = !saving;
    saving = true;
    // A change of variant is written at once: the two drawings must never be kept apart.
    if (model.project.variants !== paired) {
      paired = model.project.variants;
      saveNow();
    } else if (first) requestAnimationFrame(saveNow);
    refresh(); // last: a fault in the drawing must not stop the saving
  });

  // --- site data -------------------------------------------------------------
  void Promise.allSettled([fetchNeighbours(frame, parcel), fetchGround(frame)]).then(([a, b]) => {
    if (closed) return;
    const ground = b.status === 'fulfilled' ? b.value : null;
    site = { neighbours: a.status === 'fulfilled' ? a.value : [], ground };
    siteArrived(site);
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
      if (!saved || !saved.project.baseZ) model.drag({ baseZ: z });
    } else if (site.neighbours.length) {
      const zs = site.neighbours.map((x) => x.groundZ).filter(Number.isFinite).sort((x, y) => x - y);
      const z = zs[Math.floor(zs.length / 2)] ?? 0;
      scene.setDatum(z);
      if (!saved || !saved.project.baseZ) model.drag({ baseZ: z });
    }
    model.forgetDrag();
    // Without the outlines, no roof could be told from a tree, and nothing would cast shade.
    if (ground && site.neighbours.length) {
      void fetchSurvey(frame, site.neighbours, ground).catch(() => null).then((r) => {
        if (closed || !r) return;
        survey = r;
        simulation.changedSite(true);
        analyses.refresh();
        if (cardOn) void drawStyle();
        if (cutOn) drawCut();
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
          if (cutOn) drawCut();
          drawSite();
        }).catch(() => {
          if (closed) return;
          roofNote = 'Toits : calcul non abouti, bâtiments dessinés en blocs plats.';
          drawSite();
        });
      });
    }
    showSite();
    if (cutOn) drawCut();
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
  });

  const keys = (e: KeyboardEvent) => {
    if (!covered && !root.inert && toolbar.key(e)) e.preventDefault(); // inert: a page lies over the drawing
  };
  document.addEventListener('keydown', keys);

  setWorkshopHandle({
    parcelId: dossier.parcel.id,
    model,
    drawing: () => ({ corners: saved?.moved && model.project === start ? '' : corners, project: drawingOf(model.project) }),
    outside: () => outsideOf(model.project.blocks, land),
    sun: () => simulation.sun(),
    showAnalysis: async (id) => {
      go('analyses');
      await analyses.show(id);
    },
    go,
    turn: () => {
      const { camera, orbit } = scene.stage;
      camera.position.set(2 * orbit.target.x - camera.position.x, camera.position.y, 2 * orbit.target.z - camera.position.z);
      orbit.update();
    },
    google: () => google.click(),
    dxf,
    unsaved: () => unsaved,
    close,
  });

  function close(): void {
    saving ||= unsaved;
    saveNow(); // first: what follows reads what is written here
    compare.close();
    variants.dispose();
    // Saved while the drawing is still here (main.ts).
    document.dispatchEvent(new CustomEvent('polis:workshop-leaving'));
    closed = true;
    ending.abort();
    setWorkshopHandle(null);
    cancelAnimationFrame(sunFrame);
    sizeStrip.disconnect();
    cutHandles.dispose();
    document.removeEventListener('keydown', keys);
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
    plants.dispose();
    toolbar.dispose();
    unpad();
    root.remove();
    onClose();
  }

  scene.setSite(null, false);
  scene.update();
  applySun();
  draw();
  drawSite();
  cardOn = localStorage.getItem(STYLE) === 'maquette';
  void drawStyle();
  if (import.meta.env.DEV) {
    Object.assign(window, { __volume: { data, analyses, simulation, model, plan, scene, transit, parcel, setSun: scene.setSun, ready: () => site !== null, frame, site: () => site, survey: () => survey } });
  }
}

export type { Pt };
