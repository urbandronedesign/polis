/** The « Relevé » panel: add, place, class, show, share. One item opens in place of the list. */

import { el } from '../ui/dom';
import { deliberate } from '../ui/deliberate';
import { canTouch, usesFingers } from '../ui/touch';
import { downloadBlob } from '../report/export';
import { line } from '../library/asset';
import { contentsOf, toGeoJson, withoutSensitive } from './export';
import type { FieldMap } from './map';
import { heatRows } from './map';
import { INKS, KINDS, MAX, newId, sensitive, SYMBOLS, type Class, type Item, type Kind, type Layer } from './model';
import { ACCEPT } from './open';
import { sayShift } from './place';
import { ALL, density, ENOUGH, headline, passes, rowsOf, sayMany, symbolSvg, type Filter } from './show';
import type { Said, Survey } from './survey';
import { nowWall, sayHour, seasonOf } from './time';
import { openCounter } from './counter';
import { openMeasure } from './measure';
import { createItemView } from './item';

export interface PanelOptions { survey: Survey; map: FieldMap; close(): void; url(i: Item, which: 'file' | 'ink'): Promise<string | null>; redraw(): void }
export interface Shown { filter: Filter; cones: boolean; inks: boolean; density: boolean; /** Class given at a touch on the map. */ brush: { layer: string; value: string | number } | null; open: string | null }

const icon = (c: { color: string; symbol: Class['symbol'] }) => el('span', { class: 'fd-sign', html: `<svg viewBox="-12 -12 24 24" width="22" height="22" aria-hidden="true">${symbolSvg(c, 10)}</svg>` });
/** What a design student usually brings back: a start, to be changed. */
const MODELS: { name: string; question: string; classes?: string[]; scale?: Layer['scale']; form: Layer['form'] }[] = [
  { name: 'Usages', question: 'Que font les gens ici ?', form: 'classes', classes: ['Passer', 'Attendre', 'S’asseoir', 'Jouer', 'Manger', 'Travailler'] },
  { name: 'Sons', question: 'Qu’entend-on ?', form: 'classes', classes: ['Voitures', 'Voix', 'Nature', 'Musique', 'Travaux', 'Calme'] },
  { name: 'Confort', question: 'Est-on bien ici ?', form: 'echelle', scale: { min: 1, max: 5, low: 'on part vite', high: 'on resterait' } },
  { name: 'Mots', question: 'Un mot pour cet endroit', form: 'mots' },
];

