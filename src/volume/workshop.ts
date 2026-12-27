/** Volume workshop: 2D plan + 3D view of one building on one parcel. Prototype. */

import { el, clear } from '../ui/dom';
import type { ParcelDossier } from '../plu/fetch';
import { centroid } from '../data/geometry';
import { windAt } from '../data/wind';
import { windSection } from '../ui/wind';
import { filetText } from '../plu/parisRules';
import { makeFrame, outerRings, polygons, signedArea, type Pt } from './frame';
import { edge, setWallLength, startOutline, stepWall } from './shape';
import { MAX_LEVELS, createModel, floorAreaOf, footprintOf, heightOf, oneBlock, testLevels, upgrade, type Project } from './model';
import { type Block, areaOf, byId, floorsOf, isolate, outsideOf, remove, resize, ringsOf, setRing, tangled, topOf } from './blocks';
import { createToolbar } from './toolbar';
import { fetchGround, fetchNeighbours, groundAt, type Ground, type Site3D } from './site3d';
import { keep } from '../data/keep';
import { dxfName, siteDxf } from '../dxf/site';
import { fetchSurvey, reliefOf, surface, type Survey } from './roofs';
import { limit, opened, usageText } from '../realistic/quota';
import { setWorkshopHandle } from './handle';
import { createPlan } from './plan2d';
import { createScene } from './scene3d';
import { importSection } from '../import/section';
import { createTransit } from './transit';
import { DRAWING_SCALES, RELIEFS, CONVENTION, planMasse, sectionBody, siteSection, type DrawingScale } from './drawings';
import { solidsOf } from './shade';
import { buildingAt, joined, standingOn } from './groups';
import { firstCut, type Cut } from './section';
import { parcelAtPoint } from '../data/apicarto';
import { printSvg, saveSvg } from '../context/output';
import type { Format } from '../context/geo';
import { decorNote, loadDecor, paintBase, treesOf, type Decor, type Tree } from './maquette';
import { parisTime, sunPosition, sunVector } from './sunpos';
import { MIN_ALTITUDE, BREAKS, RAMP, aroundMeans, daySun, hoursAt, occluders, paint, parcelSummary, projectOccluders, prepareSun, sunWith, type SunBase, type SunGrid } from './sunhours';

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

