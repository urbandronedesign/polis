/** « La forme du quartier » (Volume step): the block of the parcel among its neighbours, counted, charted, and the project set among them. */

import { inkOf } from '../../volume/scene3d';
import { clear, el } from '../../ui/dom';
import { floorsOf, coverOf } from '../../volume/blocks';
import type { CreateAnalysis } from '../contract';
import { apart, APART, cover, doubtful, intensity, partial, storeys, withProject, type Around, type Block, type Figures } from './blocks';
import { blockPlan, fr, matrix, matrixKey, ONPAPER, pct, SCREEN } from './draw';
import { AROUND as HALF, loadDrawn, loadPlots, loadTown, why } from './load';
import { keepProof } from './proof';
import { createOverlay } from './overlay';
import { block, button, chart, notes, onTap, outputs, sheetSvg, stepper, table, withPictureKey } from './parts';
import { middle } from './profiles';
import type { Answer, Ask } from './worker';

/** Colour of what is picked, as in the other themes of the model. */
const PICKED = '#ffd23f';
const LAW = 'La densité des voisins n’est pas un droit à construire. Ces chiffres décrivent le tissu existant : ni une règle, ni ce que la parcelle permet. Le COS a été supprimé des PLU par la loi ALUR (2014).';
const KEYS: Record<string, string> = {
  carre: `<rect x="2" y="2" width="12" height="12" fill="${SCREEN.accent}"/>`, rond: `<circle cx="8" cy="8" r="5" fill="${SCREEN.fill}" stroke="${SCREEN.ink}" stroke-width="1.2"/>`,
  barre: `<path d="M3 2h10M3 14h10M8 2V14" fill="none" stroke="${SCREEN.ink}" stroke-width="1.6"/>`,
  losange: `<path d="M8 1L15 8L8 15L1 8Z" fill="${SCREEN.ground}" stroke="${SCREEN.accent}" stroke-width="2"/>`,
  tirets: `<circle cx="8" cy="8" r="5" fill="${SCREEN.ground}" stroke="${SCREEN.ink}" stroke-width="1.2" stroke-dasharray="2 1.5"/>`,
};

