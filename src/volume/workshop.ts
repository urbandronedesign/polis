/** Volume workshop: 2D plan + 3D view of one building on one parcel. Prototype. */

import { el, clear } from '../ui/dom';
import type { ParcelDossier } from '../plu/fetch';
import { centroid } from '../data/geometry';
import { filetText } from '../plu/parisRules';
import { makeFrame, outerRings, signedArea, type Pt } from './frame';
import { edge, areaOutside, setWallLength, startOutline } from './shape';
import { MAX_LEVELS, createModel, footprintOf, heightOf, testLevels, type Project } from './model';
import { fetchGround, fetchNeighbours, groundAt, type Site3D } from './site3d';
import { createPlan } from './plan2d';
import { createScene } from './scene3d';
import { parisTime, sunPosition, sunVector } from './sunpos';

const n = (v: number, d = 2) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const today = () => new Date().toLocaleDateString('sv');

function loadProject(key: string, corners: string): Project | null {
  try {
    const s = JSON.parse(localStorage.getItem(key) ?? 'null') as { corners: string; project: Project } | null;
    return s?.corners === corners ? s.project : null;
  } catch {
    return null;
  }
}

export function openWorkshop(dossier: ParcelDossier, onClose: () => void): void {
  const [lon, lat] = centroid(dossier.parcel.geometry);
  const frame = makeFrame(lon, lat);
  const parts = outerRings(dossier.parcel.geometry, frame).sort((a, b) => signedArea(b) - signedArea(a));
  const parcel = parts[0];
  if (!parcel) return onClose();

  const key = `polis.volume.${dossier.parcel.id}`;
  const corners = parcel.map((p) => p.map((v) => v.toFixed(2)).join()).join(' ');
  const saved = loadProject(key, corners);
  const model = createModel(saved ?? {
    outline: startOutline(parcel), levels: 4, floorH: 3, baseZ: 0, testRule: false, testSides: [],
  });

  // --- screen ----------------------------------------------------------------
  const planBox = el('div', { class: 'vw-view' });
  const sceneBox = el('div', { class: 'vw-view' });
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
  const root = el('div', { id: 'workshop', class: 'vw', role: 'region', 'aria-label': 'Atelier volume' },
    el('header', { class: 'vw-bar' },
      el('button', { class: 'btn', onclick: () => close() }, 'Retour au dossier'),
      el('strong', {}, `Atelier volume — ${dossier.parcel.id}`),
      el('span', { class: 'vw-open' }, 'Volume non vérifié au PLU'),
      el('span', { style: 'flex:1' }),
      ...modes, undo, redo),
    views, panel);
  document.body.append(root);

  let site: Site3D | null = null;
  let siteNote = 'Chargement des voisins et du terrain (IGN)…';
  const filets = (dossier.paris?.filets ?? []).map((f) => ({ line: f.line.map((p) => frame.toLocal(p)), name: filetText(f).split(' :')[0] }));
  const plan = createPlan(planBox, model, {
    parcel,
    get site() { return site; },
    filets,
  });
  let scene: ReturnType<typeof createScene>;
  try {
    scene = createScene(sceneBox, model, parcel, filets.find((f) => f.line.length)?.line[0]);
  } catch {
    plan.dispose();
    root.remove();
    alert('La vue 3D n’a pas pu démarrer : WebGL est indisponible dans ce navigateur.');
    return onClose();
  }

  // --- panel -----------------------------------------------------------------
  let day = today();
  let minutes = 12 * 60;
  let showExisting = false;

  const field = (label: string, value: string, attrs: Record<string, string | number>, apply: (v: number) => boolean, unit = 'm') => {
    const id = `vw-${label.replace(/\W+/g, '-')}`;
    const input = el('input', {
      id, class: 'inp mono', type: 'number', value, ...attrs,
      onchange: () => { if (!apply(Number(input.value))) draw(); },
    });
    return el('div', { class: 'vw-field' }, el('label', { for: id }, label), input, el('span', { class: 'muted' }, unit));
  };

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
        if (v) { day = v; applySun(); }
      } })),
    el('div', { class: 'vw-field' }, el('label', { for: 'vw-hour' }, 'Heure'),
      el('input', { id: 'vw-hour', type: 'range', min: 300, max: 1320, step: 10, value: minutes, oninput: (e) => {
        minutes = Number((e.target as HTMLInputElement).value);
        applySun();
      } }), hourLabel),
    sunLine);

  const projectBox = el('section', {});
  const siteBox = el('section', {});
  panel.append(projectBox, sunBox, siteBox);

  const fact = (k: string, v: string) => el('div', { class: 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));

  function draw(): void {
    const p = model.project;
    const foot = footprintOf(p);
    const outside = areaOutside(p.outline, parts);
    clear(projectBox);
    projectBox.append(
      el('p', { class: 'eyebrow' }, 'Bâtiment dessiné'),
      field('Niveaux', String(p.levels), { min: 1, max: MAX_LEVELS, step: 1 }, (v) => {
        const ok = Number.isInteger(v) && v >= 1 && v <= MAX_LEVELS;
        if (ok) model.edit({ levels: v });
        return ok;
      }, ''),
      field('Hauteur d’étage', p.floorH.toFixed(2), { min: 2, max: 8, step: 0.05 }, (v) => {
        const ok = v >= 2 && v <= 8;
        if (ok) model.edit({ floorH: v });
        return ok;
      }),
      field('Sol fini (NGF)', p.baseZ.toFixed(2), { step: 0.05 }, (v) => {
        const ok = Number.isFinite(v) && v > -50 && v < 4000;
        if (ok) model.edit({ baseZ: v });
        return ok;
      }),
      fact('Hauteur', `${n(heightOf(p))} m`),
      fact('Emprise dessinée', `${n(foot, 1)} m²`),
      fact('Somme des planchers', `${n(foot * p.levels, 1)} m²`),
      el('p', { class: 'srcline' }, 'Surfaces brutes du dessin : ce n’est ni la surface de plancher réglementaire, ni une capacité.'),
    );
    if (outside > 0.05) projectBox.append(el('p', { class: 'vw-alert' }, `Le bâtiment dépasse la parcelle cadastrale de ${n(outside, 1)} m².`));

    const walls = el('details', { class: 'rule', open: true }, el('summary', {}, el('span', {}, `Murs (${p.outline.length})`)));
    p.outline.forEach((_, i) => {
      const f = field(`Mur ${i + 1}`, edge(p.outline, i).len.toFixed(2), { min: 0.5, step: 0.05 }, (v) => {
        const next = setWallLength(p.outline, i, v);
        if (next) model.edit({ outline: next });
        return !!next;
      });
      f.classList.toggle('on', model.selected === i);
      f.querySelector('input')!.addEventListener('focus', () => queueMicrotask(() => markWall(i)));
      walls.append(f);
    });
    projectBox.append(walls);

    const tests = testLevels(p, parcel);
    const test = el('details', { class: 'rule' }, el('summary', {}, el('span', {}, 'Cas d’essai de recul'), el('span', { class: 'rstatus' }, p.testRule ? 'affiché' : 'masqué')));
    test.open = p.testRule;
    test.append(
      el('p', { class: 'srcline' }, 'L ≥ H/2, minimum 3 m. Règle inventée pour tester l’outil : ce n’est pas le PLU de cette parcelle.'),
      el('button', { class: 'btn', onclick: () => model.edit({ testRule: !p.testRule }) }, p.testRule ? 'Masquer' : 'Afficher'),
    );
    if (p.testRule && !p.testSides.length) test.append(el('p', { class: 'srcline' }, 'Cliquez une limite de la parcelle sur le plan pour y appliquer le recul.'));
    for (const t of tests) test.append(fact(`${t.level ? `R+${t.level}` : 'RDC'} · recul ${n(t.setback)} m`, t.excess > 0.05 ? `dépasse de ${n(t.excess, 1)} m²` : 'tient dans l’essai'));
    projectBox.append(test);

    undo.disabled = !model.canUndo();
    redo.disabled = !model.canRedo();
  }

  /** Highlights without rebuilding the panel, so the focused field keeps its focus. */
  let quiet = false;
  function markWall(i: number): void {
    quiet = true;
    model.select(i);
    quiet = false;
    projectBox.querySelectorAll('details .vw-field').forEach((f, k) => f.classList.toggle('on', k === i));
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
      } }, `${showExisting ? 'Masquer' : 'Afficher'} l’existant sur la parcelle (${own})`));
    }
    if (parts.length > 1) siteBox.append(el('p', { class: 'vw-alert' }, `Parcelle en ${parts.length} morceaux : seul le plus grand est dessiné.`));
  }

  // The panel holds inputs: rebuild it at most once per frame during a drag.
  let queued = false;
  model.subscribe(() => {
    scene.update();
    plan.update();
    if (quiet || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      draw();
      localStorage.setItem(key, JSON.stringify({ corners, project: model.project }));
    });
  });

  // --- site data -------------------------------------------------------------
  let closed = false;
  void Promise.allSettled([fetchNeighbours(frame, parcel), fetchGround(frame)]).then(([a, b]) => {
    if (closed) return;
    const ground = b.status === 'fulfilled' ? b.value : null;
    site = { neighbours: a.status === 'fulfilled' ? a.value : [], ground };
    const flat = site.neighbours.filter((x) => x.height === null).length;
    siteNote = [
      a.status === 'fulfilled'
        ? `${site.neighbours.length} bâtiments BD TOPO, hauteurs approximatives (écart de plusieurs mètres possible)${flat ? ` ; ${flat} sans hauteur, dessinés à plat` : ''}.`
        : 'Voisins indisponibles (service IGN) : les ombres des voisins manquent.',
      ground ? `Terrain ${ground.source}.` : 'Terrain indisponible : sol dessiné plat.',
      'Cadastre indicatif, ce n’est pas un bornage. Arbres et toitures en pente non représentés.',
    ].join(' ');
    if (ground) {
      const z = Math.round((parcel.reduce((s, p) => s + groundAt(ground, p), 0) / parcel.length) * 20) / 20;
      scene.setDatum(z);
      // Not an edit: the first altitude comes from the ground, there is nothing to undo.
      if (!saved || !saved.baseZ) model.drag({ baseZ: z });
    } else if (site.neighbours.length) {
      const zs = site.neighbours.map((x) => x.groundZ).filter(Number.isFinite).sort((x, y) => x - y);
      const z = zs[Math.floor(zs.length / 2)] ?? 0;
      scene.setDatum(z);
      if (!saved || !saved.baseZ) model.drag({ baseZ: z });
    }
    model.forgetDrag();
    scene.setSite(site, showExisting);
    scene.update();
    plan.refresh();
    drawSite();
  });

  const keys = (e: KeyboardEvent) => {
    if (!(e.ctrlKey || e.metaKey)) return;
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) model.undo();
    else if (k === 'y' || (k === 'z' && e.shiftKey)) model.redo();
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', keys);

  function close(): void {
    closed = true;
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
  drawSite();
  if (import.meta.env.DEV) {
    Object.assign(window, { __volume: { model, plan, scene, parcel, setSun: scene.setSun, ready: () => site !== null, frame } });
  }
}

export type { Pt };
