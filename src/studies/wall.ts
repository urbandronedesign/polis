/**
 * The wall of « Études »: all the proposals at once, in one kind of picture, from one place and at one hour; and beside it what is
 * thought of the one that is picked. Pictures are drawn again from the drawings, never kept: none can be older than its drawing.
 * The one that is picked is the one in the model: what acts on the drawing (the assistant too) acts on it.
 */

import { deliberate } from '../ui/deliberate';
import { clear, el } from '../ui/dom';
import type { Pt } from '../volume/frame';
import { floorAreaOf, footprintOf, heightOf, type Model } from '../volume/model';
import type { Cut } from '../volume/section';
import { NAME_MAX } from '../volume/variants-part';
import { eyeFrom, firstEye, lookOf, under, type Eye } from './eye';
import { binBox } from './list';
import { MAX_PROPOSALS, TEXT_MAX, type Proposal } from './part';
import { eyeMark, frameOf, planPictures, sectionPictures, type Around, type Shown } from './pictures';
import { createJudge, type Drafts } from './judge';
import { createSuns, type SunsHost } from './suns';
import { createTable, type TableHost } from './table';
import { called, originOf, withDrawn, type Card, type Done, type Drawn, type Shelf } from './shelf';

export type Kind = 'plan' | 'coupe' | 'pieton';
const KINDS: [Kind, string, string][] = [
  ['plan', 'Plan masse', 'Vu du ciel, nord en haut, avec les ombres'],
  ['coupe', 'Coupe', 'Toutes coupées sur la même ligne, au même niveau'],
  ['pieton', 'Vue piéton', 'Toutes vues du même endroit, à hauteur des yeux'],
];
/** The same day for everybody: the shadows of an ordinary winter noon hide what a plan has to show. */
const DATES = [['21 mars', '03-21'], ['21 juin', '06-21'], ['21 déc.', '12-21']] as const;
const n = (v: number, d = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });

export interface WallHost {
  model: Model;
  shelf: Shelf;
  parcel: Pt[][];
  /** Something of the project is kept but not shown. */
  note: string | null;
  /** The site as it is studied now; waits for streets and trees. Null: neighbours and ground have not come yet. */
  around(): Promise<Around | null>;
  /** A drawing on its own ground, with the trees round it. */
  shown(d: Drawn): Shown;
  /** What did not come: `again` can be asked once more from here, `lost` when the workshop is opened again. */
  missing(): { again: string[]; lost: string[] };
  /** Reasons not yet given (judge.ts). */
  drafts: Drafts;
  day(): string;
  setDay(day: string): void;
  /** Altitude of somebody's eyes there. */
  eyeLevel(p: Pt): number;
  /** What the pictures are drawn from, the drawings aside: another value, and they are drawn again. */
  stamp(): string;
  /** « 31/12/2026 à 12:00 ». */
  when(): string;
  cut(): Promise<Cut>;
  /** Opens the line of the section on the drawing. */
  moveCut(): void;
  streets(): Pt[][];
  /** Buildings in the way of somebody standing. */
  walls(): Pt[][];
  /** Trees standing there now. */
  trunks(): Pt[];
  eye: { read(): Eye | null; keep(e: Eye): void };
  /** Pictures from the 3D view; null when it is busy. `end` must be called. */
  poses(): Promise<{ take(d: Drawn, e: Eye, half: number): HTMLCanvasElement; end(): void } | null>;
  /** « Tableau »: what is measured, what is asked, and the sun worked out for all. */
  table: Pick<TableHost, 'figures' | 'asked' | 'rules'>;
  suns: Omit<SunsHost, 'proposals' | 'changed'>;
  /** Before another drawing takes the place of this one. */
  leaving(): void;
  /** The drawing itself, to work on. */
  work(): void;
  compare(a: number, b: number): void;
  /** The wall came, or went. */
  turned(on: boolean): void;
}

