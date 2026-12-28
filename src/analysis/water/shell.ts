/**
 * What « Où va l'eau » and « Sol et plantes » share: a map laid on the model, its key under the views, the reading of a
 * point, the picture and the sheet. The shapes, the colours and the words come from one themed map (context/theme.ts).
 */

import '../../dataviz3d/dataviz3d.css';
import './analysis.css';
import { saveSvg } from '../../context/output';
import { renderSheet } from '../../context/sheet';
import type { ContextData } from '../../context/data';
import type { Poly } from '../../context/geo';
import type { ThemeMap } from '../../context/theme';
import { groundMarks, withKey } from '../../dataviz3d/export';
import { sourceLine, swatchOf, type Legend } from '../../dataviz3d/legend';
import { createNames } from '../../dataviz3d/names';
import { paintGround } from '../../dataviz3d/paint';
import { createLayer } from '../../dataviz3d/scene';
import { capture } from '../../map-layers/capture';
import { polygons, type Pt } from '../../volume/frame';
import type { Ground } from '../../volume/site3d';
import { clear, el } from '../../ui/dom';
import { createPress, isTouch } from '../../ui/touch';
import type { AnalysisOptions } from '../contract';

export interface Shown { map: ThemeMap; data: unknown; at: Date; around: ContextData | null; warn: string }
export interface Hooks {
  id: string;
  /** A tap on the ground: what is there, or null. */
  read(p: Pt): string | null;
  /** More buttons in the strip under the views. */
  tools?(): (HTMLElement | null)[];
  stop(): void;
}

const VIEW = { x0: -200, y0: -200, x1: 200, y1: 200 };
const SCALE = 1000;

