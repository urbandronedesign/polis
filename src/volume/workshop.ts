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
import { fetchGround, fetchNeighbours, groundAt, type Site3D } from './site3d';
import { keep } from '../data/keep';
import { dxfName, siteDxf } from '../dxf/site';
import { fetchSurvey, reliefOf, surface, type Survey } from './roofs';
import { limit, opened, usageText } from '../realistic/quota';
import { setWorkshopHandle } from './handle';
import { createPlan } from './plan2d';
import { createScene } from './scene3d';
import { parisTime, sunPosition, sunVector } from './sunpos';
import { MIN_ALTITUDE, BREAKS, RAMP, aroundMeans, daySun, hoursAt, occluders, paint, parcelSummary, projectOccluders, prepareSun, sunWith, type SunBase, type SunGrid } from './sunhours';

const n = (v: number, d = 2) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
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
      m.openRealistic({ title: dossier.parcel.id, frame, parcel: parts, street: streetPoint, model }, () => {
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
      el('button', { class: 'btn', onclick: () => close() }, 'Retour au dossier'),
      el('strong', {}, `Atelier volume — ${dossier.parcel.id}`),
      el('span', { class: 'vw-open' }, 'Volume non vérifié au PLU'), notice,
      el('span', { style: 'flex:1' }),
      el('button', { class: 'btn', title: 'Ctrl+S', onclick: () => onSave() }, 'Enregistrer le projet'),
      el('button', { class: 'btn', title: 'Parcelle, voisins, terrain et volume pour Rhino ou AutoCAD, en mètres', onclick: () => {
        if (!site) {
          notice.textContent = 'Voisins et terrain en cours de chargement : réessayez dans quelques secondes.';
          return;
        }
        const text = siteDxf({ parcelId: dossier.parcel.id, frame, parcel: polygons(dossier.parcel.geometry, frame), site, project: model.project, date: new Date() });
        const url = URL.createObjectURL(new Blob([text], { type: 'application/dxf' }));
        el('a', { href: url, download: dxfName(dossier.parcel.id) }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      } }, 'Exporter en DXF'),
      google,
      ...modes, undo, redo),
    views, panel);
  document.body.append(root);

  let closed = false;
  let covered = false;
  let site: Site3D | null = null;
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
    get site() { return site; },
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
  function applySun(): void {
    const s = sunPosition(parisTime(day, minutes), lon, lat);
    scene.setSun(sunVector(s));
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
    grid = sunWith(base, projectOccluders(p.blocks, p.baseZ));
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
    const { neighbours, ground } = site;
    const relief = survey && ground ? reliefOf(surface(survey, ground, neighbours, showExisting ? null : parts, treesCount)) : null;
    void prepareSun(parcel, occluders(neighbours, showExisting, !!relief), daySun(parisTime(day, 0), lon, lat), ground, model.project.baseZ, () => closed || run !== baseRun, relief)
      .then((b) => {
        if (!b || closed || run !== baseRun) return;
        base = b;
        bare = sunWith(b, []);
        updateMap();
      });
  }
  const projectBox = el('section', {});
  const siteBox = el('section', {});
  const windBox = el('section', {}, el('p', { class: 'srcline' }, 'Vent : chargement…'));
  void windAt(dossier.parcel.codeInsee, lon, lat)
    .then((w) => windBox.replaceChildren(windSection(w)))
    .catch(() => windBox.replaceChildren(el('p', { class: 'missing' }, 'Vent : données non récupérées.')));
  panel.append(projectBox, sunBox, mapBox, windBox, siteBox);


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

  function drawSite(): void {
    clear(siteBox);
    siteBox.append(el('p', { class: 'eyebrow' }, 'Site'), el('p', { class: 'srcline' }, siteNote));
    const own = site?.neighbours.filter((b) => b.onParcel).length ?? 0;
    if (own) {
      siteBox.append(el('button', { class: 'btn', onclick: () => {
        showExisting = !showExisting;
        scene.setSite(site, showExisting);
        drawSite();
        prepareMap();
      } }, `${showExisting ? 'Masquer' : 'Afficher'} l’existant sur la parcelle (${own})`));
    }
    if (parts.length > 1) siteBox.append(el('p', { class: 'vw-alert' }, `Parcelle en ${parts.length} morceaux : seul le plus grand est dessiné.`));
  }

  // The panel holds inputs: rebuild it at most once per frame during a drag.
  let queued = false;
  let mapped: Project | null = null;
  let mapFrame = 0;
  function refresh(): void {
    if (covered || closed) return;
    scene.update();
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
    const flat = site.neighbours.filter((x) => x.height === null).length;
    siteNote = [
      a.status === 'fulfilled'
        ? `${site.neighbours.length} bâtiments BD TOPO, hauteurs approximatives en 3D (écart de plusieurs mètres possible${flat ? ` ; ${flat} sans hauteur, dessinés à plat` : ''}).`
        : 'Voisins indisponibles (service IGN) : les ombres des voisins manquent.',
      ground ? `Terrain ${ground.source}.` : 'Terrain indisponible : sol dessiné plat.',
      'Cadastre indicatif, ce n’est pas un bornage. Arbres et toitures en pente non dessinés.',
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
      });
    }
    scene.setSite(site, showExisting);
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
    document.removeEventListener('keydown', keys);
    plan.dispose();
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
  if (import.meta.env.DEV) {
    Object.assign(window, { __volume: { model, plan, scene, parcel, setSun: scene.setSun, ready: () => site !== null, frame, grid: () => grid, site: () => site, survey: () => survey } });
  }
}

export type { Pt };
