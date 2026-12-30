/** Buttons of the « Forme » mode: the line of tools and the section of the panel. What they do is in session.ts. */

import './forme.css';
import { el } from '../../ui/dom';
import { usesFingers } from '../../ui/touch';
import { readNumber } from '../numbers';
import type { FormSession, Kind } from './session';

const NS = 'http://www.w3.org/2000/svg';
const ICON = {
  form: 'M10 3l6 4v7l-6 4-6-4V7zM10 10l6-3M10 10L4 7M10 10v8',
  vertex: 'M4 16L10 4l6 12z',
  edge: 'M4 16L16 4',
  face: 'M4 7l6-3 6 3v7l-6 3-6-3z',
  move: 'M10 3v14M3 10h14M8 5l2-2 2 2M8 15l2 2 2-2M5 8l-2 2 2 2M15 8l2 2-2 2',
  cut: 'M4 5h12v10H4zM10 3v14',
  loop: 'M4 6l6-3 6 3-6 3zM4 6v8l6 3 6-3V6',
  level: 'M3 6h14M5 6v9M10 6v9M15 6v9',
  box: 'M3 3h3M9 3h3M15 3h2v2M17 9v3M17 15v2h-2M12 17H9M6 17H3v-2M3 12V9M3 6V3',
  many: 'M3 3h8v8H3zM9 9h8v8H9z',
  through: 'M3 7l7-4 7 4-7 4zM3 13l7 4 7-4',
};
function icon(d: string, dots: [number, number][] = []): HTMLElement {
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 20 20');
  svg.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(NS, 'path');
  p.setAttribute('d', d);
  svg.append(p, ...dots.map(([x, y]) => {
    const c = document.createElementNS(NS, 'circle');
    for (const [k, v] of Object.entries({ cx: x, cy: y, r: 2.4, class: 'full' })) c.setAttribute(k, String(v));
    return c;
  }));
  return svg as unknown as HTMLElement;
}

export function formBar(form: FormSession) {
  const button = (label: string, key: string, i: HTMLElement, onclick: () => void) =>
    el('button', { class: 'vw-tool', type: 'button', title: key ? `${label} (${key})` : label, onclick }, i, el('span', { class: 'lab' }, label));
  const press = (b: HTMLElement, on: boolean) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };

  /** In the line of the drawing tools. */
  const open = button('Forme', 'Tab', icon(ICON.form), () => form.enter());

  const kinds = ([['vertex', 'Sommets', '1', icon(ICON.vertex, [[10, 4], [4, 16], [16, 16]])], ['edge', 'Arêtes', '2', icon(ICON.edge)], ['face', 'Faces', '3', icon(ICON.face)]] as const)
    .map(([k, label, key, i]) => ({ k: k as Kind, b: el('button', { type: 'button', title: `${label} (${key}). Suivant : N`, onclick: () => form.setKind(k) }, i, el('span', {}, label)) }));
  const move = button('Déplacer', 'G', icon(ICON.move), () => {
    if (usesFingers()) field.focus(); // a finger pulls the arrows; the exact value is in the panel
    else form.begin();
  });
  const cut = button('Couper', 'Ctrl+R', icon(ICON.cut), () => form.setCutting(!form.state().cutting));
  const loop = button('Boucle', 'Alt + clic', icon(ICON.loop), () => form.loop());
  const level = button('Même hauteur', '', icon(ICON.level), () => form.level());
  const box = button('Cadre', 'B', icon(ICON.box), () => form.setBoxing(!form.state().boxing));
  const many = button('Plusieurs', 'ou Maj + clic', icon(ICON.many), () => form.setMany(!form.state().many));
  const through = button('À travers', 'Alt+Z', icon(ICON.through), () => form.setThrough(!form.state().through));
  for (const b of [move, cut]) b.classList.add('fm-keep');
  cut.title = 'Couper autour du volume (Ctrl+R)';
  const back = el('button', { class: 'vw-tool fm-back', type: 'button', title: 'Revenir aux volumes (Échap ou Tab)', onclick: () => form.leave() }, '‹ Volumes');
  const row = el('div', { class: 'vw-row fm-row', role: 'toolbar', 'aria-label': 'Outils de la forme', hidden: true },
    back, el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Ce que l’on choisit' }, ...kinds.map((x) => x.b)), move, cut, el('span', { class: 'fm-gap' }), loop, level, box, many, through);

  // After a click the keyboard goes back to the view; whoever walks the buttons with Tab keeps their place.
  row.addEventListener('click', (e) => { if (e.detail > 0 && form.state().on && document.activeElement !== field) form.focus(); });

  const facts = el('p', { class: 'fm-facts', role: 'status' });
  const whole = el('p', { class: 'srcline' });
  const way = el('select', { class: 'inp', id: 'fm-way', 'aria-label': 'Axe' }, el('option', { value: 'z' }, 'Z, vers le haut'), el('option', { value: 'x' }, 'X, le long du volume'), el('option', { value: 'y' }, 'Y, en travers'));
  const field = el('input', { class: 'inp mono', id: 'fm-by', type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '1,50', 'data-pad': '+ −' });
  const wrong = el('p', { class: 'fm-wrong', role: 'alert' });
  const go = el('button', { class: 'btn primary', type: 'submit' }, 'Appliquer');
  const typed = el('form', { class: 'fm-form', onsubmit: (e: Event) => {
    e.preventDefault();
    const n = readNumber(field.value);
    wrong.textContent = n ? form.shift(way.value as 'x' | 'y' | 'z', n.v) ?? '' : 'Nombre incompris. Exemple : 1,5 ou −0,30.';
  } }, el('label', { for: 'fm-by' }, 'Déplacer de'), field, el('span', { class: 'muted' }, 'm'), way, go);
  const simplify = el('button', { class: 'btn', type: 'button', title: 'Reprend les étages droits. « Annuler » rend la forme.', onclick: () => form.plain() }, 'Revenir au volume simple');
  const note = el('p', { class: 'srcline' }, 'Enregistrée avec le projet. Les surfaces comptent les étages du volume, coupés dans la forme ; ce qui dépasse le dernier étage n’est pas compté. Le vent et l’eau la voient comme un bloc droit ; le terrain suit le contour simple.');
  const panel = el('section', { class: 'fm-panel', hidden: true }, el('p', { class: 'eyebrow' }, 'Forme · essai'), facts, typed, wrong, whole,
    simplify, note);

  let said = '';
  function refresh(): void {
    const s = form.state();
    for (const { k, b } of kinds) { b.classList.toggle('on', s.kind === k); b.setAttribute('aria-pressed', String(s.kind === k)); }
    cut.disabled = box.disabled = s.moving;
    press(cut, s.cutting);
    press(box, s.boxing);
    press(many, s.many);
    press(through, s.through);
    move.disabled = go.disabled = !s.count || s.moving;
    loop.disabled = s.kind !== 'edge' || !s.count || s.moving;
    level.disabled = s.kind === 'face' || !s.count || s.moving;
    if (s.facts !== said) { said = s.facts; facts.textContent = s.facts; wrong.textContent = ''; }
    simplify.hidden = note.hidden = !s.free;
    simplify.disabled = s.moving;
    whole.textContent = s.on ? `Volume : ${Math.round(s.volume).toLocaleString('fr-FR')} m³` : '';
    if (!s.on) open.title = form.why() ?? 'Modifier la forme : sommets, arêtes, faces (Tab)';
  }
  return { open, row, panel, refresh };
}