export function openWorkshop(dossier: ParcelDossier, onClose: () => void, onSave: () => void): void {
  const [lon, lat] = centroid(dossier.parcel.geometry);
  const frame = makeFrame(lon, lat);
  const parts = outerRings(dossier.parcel.geometry, frame).sort((a, b) => signedArea(b) - signedArea(a));
  const parcel = parts[0];
  if (!parcel) return onClose();
  const filets = (dossier.paris?.filets ?? []).map((f) => ({ line: f.line.map((p) => frame.toLocal(p)), name: filetText(f).split(' :')[0] }));
  const streetPoint = filets.find((f) => f.line.length)?.line[0];

  const key = `polis.volume.${dossier.parcel.id}`;
  const corners = parcel.map((p) => p.map((v) => v.toFixed(2)).join()).join(' ');
  const saved = loadProject(key, corners);
  const model = createModel(saved?.project ?? {
    blocks: oneBlock(startOutline(parcel), 4, 3), baseZ: 0, testRule: false, testSides: [],
  });

  const notice = el('span', { class: 'vw-notice', role: 'status' }, saved?.moved ? 'Limites cadastrales modifiées : vérifiez la position du dessin' : '');

  // --- screen ----------------------------------------------------------------
  const planBox = el('div', { class: 'vw-view vw-plan' });
  const sceneBox = el('div', { class: 'vw-view vw-scene' });
  const views = el('div', { class: 'vw-views', 'data-mode': 'both' }, planBox, sceneBox);
  const panel = el('aside', { class: 'vw-panel', 'aria-label': 'Projet' });
  const undo = el('button', { class: 'btn', title: 'Ctrl+Z', onclick: () => model.undo() }, 'Annuler');
  const redo = el('button', { class: 'btn', title: 'Ctrl+Y', onclick: () => model.redo() }, 'Rétablir');
  const modes = ([['plan', 'Plan'], ['both', '2D + 3D'], ['scene', '3D']] as const).map(([m, label]) =>
    el('button', {
      class: `chip${m === 'both' ? ' on' : ''}`, 'aria-pressed': String(m === 'both'),
      onclick: (e) => {
        views.dataset.mode = m;
        for (const b of modes) {
          b.classList.toggle('on', b === e.currentTarget);
          b.setAttribute('aria-pressed', String(b === e.currentTarget));
        }
      },
    }, label));
  // The count is on the button: opening Google's city spends a monthly allowance.
  const google = el('button', { class: 'btn', onclick: () => {
    if (covered) return;
    covered = true;
    const back = () => {
      covered = false;
      countOnButton();
    };
    void import('../realistic/view').then((m) => {
      // Same model: what is changed there is changed here. This screen is hidden meanwhile, so it is redrawn once, on return.
      m.openRealistic({ title: dossier.parcel.id, frame, parcel: parts, enclaves: polygons(dossier.parcel.geometry, frame).flatMap((p) => p.holes), site: siteReady, street: streetPoint, model }, () => {
        back();
        refresh();
        google.focus();
      });
    }).catch((err: Error) => {
      back();
      alert(`Vue Google indisponible : ${err.message}`);
    });
  } });
  const countOnButton = () => {
    google.textContent = `Vue Google (${opened()}/${limit()})`;
    google.title = `Ville 3D de Google, avec votre clé Cesium. ${usageText()}.`;
  };
  countOnButton();
  const root = el('div', { id: 'workshop', class: 'vw', role: 'region', 'aria-label': 'Atelier volume' },
    el('header', { class: 'vw-bar' },
      el('button', { class: 'btn', onclick: () => close() }, 'Fermer l’atelier'),
      el('strong', {}, el('span', { class: 'vw-word' }, 'Atelier volume — '), dossier.parcel.id),
      el('span', { class: 'vw-open' }, 'Volume non vérifié au PLU'), notice,
      el('span', { style: 'flex:1' }),
      el('button', { class: 'btn', title: 'Enregistrer le projet (Ctrl+S)', onclick: () => onSave() }, 'Enregistrer'),
      el('button', { class: 'btn', title: 'Parcelle, voisins, terrain et volume pour Rhino ou AutoCAD, en mètres', onclick: () => {
        if (!site) {
          notice.textContent = 'Voisins et terrain en cours de chargement : réessayez dans quelques secondes.';
          return;
        }
        const text = siteDxf({ parcelId: dossier.parcel.id, frame, parcel: polygons(dossier.parcel.geometry, frame), site: seen!, project: model.project, date: new Date() });
        const url = URL.createObjectURL(new Blob([text], { type: 'application/dxf' }));
        el('a', { href: url, download: dxfName(dossier.parcel.id) }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } }, 'Export DXF'),
      google,
      el('div', { class: 'vw-group' }, ...modes, undo, redo)),
    views, panel);
  document.body.append(root);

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
  let siteNote = 'Chargement des voisins et du terrain (IGN)…';
  // Hover value, shared by both views.
  let grid: SunGrid | null = null;
  const tipFor = (host: HTMLElement) => {
    const tip = el('div', { class: 'vw-tip mono', hidden: true });
    host.append(tip);
    return (p: Pt | null, x: number, y: number) => {
      const h = p && grid ? hoursAt(grid, p) : null;
      tip.hidden = h === null;
      if (h === null) return;
      tip.textContent = `${n(h, 1)} h de soleil`;
      tip.style.transform = `translate(${Math.min(x + 14, host.clientWidth - 130)}px, ${Math.max(4, y - 34)}px)`;
    };
  };
  const plan = createPlan(planBox, model, {
    parcel,
    get site() { return seen; },
    filets,
  }, tipFor(planBox));
  const toolbar = createToolbar(model);
  sceneBox.append(toolbar.root);
  let scene: ReturnType<typeof createScene>;
  try {
    scene = createScene(sceneBox, model, parcel, streetPoint, { ...toolbar.hooks, onHover: tipFor(sceneBox) });
    toolbar.connect(scene.tools);
  } catch {
    plan.dispose();
    root.remove();
    alert('La vue 3D n’a pas pu démarrer : WebGL est indisponible dans ce navigateur.');
    return onClose();
  }

  /** Roofs around as measured by IGN, for the sun map only; null until received, or where there are none. */
  let survey: Survey | null = null;
  let treesCount = false;

  // --- panel -----------------------------------------------------------------
  let day = today();
  let minutes = 12 * 60;
  let showExisting = false;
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

  const sunLine = el('p', { class: 'srcline', 'aria-live': 'polite' });
  const hourLabel = el('span', { class: 'mono' });
  let sunFrame = 0;
  function applySun(): void {
    const s = sunPosition(parisTime(day, minutes), lon, lat);
    scene.setSun(sunVector(s));
    cancelAnimationFrame(sunFrame);
    sunFrame = requestAnimationFrame(() => { if (!closed) drawPlanStyle(); });
    hourLabel.textContent = `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
    sunLine.textContent = s.altitudeDeg > 0
      ? `Soleil à ${n(s.altitudeDeg, 1)}° de hauteur, azimut ${n(s.azimuthDeg, 0)}°. Heure légale de Paris.`
      : 'Soleil sous l’horizon : pas d’ombre portée.';
  }
  const sunBox = el('section', {},
    el('p', { class: 'eyebrow' }, 'Soleil et ombres (indicatif)'),
    el('div', { class: 'vw-field' }, el('label', { for: 'vw-day' }, 'Date'),
      el('input', { id: 'vw-day', class: 'inp mono', type: 'date', value: day, onchange: (e) => {
        const v = (e.target as HTMLInputElement).value;
        if (v) { day = v; applySun(); prepareMap(); }
      } })),
    el('div', { class: 'vw-field' }, el('label', { for: 'vw-hour' }, 'Heure'),
      el('input', { id: 'vw-hour', type: 'range', min: 300, max: 1320, step: 10, value: minutes, oninput: (e) => {
        minutes = Number((e.target as HTMLInputElement).value);
        applySun();
      } }), hourLabel),
    sunLine);

  // --- sun-hours map ---------------------------------------------------------
  let mapOn = false;
  let base: SunBase | null = null;
  let bare: SunGrid | null = null; // the site without the project
  let gridFor: Project | null = null; // the design `grid` was computed for
  let baseRun = 0;
  const mapButton = el('button', { class: 'btn', 'aria-pressed': 'false', onclick: () => {
    mapOn = !mapOn;
    prepareMap();
  } }, 'Afficher la carte');
  const treesBox = el('label', { class: 'rv-check', hidden: true },
    el('input', { type: 'checkbox', onchange: (e) => { treesCount = (e.target as HTMLInputElement).checked; prepareMap(); } }), 'Compter les arbres');
  const mapNote = el('p', { class: 'srcline', role: 'status' });
  const mapBox = el('section', {}, el('p', { class: 'eyebrow' }, 'Heures de soleil au sol (indicatif)'), mapButton, treesBox, mapNote);
  // Over the views, so the figures stay in sight while the volume is edited.
  const legend = el('div', { class: 'vw-legend', hidden: true });
  views.append(legend);

  const sunLimits = () => (!survey ? 'Voisins comptés comme des blocs à toit plat. Sans arbres ni relief lointain.'
    : `Ombres calculées sur les toits mesurés par IGN (LiDAR HD, ${survey.flown ? new Date(`${survey.flown}T12:00`).toLocaleDateString('fr-FR') : 'date inconnue'}), plus précis que les blocs dessinés. ${treesCount ? 'Arbres opaques, tels que mesurés ce jour-là : en hiver, trop maigres pour un feuillage d’été.' : 'Sans arbres.'} Sans relief lointain, ni bâtiment plus récent que cette mesure ou que la BD TOPO.`);

  function drawMap(): void {
    mapButton.textContent = mapOn ? 'Masquer la carte' : 'Afficher la carte';
    mapButton.setAttribute('aria-pressed', String(mapOn));
    legend.hidden = !mapOn || !grid;
    treesBox.hidden = !mapOn || !survey;
    mapNote.textContent = !mapOn ? 'La carte suit le bâtiment pendant que vous le modifiez.'
      : !site ? 'En attente des bâtiments voisins…'
        : !grid ? 'Calcul…'
          : `Journée du ${new Date(`${day}T12:00`).toLocaleDateString('fr-FR')}, ciel dégagé, pas de 10 min, soleil au-dessus de ${MIN_ALTITUDE}°. ${sunLimits()} Ce n’est pas une étude d’ensoleillement réglementaire.`;
    if (!mapOn || !grid) return;
    const sum = parcelSummary(grid, parcel);
    const around = bare && aroundMeans(grid, bare, parcel);
    clear(legend);
    legend.append(
      el('table', {},
        el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Soleil direct'), el('th', { scope: 'col' }, 'Sol libre de la parcelle'))),
        el('tbody', {}, ...RAMP.map((c, i) => el('tr', {},
          el('td', {}, el('span', { class: 'vw-swatch', style: `background:${c}` }), BREAKS[i + 1] ? `${BREAKS[i]} à ${BREAKS[i + 1]} h` : `${BREAKS[i]} h et plus`),
          el('td', {}, sum ? `${Math.round(sum.shares[i] * 100)} %` : '—'))))),
      fact('Moyenne parcelle', sum ? `${n(sum.mean, 1)} h` : 'aucun sol libre'),
      around ? fact('Moyenne autour (20 m)', `${n(around.with, 1)} h (${n(around.without, 1)} h sans projet)`) : '',
    );
  }

  /** The project's shadow only: a few milliseconds, so it runs on every step of a drag. */
  function updateMap(): void {
    if (!mapOn || !base) return;
    const p = model.project;
    grid = sunWith(base, [...projectOccluders(p.blocks, p.baseZ), ...modelsNow().flatMap((m) => m.solids()).map((s) => ({ rings: s.rings, top: s.top, bottom: s.base }))]);
    gridFor = p;
    const canvas = paint(grid);
    plan.setSunMap({ grid, url: canvas.toDataURL() });
    scene.setSunMap({ grid, canvas }, site?.ground ?? null);
    drawMap();
  }

  /** Shade of the neighbours: again only when the day or the surroundings change. */
  function prepareMap(): void {
    const run = ++baseRun;
    base = bare = grid = null;
    plan.setSunMap(null);
    scene.setSunMap(null, null);
    drawMap();
    if (!mapOn || !site) return;
    const { neighbours, ground } = seen!;
    const relief = survey && ground ? reliefOf(surface(survey, ground, neighbours, showExisting ? null : parts, treesCount)) : null;
    void prepareSun(parcel, occluders(neighbours, showExisting, !!relief), daySun(parisTime(day, 0), lon, lat), ground, model.project.baseZ, () => closed || run !== baseRun, relief)
      .then((b) => {
        if (!b || closed || run !== baseRun) return;
        base = b;
        bare = sunWith(b, []);
        updateMap();
      });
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
  const treesNow = (of: Decor): Tree[] => {
    const ground = site?.ground ?? null;
    if (grown?.decor !== of || grown.survey !== survey || grown.ground !== ground) grown = { decor: of, survey, ground, trees: treesOf(of.trees, survey, ground) };
    return grown.trees;
  };
  let shown: Decor | null = null; // what the card model shows now, even incomplete
  /** The plan follows the same style, date and hour as the 3D view. */
  function drawPlanStyle(): void {
    if (!shown || !cardOn) return plan.setArt(null);
    plan.setArt({ models: modelsNow(), solids: solidsOf(seen, showExisting), decor: shown, trees: treesNow(shown), sun: sunVector(sunPosition(parisTime(day, minutes), lon, lat)) });
  }
  let cardOn = false;
  let cardRun = 0;
  const cardNote = el('p', { class: 'srcline', role: 'status' });
  const credit = el('p', { class: 'vw-credit', hidden: true }, 'IGN BD TOPO, LiDAR HD · © contributeurs OpenStreetMap');
  sceneBox.append(credit);
  const styles = ([[false, 'Étude'], [true, 'Maquette']] as const).map(([on, label]) =>
    el('button', { class: 'chip', onclick: () => {
      if (on === cardOn) return;
      cardOn = on;
      keep(STYLE, on ? 'maquette' : 'etude');
      void drawStyle();
    } }, label));
  const shoot = el('button', { class: 'btn', onclick: () => {
    shoot.disabled = true;
    const text = `Parcelle ${dossier.parcel.id} · ${credit.hidden ? 'IGN BD TOPO' : credit.textContent} · ${new Date().toLocaleDateString('fr-FR')} · volume non vérifié au PLU`;
    void scene.picture(2400, text).then((blob) => {
      if (closed) return;
      if (!blob) {
        cardNote.textContent = 'Image abandonnée : le dessin a changé pendant l’enregistrement. Recommencez.';
        return;
      }
      const url = URL.createObjectURL(blob);
      el('a', { href: url, download: `${cardOn ? 'maquette' : 'volume'}-${dossier.parcel.id}.png` }).click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }).catch(() => { cardNote.textContent = 'Image non enregistrée : la carte graphique a refusé cette taille.'; })
      .finally(() => { shoot.disabled = false; });
  } }, 'Enregistrer l’image');
  const styleBox = el('section', {}, el('p', { class: 'eyebrow' }, 'Rendu du plan et de la 3D'),
    el('div', { class: 'vw-group', role: 'group', 'aria-label': 'Rendu du plan et de la 3D' }, ...styles), cardNote, shoot);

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
  let line: Cut = firstCut(middle, streetPoint);
  try {
    const kept = JSON.parse(localStorage.getItem(CUT) ?? 'null') as Cut | null;
    if (kept && [...kept.a, ...kept.b].every((v) => Number.isFinite(v) && Math.abs(v) < 1000)) line = { a: kept.a, b: kept.b };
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
      const body = sectionBody({ label: '', parcel: parts, project: model.project, solids: solidsOf(seen, showExisting), decor: shown, trees: shown ? treesNow(shown) : [], ground: site?.ground ?? null, sun: [0, 0, 1], hour: '', models: modelsNow(), gone: goneNow() },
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
  const moved = (next: Cut) => {
    line = next;
    keep(CUT, JSON.stringify(line));
    drawCut();
  };
  const turn = el('button', { class: 'btn', hidden: true, onclick: () => {
    moved({ a: line.b, b: line.a });
    plan.setCut({ line, moved });
    scene.faceCut();
  } }, 'Regarder de l’autre côté');
  const face = el('button', { class: 'btn', hidden: true, onclick: () => scene.faceCut() }, 'Vue face à la coupe');
  const cutButton = el('button', { class: 'btn', 'aria-pressed': 'false', onclick: () => {
    cutOn = !cutOn;
    cutButton.textContent = cutOn ? 'Refermer le site' : 'Couper le site';
    cutButton.setAttribute('aria-pressed', String(cutOn));
    strip.hidden = turn.hidden = face.hidden = !cutOn;
    plan.setCut(cutOn ? { line, moved } : null);
    if (cutOn) plan.widen(Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]) * 1.15);
    drawCut();
    if (cutOn) {
      scene.faceCut();
      kindBox.value = 'coupe';
    }
  } }, 'Couper le site');
  const cutBox = el('section', {}, el('p', { class: 'eyebrow' }, 'Coupe et relief'),
    el('p', { class: 'srcline' }, 'Sur le plan : tirez A ou A’, ou faites glisser la ligne. Les flèches montrent ce que l’on regarde. En 3D, les ombres restent celles du site entier.'),
    el('div', { class: 'vw-field' }, el('label', { for: reliefBox.id }, 'Hauteurs'), reliefBox),
    el('div', { class: 'actions' }, cutButton, turn, face));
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
      models: modelsNow(), gone: goneNow(), cut: cutOn ? line : null,
      hour: shadeBox.value === 'convention' ? null : `${new Date(`${day}T12:00`).toLocaleDateString('fr-FR')} à ${hourLabel.textContent}, heure légale`,
    };
    const svg = kindBox.value === 'plan' ? planMasse(input) : siteSection(input, line, Number(reliefBox.value));
    use(svg, `${kindBox.value === 'plan' ? 'plan-masse' : 'coupe'}-${dossier.parcel.id}-${scaleBox.value}-${format}`.replace(/[^\w]+/g, '-').toLowerCase(), format);
  }
  const drawBox = el('section', {}, el('p', { class: 'eyebrow' }, 'Plan masse et coupe à l’échelle'),
    ...([['Dessin', kindBox], ['Feuille', formatBox], ['Échelle', scaleBox], ['Ombres', shadeBox]] as const).map(([label, s]) => el('div', { class: 'vw-field' }, el('label', { for: s.id }, label), s)),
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
      return scene.setCard(null);
    }
    cardNote.textContent = 'Rues, parcs et arbres : chargement…';
    const got = await getDecor();
    if (closed || run !== cardRun) return;
    const trees = treesNow(got);
    scene.setCard({ base: paintBase(got, 3072), trees });
    credit.hidden = false;
    shown = got;
    drawPlanStyle();
    drawStrip();
    cardNote.textContent = decorNote(got, trees, !!survey);
  }
  const projectBox = el('section', {});
  const siteBox = el('section', {});
  const windBox = el('section', {}, el('p', { class: 'srcline' }, 'Vent : chargement…'));
  void windAt(dossier.parcel.codeInsee, lon, lat)
    .then((w) => windBox.replaceChildren(windSection(w)))
    .catch(() => windBox.replaceChildren(el('p', { class: 'missing' }, 'Vent : données non récupérées.')));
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
        updateMap();
      });
    },
  });
  const modelsNow = () => imports.models().filter((m) => m.placement().visible);
  let level = model.project.baseZ;
  panel.append(projectBox, imports.root, styleBox, cutBox, drawBox, sunBox, mapBox, transit.root, windBox, siteBox);
  google.before(transit.button);


  function draw(): void {
    const p = model.project;
    const outside = outsideOf(p.blocks, parts);
    const floors = floorsOf(p.blocks);
    const picked = model.selected ? byId(p.blocks, model.selected.block) : p.blocks.length === 1 ? p.blocks[0] : undefined;
    clear(projectBox);
    projectBox.append(
      el('p', { class: 'eyebrow' }, 'Bâtiment dessiné'),
      fact('Hauteur', `${n(heightOf(p))} m`),
      fact('Emprise dessinée', `${n(footprintOf(p), 1)} m²`),
      fact('Somme des planchers', `${n(floorAreaOf(p), 1)} m²`),
      el('p', { class: 'srcline' }, 'Surfaces brutes du dessin : ce n’est ni la surface de plancher réglementaire, ni une capacité.'),
    );
    if (!p.blocks.length) projectBox.append(el('p', { class: 'srcline' }, 'Aucun volume. Choisissez Rectangle ou Polygone dans la vue 3D et dessinez un premier étage sur le sol.'));
    if (outside > 0.05) projectBox.append(el('p', { class: 'vw-alert' }, `Le bâtiment dépasse la parcelle cadastrale de ${n(outside, 1)} m².`));
    if (tangled(p.blocks)) projectBox.append(el('p', { class: 'vw-alert' }, 'Deux volumes se traversent avec des planchers à des hauteurs différentes : leur partie commune compte deux fois dans la somme.'));

    const floorList = el('details', { class: 'rule', open: openLists.floors, ontoggle: (e) => { openLists.floors = (e.target as HTMLDetailsElement).open; } },
      el('summary', {}, el('span', {}, `Étages (${floors.length})`)));
    for (const f of [...floors].reverse()) floorList.append(fact(f.name, `${n(f.area, 1)} m²`));
    projectBox.append(floorList);

    if (p.blocks.length > 1) {
      const list = el('div', { class: 'vw-blocks', role: 'group', 'aria-label': 'Volumes' });
      p.blocks.forEach((b, i) => list.append(el('button', {
        class: `vw-block${picked === b ? ' on' : ''}`, 'aria-pressed': String(picked === b), onclick: () => model.select({ block: b.id }),
      }, el('span', {}, `Volume ${i + 1}`), el('span', { class: 'mono' }, `${b.levels} niv. · ${n(b.from, 1)} à ${n(topOf(b), 1)} m`))));
      projectBox.append(el('p', { class: 'eyebrow' }, 'Volumes'), list);
      if (!picked) projectBox.append(el('p', { class: 'srcline' }, 'Choisissez un volume pour le régler au centimètre.'));
    }
    if (picked) projectBox.append(blockBox(picked));
    projectBox.append(
      field('Sol fini (NGF)', p.baseZ.toFixed(2), { step: 0.05 }, (v) => {
        const ok = Number.isFinite(v) && v > -50 && v < 4000;
        if (ok) model.edit({ baseZ: v });
        return ok;
      }),
      el('div', { class: 'actions' },
        el('button', { class: 'btn', onclick: () => model.edit({ blocks: oneBlock(startOutline(parcel), 4, 3) }) }, 'Repartir d’un rectangle'),
        el('button', { class: 'btn', disabled: !p.blocks.length, onclick: () => model.edit({ blocks: [] }) }, 'Tout effacer')));

    const tests = testLevels(p, parcel);
    const test = el('details', { class: 'rule' }, el('summary', {}, el('span', {}, 'Cas d’essai de recul'), el('span', { class: 'rstatus' }, p.testRule ? 'affiché' : 'masqué')));
    test.open = p.testRule;
    test.append(
      el('p', { class: 'srcline' }, 'L ≥ H/2, minimum 3 m. Règle inventée pour tester l’outil : ce n’est pas le PLU de cette parcelle.'),
      el('button', { class: 'btn', onclick: () => model.edit({ testRule: !p.testRule }) }, p.testRule ? 'Masquer' : 'Afficher'),
    );
    if (p.testRule && !p.testSides.length) test.append(el('p', { class: 'srcline' }, 'Cliquez une limite de la parcelle sur le plan pour y appliquer le recul.'));
    for (const t of tests) test.append(fact(`${t.name} · recul ${n(t.setback)} m`, t.excess > 0.05 ? `dépasse de ${n(t.excess, 1)} m²` : 'tient dans l’essai'));
    projectBox.append(test);

    undo.disabled = !model.canUndo();
    redo.disabled = !model.canRedo();
  }

  /** Exact values of one volume. */
  function blockBox(b: Block): HTMLElement {
    const box = el('div', {});
    const apply = (blocks: Block[] | null) => {
      if (blocks) model.edit({ blocks });
      return !!blocks;
    };
    const now = () => model.project.blocks;
    box.append(
      field('Niveaux', String(b.levels), { min: 1, max: MAX_LEVELS, step: 1 }, (v) => apply(resize(now(), b.id, { levels: v })), ''),
      field('Hauteur d’étage', b.floorH.toFixed(2), { min: 2, max: 8, step: 0.05 }, (v) => apply(resize(now(), b.id, { floorH: v }))),
      fact('Surface d’un étage', `${n(areaOf(b), 1)} m²`));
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
      el('button', { class: 'btn', title: 'Suppr', onclick: () => apply(remove(now(), b.id)) }, 'Supprimer ce volume')));
    return box;
  }

  /** Highlights without rebuilding the panel, so the focused field keeps its focus. */
  let quiet = false;
  function markWall(block: number, ring: number, wall: number): void {
    quiet = true;
    model.select({ block, ring, wall });
    quiet = false;
    projectBox.querySelectorAll<HTMLElement>('[data-wall]').forEach((f) => f.classList.toggle('on', f.dataset.wall === `${ring}/${wall}`));
  }

  // --- buildings taken away --------------------------------------------------
  const scopeBox = pick('Enlever', [['un', 'Ce bâtiment'], ['parcelle', 'Sa parcelle'], ['ilot', 'Bâtiments accolés']], 'un');
  let picking = false;
  let pickNote = 'Le bâtiment existant de la parcelle est enlevé d’office.';
  /** Everything that shows or counts the surroundings. */
  function changedSite(): void {
    look();
    scene.setSite(seen, showExisting);
    drawPlanStyle();
    plan.refresh();
    if (cutOn) drawCut();
    drawSite();
    prepareMap();
  }
  async function take(p: Pt): Promise<void> {
    if (!site) return;
    const say = (text: string) => { pickNote = text; drawSite(); };
    const all = site.neighbours;
    const i = buildingAt(all, p);
    if (i < 0) return say('Pas de bâtiment ici.');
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
    pickNote = `${ids.length} bâtiment${ids.length > 1 ? 's' : ''}${what} ${back ? 'remis' : 'enlevé'}${ids.length > 1 ? 's' : ''}. Ctrl+Z pour annuler.`;
    model.edit({ hidden: now.size ? [...now] : undefined });
  }
  let pressed: [number, number] | null = null;
  views.addEventListener('pointerdown', (e) => { pressed = picking && e.button === 0 ? [e.clientX, e.clientY] : null; }, true);
  views.addEventListener('pointerup', (e) => {
    if (!pressed || Math.hypot(e.clientX - pressed[0], e.clientY - pressed[1]) > 4) return;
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
      el('div', { class: 'vw-field' }, el('label', { for: scopeBox.id }, 'Enlever'), scopeBox),
      el('div', { class: 'actions' },
        el('button', { class: `btn${picking ? ' on' : ''}`, 'aria-pressed': String(picking), onclick: () => {
          picking = !picking;
          views.classList.toggle('picking', picking);
          drawSite();
        } }, picking ? 'Terminer' : 'Choisir sur le plan ou la 3D'),
        mine ? el('button', { class: 'btn', onclick: () => model.edit({ hidden: undefined }) }, `Tout remettre (${mine})`) : null),
      el('p', { class: 'srcline', role: 'status' }, pickNote));
    if (site?.ground) {
      const zs = parcel.map((p) => groundAt(site!.ground!, p));
      const [lo, hi] = [Math.min(...zs), Math.max(...zs)];
      siteBox.append(fact('Terrain, aux angles de la parcelle', `${n(lo, 1)} à ${n(hi, 1)} m NGF`), fact('Dénivelé', `${n(hi - lo, 1)} m`));
    }
    if (parts.length > 1) siteBox.append(el('p', { class: 'vw-alert' }, `Parcelle en ${parts.length} morceaux : seul le plus grand est dessiné.`));
  }

  // The panel holds inputs: rebuild it at most once per frame during a drag.
  let queued = false;
  let mapped: Project | null = null;
  let mapFrame = 0;
  function refresh(): void {
    if (model.project.baseZ !== level) {
      level = model.project.baseZ;
      imports.refresh();
    }
    if (covered || closed) return;
    if (model.project.hidden !== seenFor) changedSite();
    scene.update();
    if (cutOn) drawCut();
    plan.update();
    if (mapOn && model.project !== mapped) {
      mapped = model.project;
      cancelAnimationFrame(mapFrame);
      mapFrame = requestAnimationFrame(updateMap);
    }
    if (quiet || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      draw();
    });
  }
  let saving = false;
  model.subscribe(() => {
    refresh();
    if (saving) return;
    saving = true;
    requestAnimationFrame(() => {
      saving = false;
      if (!keep(key, JSON.stringify({ corners, project: model.project }))) notice.textContent = 'Dessin non enregistré : mémoire du navigateur pleine';
      else if (!saved?.moved) notice.textContent = '';
    });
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
      'Cadastre indicatif, ce n’est pas un bornage. Toitures en pente non dessinées.',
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
        if (mapOn) prepareMap();
        if (cardOn) void drawStyle();
        if (cutOn) drawCut();
      });
    }
    scene.setSite(seen, showExisting);
    if (cutOn) drawCut();
    transit.setSite(site);
    imports.refresh();
    if (cardOn) void drawStyle();
    scene.update();
    plan.refresh();
    drawSite();
    if (mapOn) prepareMap();
  });

  const keys = (e: KeyboardEvent) => {
    if (!covered && toolbar.key(e)) e.preventDefault();
  };
  document.addEventListener('keydown', keys);

  setWorkshopHandle({
    parcelId: dossier.parcel.id,
    model,
    drawing: () => ({ corners: saved?.moved && model.project === saved.project ? '' : corners, project: model.project }),
    outside: () => outsideOf(model.project.blocks, parts),
    sun: () => (!mapOn ? { state: 'off', day }
      : !grid || model.project !== gridFor ? { state: 'waiting', day }
        : { state: 'ready', day, parcel: parcelSummary(grid, parcel), around: bare && aroundMeans(grid, bare, parcel), limits: sunLimits() }),
    close,
  });

  function close(): void {
    closed = true;
    setWorkshopHandle(null);
    cancelAnimationFrame(mapFrame);
    sizeStrip.disconnect();
    document.removeEventListener('keydown', keys);
    plan.dispose();
    transit.dispose();
    cancelAnimationFrame(importFrame);
    imports.dispose();
    scene.dispose();
    root.remove();
    onClose();
  }

  scene.setSite(null, false);
  scene.update();
  applySun();
  draw();
  drawMap();
  drawSite();
  cardOn = localStorage.getItem(STYLE) === 'maquette';
  void drawStyle();
  if (import.meta.env.DEV) {
    Object.assign(window, { __volume: { model, plan, scene, transit, parcel, setSun: scene.setSun, ready: () => site !== null, frame, grid: () => grid, site: () => site, survey: () => survey } });
  }
}

export type { Pt };
