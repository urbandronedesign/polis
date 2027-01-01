/**
 * Tool buttons, typed measure and shortcuts. Used by the workshop's 3D view and by the realistic view.
 * Only the look is here: what the buttons do is in tools3d.ts, gizmo.ts and commands.ts.
 */

import { el } from '../ui/dom';
import { COMMANDS, commandKey, readValues, removePicked, type Command, type CommandContext, type Values } from './commands';
import type { Pt } from './frame';
import type { Model } from './model';
import { plantForm, planterOf } from './plant-tool';
import { usesFingers } from '../ui/touch';
import type { Tool, ToolHooks, Tools } from './tools3d';

const ICON: Record<Tool | 'floor' | 'delete' | 'many' | 'more' | 'turn', string> = {
  push: 'M4 15h12v2H4zM10 12V3M7 6l3-3 3 3',
  rect: 'M3 5h14v10H3z',
  poly: 'M4 15l2-9 7-2 4 6-5 6z',
  move: 'M10 3v14M3 10h14M8 5l2-2 2 2M8 15l2 2 2-2M5 8l-2 2 2 2M15 8l2 2-2 2',
  split: 'M3 5h14v10H3zM7 17l6-14',
  measure: 'M3 13L13 3l4 4L7 17zM6 10l2 2M9 7l2 2M12 4l2 2',
  plant: 'M10 17v-6M10 11a4.5 4.5 0 1 0-.01 0M6 17h8',
  many: 'M3 3h8v8H3zM9 9h8v8H9z',
  turn: 'M16 10a6 6 0 1 1-2-4.5M14 2v4h-4',
  more: 'M4 6h12M4 10h12M4 14h12M7 4v4M13 8v4M9 12v4',
  floor: 'M4 5h12M4 15h12M3 8.5h14v3H3z',
  delete: 'M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11',
};
const TOOLS: [Tool, string, string][] = [['push', 'Pousser-tirer', 'P'], ['rect', 'Rectangle', 'R'], ['poly', 'Polygone', 'L'], ['move', 'Déplacer', 'M'], ['split', 'Scinder', 'C'], ['measure', 'Mesurer', 'D'], ['plant', 'Planter', 'A']];

function icon(d: string): SVGElement {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', d);
  svg.append(p);
  return svg;
}

