/**
 * The section (« Coupe ») of the workshop: its line, moved on the plan, in the 3D view or typed; the strip under the
 * views; its place in the panel. The line is kept per parcel, and is no part of the drawing.
 */

import { keep } from '../data/keep';
import { el } from '../ui/dom';
import { createCutHandles } from './cut-handles';
import type { Pt } from './frame';
import type { createPlan } from './plan2d';
import type { createScene } from './scene3d';
import { allowedCut, axes, bearing, CUT_LENGTH, facing, firstCut, setCutBy, type Cut } from './section';
import type { solidsOf } from './shade';

export interface CutHost {
  /** Where the line is kept in this browser. */
  key: string;
  parcel: Pt[];
  /** The sides the line snaps to. */
  land: Pt[][];
  /** Published façade lines (Paris), and a point of the street, when known. */
  facades: Pt[][];
  street: Pt | undefined;
  scene: ReturnType<typeof createScene>;
  plan: ReturnType<typeof createPlan>;
  /** « Hauteurs »: how many times they are stretched. */
  relief: HTMLSelectElement;
  floor(): number;
  solids(): ReturnType<typeof solidsOf>;
  /** The streets already loaded, then all of them. */
  streets(): Pt[][];
  loadStreets(): Promise<Pt[][]>;
  /** The section as SVG, for the strip. */
  picture(line: Cut, box: { x: number; y: number; w: number; h: number }, mm: number, stretched: number): string;
  closed(): boolean;
  toggled(on: boolean): void;
}

export function createCutPanel(o: CutHost) {
  const { parcel, scene, plan, relief: reliefBox } = o;
  const middle: Pt = [0, 1].map((i) => (Math.min(...parcel.map((p) => p[i])) + Math.max(...parcel.map((p) => p[i]))) / 2) as Pt;
  const front = facing(middle, o.facades);
  let line: Cut = firstCut(middle, front ?? o.street);
  /** Still to be turned square to the street, once the streets are known: outside Paris no façade line is published. */
  let aim = !front;
  try {
    const kept = JSON.parse(localStorage.getItem(o.key) ?? 'null') as Cut | null;
    if (kept && [...kept.a, ...kept.b].every((v) => Number.isFinite(v) && Math.abs(v) < 1000)) { line = { a: kept.a, b: kept.b }; aim = false; }
  } catch { /* the first section again */ }
  let cutOn = false;
  const strip = el('figure', { class: 'vw-strip', hidden: true });
  let stripFrame = 0;
  function drawStrip(): void {
    if (!cutOn) return;
    cancelAnimationFrame(stripFrame);
    stripFrame = requestAnimationFrame(() => {
      if (o.closed() || !cutOn) return;
      const [w, h] = [strip.clientWidth, strip.clientHeight];
      const length = Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]);
      const ex = Number(reliefBox.value);
      // Whole length and usual heights in view.
      const mm = Math.min((w - 24) / length, (h - 62) / (45 * ex));
      const body = o.picture(line, { x: 0, y: 0, w, h }, mm, ex);
      strip.innerHTML = `<svg viewBox="0 0 ${w} ${h}" role="img" aria-label="Coupe sur le site, de A à A’">${body}</svg>`;
    });
  }
  const sizeStrip = new ResizeObserver(() => drawStrip());
  sizeStrip.observe(strip);
  function drawCut(): void {
    scene.setCut(cutOn ? line : null, o.solids());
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
    keep(o.key, JSON.stringify(line));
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
  const startAgain = el('button', { class: 'btn', title: 'En travers de la rue, par le milieu de la parcelle', onclick: () => setLine(firstCut(middle, facing(middle, [...o.facades, ...o.streets()]) ?? o.street)) }, 'Face à la rue');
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
    rings: o.land,
    floor: o.floor,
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
  /** The first line, square to the street once it is known. True when it was turned by this call. */
  async function aimed(): Promise<boolean> {
    if (!aim) return false;
    const at = facing(middle, await o.loadStreets());
    if (o.closed() || !aim || !at) return false;
    aim = false;
    line = firstCut(middle, at);
    return true;
  }
  const cutButton = el('button', { class: 'btn', 'aria-pressed': 'false', onclick: () => {
    cutOn = !cutOn;
    cutButton.textContent = cutOn ? 'Refermer le site' : 'Couper le site';
    cutButton.setAttribute('aria-pressed', String(cutOn));
    o.toggled(cutOn);
    strip.hidden = turn.hidden = face.hidden = cutFields.hidden = !cutOn;
    showCutFields();
    plan.setCut(cutOn ? { line, moved } : null);
    if (cutOn) plan.widen(Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]) * 1.15);
    drawCut();
    if (cutOn) {
      scene.faceCut();
      void aimed().then((turned) => {
        if (!turned || !cutOn) return;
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

  return {
    root: cutBox, strip, on: () => cutOn, line: () => line, aimed, toggle: () => cutButton.click(), drawStrip,
    /** Again, in 3D and in the strip, if the section is open. */
    refresh: () => { if (cutOn) drawCut(); },
    dispose: () => { sizeStrip.disconnect(); cutHandles.dispose(); },
  };
}