export function createPanel(o: PanelOptions) {
  const { survey, map } = o;
  const state: Shown = { filter: { ...ALL }, cones: true, inks: true, density: false, brush: null, open: null };
  let lines: Said[] = [];
  let busy = '';
  let editing: Layer | null = null;
  let safe = true;
  const folds = new Set(['ajouter', 'afficher']);
  let counting: { close(): void } | null = null;
  let over = false;
  let settling = false;

  const body = el('div', { class: 'fd-body' });
  const root = el('aside', { class: 'fd', 'aria-label': 'Relevé de terrain' }, body);
  const files = el('input', { type: 'file', multiple: true, accept: ACCEPT, hidden: true, onchange: () => { const f = [...(files.files ?? [])]; files.value = ''; void take(f); } });
  const camera = el('input', { type: 'file', accept: 'image/*', capture: 'environment', hidden: true, onchange: () => { const f = [...(camera.files ?? [])]; camera.value = ''; void take(f); } });
  root.append(files, camera);

  async function take(list: File[]): Promise<void> {
    if (!list.length || busy) return;
    lines = [];
    folds.add('ajouter');
    busy = `Lecture : 0 sur ${list.length}…`;
    draw();
    await survey.add(list, (s, n, of) => {
      lines = s.id && lines.some((l) => l.id === s.id) ? lines.map((l) => (l.id === s.id ? { ...l, text: s.text, bad: false } : l)) : [...lines, s];
      busy = `Lecture : ${n} sur ${of}…`;
      draw();
    });
    busy = '';
    if (over) return;
    draw();
    const first = lines.map((l) => l.id && survey.find(l.id)).find((i): i is Item => !!i && !!i.where);
    if (first) map.go(first.where!.at);
  }
  // Dropped anywhere on the panel or the map, or pasted.
  const drop = (e: DragEvent) => { if (!e.dataTransfer?.types.includes('Files')) return; e.preventDefault(); e.stopPropagation(); root.classList.remove('over'); if (e.type === 'drop') void take([...e.dataTransfer.files]); else { root.classList.add('over'); e.dataTransfer.dropEffect = 'copy'; } };
  const paste = (e: ClipboardEvent) => {
    if (document.querySelector('dialog[open]')) return;
    const f = [...(e.clipboardData?.files ?? [])];
    if (f.length) { e.preventDefault(); void take(f); }
  };
  const stage = document.querySelector<HTMLElement>('.stage');
  for (const n of [root, stage]) for (const k of ['dragover', 'drop'] as const) n?.addEventListener(k, drop);
  root.addEventListener('dragleave', () => root.classList.remove('over'));
  window.addEventListener('paste', paste);

  const chosen = (): Layer | null => survey.data.layers.find((l) => l.id === state.filter.layer) ?? null;
  const shown = (): Item[] => survey.data.items.filter((i) => passes(i, state.filter));

  const button = (label: string, act: () => void, more: Record<string, string | boolean> = {}) => el('button', { type: 'button', class: 'btn', 'data-id': label, onclick: act, ...more }, label);
  const chip = (label: string, on: boolean, act: () => void, ...inside: Node[]) => el('button', { type: 'button', class: `chip${on ? ' on' : ''}`, 'aria-pressed': String(on), 'data-id': `c-${label}`, onclick: act }, ...inside, label);
  const fold = (id: string, title: string, status: string, ...inside: (Node | string | false | null)[]) => {
    const d = el('details', { class: 'rule fd-fold', open: folds.has(id) }, el('summary', { 'data-id': `s-${id}` }, el('span', {}, title), el('span', { class: 'rstatus' }, status)), ...inside);
    d.addEventListener('toggle', () => { if (d.open) folds.add(id); else folds.delete(id); });
    return d;
  };
  const touch = () => (usesFingers() ? 'Touchez' : 'Cliquez');

  const pointThen = (item: Item, say: string) => map.ask(say, (at, error) => { survey.addItem({ ...item, where: { at, how: 'main', error } }); open(item.id); });
  function note(kind: Kind, more: Partial<Item> = {}): void { pointThen(survey.make({ kind, time: nowWall(), timeBy: 'main', ...more }), `${touch()} l’endroit sur la carte.`); }
  function count(): void {
    counting = openCounter(survey.parcelId, (c) => {
      counting = null;
      if (!c) return;
      // Kept at once: a place can be given later, ten minutes of counting cannot be done again.
      const item = survey.make({ kind: 'comptage', ...c });
      survey.addItem(item);
      draw();
      map.ask(`${touch()} l’endroit où vous étiez.`, (at, error) => { survey.patch(item.id, { where: { at, how: 'main', error } }); open(item.id); });
    });
  }

  function open(id: string | null): void {
    state.open = id;
    const i = id ? survey.find(id) : null;
    if (i?.where) map.go(i.where.at);
    draw();
    body.scrollTop = 0;
  }
  const itemView = createItemView({ survey, map, url: o.url, back: () => open(null), open, touch });

  // --- sections -------------------------------------------------------------------
  function adding(): Node {
    const who = el('input', { class: 'inp', type: 'text', maxlength: '40', value: survey.author, 'data-id': 'who', autocomplete: 'off', onchange: () => { survey.author = line(who.value, 40); } });
    return fold('ajouter', 'Ajouter', busy,
      el('div', { class: 'fd-drop' }, el('p', {}, 'Déposez ici photos, croquis, feuilles de relevé, tracé GPS, entretiens, tableaux. La place est trouvée automatiquement quand le fichier la donne.'),
        el('div', { class: 'fd-row' }, el('button', { type: 'button', class: 'btn primary', 'data-id': 'files', disabled: !!busy, onclick: () => files.click() }, 'Choisir des fichiers'), canTouch() && button('Appareil photo', () => camera.click(), { disabled: !!busy }))),
      el('p', { class: 'srcline' }, 'Gardez les photos d’origine : une photo passée par une messagerie a perdu sa position. Évitez les visages et les plaques.'),
      el('div', { class: 'fd-row' }, button('Écrire une note', () => note('note')), button('Entretien', () => note('entretien', { consent: { given: false, what: '' } })), button('Compter', count), button('Mesurer', () => openMeasure((m) => note('mesure', { measure: m })))),
      el('label', { class: 'fd-field' }, 'Votre prénom (facultatif)', who),
      lines.length > 0 && el('ul', { class: 'fd-lines', role: 'status' }, ...lines.slice(-60).map((l) => el('li', { class: l.bad ? 'bad' : '' }, el('b', {}, l.name), ` ${l.text} `, l.id && survey.find(l.id) ? el('button', { type: 'button', class: 'ml-link', onclick: () => open(l.id!) }, 'Ouvrir') : null))));
  }

  function waiting(): Node | null {
    const none = survey.data.items.filter((i) => !i.where);
    if (!none.length) return null;
    return fold('placer', 'À placer', String(none.length), el('ul', { class: 'fd-list' }, ...none.slice(0, 60).map((i) => el('li', {},
      el('button', { type: 'button', class: 'fd-item', 'data-id': `i-${i.id}`, onclick: () => open(i.id) }, el('span', {}, headline(i)), el('small', {}, KINDS[i.kind])),
      button('Placer', () => map.ask(`${touch()} l’endroit de « ${headline(i)} ».`, (at, error) => { survey.placeAt(i.id, { at, how: 'main', error }); draw(); }), { 'data-id': `p-${i.id}`, 'aria-label': `Placer ${headline(i)}` })))),
    none.length > 60 && el('p', { class: 'muted' }, `Et ${none.length - 60} autres.`));
  }

  function walking(): Node | null {
    if (!survey.routes.length) return null;
    const s = survey.shift;
    const [min, sec] = [Math.trunc(s / 60), s % 60];
    const say = el('p', { 'aria-live': 'polite' }, `Décalage : ${sayShift(s)}. ${survey.data.items.filter((i) => i.where?.how === 'trace').length} éléments placés par leur heure.`);
    const m = el('input', { type: 'range', min: '-180', max: '180', value: String(min), 'data-id': 'min', 'aria-label': 'Minutes', onchange: () => move() });
    const c = el('input', { type: 'range', min: '-59', max: '59', value: String(sec), 'data-id': 'sec', 'aria-label': 'Secondes', onchange: () => move() });
    const move = () => { survey.setShift(Number(m.value) * 60 + Number(c.value)); };
    for (const r of [m, c]) r.addEventListener('input', () => { say.textContent = `Décalage : ${sayShift(Number(m.value) * 60 + Number(c.value))}.`; });
    return fold('heure', 'Heure de l’appareil', sayShift(s) === 'aucun décalage' ? 'à l’heure' : 'corrigée',
      el('p', { class: 'srcline' }, 'Les photos sans position sont placées en comparant leur heure à celle du tracé. Si l’appareil n’était pas à l’heure, corrigez ici : les photos bougent sur la carte.'),
      say, el('label', { class: 'fd-field' }, 'Minutes', m), el('label', { class: 'fd-field' }, 'Secondes', c),
      el('p', { class: 'srcline' }, 'Le tracé avec ses heures n’est pas gardé après cette séance ; la ligne et les positions le sont.'));
  }

  function classing(): Node {
    if (editing) return fold('classer', 'Classer', 'nouvelle question', editor(editing));
    const l = chosen();
    const values: { id: string | number; name: string; look: { color: string; symbol: Class['symbol'] } }[] = !l || l.form === 'mots' ? [] : l.form === 'classes' ? l.classes.map((c) => ({ id: c.id, name: c.name, look: c })) : rowsOf([], l).map((r) => ({ id: Number(r.id), name: r.name, look: r }));
    const visible = shown();
    return fold('classer', 'Classer', survey.data.layers.length ? String(survey.data.layers.length) : '',
      el('p', { class: 'srcline' }, 'Posez une question au site, choisissez les réponses possibles, puis classez vos observations.'),
      ...survey.data.layers.map((x) => el('div', { class: 'fd-row' }, chip(x.name, x === l, () => { state.filter = { ...state.filter, layer: x === l ? null : x.id, classes: null }; state.brush = null; draw(); }), button('Modifier', () => { editing = structuredClone(x); draw(); }, { 'data-id': `e-${x.id}`, 'aria-label': `Modifier ${x.name}` }))),
      survey.data.layers.length < MAX.layers && el('div', { class: 'fd-row' }, button('Nouvelle question', () => { editing = { id: newId(), name: '', question: '', form: 'classes', classes: [cls(0), cls(1)] }; folds.add('classer'); draw(); }),
        ...MODELS.filter((m) => !survey.data.layers.some((x) => x.name === m.name)).map((m) => chip(m.name, false, () => { editing = { id: newId(), name: m.name, question: m.question, form: m.form, classes: (m.classes ?? []).map((n, i) => ({ ...cls(i), name: n })), ...(m.scale && { scale: m.scale }) }; draw(); }))),
      l && values.length > 0 && el('div', { class: 'fd-brush' }, el('p', {}, el('b', {}, l.question || l.name)),
        el('p', { class: 'srcline' }, state.brush ? `${touch()} sur la carte les éléments à classer.` : `Choisissez une réponse, puis ${touch().toLowerCase()} les éléments sur la carte.`),
        el('div', { class: 'fd-chips' }, ...values.map((v) => chip(v.name, state.brush?.value === v.id, () => { state.brush = state.brush?.value === v.id ? null : { layer: l.id, value: v.id }; draw(); }, icon(v.look)))),
        state.brush && el('div', { class: 'fd-row' }, deliberate(button(`Classer les ${visible.length} éléments affichés`, () => {}, { disabled: !visible.length }), `Classer ${visible.length} éléments d’un coup`, () => tag(visible.map((i) => i.id))), button('Terminer', () => { state.brush = null; draw(); }))));
  }
  const cls = (i: number): Class => ({ id: newId(), name: '', color: INKS[i % INKS.length], symbol: SYMBOLS[i % SYMBOLS.length] });
  function tag(ids: string[]): void {
    const b = state.brush;
    if (!b) return;
    if (ids.length === 1) {
      const i = survey.find(ids[0]);
      if (!i) return;
      const { [b.layer]: now, ...rest } = i.tags;
      // The same touch again takes it off.
      return survey.patch(i.id, { tags: now === b.value ? rest : { ...rest, [b.layer]: b.value } });
    }
    const set = new Set(ids);
    survey.set({ ...survey.data, items: survey.data.items.map((i) => {
      if (!set.has(i.id)) return i;
      return { ...i, tags: { ...i.tags, [b.layer]: b.value } };
    }) }, `${ids.length} éléments classés`);
  }
  function editor(l: Layer): Node {
    const known = survey.data.layers.some((x) => x.id === l.id);
    const bad = el('p', { class: 'missing', hidden: true });
    const text = (label: string, value: string, set: (v: string) => void, max = 40) => { const i = el('input', { class: 'inp', type: 'text', value, maxlength: String(max), 'data-id': `f-${label}`, oninput: () => set(line(i.value, max)) }); return el('label', { class: 'fd-field' }, label, i); };
    const form = (v: Layer['form'], label: string) => chip(label, l.form === v, () => { l.form = v; if (v === 'echelle') l.scale ??= { min: 1, max: 5, low: '', high: '' }; if (v === 'classes' && !l.classes.length) l.classes = [cls(0), cls(1)]; draw(); });
    return el('div', { class: 'fd-form' },
      text('Nom de la couche', l.name, (v) => { l.name = v; }, 60), text('Question', l.question, (v) => { l.question = v; }, 200),
      el('div', { class: 'fd-chips', role: 'group', 'aria-label': 'Forme des réponses' }, form('classes', 'Catégories'), form('echelle', 'Note de 1 à 5'), form('mots', 'Mots libres')),
      l.form === 'classes' && el('div', { class: 'fd-form' }, ...l.classes.map((c, k) => {
        const name = el('input', { class: 'inp fd-grow', type: 'text', value: c.name, maxlength: '40', 'aria-label': `Catégorie ${k + 1}`, 'data-id': `k-${c.id}`, oninput: () => { c.name = line(name.value, 40); } });
        return el('div', { class: 'fd-row' },
          el('button', { type: 'button', class: 'btn fd-look', 'aria-label': `Catégorie ${k + 1} : changer la couleur`, title: 'Changer la couleur', 'data-id': `l-${c.id}`, onclick: () => { c.color = INKS[(INKS.indexOf(c.color as never) + 1) % INKS.length]; draw(); } }, icon(c)),
          el('button', { type: 'button', class: 'btn fd-look', 'aria-label': `Catégorie ${k + 1} : changer le symbole`, 'data-id': `y-${c.id}`, onclick: () => { c.symbol = SYMBOLS[(SYMBOLS.indexOf(c.symbol) + 1) % SYMBOLS.length]; draw(); } }, 'Symbole'),
          name, l.classes.length > 2 && el('button', { type: 'button', class: 'btn', 'aria-label': `Retirer la catégorie ${k + 1}`, onclick: () => { l.classes = l.classes.filter((x) => x !== c); draw(); } }, '×'));
      }), l.classes.length < MAX.classes && button('Ajouter une catégorie', () => { l.classes = [...l.classes, cls(l.classes.length)]; draw(); })),
      l.form === 'echelle' && el('div', { class: 'fd-form' }, text('1 veut dire', l.scale!.low, (v) => { l.scale!.low = v; }), text('5 veut dire', l.scale!.high, (v) => { l.scale!.high = v; })),
      bad,
      el('div', { class: 'fd-row' }, el('button', { type: 'button', class: 'btn primary', 'data-id': 'keep', onclick: () => {
        const classes = l.form === 'classes' ? l.classes.filter((c) => c.name) : [];
        if (!l.name || (l.form === 'classes' && classes.length < 2)) { bad.hidden = false; bad.textContent = l.name ? 'Il faut au moins deux catégories avec un nom.' : 'Donnez un nom à la couche.'; return; }
        const next = { ...l, classes };
        editing = null;
        state.filter = { ...state.filter, layer: next.id, classes: null };
        // An answer that no longer exists leaves its items unclassed, it does not hide in them.
        const fits = (v: unknown) => (next.form === 'classes' ? classes.some((c) => c.id === v) : next.form === 'echelle' ? typeof v === 'number' : typeof v === 'string');
        survey.set({ layers: known ? survey.data.layers.map((x) => (x.id === next.id ? next : x)) : [...survey.data.layers, next], items: survey.data.items.map((i) => (i.tags[next.id] === undefined || fits(i.tags[next.id]) ? i : { ...i, tags: Object.fromEntries(Object.entries(i.tags).filter(([k]) => k !== next.id)) })) });
      } }, 'Garder'), button('Annuler', () => { editing = null; draw(); }),
        known && deliberate(button('Effacer la couche', () => {}), `Effacer la couche « ${l.name} » et ses réponses. Les observations restent.`, () => {
          editing = null;
          state.brush = null;
          state.filter = { ...state.filter, layer: null, classes: null };
          survey.set({ layers: survey.data.layers.filter((x) => x.id !== l.id), items: survey.data.items.map((i) => ({ ...i, tags: Object.fromEntries(Object.entries(i.tags).filter(([k]) => k !== l.id)) })) }, 'Couche effacée');
        })));
  }

  function showing(): Node {
    const all = survey.data.items;
    const f = state.filter;
    const l = chosen();
    const now = shown();
    const set = (p: Partial<Filter>) => { state.filter = { ...f, ...p }; draw(); };
    const pick = (label: string, value: string | null, list: [string, string][], done: (v: string | null) => void) => {
      const s = el('select', { class: 'inp', 'data-id': `x-${label}`, onchange: () => done(s.value || null) }, el('option', { value: '' }, 'Tous'), ...list.map(([v, t]) => el('option', { value: v, selected: v === value }, t)));
      return list.length > 1 ? el('label', { class: 'fd-field' }, label, s) : null;
    };
    const timed = all.filter((i) => i.time).length;
    const h = f.hours?.[0] ?? 12;
    const said = el('span', { class: 'mono' }, f.hours ? `${sayHour(h)} à ${sayHour(h + 2)}` : 'toute la journée');
    const slide = el('input', { type: 'range', min: '0', max: '22', step: '1', value: String(h), 'data-id': 'hour', 'aria-label': 'Heure de la journée', oninput: () => { const v = Number(slide.value); said.textContent = `${sayHour(v)} à ${sayHour(v + 2)}`; state.filter = { ...state.filter, hours: [v, v + 2] }; o.redraw(); }, onchange: () => draw() });
    const enough = density(now);
    const rows = rowsOf(now, l);
    const kinds = (Object.keys(KINDS) as Kind[]).filter((k) => all.some((i) => i.kind === k));
    return fold('afficher', 'Sur la carte', now.length === all.length ? String(all.length) : `${now.length} sur ${all.length}`,
      el('p', {}, el('b', {}, sayMany(now)), '. Observations d’étudiants, à un moment donné : ni mesure officielle, ni comptage de tout le quartier.'),
      l && el('p', { class: 'muted' }, l.question),
      el('ul', { class: 'fd-legend' }, ...rows.map((r) => {
        const on = !f.classes || f.classes.includes(r.id);
        // By words or by kind the legend only explains; classes and notes can be kept alone.
        const row = [icon(r), el('span', {}, r.name), el('span', { class: 'mono' }, String(r.n))];
        return el('li', {}, l && l.form !== 'mots' ? el('button', { type: 'button', class: 'fd-item', 'aria-pressed': String(!!f.classes && on), 'data-id': `r-${r.id}`, onclick: () => set({ classes: f.classes?.length === 1 && on ? null : [r.id] }) }, ...row) : el('div', { class: 'fd-item' }, ...row));
      })),
      timed > 1 && el('div', {}, el('div', { class: 'fd-row' }, el('span', { class: 'fd-grow' }, 'Heure : ', said), f.hours && button('Toute la journée', () => set({ hours: null }))), slide,
        f.hours && timed < all.length && el('p', { class: 'srcline' }, `${all.length - timed} élément${all.length - timed > 1 ? 's' : ''} sans heure : caché${all.length - timed > 1 ? 's' : ''} par ce filtre.`)),
      pick('Genre', f.kind, kinds.map((k) => [k, KINDS[k]]), (v) => set({ kind: v as Kind | null })),
      pick('Relevé par', f.author, [...new Set(all.flatMap((i) => i.author ?? []))].sort().map((a) => [a, a]), (v) => set({ author: v })),
      pick('Saison', f.season, [...new Set(all.flatMap((i) => (i.time ? [seasonOf(i.time)] : [])))].map((s) => [s, s]), (v) => set({ season: v })),
      el('div', { class: 'fd-checks' },
        ...([['cones', 'Direction des vues'], ['inks', 'Traits des croquis'], ['density', 'Où l’on a le plus noté']] as const).map(([k, label]) => {
          const c = el('input', { type: 'checkbox', checked: state[k], disabled: k === 'density' && !enough && !state.density, 'data-id': `t-${k}`, onchange: () => { state[k] = c.checked; draw(); } });
          return el('label', {}, c, ` ${label}`);
        })),
      !enough ? el('p', { class: 'srcline' }, `« Où l’on a le plus noté » demande au moins ${ENOUGH} observations placées à 25 m près.`)
        : state.density && el('div', {}, el('ul', { class: 'fd-legend' }, ...heatRows.map((r) => el('li', { class: 'fd-item' }, el('span', { class: 'fd-heat', style: `background:${r.color}` }), el('span', {}, r.label)))),
          el('p', { class: 'srcline' }, 'Nombre d’observations à moins de 25 m. Cela montre surtout où le groupe est passé : un blanc veut dire « pas noté », pas « rien ici ».')));
  }

  function sharing(): Node | null {
    if (!survey.data.items.length) return null;
    const c = contentsOf(survey.data);
    const small = withoutSensitive(survey.data);
    const s = (n: number) => (n > 1 ? 's' : '');
    const which = (v: boolean, label: string) => chip(label, safe === v, () => { safe = v; draw(); });
    const out = () => downloadBlob(new Blob([toGeoJson(safe ? small : survey.data, survey.parcelId)], { type: 'application/geo+json' }), `releve-${survey.parcelId.replace(/\s+/g, '-')}${safe ? '' : '-complet'}.geojson`);
    const go = button('Exporter en GeoJSON', out, { disabled: safe && !small.items.length });
    return fold('partager', 'Partager', '',
      el('div', { class: 'fd-chips' }, which(true, 'Sans éléments sensibles'), which(false, 'Complet')),
      safe ? el('p', {}, `${small.items.length} élément${s(small.items.length)} sur ${c.items}. Laissés de côté : ${c.held.length ? c.held.map((h) => `${h.n} ${h.why}`).join(', ') : 'aucun'}. Les prénoms sont retirés.`)
        : el('div', { class: 'missing' }, `Contient tout : ${c.items} éléments, ${c.interviews} entretien${s(c.interviews)}${c.held.length ? `, dont ${c.held.map((h) => `${h.n} ${h.why}`).join(', ')}` : ''}${c.first.length ? ` ; prénoms : ${c.first.join(', ')}` : ''}. Ne l’envoyez qu’à votre groupe.`),
      safe ? go : deliberate(button('Exporter en GeoJSON', () => {}), 'Exporter le relevé complet, éléments sensibles compris', out),
      el('p', { class: 'srcline' }, 'Positions et textes seulement, en degrés WGS84 ; ni images ni voix. Le fichier de projet (.polis) contient tout le relevé, photos et voix comprises : ne le donnez qu’à votre groupe.'),
      deliberate(button('Effacer tout le relevé', () => {}), `Effacer les ${c.items} éléments du relevé`, () => { state.filter = { ...ALL }; survey.erase(survey.data.items.map((i) => i.id)); }));
  }

  function draw(): void {
    if (over || settling) return;
    const hand = body.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const focus = hand?.dataset.id;
    // A file read meanwhile draws the panel again: the words being typed are kept first, and the caret comes back.
    let caret: [number, number] | null = null;
    if (hand instanceof HTMLTextAreaElement || (hand instanceof HTMLInputElement && hand.type === 'text')) {
      caret = [hand.selectionStart ?? 0, hand.selectionEnd ?? 0];
      settling = true;
      try { hand.blur(); } finally { settling = false; }
    }
    const at = body.scrollTop;
    if (state.open && !survey.find(state.open)) state.open = null;
    // The form of an item is not drawn again under the hand that fills it.
    const head = el('header', { class: 'fd-head' }, el('h2', {}, 'Relevé de terrain'), button('Fermer', o.close));
    const undo = survey.back && el('p', { class: 'fd-undo', role: 'status' }, `${survey.back}. `, el('button', { type: 'button', class: 'btn', 'data-id': 'undo', onclick: () => survey.undo() }, 'Annuler'));
    const trouble = survey.trouble && el('p', { class: 'vw-alert' }, survey.trouble);
    const item = state.open ? survey.find(state.open) : null;
    body.replaceChildren(...[head, trouble, undo, ...(item ? [itemView.draw(item)] : [adding(), waiting(), walking(), showing(), classing(), sharing()])].filter((x): x is HTMLElement => !!x));
    body.scrollTop = at;
    const again = focus ? body.querySelector<HTMLElement>(`[data-id="${CSS.escape(focus)}"]`) : null;
    again?.focus({ preventScroll: true });
    if (caret && (again instanceof HTMLTextAreaElement || again instanceof HTMLInputElement)) again.setSelectionRange(...caret);
    o.redraw();
  }

  return {
    root, state, draw, shown, chosen, open, take,
    /** A touch on the map: classes while the brush is on, opens otherwise. */
    touched(id: string): boolean { if (!state.brush) return false; tag([id]); return true; },
    held: () => survey.data.items.filter((i) => sensitive(i).length).length,
    dispose() {
      // The last words typed are kept, and an unfinished count can be taken up again.
      if (root.contains(document.activeElement)) (document.activeElement as HTMLElement).blur();
      counting?.close();
      counting = null;
      over = true;
      window.removeEventListener('paste', paste); for (const k of ['dragover', 'drop'] as const) stage?.removeEventListener(k, drop); itemView.dispose(); root.remove();
    },
  };
}