export function createWall(o: WallHost) {
  const { shelf, model } = o;
  let on = false;
  let kind: Kind = 'plan';
  /** Figures in the place of the pictures. */
  let board = false;
  /** Two at most, to be set side by side in 3D. */
  let pair: number[] = [];
  let eye: Eye | null = o.eye.read();
  /** Chosen, or found once with everything there: then it stays the same for the site. */
  let settled = !!eye;
  function stand(): Eye {
    if (settled && eye) return eye;
    eye = firstEye(middle, o.streets(), o.walls(), o.parcel, o.trunks());
    const { again, lost } = o.missing();
    if (!again.length && !lost.length) { settled = true; o.eye.keep(eye); }
    return eye;
  }
  let placing = false;

  // --- the wall --------------------------------------------------------------
  const cards = el('div', { class: 'et-cards', role: 'group', 'aria-label': 'Propositions' });
  const frameNote = el('p', { class: 'srcline et-note' });
  const adjust = el('button', { class: 'btn', type: 'button', onclick: () => { if (kind === 'coupe') return o.moveCut(); placing = !placing; draw(); } });
  const suns = createSuns({ ...o.suns, proposals: () => list().map((c) => ({ id: c.id!, drawn: c.drawn })), changed: () => later() });
  const table = createTable({ ...o.table, judged: () => shelf.judged(), sun: (c) => suns.of(c.id, c.drawn, o.day()), pick: (id) => pick(id), work: () => o.work() });
  const reckon = el('button', { class: 'btn', type: 'button', onclick: () => { if (suns.going()) suns.stop(); else void suns.start(o.day()); } });
  /** Asked for once more, although every picture is there. */
  let force = false;
  const retry = el('button', { class: 'btn', type: 'button', hidden: true, onclick: () => { force = true; draw(); } }, 'Réessayer');
  const dates = DATES.map(([label, md]) => el('button', { type: 'button', title: `Ombres du ${label}, à la même heure`, onclick: () => { o.setDay(`${o.day().slice(0, 4)}-${md}`); draw(); } }, label));
  const days = el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Jour des ombres' }, ...dates);
  /** Start, end and trouble only: a voice that counts to twelve hides the rest. */
  const heard = el('p', { class: 'sr-only', role: 'status' });
  const line = el('div', { class: 'et-line' }, frameNote, heard, retry, days, reckon, adjust);
  const first = el('div', { class: 'et-first' });
  const plan = el('div', { class: 'et-place', hidden: true });
  const root = el('div', { class: 'et-wall list-scroll', role: 'region', 'aria-label': 'Mur des études', hidden: true }, el('div', { class: 'et-sheet' }, line, plan, first, table.root, cards));
  /** Towards the person opposite, at the table only: without that mode nothing could turn it back. */
  const turned = () => root.hasAttribute('data-turned') && document.documentElement.hasAttribute('data-table');
  function turn(): void {
    const left = root.scrollHeight - root.clientHeight - root.scrollTop;
    root.toggleAttribute('data-turned');
    root.scrollTop = left; // the same lines stay in sight
  }
  /** Leaving the mode puts the wall upright for good: the next time starts upright too. */
  const mode = new MutationObserver(() => { if (root.hasAttribute('data-turned') && !turned()) turn(); });
  mode.observe(document.documentElement, { attributeFilter: ['data-table'] });
  /** Another view starts at its own beginning, which is at the other end once turned. */
  let view = '';
  function toStart(): void {
    const next = board ? 'tableau' : placing ? 'place' : kind;
    if (next === view) return;
    view = next;
    root.scrollTop = turned() ? root.scrollHeight : 0;
  }

  // --- commands in the line of actions ---------------------------------------
  const kinds = KINDS.map(([k, label, title]) => el('button', { type: 'button', title, onclick: () => { kind = k; board = placing = false; draw(); } }, label));
  const figuresOn = el('button', { type: 'button', title: 'Les mêmes mesures pour toutes, ligne par ligne', onclick: () => { board = true; placing = false; draw(); } }, 'Tableau');
  const say = (wrong: Done, done = '') => { said.textContent = wrong ?? done; };
  /** Every way to another drawing goes through here. */
  const go = (f: () => Done, done = ''): boolean => { flush(); o.leaving(); const wrong = f(); say(wrong, done); return !wrong; };
  const blank = el('button', { class: 'btn', type: 'button', title: 'Une nouvelle proposition, sur le terrain vide', onclick: () => { if (go(() => shelf.add('empty'))) o.work(); } }, 'Nouvelle');
  const compare = el('button', { class: 'btn', type: 'button', title: 'Cochez deux propositions, puis comparez-les en 3D', onclick: () => { flush(); o.compare(pair[0], pair[1]); } });
  const tools = el('div', { class: 'et-tools' }, el('div', { class: 'seg-group', role: 'group', 'aria-label': 'Ce que le mur montre' }, ...kinds, figuresOn), blank, compare);

  // --- the one that is picked ------------------------------------------------
  const said = el('p', { class: 'srcline', role: 'status' });
  const title = el('h2', {});
  const facts = el('p', { class: 'mono et-facts' });
  const name = el('input', { id: 'et-nom', class: 'inp', type: 'text', maxlength: NAME_MAX, autocomplete: 'off', onchange: () => flush() }) as HTMLInputElement;
  let typing = 0;
  /** Whose words are in the boxes. */
  let owner: number | null = null;
  const words = ([['idea', 'Idée', 'Ce que cette forme cherche : une cour calme, un passage, une vue…'], ['critique', 'Critique', 'Ce qui en a été dit : ce qui tient, ce qui ne va pas encore.']] as const).map(([key, label, hint]) => {
    const box = el('textarea', { id: `et-${key}`, class: 'inp', rows: 4, maxlength: TEXT_MAX, placeholder: hint, oninput: () => { clearTimeout(typing); typing = window.setTimeout(flush, 500); }, onchange: () => flush() }) as HTMLTextAreaElement;
    return { key, box, root: el('div', { class: 'et-words' }, el('label', { for: box.id }, label), box) };
  });
  /** What is typed is kept before anything else happens. */
  function flush(): void {
    clearTimeout(typing);
    judge.flush();
    const p = proposal(owner);
    if (!p) return;
    if (name.value.trim() !== p.name) {
      const wrong = shelf.rename(p.id, name.value);
      if (wrong) { name.value = p.name; say(wrong); }
    }
    for (const w of words) if (w.box.value.trim() !== (p[w.key] ?? '')) { const wrong = shelf.write(p.id, w.key, w.box.value); if (wrong) say(wrong); }
  }
  // The buttons stay the same ones: a press that begins on one must end on it, whatever was typed just before.
  const copy = el('button', { class: 'btn', type: 'button', title: 'Une copie, pour prendre une autre direction ; celle-ci reste comme elle est', onclick: () => { flush(); const p = proposal(shelf.open); if (p) go(() => shelf.add('copy'), `Copie de « ${called(p)} ». Ouvrez-la pour la modifier.`); } }, 'Dupliquer');
  const actions = el('div', { class: 'actions' }, el('button', { class: 'btn primary', type: 'button', onclick: () => o.work() }, 'Ouvrir'), copy);
  let removing: HTMLButtonElement | null = null;
  let binned = '';
  const away = el('div', { class: 'actions' });
  const rest = el('div', {});
  const judge = createJudge(shelf, say, o.drafts);
  const about = el('section', {}, title, facts, el('div', { class: 'et-words' }, el('label', { for: name.id }, 'Nom'), name), ...words.map((w) => w.root), actions, away, judge.root);
  const nothing = el('p', { class: 'srcline' }, 'Chaque proposition garde ses volumes, ses arbres et son niveau de sol. Bâtiments enlevés, règles et façon de terrasser sont communs à toutes.');
  const panel = el('div', {}, o.note ? el('p', { class: 'srcline', role: 'note' }, o.note) : null, about, said, nothing, rest);

  const proposal = (id: number | null): Proposal | undefined => shelf.now().studies?.list.find((p) => p.id === id);
  const list = (): Card[] => shelf.cards().filter((c) => c.id !== null);
  function figures(d: Drawn, long = false): string {
    if (!d.blocks.length) return 'vide';
    const p = withDrawn(model.project, d);
    // Said only where it is sure: every volume stands on the ground.
    const plain = d.blocks.every((b) => !b.from && !b.air && !b.ground);
    return [plain ? `R+${Math.max(...d.blocks.map((b) => b.levels)) - 1}` : '', `${n(heightOf(p), 1)} m`, `${n(floorAreaOf(p))} m² de planchers`, long ? `emprise ${n(footprintOf(p))} m²` : ''].filter(Boolean).join(' · ');
  }

  // --- pictures --------------------------------------------------------------
  type Kept = { stamp: string; url: string };
  /** By drawing, not by number: a copy that has not changed has the same picture. */
  let pictures = new Map<string, Kept>();
  const marks = new WeakMap<object, number>();
  let count = 0;
  const mark = (x: object): number => { let i = marks.get(x); if (!i) marks.set(x, i = ++count); return i; };
  const keyOf = (d: Drawn, k: Kind) => `${k} ${mark(d.blocks)} ${mark(d.plants)} ${d.z}`;
  const look = (e: Eye) => lookOf(e, o.eyeLevel(e.at), list().map((c) => ({ id: c.id!, blocks: c.drawn.blocks, z: c.drawn.z })));
  /** One frame for all: when one drawing changes it, none of the pictures is good any more. */
  const common = (k: Kind): string => (k === 'coupe' ? [...new Set(list().map((c) => keyOf(c.drawn, k)))].sort().join() : k === 'pieton' && eye ? JSON.stringify([eye, look(eye).half]) : '');
  const stampOf = (k: Kind) => `${o.stamp()} ${common(k)}`;
  let run = 0;
  /** The 3D view while it is lent: given back at once when somebody wants it. */
  let lent: { end(): void } | null = null;
  const giveBack = () => { lent?.end(); lent = null; };
  const breathe = () => new Promise((r) => { setTimeout(r, 0); });
  const fromText = (svg: string) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
  function hang(key: string, stamp: string, url: string): void {
    const was = pictures.get(key);
    if (was) URL.revokeObjectURL(was.url);
    pictures.set(key, { stamp, url });
  }
  /** Those that nothing shows any more. */
  function tidy(): void {
    const used = new Set(list().flatMap((c) => KINDS.map(([k]) => keyOf(c.drawn, k))));
    pictures = new Map([...pictures].filter(([k, p]) => used.has(k) || (URL.revokeObjectURL(p.url), false)));
  }
  const imageOf = (id: number | string) => cards.querySelector<HTMLImageElement>(`[data-id="${id}"] img`);
  function show(c: Card): boolean {
    const img = imageOf(c.id!);
    const got = pictures.get(keyOf(c.drawn, kind));
    if (!img) return true;
    if (got && img.src !== got.url) img.src = got.url;
    const fresh = got?.stamp === stampOf(kind);
    img.closest('.et-card')!.toggleAttribute('data-old', !fresh);
    img.hidden = !got;
    return fresh;
  }
  /** One after the other: the wall answers meanwhile. */
  async function paint(): Promise<void> {
    const mine = ++run;
    giveBack();
    const gone = () => mine !== run || !on;
    // Every card, also after one that waits: a picture of another kind must not stay there.
    if (!list().filter((c) => !show(c)).length && !force) return sayFrame();
    force = false;
    sayFrame('Images en cours de dessin…');
    const around = await o.around();
    if (gone()) return;
    if (!around) return sayFrame('Voisins et terrain en cours de chargement : les images viendront ensuite.');
    const k = kind;
    if (k === 'pieton') stand();
    const cut = k === 'coupe' ? await o.cut() : null;
    const view = k === 'pieton' ? await o.poses() : null;
    if (gone()) return view?.end();
    if (k === 'pieton' && !view) return sayFrame('La vue 3D est occupée : choisissez de nouveau « Vue piéton ».');
    lent = view;
    const stamp = stampOf(k);
    const half = view ? look(eye!).half : 0;
    try {
      const all = list();
      const plans = k === 'plan' ? planPictures(around, frame) : null;
      const cuts = cut && sectionPictures(around, cut, all.map((c) => o.shown(c.drawn)));
      for (const c of all) {
        const key = keyOf(c.drawn, k);
        if (pictures.get(key)?.stamp !== stamp) {
          await breathe();
          if (gone()) return;
          if (view) {
            const canvas = view.take(c.drawn, eye!, half);
            const blob = await new Promise<Blob | null>((r) => { canvas.toBlob(r, 'image/jpeg', 0.9); });
            if (gone()) return;
            if (blob) hang(key, stamp, URL.createObjectURL(blob));
          } else hang(key, stamp, fromText(plans ? plans(o.shown(c.drawn)) : cuts!.draw(o.shown(c.drawn))));
        }
        show(c);
      }
      sayFrame();
    } catch (e) {
      sayFrame(`Images non dessinées : ${(e as Error).message}`);
    } finally {
      if (lent === view) giveBack();
    }
  }
  const frame = frameOf(o.parcel);
  const all = o.parcel.flat();
  const middle = [0, 1].map((i) => (Math.min(...all.map((p) => p[i])) + Math.max(...all.map((p) => p[i]))) / 2) as Pt;
  function sayFrame(wait = ''): void {
    const inIt = eye ? list().filter((c) => under(eye!.at, c.drawn.blocks.filter((b) => b.from < 2).map((b) => b.outline))) : [];
    const over = eye && kind === 'pieton' ? look(eye).over : [];
    const names = (l: Card[]) => l.map((c) => `« ${called(c)} »`).join(', ');
    const { again, lost } = o.missing();
    retry.hidden = !!wait || !again.length;
    frameNote.textContent = [wait, {
      plan: `Même cadre pour toutes : ${n(frame.w)} × ${n(frame.h)} m, nord en haut. Ombres du ${o.when()}.`,
      coupe: 'Même ligne de coupe, même échelle et même niveau pour toutes.',
      pieton: `Même point de vue pour toutes, à 1,60 m du sol. Ombres du ${o.when()}.`,
    }[kind], kind === 'pieton' && inIt.length ? `Le piéton est dans le volume de ${names(inIt)} : changez de point de vue.` : '',
    !inIt.length && over.length ? `Le haut de ${names(list().filter((c) => over.includes(c.id!)))} sort de l’image : reculez le point de vue.` : '',
    again.length && !wait ? `Non récupéré : ${again.join(', ')}.` : '', lost.length ? `Non récupéré : ${lost.join(', ')} ; fermez l’atelier puis ouvrez-le de nouveau.` : ''].filter(Boolean).join(' ');
  }

  // --- where the pedestrian stands -------------------------------------------
  async function drawPlace(): Promise<void> {
    const mine = ++run;
    giveBack();
    const around = await o.around();
    if (mine !== run || !on || !placing) return;
    if (!around) return sayFrame('Voisins et terrain en cours de chargement…');
    stand();
    const wide = frameOf(o.parcel, 60);
    const open = shelf.card(shelf.open);
    clear(plan);
    const box = el('div', { class: 'et-map', tabindex: 0, role: 'application', 'aria-label': 'Plan : touchez l’endroit où se tient le piéton, glissez vers ce qu’il regarde. Au clavier : flèches pour marcher, Maj et flèches pour tourner.' });
    box.innerHTML = planPictures(around, wide)(o.shown(open!.drawn)).replace('</svg>', '<g class="et-eye"></g></svg>');
    const g = box.querySelector('.et-eye')!;
    const told = el('p', { class: 'srcline', role: 'status' }, 'Touchez l’endroit où se tient le piéton, puis glissez vers ce qu’il regarde. Sans glisser, il regarde la parcelle.');
    const put = (e: Eye) => { g.innerHTML = eyeMark(e, wide, look(e).half); };
    const settle = (e: Eye) => {
      if (Math.abs(e.at[0]) > 180 || Math.abs(e.at[1]) > 180) told.textContent = 'Trop loin de la parcelle.';
      else if (under(e.at, o.walls())) told.textContent = 'Dans un bâtiment : choisissez la rue, une cour ou un jardin.';
      else { eye = e; settled = true; o.eye.keep(e); told.textContent = 'Point de vue enregistré avec le projet.'; }
      put(eye!);
    };
    const at = (e: PointerEvent): Pt => {
      const b = box.querySelector('svg')!.getBoundingClientRect();
      const [u, v] = [(e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height];
      const [x, y] = turned() ? [1 - u, 1 - v] : [u, v];
      return [wide.x + x * wide.w, wide.y + wide.h - y * wide.h];
    };
    let from: { id: number; at: Pt } | null = null;
    box.addEventListener('pointerdown', (e) => { if (from || !e.isPrimary || e.button) return; from = { id: e.pointerId, at: at(e) }; box.setPointerCapture(e.pointerId); put(eyeFrom(from.at, from.at, middle)); });
    box.addEventListener('pointermove', (e) => { if (from?.id === e.pointerId) put(eyeFrom(from.at, at(e), middle)); });
    box.addEventListener('pointerup', (e) => { if (from?.id !== e.pointerId) return; const s = from.at; from = null; settle(eyeFrom(s, at(e), middle)); });
    box.addEventListener('pointercancel', () => { from = null; put(eye!); });
    box.addEventListener('keydown', (e) => {
      const way = { ArrowUp: [0, 1], ArrowDown: [0, -1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] }[e.key];
      if (!way || !eye) return;
      e.preventDefault();
      const { at: p, to } = eye;
      if (e.shiftKey) {
        const [a, r] = [Math.atan2(to[1] - p[1], to[0] - p[0]) - (way[0] * 5 * Math.PI) / 180, Math.hypot(to[0] - p[0], to[1] - p[1])];
        settle({ at: p, to: [p[0] + r * Math.cos(a), p[1] + r * Math.sin(a)] });
      } else {
        const s = turned() ? -1 : 1; // an arrow walks the way it points on the screen
        settle(eyeFrom([p[0] + s * way[0], p[1] + s * way[1]], to, middle));
      }
    });
    plan.append(told, box);
    view = '';
    toStart();
    put(eye!);
    sayFrame();
  }

  // --- drawing the wall ------------------------------------------------------
  let made = '';
  function drawCards(): void {
    const l = list();
    pair = pair.filter((id) => l.some((c) => c.id === id));
    // A card stays the same one while the list does: a press must end where it began.
    const next = JSON.stringify(l.map((c) => [c.id, c.from]));
    if (next !== made) cards.replaceChildren(...l.map((c) => el('article', { class: 'et-card', 'data-id': String(c.id) },
      el('button', { class: 'et-pick', type: 'button', onclick: () => pick(c.id!), ondblclick: () => { if (shelf.open === c.id) o.work(); } },
        el('span', { class: 'et-picture' }, el('img', { alt: '', draggable: 'false', hidden: true })),
        el('span', { class: 'et-name' }), el('b', { class: 'et-kept', hidden: true }, 'Retenue'), el('small', { class: 'muted et-from' }, originOf(c)), el('span', { class: 'mono' }), el('span', { class: 'et-idea' })),
      el('label', { class: 'et-two' }, el('input', { type: 'checkbox', onchange: (e) => {
        pair = (e.currentTarget as HTMLInputElement).checked ? [...pair, c.id!].slice(-2) : pair.filter((x) => x !== c.id);
        draw();
      } }), 'Comparer'))));
    made = next;
    const put = (at: Element, text: string) => { if (at.textContent !== text) at.textContent = text; };
    for (const c of l) {
      const card = cards.querySelector(`[data-id="${c.id}"]`)!;
      const [pickIt, two] = [card.querySelector('.et-pick')!, card.querySelector<HTMLInputElement>('input')!];
      put(pickIt.querySelector('.et-name')!, called(c));
      put(pickIt.querySelector('.mono')!, figures(c.drawn));
      put(pickIt.querySelector('.et-idea')!, proposal(c.id)?.idea ?? '');
      pickIt.querySelector<HTMLElement>('.et-kept')!.hidden = shelf.judged()?.choice?.id !== c.id;
      card.classList.toggle('on', c.id === shelf.open);
      pickIt.setAttribute('aria-pressed', String(c.id === shelf.open));
      two.checked = pair.includes(c.id!);
      two.setAttribute('aria-label', `Comparer ${called(c)}`);
    }
  }
  function pick(id: number): void { if (id !== shelf.open) go(() => shelf.show(id)); }
  function drawPanel(): void {
    const p = proposal(shelf.open);
    about.hidden = !p;
    const held = model.busy();
    const full = held || !!shelf.closed || list().length >= MAX_PROPOSALS;
    blank.disabled = full;
    const inBin = JSON.stringify(shelf.bin().map((x) => [x.id, x.name]));
    if (inBin !== binned) {
      binned = inBin;
      const bin = binBox(shelf, say, rest.querySelector<HTMLDetailsElement>('.vw-bin')?.open);
      rest.replaceChildren(...(bin ? [bin] : []));
    }
    if (p) {
      title.textContent = called(p);
      facts.textContent = figures(p, true);
      if (document.activeElement !== name || owner !== p.id) name.value = p.name;
      for (const w of words) if (document.activeElement !== w.box || owner !== p.id) w.box.value = p[w.key] ?? '';
      if (owner !== p.id || !removing) away.replaceChildren(removing = deliberate(el('button', { class: 'btn', type: 'button' }, `Supprimer ${p.id}`), `Mettre la proposition ${p.id} à la corbeille`, () => {
        const next = list().filter((c) => c.id !== p.id).at(-1)?.id;
        if (go(() => shelf.remove(p.id), 'À la corbeille du projet : vous pouvez la reprendre.') && next) shelf.show(next);
      }));
      removing.disabled = held;
      copy.disabled = full;
      owner = p.id;
      judge.draw(p, held);
    } else owner = null;
  }
  function draw(): void {
    if (!on) return;
    const l = list();
    [...kinds, figuresOn].forEach((b, i) => { const it = board ? b === figuresOn : KINDS[i]?.[0] === kind; b.classList.toggle('on', it); b.setAttribute('aria-pressed', String(it)); });
    drawCards();
    drawPanel();
    compare.textContent = `Comparer (${pair.length})`;
    compare.disabled = pair.length !== 2 || model.busy();
    adjust.hidden = board || kind === 'plan' || !l.length;
    reckon.hidden = !board;
    days.hidden = (!board && kind === 'coupe') || placing;
    dates.forEach((b, i) => { const it = o.day().slice(5) === DATES[i][1]; b.classList.toggle('on', it); b.setAttribute('aria-pressed', String(it)); });
    adjust.textContent = kind === 'coupe' ? 'Déplacer la ligne' : placing ? 'Voir les propositions' : 'Changer de point de vue';
    line.hidden = !l.length;
    placing &&= kind === 'pieton' && !!l.length;
    plan.hidden = !placing;
    cards.hidden = board || placing || !l.length;
    table.root.hidden = !board || !l.length;
    first.hidden = !!l.length;
    if (!l.length) {
      const drawnHere = !!shelf.card(null)!.drawn.blocks.length;
      first.replaceChildren(el('h2', {}, 'Essayer plusieurs formes avant d’en développer une'),
        el('p', {}, 'Chaque proposition est gardée avec le projet. Vous les voyez ici côte à côte : même cadre, même échelle, même heure.'),
        shelf.closed ? el('p', { class: 'srcline' }, shelf.closed) : el('div', { class: 'actions' },
          el('button', { class: 'btn primary', type: 'button', onclick: () => { if (go(() => shelf.add('empty'))) o.work(); } }, 'Partir du terrain vide'),
          drawnHere ? el('button', { class: 'btn', type: 'button', onclick: () => go(() => shelf.add('copy', null), 'Copie du dessin de « Volume », qui reste comme il est.') }, 'Partir du dessin de « Volume »') : null));
    }
    if (board && l.length) { run++; giveBack(); drawBoard(l); } else if (placing) void drawPlace();
    else if (l.length) void paint();
    toStart();
    tidy();
  }
  function drawBoard(l: Card[]): void {
    const [day, going, wait] = [o.day(), suns.going(), o.suns.site() === null];
    const [left, on] = [suns.missing(day), new Date(`${day}T12:00`).toLocaleDateString('fr-FR')];
    const due = left.length;
    // There is a figure for each, but some of what it counts did not come.
    const holes = [...new Set(left.map((p) => { const t = suns.of(p.id, p.drawn, day); return t && !t.old ? t.gaps : ''; }))];
    const partial = due > 0 && !holes.includes('');
    reckon.textContent = !going && partial ? 'Recalculer le soleil' : going ? 'Arrêter' : due && due < l.length ? `Calculer le soleil (${due})` : 'Calculer le soleil pour toutes';
    reckon.classList.toggle('primary', !going && !!due);
    reckon.disabled = !going && (!due || wait);
    retry.hidden = true;
    frameNote.textContent = [
      going ? `Soleil du ${new Date(`${going.day}T12:00`).toLocaleDateString('fr-FR')} : ${going.done} sur ${going.of}…` : wait ? 'Voisins et toits en cours de chargement : le soleil se calcule ensuite.' : partial ? `Soleil du ${on} : calculé, mais il manque ${holes.join(', ')}. Recalculez plus tard.` : due ? `Soleil du ${on} : ${due === 1 ? 'une proposition' : `${due} propositions`} à calculer.` : `Soleil du ${on} : à jour pour toutes.`,
      suns.said(),
    ].filter(Boolean).join(' ');
    const tell = going ? 'Calcul du soleil en cours.' : frameNote.textContent;
    if (heard.textContent !== tell) heard.textContent = tell;
    table.draw(l, shelf.open, day);
  }
  let asked = false;
  /** Once an image, whatever changed. */
  const later = () => { if (on && !asked) { asked = true; requestAnimationFrame(() => { asked = false; draw(); }); } };
  /** Site, date or hour: the slider of the hours goes faster than twelve drawings. */
  let slow = 0;
  const refresh = () => {
    if (!on || placing) return;
    if (!board) for (const c of list()) show(c); // those of another hour fade at once
    clearTimeout(slow); slow = window.setTimeout(draw, 180);
  };
  const stops = [model.subscribe(later), shelf.subscribe(later)];

  return {
    root, tools, panel, refresh, flush, suns, turn,
    on: () => on,
    open(): void {
      if (on) { placing = false; return draw(); }
      // « Études » comes back to its own proposal.
      if (shelf.open === null && list().length) { o.leaving(); say(shelf.show(shelf.last ?? list()[0].id)); }
      on = true;
      root.hidden = false;
      o.turned(true);
      draw();
    },
    close(): void {
      if (!on) return;
      flush();
      on = placing = false;
      run++;
      giveBack();
      root.hidden = true;
      o.turned(false);
    },
    dispose(): void {
      flush();
      suns.stop();
      on = false;
      run++;
      giveBack();
      clearTimeout(slow);
      for (const f of stops) f();
      mode.disconnect();
      for (const p of pictures.values()) URL.revokeObjectURL(p.url);
    },
  };
}
