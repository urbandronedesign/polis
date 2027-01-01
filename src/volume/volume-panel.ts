/** The volumes in the workshop's list and panel: their figures, their exact measures, what is done to one as a whole. */

import { deliberate } from '../ui/deliberate';
import { clear, el } from '../ui/dom';
import { type Block, areaOf, byId, floorsOf, isolate, lowOf, outsideOf, remove, resize, ringsOf, setRing, standsAt, summitOf, tangled, topOf } from './blocks';
import { togglePick } from './commands';
import type { Pt } from './frame';
import { MAX_LEVELS, type createModel, eavesOf, floorAreaOf, footprintOf, heightOf, oneBlock, testLevels } from './model';
import { idsOf } from './ops';
import { PITCH_NOTE, pitchText } from './pitch';
import { OUT_M2 } from './refs';
import { gapsOf, testAsks, wordsOf } from './recul';
import type { ReculPlu } from './recul-panel';
import { simple } from './shaped';
import { edge, setWallLength, startOutline, stepWall } from './shape';
import { trialOn } from './trials';

export const n = (v: number, d = 2) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
/** One line of the panel: a name and its value. */
export const fact = (k: string, v: string) => el('div', { class: 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));

export interface VolumeHost {
  model: ReturnType<typeof createModel>;
  parcel: Pt[];
  land: Pt[][];
  /** « Plusieurs » is on: a click adds a volume to the choice. */
  many(): boolean;
  /** Shows the details of the volume. */
  go(): void;
  /** Why a change was refused. */
  say(text: string): void;
  drawn(): void;
  /** The level of the lowest floor is set in « Terrain ». */
  levelElsewhere(): boolean;
  /** The confirmed setbacks, drawn in place of the exercise. */
  plu: ReculPlu;
  /** What a volume stands on, when they are at several levels. */
  footing(b: Block): string | null;
}