export const createForm: CreateAnalysis = (o) => {
  const root = el('section', { class: 'fx' });
  const layer = createOverlay(o.stage);
  let state: { is: 'off' } | { is: 'busy' } | { is: 'failed'; text: string } | { is: 'on'; around: Around; buildings: Awaited<ReturnType<typeof loadTown>>['buildings']; at: Date; drawn: boolean } = { is: 'off' };
  let picked: number | null = null;
  let run = 0;
  let worker: Worker | null = null;
  const place = o.dossier.parcel.id;

  /** The own block with the volumes drawn; null when nothing is drawn or the block could not be measured. */
  function after(a: Around): { f: Figures; kept: boolean } | null {
    const now = o.now();
    if (!a.own || a.own.cut || !now.blocks.length || !now.site || state.is !== 'on') return null;
    const mine = new Set(now.site.neighbours.filter((n) => n.onParcel).map((n) => n.id));
    const gone = now.showExisting ? [] : state.buildings.filter((b) => b.id && mine.has(b.id));
    return { f: withProject(a.own, { cover: coverOf(now.blocks), floors: floorsOf(now.blocks).reduce((s, f) => s + f.area, 0) }, gone, a.storey.m), kept: now.showExisting && mine.size > 0 };
  }

  /** Something is drawn, but which buildings it replaces is not known yet. */
  const early = (a: Around): string[] => (a.own && !a.own.cut && o.now().blocks.length && !o.now().site ? ['Projet pas encore compté : la maquette n’a pas reçu les bâtiments de la parcelle.'] : []);

  const count = (args: Ask) => new Promise<Around>((done, fail) => {
    const w = worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
    w.onmessage = (e: MessageEvent<Answer>) => { w.terminate(); if (e.data.ok) done(e.data.around); else fail(new Error(e.data.error)); };
    w.onerror = () => { w.terminate(); fail(new Error('le calcul s’est arrêté')); };
    w.postMessage(args);
  });

  async function start(): Promise<void> {
    const mine = ++run;
    o.onStart();
    state = { is: 'busy' };
    draw();
    try {
      const [plots, town, drawn] = await Promise.all([loadPlots(o.frame, HALF).catch((e) => { throw new Error(`parcelles : ${why(e)}`); }), loadTown(o.frame), loadDrawn(o.frame).catch(() => null)]);
      if (mine !== run) return;
      const around = await count([o.parcel, plots, town.buildings, HALF, drawn]);
      if (mine !== run) return;
      state = { is: 'on', around, buildings: town.buildings, at: town.at, drawn: !!drawn };
      tellProof(around, town.at);
      picked = around.own?.id ?? around.blocks[0]?.id ?? null;
    } catch (e) {
      if (mine !== run) return;
      state = { is: 'failed', text: why(e) };
    }
    draw();
  }
  function stop(): void {
    run++;
    worker?.terminate();
    if (state.is === 'off') return;
    state = { is: 'off' };
    layer.clear();
    draw();
  }
  /** Handed to the synthesis and the document: only what is not in doubt. */
  function tellProof(a: Around, at: Date): void {
    const b = a.own;
    const said = b && !b.cut && b.now.cover > 0 && !apart(b) ? [
      `${pct(cover(b.now))} du sol des parcelles couvert par des bâtiments`,
      ...(doubtful(b.now) || partial(b) ? [] : [`${fr(storeys(b.now) ?? 0, 1)} niveaux en moyenne`, `environ ${fr(intensity(b.now), 1)} m² de planchers par m² de terrain`]),
    ] : [];
    keepProof(place, 'forme', said.length ? [{
      id: 'forme-ilot', title: 'La forme du quartier', text: `L’îlot de la parcelle a aujourd’hui ${said.join(', ')}. Cela décrit l’existant, pas un droit à construire.`,
      kind: 'calcul', source: 'Calcul de Polis d’après le cadastre et la BD TOPO de l’IGN', date: at.toLocaleDateString('fr-FR'),
    }] : []);
  }
  function pick(id: number | null): void {
    if (id === null) return;
    picked = id;
    draw();
  }

  function show(a: Around): void {
    const accent = inkOf('--accent');
    layer.set(o.now().site, a.blocks.flatMap((b) => {
      const on = b.id === picked;
      return [b.ring, ...b.holes].flatMap((pts) => [
        ...(on ? [{ pts, closed: true, color: '#1c1b16', width: 2.6 }] : []),
        { pts, closed: true, color: on ? PICKED : b.own ? accent : '#615c4d', width: on ? 1.7 : b.own ? 1.6 : 0.7 },
      ]);
    }));
  }

  const near = (a: Around) => a.blocks.filter((b) => !b.own && !b.cut && b.now.cover > 0);
  const name = (b: Block) => (b.own ? 'Votre îlot' : `Îlot ${b.id}`);
  const between = (f: Figures): string => `${fr(f.low / f.area, 1)} à ${fr(f.high / f.area, 1)}`;
  const amount = (f: Figures): string => (doubtful(f) ? `de ${between(f)}` : fr(intensity(f), 1));
  const levels = (f: Figures): string => (doubtful(f) ? `de ${fr(f.low / f.cover, 1)} à ${fr(f.high / f.cover, 1)}` : fr(storeys(f) ?? 0, 1));
  const some = (l: Block[]) => (l.length === 1 ? `L’îlot ${l[0].id}` : `Les îlots ${l.slice(0, -1).map((x) => x.id).join(', ')} et ${l[l.length - 1].id}`);
  /** What cannot be relied on, block by block. */
  function doubts(a: Around): string[] {
    const [odd, off, gaps] = [near(a).filter((x) => doubtful(x.now)), near(a).filter(apart), near(a).filter(partial)];
    return [
      ...(gaps.length ? [`${some(gaps)} : plus d’un dixième du sol bâti n’a ni hauteur ni niveaux connus. Planchers et niveaux y sont sous-estimés ; hors de leur médiane.`] : []),
      ...(odd.length ? [`${some(odd)} ${odd.length > 1 ? 'ont' : 'a'} des bâtiments dont les niveaux déclarés ne vont pas avec la hauteur (par exemple 1 niveau pour 18 m). ${odd.length > 1 ? 'Ils sont dessinés' : 'Il est dessiné'} en barre, entre les deux comptes, et hors de la médiane des planchers et des niveaux.`] : []),
      ...(off.length ? [`${some(off)} : la BD TOPO et le cadastre diffèrent de plus de ${fr(APART * 100)} points sur le sol couvert (${off.map((x) => `${pct(cover(x.now))} contre ${pct(x.cadastre![0])}`).join(' ; ')}). À vérifier sur place ; hors de la médiane du sol couvert.`] : []),
    ];
  }
  const least = (b: Block): string => (partial(b) ? 'au moins ' : '');
  /** The same for the block of the parcel, on screen and on paper. */
  function ownDoubts(a: Around, kept: boolean): string[] {
    const b = a.own;
    if (!b || b.cut) return [];
    return [
      ...(doubtful(b.now) ? [`Le nombre de niveaux est douteux : dans votre îlot, ${b.odd} bâtiment${b.odd > 1 ? 's ont' : ' a'} des niveaux déclarés qui ne vont pas avec ${b.odd > 1 ? 'leur' : 'sa'} hauteur. Comptez les étages sur place.`] : []),
      ...(partial(b) ? [`Dans votre îlot, ${pct(b.unknown)} du sol bâti n’a ni hauteur ni niveaux connus : planchers et niveaux sont des minimums.`] : []),
      ...(apart(b) ? [`Sol couvert de votre îlot à vérifier : ${pct(cover(b.now))} d’après la BD TOPO, ${pct(b.cadastre![0])} d’après le cadastre.`] : []),
      ...(kept ? ['Les bâtiments actuels de la parcelle sont encore comptés avec le projet : masquez-les pour comparer.'] : []),
    ];
  }
  /** Floors per m² counted with the declared storeys, and with the heights alone. */
  const ways = (b: Block): [number, number] => [Math.min(b.now.floors, b.now.byHeight) / b.now.area, Math.max(b.now.floors, b.now.byHeight) / b.now.area];
  const twoWays = (b: Block): boolean => ways(b)[1] - ways(b)[0] > 0.15;
  /** What is said of a block, beside the median of the others. */
  function rows(b: Block, others: Block[]): [string, string, string][] {
    const med = (f: (x: Block) => number | null, list = others) => middle(list.map(f).filter((v): v is number => v !== null));
    const say = (v: number | null, w: (v: number) => string) => (v === null ? '—' : w(v));
    const n = b.sides.one + b.sides.two + b.sides.none;
    const joined = (x: Block) => { const t = x.sides.one + x.sides.two + x.sides.none; return t ? (x.sides.one + x.sides.two) / t : null; };
    const [lo, hi] = ways(b);
    const party = (x: Block) => { const t = x.limits.both + x.limits.one + x.limits.none; return t >= 5 ? x.limits.both / t : null; };
    /** Those whose storeys can be believed. */
    const firm = others.filter((x) => !doubtful(x.now) && !partial(x));
    const flat = others.filter((x) => !apart(x));
    const odd = doubtful(b.now);
    return [
      ['Sol couvert par les bâtiments', pct(cover(b.now)), say(med((x) => cover(x.now), flat), pct)],
      ...(apart(b) ? [['  d’après le cadastre', pct(b.cadastre![0]), ''] as [string, string, string]] : []),
      ['Sol non bâti des parcelles', pct(1 - Math.min(1, cover(b.now))), say(med((x) => 1 - Math.min(1, cover(x.now)), flat), pct)],
      ['Planchers par m² de terrain', least(b) + (odd ? between(b.now) : fr(intensity(b.now), 1)), say(med((x) => intensity(x.now), firm), (v) => fr(v, 1))],
      ...(!odd && twoWays(b) ? [['  selon la façon de compter', `${fr(lo, 1)} à ${fr(hi, 1)}`, ''] as [string, string, string]] : []),
      ['Niveaux en moyenne', odd ? `${least(b)}${fr(b.now.low / b.now.cover, 1)} à ${fr(b.now.high / b.now.cover, 1)}` : say(storeys(b.now), (v) => least(b) + fr(v, 1)), say(med((x) => storeys(x.now), firm), (v) => fr(v, 1))],
      ['Terrain de l’îlot', `${fr(b.now.area)} m²`, say(med((x) => x.now.area), (v) => `${fr(v)} m²`)],
      ['Parcelles', String(b.plots.count), say(med((x) => x.plots.count), (v) => fr(v))],
      ['Taille médiane d’une parcelle', `${fr(b.plots.median)} m²`, say(med((x) => x.plots.median), (v) => `${fr(v)} m²`)],
      ...(b.plots.count > 1 ? [['  de la plus petite à la plus grande', `${fr(b.plots.min)} à ${fr(b.plots.max)} m²`, ''] as [string, string, string]] : []),
      ['Bord de l’îlot : bâti sur la limite', pct(b.front.on), say(med((x) => x.front.on), pct)],
      ['  bâti en retrait (2 à 12 m)', pct(b.front.back), say(med((x) => x.front.back), pct)],
      ['  sans bâtiment', pct(b.front.none), say(med((x) => x.front.none), pct)],
      ['Parcelles bâties mitoyennes', n ? `${b.sides.one + b.sides.two} sur ${n}` : '—', say(med(joined), pct)],
      ...(n > 1 ? [['  collées à deux voisines ou plus', `${b.sides.two} sur ${n}`, ''] as [string, string, string]] : []),
      ['Limites bâties des deux côtés', say(party(b), pct), say(med(party), pct)],
    ];
  }
  function words(a: Around, b: Block): string[] {
    return [
      'Îlot : parcelles du cadastre qui se touchent, séparées des autres par les rues. Les surfaces sont celles des parcelles seules, rues non comptées (densité « nette »).',
      `Planchers : emprise de chaque bâtiment × nombre de niveaux. Niveaux : ceux des fichiers fonciers quand ils sont connus (${pct(b.declared)} des planchers de cet îlot), sinon hauteur à la gouttière ÷ ${fr(a.storey.m, 1)} m, ${a.storey.from ? `médiane des ${fr(a.storey.from)} bâtiments d’ici où les deux sont connus` : 'valeur courante, faute de bâtiments connus ici'}.${!doubtful(b.now) && twoWays(b) ? ' « Selon la façon de compter » : l’autre chiffre compte tout par la hauteur.' : ''} Moins de 2 m ou plus de 6 m par niveau déclaré : les deux comptes sont donnés, sans choisir (une halle peut n’avoir qu’un niveau). Murs compris ; combles et sous-sols non comptés.`,
      ...(b.unknown > 0.005 ? [`${pct(b.unknown)} de l’emprise n’a ni hauteur ni niveaux connus : couverte, mais sans planchers comptés.`] : []),
      'Bord bâti : un mur à moins de 2 m de la limite, mesuré tous les mètres. Mitoyen : bâti des deux côtés d’une même limite sur 3 m au moins ; rien ne dit que le mur est partagé en droit.',
      'Le sol non bâti ne dit pas s’il est public, planté ou en pleine terre.',
      ...(state.is === 'on' && !state.drawn ? ['Bâtiments du cadastre non récupérés : le sol couvert n’a pas pu être comparé.'] : []),
      ...(a.left ? [`${a.left} îlot${a.left > 1 ? 's' : ''} voisin${a.left > 1 ? 's' : ''} dépasse${a.left > 1 ? 'nt' : ''} la zone chargée (700 m de côté) : non compté${a.left > 1 ? 's' : ''}.`] : []),
      'Les îlots plus loin que 200 m ne sont que sur le plan : la maquette s’arrête là.',
    ];
  }
  const source = (at: Date) => `Sources : IGN, parcellaire express (cadastre) et BD TOPO, Licence Ouverte 2.0, reçus le ${at.toLocaleDateString('fr-FR')}. Calcul de Polis. Précision des contours : 1 à 3 m.`;

  function draw(): void {
    const focus = root.contains(document.activeElement) ? document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent : null;
    const open = !!root.querySelector<HTMLDetailsElement>('.fx-notes')?.open;
    clear(root);
    root.append(el('p', { class: 'eyebrow' }, 'La forme du quartier'));
    if (state.is === 'off') root.append(el('p', { class: 'srcline' }, 'L’îlot de la parcelle et ceux d’à côté : sol couvert, densité, taille des parcelles, bord de rue.'), button('Mesurer les îlots', () => void start()));
    if (state.is === 'busy') root.append(el('p', { class: 'srcline', role: 'status' }, 'Mesure des îlots… quelques secondes.'), button('Arrêter le calcul', stop));
    if (state.is === 'failed') root.append(el('div', { class: 'missing', role: 'status' }, `Îlots : non récupérés (${state.text}). `, button('Réessayer', () => void start())));
    if (state.is === 'on') board(state.around, state.at, open);
    if (focus) [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === focus)?.focus();
  }
  function board(a: Around, at: Date, open: boolean): void {
    if (!a.blocks.length) { root.append(el('p', { class: 'missing' }, 'Aucun îlot n’a pu être formé ici.'), button('Retirer de la maquette', stop)); return; }
    const p = after(a);
    const b = a.blocks.find((x) => x.id === picked) ?? a.blocks[0];
    const others = near(a);
    const list = a.blocks.filter((x) => !x.cut || x.own);
    const [W, H] = [340, 300];
    const m = matrix(a.blocks, a.own, p?.f ?? null, b.id, W, H, 1, SCREEN);
    const plan = blockPlan(a.blocks, shapes(), o.parcel, b.id, 340, 1, SCREEN);
    const holder = (x: { ring: [number, number][]; holes: [number, number][][] }, q: [number, number]) => within(q, x.ring) && !x.holes.some((h) => within(q, h));
    root.append(...[
      a.own?.cut ? el('p', { class: 'fx-warn' }, 'L’îlot de la parcelle est plus grand que la zone chargée : ses chiffres seraient faux, ils ne sont pas donnés.') : null,
      !a.own ? el('p', { class: 'fx-warn' }, 'La parcelle n’a pas été retrouvée dans un îlot du cadastre.') : null,
      a.own && !a.own.cut ? el('p', { class: 'fx-lead' }, `Votre îlot : ${pct(cover(a.own.now))} du sol couvert, ${least(a.own)}${levels(a.own.now)} niveaux en moyenne, ${least(a.own)}${amount(a.own.now)} m² de planchers par m² de terrain${p ? `. Avec le projet : ${pct(cover(p.f))}, ${least(a.own)}${levels(p.f)} niveaux, ${least(a.own)}${amount(p.f)} m²` : ''}.`) : null,
      ...[...early(a), ...ownDoubts(a, !!p?.kept)].map((x) => el('p', { class: 'fx-warn' }, x)),
      chart(`Sol couvert et densité de ${list.length} îlots. Les chiffres sont dans le tableau.`, W, H, m.svg, (x, y) => {
        const s = m.spots.map((q) => ({ q, d: Math.hypot(q.x - x, q.y - y) })).sort((u, v) => u.d - v.d)[0];
        if (s && s.d < 45) pick(s.q.id);
      }),
      el('p', { class: 'fx-law' }, LAW),
      el('ul', { class: 'fx-key' }, ...matrixKey(!!p, a.blocks.some((x) => !x.cut && doubtful(x.now)) || !!(p && doubtful(p.f)), a.blocks.some((x) => !x.cut && partial(x))).map(([k, label]) => { const li = el('li', {}, label); li.insertAdjacentHTML('afterbegin', `<svg width="16" height="16" aria-hidden="true">${KEYS[k]}</svg>`); return li; })),
      el('p', { class: 'srcline' }, 'Tirets : même nombre de niveaux en moyenne.'),
      ...doubts(a).map((x) => el('p', { class: 'srcline' }, x)),
      stepper('Îlot', name(b), (d) => { const i = list.findIndex((x) => x.id === b.id); pick(list[(i + d + list.length) % list.length].id); }),
      chart('Plan des îlots, numérotés du plus proche au plus éloigné.', 340, 340, plan.svg, (x, y) => { const q = plan.back([x, y]); pick(list.find((z) => holder(z, q))?.id ?? null); }),
      b.cut ? null : table([name(b), b.own ? 'Ici' : `Îlot ${b.id}`, `Autour (${others.filter((x) => x !== b).length})`], rows(b, others.filter((x) => x !== b)), `${name(b)} et la médiane des îlots voisins`),
      notes('Comment c’est compté', words(a, b)),
      el('p', { class: 'srcline' }, source(at)),
      outputs(`forme-du-quartier-${place}`, () => sheet(a, b, p?.f ?? null, at), root),
      button('Retirer de la maquette', stop),
    ].filter((x): x is HTMLElement => !!x));
    root.querySelector<HTMLDetailsElement>('.fx-notes')!.open = open;
    show(a);
  }
  const shapes = () => (state.is === 'on' ? state.buildings.flatMap((x) => x.polys) : []);

  function sheet(a: Around, b: Block, p: Figures | null, at: Date): string {
    const c = ONPAPER;
    const plan = blockPlan(a.blocks, shapes(), o.parcel, b.id, 150, 0.34, c);
    const m = matrix(a.blocks, a.own, p, b.id, 150, 132, 0.34, c);
    const others = near(a).filter((x) => x !== b);
    const all = b.cut ? [] : rows(b, others);
    const bars = a.blocks.some((x) => !x.cut && doubtful(x.now));
    const gaps = a.blocks.some((x) => !x.cut && partial(x));
    const gapY = (p ? 20.6 : 13.6) + (bars ? 7 : 0);
    const line = (y: number, r: string[], bold = false) => r.map((s, i) => `<text x="${[10, 92, 126][i]}" y="${y}" font-size="3.4" fill="${c.ink}"${bold ? ' font-weight="600"' : ''}>${s.trim().replace(/&/g, '&amp;')}</text>`).join('');
    const body = `<g transform="translate(10 10)">${m.svg}</g><g transform="translate(168 10)"><svg width="140" height="140" viewBox="0 0 150 150">${plan.svg}</svg></g>`
      + block(10, 150, 3.6, 150, LAW, c.ink, true)
      + `<g transform="translate(0 172)">${line(0, [name(b), b.own ? 'Ici' : 'Cet îlot', `Autour (médiane de ${others.length})`], true)}${all.map((r, i) => `<path d="M10 ${2 + i * 7.2}H160" stroke="${c.line}" stroke-width="0.2"/>${line(6.6 + i * 7.2, r)}`).join('')}</g>`
      + `<g font-size="3.4" fill="${c.ink}" transform="translate(170 172)"><rect x="0" y="-3" width="4" height="4" fill="${c.accent}"/><text x="7" y="0.4">Votre îlot aujourd’hui</text>${p ? `<path d="M2 4l2.6 2.6l-2.6 2.6l-2.6 -2.6Z" fill="#fff" stroke="${c.accent}" stroke-width="0.8"/><text x="7" y="7.8">Votre îlot avec le projet</text>` : ''}<circle cx="2" cy="${p ? 13.6 : 6.6}" r="1.7" fill="${c.fill}" stroke="${c.ink}" stroke-width="0.4"/><text x="7" y="${p ? 14.8 : 7.8}">Îlots voisins, numérotés sur le plan</text>${bars ? `<path d="M0 ${p ? 18 : 11}h4M0 ${p ? 23 : 16}h4M2 ${p ? 18 : 11}v5" fill="none" stroke="${c.ink}" stroke-width="0.5"/><text x="7" y="${p ? 22 : 15}">Niveaux douteux : entre deux comptes</text>` : ''}${gaps ? `<circle cx="2" cy="${gapY}" r="1.7" fill="#fff" stroke="${c.ink}" stroke-width="0.4" stroke-dasharray="0.7 0.5"/><text x="7" y="${gapY + 1.2}">Tirets : hauteurs manquantes, planchers sous-estimés</text>` : ''}</g>`;
    return sheetSvg({ title: 'La forme du quartier', sub: `Parcelle ${place}. ${name(b)} parmi ${others.length} îlots à moins de 150 m.`, body, column: [...[...early(a), ...ownDoubts(a, !!after(a)?.kept), ...doubts(a)].map((text) => ({ text, bold: true })), ...words(a, b).map((text) => ({ text }))], foot: [source(at)] });
  }

  function withKey(blob: Blob | null): Promise<Blob | null> {
    if (state.is !== 'on' || !state.around.blocks.length) return Promise.resolve(blob);
    const { around: a, at } = state;
    const b = a.blocks.find((x) => x.id === picked) ?? a.blocks[0];
    const accent = inkOf('--accent');
    return withPictureKey(o.views, blob, {
      title: 'La forme du quartier', sub: `Parcelle ${place}`,
      rows: [{ color: PICKED, label: `Contour jaune : ${b.own ? 'votre îlot' : `îlot ${b.id}`}` }, ...(a.own && !b.own ? [{ color: accent, label: 'Votre îlot' }] : []), ...(a.blocks.some((x) => !x.own && x !== b) ? [{ color: '#615c4d', label: 'Autres îlots' }] : [])],
      foot: `Décrit le tissu existant, pas un droit à construire. ${source(at)}`,
    });
  }

  const quiet = onTap(o.stage, () => state.is === 'on' && !o.busy(), (x, y) => {
    if (state.is !== 'on') return;
    const p = layer.pick(x, y);
    const hit = p && state.around.blocks.find((b) => (!b.cut || b.own) && within(p, b.ring) && !b.holes.some((h) => within(p, h)));
    if (hit) pick(hit.id);
  });
  draw();
  return {
    id: 'forme', title: 'La forme du quartier', root, stop, withKey,
    refresh() { if (state.is === 'on') draw(); },
    dispose() { stop(); quiet(); layer.dispose(); },
  };
};

function within([x, y]: [number, number], r: [number, number][]): boolean {
  let odd = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) if (r[i][1] > y !== r[j][1] > y && x < r[j][0] + ((y - r[j][1]) / (r[i][1] - r[j][1])) * (r[i][0] - r[j][0])) odd = !odd;
  return odd;
}
