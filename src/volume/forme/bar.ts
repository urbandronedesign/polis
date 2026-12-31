/** Buttons of the « Forme » mode: the line of tools and the section of the panel. What they do is in session.ts. */

import './forme.css';
import { el } from '../../ui/dom';
import { usesFingers } from '../../ui/touch';
import { readNumber } from '../numbers';
import type { Axis, FormSession, Kind, Op } from './session';

const NS = 'http://www.w3.org/2000/svg';
const ICON = {
  form: 'M10 3l6 4v7l-6 4-6-4V7zM10 10l6-3M10 10L4 7M10 10v8',
  vertex: 'M4 16L10 4l6 12z',
  edge: 'M4 16L16 4',
  face: 'M4 7l6-3 6 3v7l-6 3-6-3z',
  move: 'M10 3v14M3 10h14M8 5l2-2 2 2M8 15l2 2 2-2M5 8l-2 2 2 2M15 8l2 2-2 2',
  turn: 'M15.5 7A6.5 6.5 0 1 0 16.5 11M16 3v4.5h-4.5',
  scale: 'M3 9v8h8M3 17L16 4M11 4h5v5',
  extrude: 'M4 11h12v6H4zM10 11V3M7 6l3-3 3 3',
  inset: 'M3 3h14v14H3zM7 7h6v6H7z',
  bevel: 'M4 17V9l5-5h8M4 4v1M4 4h1',
  link: 'M5 15L15 5',
  weld: 'M3 10h5M12 10h5M6 7l3 3-3 3M14 7l-3 3 3 3',
  slide: 'M3 16h14M10 16V5M7 8l3-3 3 3',
  remove: 'M5 5l10 10M15 5L5 15',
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

/** `own`: before the names of its fields, where a second panel is on the page. */
export function formBar(form: FormSession, keys: () => void, own = '') {
  const button = (label: string, key: string, i: HTMLElement, onclick: () => void) =>
    el('button', { class: 'vw-tool', type: 'button', title: key ? `${label} (${key})` : label, onclick }, i, el('span', { class: 'lab' }, label));
  const press = (b: HTMLElement, on: boolean) => { b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on)); };

  /** In the line of the drawing tools. */
  const open = button('Forme', 'Tab', icon(ICON.form), () => form.enter());

  const kinds = ([['vertex', 'Sommets', '1', icon(ICON.vertex, [[10, 4], [4, 16], [16, 16]])], ['edge', 'Arêtes', '2', icon(ICON.edge)], ['face', 'Faces', '3', icon(ICON.face)]] as const)
    .map(([k, label, key, i]) => ({ k: k as Kind, b: el('button', { type: 'button', title: `${label} (${key}). Suivant : N`, onclick: () => form.setKind(k) }, i, el('span', {}, label)) }));
  const move = button('Déplacer', 'G', icon(ICON.move), () => {
    if (form.state().op !== 'move') form.setOp('move');
    else if (usesFingers()) field.focus(); // a finger pulls the arrows; the exact value is in the panel
    else form.begin();
  });
  const turn = button('Tourner', 'R', icon(ICON.turn), () => form.setOp('turn'));
  const scale = button('Échelle', 'S', icon(ICON.scale), () => form.setOp('scale'));
  const cut = button('Couper', 'Ctrl+R', icon(ICON.cut), () => form.setCutting(form.state().cutting === 'loop' ? null : 'loop'));
  const extrude = button('Extruder', 'E', icon(ICON.extrude), () => form.setOp('extrude'));
  const inset = button('Décaler', 'I', icon(ICON.inset), () => form.setOp('inset'));
  const bevel = button('Chanfrein', 'Ctrl+B', icon(ICON.bevel), () => form.setOp('bevel'));
  const link = button('Relier', 'J', icon(ICON.link, [[5, 15], [15, 5]]), () => form.link());
  const weld = button('Fusionner', 'M', icon(ICON.weld), () => form.weld());
  const remove = button('Supprimer', 'Suppr ou X', icon(ICON.remove), () => form.remove());
  const loop = button('Boucle', 'Alt + clic', icon(ICON.loop), () => form.loop());
  const level = button('Même hauteur', '', icon(ICON.level), () => form.level());
  const box = button('Cadre', 'B', icon(ICON.box), () => form.setBoxing(!form.state().boxing));
  const many = button('Plusieurs', 'ou Maj + clic', icon(ICON.many), () => form.setMany(!form.state().many));
  const through = button('À travers', 'Alt+Z', icon(ICON.through), () => form.setThrough(!form.state().through));
  for (const b of [move, cut]) b.classList.add('fm-keep');
  cut.title = 'Couper autour du volume (Ctrl+R)';
  const back = el('button', { class: 'vw-tool fm-back', type: 'button', title: 'Revenir aux volumes (Échap ou Tab)', onclick: () => form.leave() }, '‹ Volumes');
  const row = el('div', { class: 'vw-row fm-row', role: 'toolbar', 'aria-label': 'Outils de la forme', hidden: true },
    back, el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Ce que l’on choisit' }, ...kinds.map((x) => x.b)), move, turn, scale, extrude, inset, cut, bevel, el('span', { class: 'fm-gap' }), link, weld, remove);
  const picks = el('div', { class: 'fm-picks', role: 'group', 'aria-label': 'Choisir' }, many, box, loop, level, through);
  picks.addEventListener('click', (e) => { if (e.detail > 0 && form.state().on) form.focus(); });

  // After a click the keyboard goes back to the view; whoever walks the buttons with Tab keeps their place.
  row.addEventListener('click', (e) => { if (e.detail > 0 && form.state().on && document.activeElement !== field) form.focus(); });

  const facts = el('p', { class: 'fm-facts', role: 'status' });
  const whole = el('p', { class: 'srcline' });
  const every = el('option', { value: '' }, 'Dans tous les sens');
  const up = el('option', { value: 'z' }, '');
  const way = el('select', { class: 'inp', id: `${own}fm-way`, 'aria-label': 'Axe' }, every, up, el('option', { value: 'x' }, 'X, le long du volume'), el('option', { value: 'y' }, 'Y, en travers'));
  const ask = el('label', { for: `${own}fm-by` }, '');
  const unit = el('span', { class: 'muted' }, '');
  const ASK: Record<Op, [string, string, string, string]> = {
    move: ['Déplacer de', 'm', '1,50', 'Z, vers le haut'], turn: ['Tourner de', '°', '15', 'Z, à plat'], scale: ['Multiplier par', '×', '1,20', 'Z, en hauteur'],
    slide: ['Glisser de', 'm', '1,00', ''], extrude: ['Extruder de', 'm', '3,00', ''], inset: ['Décaler de', 'm', '0,50', ''], bevel: ['Chanfrein de', 'm', '1,00', ''],
  };
  let tool: Op | null = null;
  const field = el('input', { class: 'inp mono', id: `${own}fm-by`, type: 'text', inputmode: 'decimal', autocomplete: 'off', placeholder: '1,50', 'data-pad': '+ −' });
  const wrong = el('p', { class: 'fm-wrong', role: 'alert' });
  const go = el('button', { class: 'btn primary', type: 'submit' }, 'Appliquer');
  const typed = el('form', { class: 'fm-form', onsubmit: (e: Event) => {
    e.preventDefault();
    const n = readNumber(field.value, { move: 'm', turn: '°', scale: null, slide: 'm', extrude: 'm', inset: 'm', bevel: 'm' }[tool ?? 'move'] as 'm' | '°' | null);
    wrong.textContent = n ? form.exact((way.value || null) as Axis | null, n.v) ?? '' : `Nombre incompris. Exemple : ${{ move: '1,5 ou −0,30', turn: '15 ou −7,5', scale: '1,2 ou 0,5', slide: '1', extrude: '3 ou −1,5', inset: '0,5', bevel: '1' }[tool ?? 'move']}.`;
  } }, ask, field, unit, way, go);
  /** Where the middle of what is picked stands; each can be typed. */
  const places = ([['Est', 'Mètres vers l’est, depuis l’origine du dessin'], ['Nord', 'Mètres vers le nord, depuis l’origine du dessin'], ['Hauteur', 'Mètres au-dessus du ±0,00']] as const).map(([label, title], i) => {
    const inp = el('input', { class: 'inp mono', id: `${own}fm-at-${i}`, type: 'text', inputmode: 'decimal', autocomplete: 'off', title, 'data-pad': '+ −' });
    const put = () => {
      if (inp.value === shown[i]) return;
      const n = readNumber(inp.value);
      wrong.textContent = n ? form.reach(i as 0 | 1 | 2, n.v) ?? '' : 'Nombre incompris. Exemple : 1,5 ou −0,30.';
      const bad = wrong.textContent;
      show(true);
      wrong.textContent = bad;
    };
    inp.addEventListener('change', put);
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') put(); });
    return { inp, box: el('div', {}, el('label', { for: inp.id }, label), inp) };
  });
  const shown = ['', '', ''];
  const place = el('div', { class: 'fm-at', role: 'group', 'aria-label': 'Place du milieu de ce qui est choisi, en mètres' }, ...places.map((p) => p.box));
  const show = (all = false) => {
    const { at } = form.state();
    places.forEach(({ inp }, i) => {
      shown[i] = at ? at[i].toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false }).replace('-', '−') : '';
      if (all || document.activeElement !== inp) inp.value = shown[i];
    });
  };
  /** The last change, done again with another value. */
  const lastAsk = el('label', { for: `${own}fm-last` }, '');
  const lastUnit = el('span', { class: 'muted' }, '');
  const lastBy = el('input', { class: 'inp mono', id: `${own}fm-last`, type: 'text', inputmode: 'decimal', autocomplete: 'off', 'data-pad': '+ −' });
  let lastShown = '';
  const figure = (v: number) => v.toLocaleString('fr-FR', { maximumFractionDigits: 3, useGrouping: false }).replace('-', '−');
  const redo = () => {
    const l = form.state().last;
    if (!l || lastBy.value === lastShown) return;
    const n = readNumber(lastBy.value, l.unit === '×' ? null : l.unit as 'm' | '°');
    const bad = n ? form.again(n.v) ?? '' : 'Nombre incompris. Exemple : 1,5.';
    if (bad) lastBy.value = lastShown;
    wrong.textContent = bad;
  };
  lastBy.addEventListener('change', redo);
  lastBy.addEventListener('keydown', (e) => { if (e.key === 'Enter') redo(); });
  const lastRow = el('div', { class: 'fm-last', role: 'group', 'aria-label': 'Dernière action' }, el('p', { class: 'eyebrow' }, 'Dernière action'), lastAsk, lastBy, lastUnit);
  const dot = el('button', { class: 'btn', type: 'button', title: 'Ajoute un sommet au milieu de l’arête choisie', onclick: () => form.point() }, 'Point sur l’arête');
  const slip = el('button', { class: 'btn', type: 'button', onclick: () => form.setOp(form.state().op === 'slide' ? 'move' : 'slide') }, 'Glisser');
  const other = el('button', { class: 'btn', type: 'button', title: 'Glisser le long de l’arête suivante (−)', onclick: () => form.turnRail() }, 'Autre sens');
  const blade = el('button', { class: 'btn', type: 'button', title: 'Couteau (K) : une ligne tracée sur les faces, d’une arête à l’autre, ou refermée', onclick: () => form.setCutting(form.state().cutting === 'knife' ? null : 'knife') }, 'Couteau');
  const saw = el('button', { class: 'btn', type: 'button', title: 'Coupe tout le volume, droit ou de niveau. Avec trois sommets choisis : par ces trois points', onclick: () => form.setCutting(form.state().cutting === 'plane' ? null : 'plane') }, 'Couper par un plan');
  const split = el('button', { class: 'btn', type: 'button', onclick: () => form.split() }, 'Séparer');
  /** Which way the plane stands. */
  const sides = ([['x', 'En travers', 'Debout, en travers du volume (X)'], ['y', 'En long', 'Debout, le long du volume (Y)'], ['z', 'De niveau', 'À plat (Z)']] as const).map(([w, label, title]) => ({ w, b: el('button', { type: 'button', title, onclick: () => form.setAcross(w) }, label) }));
  const plan = el('div', { class: 'seg-group fm-plan', role: 'group', 'aria-label': 'Sens du plan de coupe' }, ...sides.map((x) => x.b));
  /** Of a bevel: the one in hand, or the last one made. */
  const [less, plus] = ([['−', 'Une facette de moins (↓)', -1], ['+', 'Une facette de plus (↑)', 1]] as const).map(([t, title, d]) => el('button', { class: 'btn', type: 'button', title, 'aria-label': title, onclick: () => { wrong.textContent = form.setCuts(form.state().cuts + d) ?? ''; } }, t));
  const count = el('output', { class: 'mono', 'aria-live': 'polite' }, '1');
  const strips = el('div', { class: 'fm-cuts', role: 'group', 'aria-label': 'Facettes du chanfrein' }, el('span', {}, 'Facettes'), less, count, plus);
  const more = el('button', { class: 'btn', type: 'button', title: 'Cet étage a toute sa hauteur sur la moitié du plan au moins : le compter dans les surfaces', onclick: () => form.count() }, 'Compter un étage de plus');
  const flat = el('button', { class: 'btn', type: 'button', title: 'Met tout ce qui est choisi à une même hauteur : la moyenne', onclick: () => form.flatten() }, 'Mettre de niveau');
  const fold = el('button', { class: 'btn', type: 'button', title: 'Plie la face selon son autre diagonale', onclick: () => form.otherFold() }, 'Changer le pli');
  const simplify = el('button', { class: 'btn', type: 'button', title: 'Reprend les étages droits. « Annuler » rend la forme.', onclick: () => form.plain() }, 'Revenir au volume simple');
  const note = el('p', { class: 'srcline' }, 'Enregistrée avec le projet. Les surfaces comptent les étages du volume, coupés dans la forme ; ce qui dépasse le dernier étage n’est pas compté. Le vent et l’eau la voient comme un bloc droit ; le terrain suit le contour simple.');
  const panel = el('section', { class: 'fm-panel', hidden: true }, el('p', { class: 'eyebrow' }, 'Forme · essai'), facts, lastRow, picks, place, typed, strips, wrong, plan, el('div', { class: 'fm-acts' }, slip, other, blade, saw, split, flat, dot, fold, more), whole,
    simplify, note, el('button', { class: 'btn fm-keys', type: 'button', title: 'La liste des touches de ce mode (?)', onclick: keys }, 'Touches du mode'));

  /** A tool that cannot serve now says why, under the pointer and when it is pressed: fingers have no pointer. */
  const off = (b: HTMLButtonElement, name: string, why: string | null, moving: boolean) => {
    b.disabled = moving;
    b.setAttribute('aria-disabled', String(!!why));
    b.dataset.why = why ?? '';
    b.title = why ? `${name}. ${why}` : name;
  };
  for (const box of [row, panel]) box.addEventListener('click', (e) => {
    const b = (e.target as Element).closest<HTMLElement>('[aria-disabled="true"]');
    if (!b) return;
    e.preventDefault();
    e.stopPropagation();
    form.tell(b.dataset.why!);
  }, { capture: true });

  let said = '';
  let seen: unknown = null;
  function refresh(): void {
    const s = form.state();
    for (const { k, b } of kinds) { b.classList.toggle('on', s.kind === k); b.setAttribute('aria-pressed', String(s.kind === k)); }
    cut.disabled = box.disabled = s.moving;
    press(cut, s.cutting === 'loop');
    press(blade, s.cutting === 'knife');
    press(saw, s.cutting === 'plane');
    blade.disabled = saw.disabled = s.moving;
    press(slip, s.op === 'slide' && !s.cutting && !s.boxing);
    other.hidden = s.op !== 'slide' || s.ways < 2 || !!s.cutting;
    plan.hidden = s.cutting !== 'plane';
    for (const { w, b } of sides) press(b, s.across === w);
    strips.hidden = !(s.op === 'bevel' || s.round) || !!s.cutting;
    count.textContent = String(s.cuts);
    less.disabled = s.cuts < 2;
    plus.disabled = s.cuts > 7;
    for (const [o, b] of [['move', move], ['turn', turn], ['scale', scale], ['extrude', extrude], ['inset', inset], ['bevel', bevel]] as const) press(b, s.op === o && !s.cutting && !s.boxing);
    if (s.op !== tool) {
      tool = s.op;
      [ask.textContent, unit.textContent, field.placeholder, up.textContent] = ASK[s.op];
      every.hidden = every.disabled = s.op !== 'scale';
      way.value = s.op === 'scale' ? '' : 'z';
      way.hidden = ['extrude', 'inset', 'bevel', 'slide'].includes(s.op);
      field.value = wrong.textContent = '';
    }
    show();
    lastRow.hidden = !s.last;
    if (s.last) {
      lastAsk.textContent = s.last.ask;
      lastUnit.textContent = s.last.unit;
      lastShown = figure(s.last.value);
      if (document.activeElement !== lastBy) lastBy.value = lastShown;
      lastBy.disabled = s.moving;
    }
    // A greyed tool says what it waits for.
    for (const [o, b, said] of [['extrude', extrude, 'Extruder (E)'], ['inset', inset, 'Décaler dans la face (I)'], ['bevel', bevel, 'Chanfrein (Ctrl+B)']] as const) off(b, said, s.needs[o], s.moving);
    const NONE = 'Choisissez d’abord un sommet, une arête ou une face.';
    off(link, 'Relier deux sommets (J)', s.kind === 'vertex' && s.count === 2 ? null : 'Choisissez deux sommets d’une même face (1).', s.moving);
    off(weld, 'Fusionner sur le dernier sommet choisi, cerclé (M)', s.kind === 'vertex' && s.count > 1 ? null : 'Choisissez au moins deux sommets (1).', s.moving);
    off(remove, 'Supprimer (Suppr ou X)', s.count ? null : NONE, s.moving);
    off(slip, 'Glisser le long des arêtes voisines (G deux fois)', s.needs.slide, s.moving);
    off(split, 'Chaque morceau devient un volume (P)', s.kind !== 'vertex' && s.count ? null : 'Choisissez le tour d’une coupe (2), ou les faces d’un côté (3).', s.moving);
    dot.hidden = s.kind !== 'edge';
    off(dot, 'Ajoute un sommet au milieu de l’arête choisie', s.count === 1 ? null : 'Choisissez une seule arête.', s.moving);
    more.hidden = !s.room;
    place.hidden = !s.count;
    off(flat, 'Met tout ce qui est choisi à une même hauteur : la moyenne', s.kind === 'face' ? 'Choisissez des sommets ou des arêtes (1 ou 2).' : s.count ? null : NONE, s.moving);
    fold.hidden = !s.fold;
    fold.disabled = s.moving;
    places.forEach((p) => { p.inp.disabled = s.moving; });
    press(box, s.boxing);
    press(many, s.many);
    press(through, s.through);
    off(go, 'Appliquer cette valeur', s.count ? s.op === 'move' ? null : s.needs[s.op] : NONE, s.moving);
    move.disabled = turn.disabled = scale.disabled = s.moving;
    off(loop, 'Boucle : les arêtes qui font le tour (Alt + clic)', s.kind === 'edge' && s.count ? null : 'Choisissez d’abord une arête (2).', s.moving);
    off(level, 'Même hauteur : tout ce qui est aussi haut', s.kind !== 'face' && s.count ? null : 'Choisissez d’abord un sommet ou une arête (1 ou 2).', s.moving);
    // An old refusal does not stay beside a change that went well.
    if (s.block !== seen || s.moving) { seen = s.block; wrong.textContent = ''; }
    if (s.facts !== said) { said = s.facts; facts.textContent = s.facts; wrong.textContent = ''; }
    simplify.hidden = note.hidden = !s.free;
    simplify.disabled = s.moving;
    whole.textContent = s.on ? `Volume : ${Math.round(s.volume).toLocaleString('fr-FR')} m³` : '';
    if (!s.on) open.title = form.why() ?? 'Modifier la forme : sommets, arêtes, faces (Tab)';
  }
  return { open, row, panel, refresh };
}
