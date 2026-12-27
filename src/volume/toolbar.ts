/** Tool buttons, typed measure and shortcuts. Used by the workshop's 3D view and by the realistic view. */

import { el } from '../ui/dom';
import { remove } from './blocks';
import type { Model } from './model';
import type { Tool, ToolHooks, Tools } from './tools3d';

const ICON: Record<Tool | 'floor' | 'delete', string> = {
  push: 'M4 15h12v2H4zM10 12V3M7 6l3-3 3 3',
  rect: 'M3 5h14v10H3z',
  poly: 'M4 15l2-9 7-2 4 6-5 6z',
  move: 'M10 3v14M3 10h14M8 5l2-2 2 2M8 15l2 2 2-2M5 8l-2 2 2 2M15 8l2 2-2 2',
  floor: 'M4 5h12M4 15h12M3 8.5h14v3H3z',
  delete: 'M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11',
};
const TOOLS: [Tool, string, string][] = [['push', 'Pousser-tirer', 'P'], ['rect', 'Rectangle', 'R'], ['poly', 'Polygone', 'L'], ['move', 'Déplacer', 'M']];

function icon(d: string): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  svg.append(p);
  return svg;
}

export function createToolbar(model: Model) {
  let tools: Tools | null = null;
  let floorOnly = false;
  const button = (label: string, key: string, d: string, onclick: () => void) =>
    el('button', { class: 'vw-tool', type: 'button', title: `${label} (${key})`, onclick }, icon(d) as unknown as HTMLElement, label);

  const picks = TOOLS.map(([t, label, key]) => ({ t, b: button(label, key, ICON[t], () => tools?.setTool(t)) }));
  const floor = button('Étage seul', 'E', ICON.floor, () => {
    floorOnly = !floorOnly;
    floor.classList.toggle('on', floorOnly);
    floor.setAttribute('aria-pressed', String(floorOnly));
    tools?.setFloorOnly(floorOnly);
  });
  floor.setAttribute('aria-pressed', 'false');
  const erase = button('Supprimer', 'Suppr', ICON.delete, () => {
    const s = model.selected;
    if (s && !model.busy()) model.edit({ blocks: remove(model.project.blocks, s.block) });
  });
  const hint = el('p', { class: 'vw-hint', role: 'status' });
  const say = (text: string, bad = false) => {
    hint.textContent = text;
    hint.classList.toggle('bad', bad);
  };
  const measure = el('input', {
    class: 'inp mono', type: 'text', autocomplete: 'off', 'aria-label': 'Mesure exacte, en mètres', placeholder: 'm',
    onkeydown: (e) => {
      const k = (e as KeyboardEvent).key;
      if (k === 'Enter') {
        const wrong = tools?.typed(measure.value) ?? null;
        if (wrong) say(wrong, true);
        else {
          hint.classList.remove('bad');
          measure.blur();
        }
      } else if (k === 'Escape') {
        measure.blur();
        tools?.cancel();
      } else return;
      e.preventDefault();
      e.stopPropagation();
    },
    onfocus: () => measure.select(),
  });
  // What Entrée and Échap do, for fingers: shown only while a shape is being drawn (touch.css).
  const shut = el('button', { class: 'btn primary', type: 'button', onclick: () => {
    if (!tools?.close()) say('Il faut au moins trois coins.', true);
  } }, 'Fermer la forme');
  const giveUp = el('button', { class: 'btn', type: 'button', onclick: () => tools?.cancel() }, 'Annuler le tracé');
  const ends = el('div', { class: 'vw-ends', hidden: true }, shut, giveUp);
  const root = el('div', { class: 'vw-tools', role: 'toolbar', 'aria-label': 'Outils de dessin 3D' },
    el('div', {}, ...picks.map((x) => x.b), floor, erase, el('label', { class: 'vw-measure' }, 'Mesure', measure)), ends, hint);

  let project = model.project;
  const state = () => {
    erase.disabled = !model.selected || model.busy();
    if (model.project === project) return;
    // The drawing changed (an undo, another view…): what was said about the last step no longer holds.
    project = model.project;
    if (tools && !tools.busy()) {
      say(tools.idleHint());
      hooks.onMeasure('');
    }
  };
  const hooks: ToolHooks = {
    onTool(t) {
      for (const x of picks) {
        x.b.classList.toggle('on', x.t === t);
        x.b.setAttribute('aria-pressed', String(x.t === t));
      }
    },
    onHint: (t) => say(t),
    onDrawing(corners) {
      ends.hidden = !corners;
      shut.hidden = !picks.find((x) => x.t === 'poly')!.b.classList.contains('on');
      shut.disabled = corners < 3;
    },
    onMeasure: (t) => { if (document.activeElement !== measure) measure.value = t; },
  };

  model.subscribe(state);
  state();

  /** True when the key was one of ours. */
  function key(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if (k === 'z' && !e.shiftKey) model.undo();
      else if (k === 'y' || (k === 'z' && e.shiftKey)) model.redo();
      else return false;
      return true;
    }
    if (e.altKey || !tools || root.offsetParent === null) return false;
    const t = e.target as HTMLElement;
    if (t.closest('input, textarea, select, [contenteditable]')) return false;
    const pick = TOOLS.find(([, , s]) => s.toLowerCase() === k);
    if (pick) tools.setTool(pick[0]);
    else if (k === 'e') floor.click();
    else if (k === 'delete' || k === 'backspace') erase.click();
    else if (k === 'escape') tools.cancel();
    else if (k === 'enter' && !t.closest('button, summary, a')) return tools.close();
    else if (/^[\d-]$/.test(k)) {
      // Like any drawing tool: start typing a size and it goes to the measure box.
      measure.focus();
      measure.value = k;
    } else return false;
    return true;
  }

  return { root, hooks, key, connect(t: Tools) { tools = t; }, busy: () => tools?.busy() ?? false };
}