/** `frame`: the workshop has a place of its own for the buttons (`row`) and the commands (`list`); `open` shows the second one. */
export function createToolbar(model: Model, parcel: Pt[], land?: Pt[][], frame?: { open(what: 'commands' | 'plant'): void }) {
  let tools: Tools | null = null;
  const planter = planterOf(model);
  const trees = plantForm(model);
  trees.root.hidden = true;
  let floorOnly = false;
  const button = (label: string, key: string, d: string, onclick: () => void) =>
    el('button', { class: 'vw-tool', type: 'button', title: `${label} (${key})`, onclick }, icon(d) as unknown as HTMLElement, el('span', { class: 'lab' }, label));

  const picks = TOOLS.map(([t, label, key]) => ({ t, b: button(label, key, ICON[t], () => tools?.setTool(t)) }));
  const floor = button('Étage seul', 'E', ICON.floor, () => {
    floorOnly = !floorOnly;
    floor.classList.toggle('on', floorOnly);
    floor.setAttribute('aria-pressed', String(floorOnly));
    tools?.setFloorOnly(floorOnly);
  });
  floor.setAttribute('aria-pressed', 'false');
  const erase = button('Supprimer', 'Suppr', ICON.delete, () => {
    if (model.busy()) return;
    if (!planter.on && planter.picked === null) return void removePicked(model);
    const wrong = planter.remove();
    say(wrong ?? `Arbre retiré.${usesFingers() ? ' « Annuler » pour revenir.' : ' Ctrl+Z pour annuler.'}`, !!wrong);
  });
  const many = button('Plusieurs', 'ou Maj + clic', ICON.many, () => tools?.setMany(!tools.many()));
  many.setAttribute('aria-pressed', 'false');
  const turn = button('Tourner la vue', 'ou bouton droit', ICON.turn, () => tools?.setTurning(!tools.turning()));
  turn.className = 'btn vw-turn';
  turn.setAttribute('aria-pressed', 'false');
  const more = button('Modifier', 'O', ICON.more, () => { if (frame) return frame.open('commands'); list.hidden = !list.hidden; more.setAttribute('aria-expanded', String(!list.hidden)); more.classList.toggle('on', !list.hidden); });
  more.setAttribute('aria-expanded', 'false');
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
    onfocus: () => measure.select(), 'data-pad': '× ; + R+ %',
  });
  // What Entrée and Échap do, for fingers: shown only while a shape is being drawn (touch.css).
  const shut = el('button', { class: 'btn primary', type: 'button', onclick: () => {
    if (!tools?.close()) say('Il faut au moins trois coins.', true);
  } }, 'Fermer la forme');
  const giveUp = el('button', { class: 'btn', type: 'button', onclick: () => tools?.cancel() }, 'Annuler le tracé');
  const ends = el('div', { class: 'vw-ends', hidden: true }, shut, giveUp);
  // --- the commands: one button each; those that need values open their form -----
  const context = (): CommandContext => ({ model, parcel, land, where: tools?.where() ?? null });
  const form = el('form', { class: 'vw-form', hidden: true });
  let asked: Command | null = null;
  const kept = new Map<string, Values>();
  function run(c: Command, given: Values): void {
    const values = readValues(c, given);
    const before = model.project;
    const wrong = typeof values === 'string' ? values : c.off(model) ?? c.run(context(), values);
    say(wrong ?? `${c.label} : fait.${model.project === before ? '' : usesFingers() ? ' « Annuler » pour revenir.' : ' Ctrl+Z pour annuler.'}`, !!wrong);
  }
  function openForm(c: Command | null): void {
    asked = c;
    form.hidden = !c;
    for (const [x, b] of cells) b.setAttribute('aria-pressed', String(x === c));
    if (!c) return;
    const values = kept.get(c.id) ?? {};
    const fields = (c.params ?? []).map((p) => {
      const id = `vw-c-${c.id}-${p.id}`;
      const now = values[p.id] ?? p.value;
      const input = p.options ? el('select', { id, class: 'inp' }, ...p.options.map(([v, t]) => el('option', { value: v, ...(v === now ? { selected: true } : {}) }, t)))
        : typeof p.value === 'boolean' ? el('input', { id, type: 'checkbox', ...(now ? { checked: true } : {}) })
          : el('input', { id, class: 'inp mono', type: 'number', value: String(now), min: p.min, max: p.max, step: p.step });
      return { p, input, row: el('div', { class: 'vw-field' }, el('label', { for: id }, p.label), input, el('span', { class: 'muted' }, p.unit ?? '')) };
    });
    form.onsubmit = (e) => {
      e.preventDefault();
      const given: Values = Object.fromEntries(fields.map(({ p, input }) => [p.id, typeof p.value === 'boolean' ? (input as HTMLInputElement).checked : input.value]));
      kept.set(c.id, given);
      run(c, given);
    };
    form.noValidate = true;
    form.replaceChildren(el('p', { class: 'srcline' }, c.note), ...fields.map((f) => f.row), el('button', { class: 'btn primary', type: 'submit' }, `${c.label}`));
    refreshCommands();
    // With fingers the list scrolls: the form opened below what is seen.
    form.scrollIntoView({ block: 'nearest' });
    fields[0]?.input.focus({ preventScroll: true });
  }
  const cells = COMMANDS.map((c): [Command, HTMLButtonElement] => [c, el('button', { class: 'vw-tool', type: 'button', onclick: () => (c.params ? openForm(asked === c ? null : c) : (openForm(null), run(c, {}))) }, c.label)]);
  const list = el('div', { class: 'vw-more', hidden: !frame },
    ...(['Volume', 'Placer', 'Ensemble'] as const).map((g) => el('div', { class: 'vw-more-row', role: 'group', 'aria-label': g }, el('span', { class: 'eyebrow' }, g), ...cells.filter(([c]) => c.group === g).map(([, b]) => b))), form);
  function refreshCommands(): void {
    for (const [c, b] of cells) {
      const off = model.busy() ? 'Un volume est tenu.' : c.off(model);
      b.disabled = !!off;
      b.title = off ?? `${c.note}${c.key ? ` (${c.key})` : ''}`;
    }
    const go = form.querySelector<HTMLButtonElement>('button[type=submit]');
    if (go && asked) { go.disabled = !!asked.off(model); go.title = asked.off(model) ?? ''; }
  }
  for (const b of [floor, many, erase]) b.classList.add('small');
  const row = el('div', { class: 'vw-row', role: 'toolbar', 'aria-label': 'Outils de dessin 3D' }, ...picks.map((x) => x.b), floor, many, frame ? null : more, erase, el('label', { class: 'vw-measure', title: 'Mesure' }, el('span', {}, 'Mesure'), measure));
  const root = el('div', { class: 'vw-tools' }, frame ? null : row, frame ? null : trees.root, frame ? null : list, ends, hint);

  let project = model.project;
  let chosen: number | null = null;
  const state = () => {
    // A planted tree touched with any tool: its form, as with « Planter ».
    const now = planter.picked;
    trees.root.hidden = !planter.on && now === null;
    if (now !== chosen && now !== null && !planter.on) { frame?.open('plant'); say(planter.told()); }
    else if (now === null && chosen !== null && !planter.on && tools && !tools.resting()) say(tools.idleHint());
    chosen = now;
    erase.disabled = (planter.on || now !== null ? planter.picked === null : !model.selected) || model.busy();
    refreshCommands();
    if (model.project === project) return;
    // The drawing changed (an undo, another view…): what was said about the last step no longer holds.
    project = model.project;
    if (tools && !tools.resting() && (planter.on || !tools.busy())) {
      say(now !== null && !planter.on ? planter.told() : tools.idleHint());
      hooks.onMeasure('');
    }
  };
  const hooks: ToolHooks = {
    onTool(t) {
      if (t === 'plant') frame?.open('plant');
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
      giveUp.textContent = picks.find((x) => x.t === 'measure')!.b.classList.contains('on') ? 'Recommencer la mesure' : 'Annuler le tracé';
    },
    onMany(on) {
      many.classList.toggle('on', on);
      many.setAttribute('aria-pressed', String(on));
    },
    onTurning(on) {
      turn.classList.toggle('on', on);
      turn.setAttribute('aria-pressed', String(on));
    },
    onMeasure: (t) => { if (document.activeElement !== measure) measure.value = t; },
  };

  const stops = [model.subscribe(state), planter.subscribe(state), trees.dispose];
  state();

  const inField = (e: KeyboardEvent) => !!(e.target as Element).closest?.('input, textarea, select, [contenteditable]');
  /** Where Ctrl+Z is for the text being typed. */
  const inText = (e: KeyboardEvent) => inField(e) && !(e.target as Element).matches('select, [type=checkbox], [type=range], [type=radio]');
  /** True when the key was one of ours. */
  function key(e: KeyboardEvent): boolean {
    const k = e.key.toLowerCase();
    if (e.ctrlKey || e.metaKey) {
      if ((k === 'z' || k === 'y') && inText(e)) return false;
      if (k === 'z' && !e.shiftKey) model.undo();
      else if (k === 'y' || (k === 'z' && e.shiftKey)) model.redo();
      else if (!tools || e.altKey || root.offsetParent === null || inField(e) || !commandKey(e, context(), (t) => { if (t) say(t, true); })) return false;
      return true;
    }
    if (k === 'escape' && tools?.turning()) { tools.setTurning(false); return true; }
    if (e.altKey || !tools || root.offsetParent === null) return false;
    const t = e.target as HTMLElement;
    if (inField(e)) return false;
    if (k.startsWith('page') && !tools.focused()) return false; // elsewhere they turn the page
    const pick = TOOLS.find(([, , s]) => s.toLowerCase() === k);
    if (pick) tools.setTool(pick[0]);
    else if (k === 'e') floor.click();
    else if (k === 'o') more.click();
    else if (commandKey(e, context(), (x) => { if (x) say(x, true); })) return true;
    else if (k === 'delete' || k === 'backspace') erase.click();
    else if (k === 'escape') tools.cancel();
    else if (k === 'enter' && !t.closest('button, summary, a')) return tools.close();
    else if (/^[\d,+−-]$/.test(k)) {
      // Like any drawing tool: start typing a size and it goes to the measure box.
      measure.focus();
      measure.value = k;
    } else return false;
    return true;
  }

  return { root, row, list, say, /** Closes what lies open under the line of tools. */ shut() { if (!frame) { list.hidden = trees.root.hidden = true; more.classList.remove('on'); more.setAttribute('aria-expanded', 'false'); } }, trees: trees.root, /** For fingers, in a corner of the view: the tools above are full. */ turn, hooks, key, connect(t: Tools) { tools = t; }, /** Volumes are being picked one after the other, here or in a list. */ many: () => tools?.many() ?? false, busy: () => tools?.busy() ?? false, dispose() { stops.forEach((f) => f()); } };
}