export function createShell(o: AnalysisOptions, h: Hooks) {
  const { stage, frame } = o;
  const layer = createLayer(stage);
  const names = createNames(stage.host);
  const strip = el('div', { class: 'vw-legend dv-legend an-strip paper', hidden: true, role: 'group', 'aria-label': 'Légende de l’analyse' });
  o.views.append(strip);
  const parcel: Poly[] = polygons(o.dossier.parcel.geometry, frame);
  let now: Shown | null = null;
  let ground: Ground | null = null;
  let legend: Legend | null = null;
  let reading: string | null = null;
  let note = '';

  const label = () => `Parcelle ${o.dossier.parcel.section ?? ''} ${o.dossier.parcel.numero ?? ''}`.replace(/\s+/g, ' ').trim();
  function drawStrip(): void {
    const focus = strip.contains(document.activeElement) ? (document.activeElement as HTMLElement).textContent : null;
    clear(strip);
    strip.hidden = !now || !legend;
    if (!now || !legend) return;
    const l = legend;
    strip.append(
      el('div', { class: 'dv-title' }, el('strong', {}, l.title), el('span', { class: 'muted' }, l.sub), el('span', { class: 'dv-warn' }, l.warn)),
      el('div', { class: 'dv-tools' }, ...(h.tools?.() ?? []),
        el('button', { class: 'btn', type: 'button', onclick: () => void savePicture() }, 'Image'),
        el('button', { class: 'btn', type: 'button', onclick: savePlan }, 'Plan A3 au 1:1000 (SVG)'),
        el('button', { class: 'btn', type: 'button', onclick: h.stop }, 'Retirer')),
      el('ul', { class: 'dv-rows' }, ...l.rows.map((r) => el('li', {}, el('img', { alt: '', width: 28, height: 16, src: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(r.swatch)}` }),
        el('span', {}, r.label), r.value ? el('span', { class: 'mono muted' }, r.value) : null))),
      el('p', { class: 'dv-read', role: 'status' }, el('span', { class: 'muted' }, 'Lecture : '), reading ?? 'touchez le sol de la maquette.',
        reading ? el('button', { class: 'chip', type: 'button', onclick: () => read(null) }, 'Effacer') : null),
      ...(note ? [el('p', { class: 'dv-line', role: 'alert' }, note)] : []),
      el('p', { class: 'dv-line muted' }, sourceLine(l)),
    );
    if (focus) [...strip.querySelectorAll<HTMLElement>('button')].find((b) => b.textContent === focus)?.focus();
  }

  function read(p: Pt | null): void {
    reading = p && h.read(p);
    layer.setMark(p && reading ? { at: p } : null);
    drawStrip();
  }

  // --- pointing --------------------------------------------------------------
  const press = createPress();
  const down = (e: PointerEvent) => press.down(e, !!now && !o.busy());
  const up = (e: PointerEvent) => {
    if (!press.up(e) || !now) return;
    const hit = layer.pick(e.clientX, e.clientY);
    if (hit?.on === 'sol') read(hit.at); else if (hit) { reading = 'Un bâtiment cache le sol ici : tournez la vue ou touchez à côté.'; layer.setMark(null); drawStrip(); }
  };
  let asked = 0;
  /** With a mouse the pointer only shows that the ground can be read: nothing is said on hover that a finger would miss. */
  const move = (e: PointerEvent) => {
    if (isTouch(e) || !now || e.buttons || o.busy()) return;
    cancelAnimationFrame(asked);
    asked = requestAnimationFrame(() => { stage.canvas.style.cursor = now && layer.pick(e.clientX, e.clientY)?.on === 'sol' ? 'crosshair' : ''; });
  };
  stage.canvas.addEventListener('pointerdown', down, true);
  stage.canvas.addEventListener('pointermove', move, { passive: true });
  window.addEventListener('pointerup', up, true);
  const stopDrawing = stage.onDraw(() => names.lay(layer.project));

  // --- output ----------------------------------------------------------------
  const fileName = () => `polis-${h.id}-${label().replace(/\W+/g, '-').toLowerCase()}`;
  async function keyed(blob: Blob | null): Promise<Blob | null> {
    if (!blob || !now) return blob;
    const [w, hh] = [stage.host.clientWidth, stage.host.clientHeight];
    return withKey(blob, { legend, names: [], tags: names.shown(), ground: groundMarks(layer, w, hh), width: w, lines: [], words: '' });
  }
  /** The view as it is on screen, taken right after it is drawn: later its pixels are gone. */
  async function savePicture(): Promise<void> {
    layer.setMark(null);
    const shot = await new Promise<Blob | null>((done) => {
      const off = stage.onDraw(() => {
        off();
        const c = document.createElement('canvas');
        [c.width, c.height] = [stage.canvas.width, stage.canvas.height];
        c.getContext('2d')!.drawImage(stage.canvas, 0, 0);
        c.toBlob(done, 'image/png');
      });
      stage.render();
    });
    const out = await keyed(shot);
    if (!out) { note = 'Image non enregistrée : réessayez.'; return drawStrip(); }
    const url = URL.createObjectURL(out);
    el('a', { href: url, download: `${fileName()}.png` }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  const none = { ok: false as const, error: 'non demandé' };
  const sheet = (): string | null => now && renderSheet({
    kind: 'theme', theme: { map: now.map, data: now.data, at: now.at }, format: 'A3', scale: SCALE, data: now.around ?? { buildings: none, streets: none, water: none }, parcel, label: label(),
  });
  function savePlan(): void {
    const svg = sheet();
    note = svg ? '' : 'Plan non dessiné.';
    if (svg) saveSvg(svg, fileName());
    drawStrip();
  }

  return {
    parcel,
    /** Draws or draws again. `g`: the ground the workshop shows. */
    show(s: Shown, g: Ground): void {
      const other = !now;
      now = s;
      const d = capture(s.map, s.data, VIEW, SCALE);
      // Seen from a few metres: lines at about their width on the sheet, and not as thick as on the main map.
      d.strokes = d.strokes.map((x) => ({ ...x, width: x.width * 0.55 }));
      for (const p of d.dots) {
        const ring = Array.from({ length: 24 }, (_, i): Pt => [p.at[0] + 1.2 * Math.cos((i * Math.PI) / 12), p.at[1] + 1.2 * Math.sin((i * Math.PI) / 12)]);
        d.strokes.push({ color: p.color, width: 1.8, opacity: 1, lines: [ring.map(([x, y]): Pt => [(x + p.at[0]) / 2, (y + p.at[1]) / 2])] }, { color: p.ring, width: 0.7, opacity: 1, lines: [[...ring, ring[0]]] });
      }
      d.dots = [];
      const got = s.map.draw(s.data, { view: VIEW, scale: SCALE, k: 1, mm: 1, put: (p) => p, path: () => '', line: () => '', areas: () => '', label: () => '' });
      legend = {
        title: s.map.title, sub: got.legend ?? s.map.legend, warn: s.warn, rows: got.rows.map((r) => ({ label: r.c.label, value: r.value, swatch: swatchOf(r, 1) })),
        total: got.total, grain: '', source: (got.source ?? s.map.source).replace(/\.$/, ''), at: s.at, counted: '', notes: [...(got.facts ?? []), ...got.notes],
      };
      ground = g;
      layer.setGround(g, null);
      layer.setPicture(paintGround(200, 2048, { streets: s.around?.streets.ok ? s.around.streets.items : [], water: s.around?.water.ok ? s.around.water.items : [] }, { kind: 'dessin', drawing: d }, 1));
      names.set(d.marks.map((mark) => ({ mark, up: layer.heightAt(mark.at) - stage.datum() + 0.5 })));
      if (other) reading = null;
      drawStrip();
      stage.render();
    },
    get shown() { return !!now; },
    get ground() { return ground; },
    redraw: drawStrip,
    read,
    keyed,
    sheet,
    legend: () => legend,
    hide(): void {
      if (!now) return;
      now = legend = null;
      reading = null;
      note = '';
      layer.clear();
      layer.setMark(null);
      names.set([]);
      stage.canvas.style.cursor = '';
      drawStrip();
      stage.render();
    },
    dispose(): void {
      cancelAnimationFrame(asked);
      stopDrawing();
      stage.canvas.removeEventListener('pointerdown', down, true);
      stage.canvas.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up, true);
      layer.dispose();
      names.dispose();
      strip.remove();
    },
  };
}