export function createVolumePanel(o: VolumeHost) {
  const { model, parcel } = o;
  const openLists = { floors: true, walls: false };

  const field = (label: string, value: string, attrs: Record<string, string | number>, apply: (v: number) => boolean, unit = 'm') => {
    const id = `vw-${label.replace(/\W+/g, '-')}`;
    const input = el('input', {
      id, class: 'inp mono', type: 'number', value, ...attrs,
      onchange: () => { if (!apply(Number(input.value))) draw(); },
    });
    return el('div', { class: 'vw-field' }, el('label', { for: id }, label), input, el('span', { class: 'muted' }, unit));
  };

  const projectBox = el('section', {});
  const volumeRows = el('div', {});
  const restBox = el('section', {});

  function draw(): void {
    const p = model.project;
    const outside = outsideOf(p.blocks, o.land);
    const floors = floorsOf(p.blocks);
    const picked = model.selected ? byId(p.blocks, model.selected.block) : p.blocks.length === 1 ? p.blocks[0] : undefined;
    const stepped = p.blocks.some((b) => b.ground);
    const foot = stepped && picked ? standsAt(p.blocks).get(picked.id) : undefined;
    clear(projectBox);
    clear(restBox);
    projectBox.append(
      el('h2', {}, picked && p.blocks.length > 1 ? `Volume ${p.blocks.indexOf(picked) + 1}` : 'Bâtiment dessiné'),
      el('p', { class: 'srcline' }, 'Volume non vérifié au PLU'),
      ...(picked ? [blockTop(picked)] : []),
      ...(p.blocks.some((b) => b.roof) ? [fact('Hauteur au point le plus haut', `${n(heightOf(p))} m`), fact('Haut des murs (égout)', `${n(eavesOf(p))} m`)] : [fact('Hauteur', `${n(heightOf(p))} m`)]),
      ...(stepped ? [
        ...(picked && foot !== undefined && p.blocks.length > 1 ? [fact('Ce volume, depuis son sol', `${n(summitOf(picked) - foot)} m`)] : []),
        el('p', { class: 'srcline' }, `Hauteur du bâtiment : depuis la plateforme la plus basse, à ${n(p.baseZ + lowOf(p.blocks))} m NGF. Un règlement peut la compter autrement.`),
      ] : []),
      fact('Emprise dessinée', `${n(footprintOf(p), 1)} m²`),
      fact('Somme des planchers', `${n(floorAreaOf(p), 1)} m²`),
      el('p', { class: 'srcline' }, 'Surfaces brutes du dessin : ce n’est ni la surface de plancher réglementaire, ni une capacité.'),
    );
    if (!p.blocks.length) projectBox.append(el('p', { class: 'srcline' }, 'Aucun volume. Choisissez Rectangle ou Polygone en haut et dessinez un premier étage sur le sol.'));
    if (outside > OUT_M2) projectBox.append(el('p', { class: 'vw-alert' }, `Le bâtiment dépasse la parcelle cadastrale de ${n(outside, 1)} m².`));
    if (tangled(p.blocks)) projectBox.append(el('p', { class: 'vw-alert' }, 'Deux volumes se traversent avec des planchers à des hauteurs différentes : leur partie commune compte deux fois dans la somme.'));

    const floorList = el('details', { class: 'rule', open: openLists.floors, ontoggle: (e) => { openLists.floors = (e.target as HTMLDetailsElement).open; } },
      el('summary', {}, el('span', {}, `Étages (${floors.length})`)));
    for (const f of [...floors].reverse()) floorList.append(fact(f.name, `${n(f.area, 1)} m²`));
    restBox.append(floorList);

    const chosen = idsOf(model.selected);
    const held = document.activeElement instanceof HTMLElement && volumeRows.contains(document.activeElement) ? document.activeElement.dataset.id : undefined;
    volumeRows.replaceChildren(...(p.blocks.length ? p.blocks.map((b, i) => el('button', {
      class: 'it', type: 'button', 'data-id': String(b.id), 'aria-pressed': String(chosen.includes(b.id)), title: '« Plusieurs », ou Maj + clic : en choisir plusieurs', onclick: (e) => {
        o.go();
        if ((e as MouseEvent).shiftKey || o.many()) togglePick(model, b.id);
        else model.select({ block: b.id });
      },
    }, el('span', {}, `Volume ${i + 1}`), el('small', {}, `${b.levels} niveau${b.levels > 1 ? 'x' : ''}, ${o.footing(b) ?? `${n(b.from, 1)} à ${n(b.shape ? summitOf(b) : topOf(b), 1)} m`}`), el('span', { class: 'n' }, b.shape ? 'forme' : `${n(areaOf(b), 1)} m²`)))
      : [el('button', { class: 'it', type: 'button', 'data-id': 'none', 'aria-pressed': 'true', onclick: () => o.go() }, el('span', {}, 'Aucun volume'), el('small', {}, 'à dessiner'))]));
    if (held) volumeRows.querySelector<HTMLElement>(`[data-id="${held}"]`)?.focus();
    if (p.blocks.length > 1 && !picked) projectBox.append(el('p', { class: 'srcline' }, 'Choisissez un volume pour le régler au centimètre.'));
    if (picked) restBox.append(blockRest(picked));
    restBox.append(
      ...(o.levelElsewhere() ? [] : [field('Sol fini (NGF)', p.baseZ.toFixed(2), { step: 0.05 }, (v) => {
        const ok = Number.isFinite(v) && v > -50 && v < 4000;
        if (ok) model.edit({ baseZ: v });
        return ok;
      })]),
      el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn', disabled: model.busy() }, 'Repartir d’un rectangle'), 'Remplacer tout le dessin par un rectangle', () => model.edit({ blocks: oneBlock(startOutline(parcel), 4, 3) })),
        deliberate(el('button', { class: 'btn', disabled: !p.blocks.length || model.busy() }, 'Tout effacer'), 'Effacer tous les volumes', () => model.edit({ blocks: [] }))));

    const shownTest = p.testRule && !o.plu.asks();
    const tests = testLevels(p, parcel);
    const test = el('details', { class: 'rule' }, el('summary', {}, el('span', {}, 'Cas d’essai de recul'), el('span', { class: 'rstatus' }, shownTest ? 'affiché' : 'masqué')));
    test.open = shownTest;
    test.append(
      el('p', { class: 'srcline' }, 'L ≥ H/2, minimum 3 m. Règle inventée pour tester l’outil : ce n’est pas le PLU de cette parcelle.'),
      el('button', { class: 'btn', onclick: () => { const on = shownTest; if (!on) o.plu.giveWay(); if (p.testRule === on) model.edit({ testRule: !on }); } }, shownTest ? 'Masquer' : 'Afficher'),
    );
    if (shownTest && !p.testSides.length) test.append(el('p', { class: 'srcline' }, 'Cliquez une limite de la parcelle sur le plan pour y appliquer le recul.'));
    if (tests.length && stepped) test.append(el('p', { class: 'srcline' }, 'H compté depuis la plateforme la plus basse. Un règlement peut partir du terrain naturel, parfois plus bas.'));
    if (trialOn('recul')) {
      const gaps = o.plu.asks() ? [] : gapsOf(p.blocks, parcel, testAsks(p, parcel));
      for (const g of gaps) {
        const w = wordsOf(g);
        test.append(fact(`Limite de ${n(edge(parcel, g.side).len, 1)} m`, w.short), el('p', { class: 'srcline' }, w.long));
      }
      if (gaps.length) test.append(el('p', { class: 'srcline' }, `Le tracé du cadastre n’est précis qu’à 1 à 3 m près : un petit écart ne prouve rien.${p.blocks.some((b) => b.roof) ? ' Un toit en pente n’est pas compté au-dessus de l’égout.' : ''}`));
    } else for (const t of tests) test.append(fact(`${t.name} · recul ${n(t.setback)} m`, t.excess > 0.05 ? `dépasse de ${n(t.excess, 1)} m²` : 'tient dans l’essai'));
    const brush = document.activeElement instanceof HTMLElement ? document.activeElement.dataset.brush : undefined;
    restBox.append(test, o.plu.section() ?? '');
    if (brush) restBox.querySelector<HTMLElement>(`[data-brush="${brush}"]`)?.focus();

    o.drawn();
  }

  const apply = (blocks: Block[] | null) => {
    if (!blocks) return false;
    const done = model.edit({ blocks });
    if (!done) o.say(model.why());
    return done;
  };
  const now = () => model.project.blocks;
  /** Exact values of one volume. */
  function blockTop(b: Block): HTMLElement {
    const box = el('div', {});
    box.append(
      field('Niveaux', String(b.levels), { min: 1, max: MAX_LEVELS, step: 1 }, (v) => apply(resize(now(), b.id, { levels: v })), ''),
      field('Hauteur d’étage', b.floorH.toFixed(2), { min: 2, max: 8, step: 0.05 }, (v) => apply(resize(now(), b.id, { floorH: v }))),
      fact('Surface d’un étage', `${n(areaOf(b), 1)} m²`));
    if (b.shape) {
      box.replaceChildren(
        fact('Forme', `libre, ${b.levels} niveau${b.levels > 1 ? 'x' : ''}`),
        el('p', { class: 'srcline' }, 'Déplacez-la, tournez-la ou étirez-la en entier ; « Forme » (Tab) la modifie. Les surfaces comptent les étages coupés dans la forme, pas ce qui dépasse le dernier.'),
        el('div', { class: 'actions' }, el('button', { class: 'btn', disabled: model.busy(), title: 'Reprend les étages droits. « Annuler » rend la forme.', onclick: () => apply(now().map((k) => (k.id === b.id ? simple(k) : k))) }, 'Revenir au volume simple')));
    }
    const slope = pitchText(b);
    if (slope) box.append(fact('Toit', slope), el('p', { class: 'srcline' }, PITCH_NOTE));
    return box;
  }
  /** Its walls, and what is done to it as a whole. */
  function blockRest(b: Block): HTMLElement {
    const box = el('div', {});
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
    if (b.shape) return el('div', { class: 'actions' }, el('button', { class: 'btn', title: 'Suppr', disabled: model.busy(), onclick: () => apply(remove(now(), b.id)) }, 'Supprimer ce volume'));
    box.append(walls, el('div', { class: 'actions' },
      el('button', { class: 'btn', disabled: w === undefined, onclick: () => {
        const next = w === undefined ? null : stepWall(ringsOf(b)[ring], w);
        if (!apply(next && setRing(now(), b.id, ring, next))) alert('Ce mur est trop court ou le bâtiment trop étroit pour un décroché de 2 m.');
      } }, w === undefined ? 'Décroché : choisissez un mur' : `Décroché sur le mur ${ring ? `${ring}.` : ''}${w + 1}`),
      b.levels > 1 ? el('button', { class: 'btn', title: 'Pour lui donner sa propre hauteur ou sa propre forme', onclick: () => {
        apply(isolate(now(), b.id, b.levels - 1));
      } }, 'Séparer le dernier étage') : null,
      el('button', { class: 'btn', title: 'Suppr', disabled: model.busy(), onclick: () => apply(remove(now(), b.id)) }, 'Supprimer ce volume')));
    return box;
  }

  /** Highlights without rebuilding the panel, so the focused field keeps its focus. */
  let quiet = false;
  function markWall(block: number, ring: number, wall: number): void {
    quiet = true;
    model.select({ block, ring, wall });
    quiet = false;
    restBox.querySelectorAll<HTMLElement>('[data-wall]').forEach((f) => f.classList.toggle('on', f.dataset.wall === `${ring}/${wall}`));
  }

  return {
    /** Figures and main measures; the rest; the volumes in the list. */
    top: projectBox, rest: restBox, rows: volumeRows, draw,
    /** A wall is being marked: the panel must not be rebuilt, its field has the focus. */
    quiet: () => quiet,
  };
}
