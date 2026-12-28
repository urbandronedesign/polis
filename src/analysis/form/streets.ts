/** « Profils des rues » (Volume step): the streets that touch the parcel, measured every five metres and drawn to compare. */

import { inkOf } from '../../volume/scene3d';
import { clear, el } from '../../ui/dom';
import { loadTrees, sourcesOf, type SourceState } from '../../data/trees';
import type { Pt } from '../../volume/frame';
import { sectionBody } from '../../volume/drawings';
import { treesOf, type Tree } from '../../volume/maquette';
import { solidsOf } from '../../volume/shade';
import { groundAt, HALF, type Ground } from '../../volume/site3d';
import type { CreateAnalysis } from '../contract';
import { esc } from '../../context/sheet';
import { fr, ONPAPER, SCREEN, section, sheetScale, widths, windowFor } from './draw';
import { drawnWidth, fitFronts } from './fit';
import { AROUND, loadDrawn, loadPlots, loadTown, why } from './load';
import { keepProof } from './proof';
import { createOverlay } from './overlay';
import { button, chart, notes, onTap, outputs, sheetSvg, stepper, table, withPictureKey } from './parts';
import { chosen, DOUBTS, EVERY, FAR, ratioRange, streetsOf, summary, type Profile, type Stretch, type Summary } from './profiles';

const PICKED = '#ffd23f';
const NO_TREES = 'tous les arbres';
const NAMELESS = 'Voie sans nom';
const m1 = (v: number | null, unit = ' m'): string => (v === null ? '—' : `${fr(v, 1)}${unit}`);
/** The slope is read on a relief of 2.5 m: its tenths mean nothing. */
const slopeText = (v: number | null): string => (v === null ? '—' : Math.abs(v) < 1 ? 'moins de 1 %' : `environ ${fr(Math.abs(v))} %`);

export const createProfiles: CreateAnalysis = (o) => {
  const root = el('section', { class: 'fx' });
  const layer = createOverlay(o.stage);
  interface On { is: 'on'; streets: Stretch[]; trees: Tree[]; /** Registers and maps the trees come from, with their licence. */ credit: string[]; lost: string[]; ground: Ground | null; at: Date; waiting: boolean }
  let state: { is: 'off' } | { is: 'busy' } | { is: 'failed'; text: string } | On = { is: 'off' };
  let street = 0;
  let picked: Profile | null = null;
  let run = 0;
  const place = o.dossier.parcel.id;
  const inBoard = (p: Pt) => Math.max(Math.abs(p[0]), Math.abs(p[1])) <= HALF;
  const levelOf = (g: Ground | null) => (p: Pt): number | null => (g && inBoard(p) ? groundAt(g, p) : null);
  const across = (p: Profile, g: Ground | null) => (x: number): number | null => levelOf(g)([p.at[0] + p.right[0] * x, p.at[1] + p.right[1] * x]);
  const mineOf = (p: Profile): 1 | -1 => {
    const c = o.parcel.reduce<Pt>((s, q) => [s[0] + q[0] / o.parcel.length, s[1] + q[1] / o.parcel.length], [0, 0]);
    return (c[0] - p.at[0]) * p.right[0] + (c[1] - p.at[1]) * p.right[1] >= 0 ? 1 : -1;
  };

  async function start(): Promise<void> {
    const mine = ++run;
    o.onStart();
    state = { is: 'busy' };
    draw();
    try {
      const [w, s] = o.frame.toLonLat([-HALF, -HALF]);
      const [e, n] = o.frame.toLonLat([HALF, HALF]);
      // The trees come from OpenStreetMap too, often slow: the streets are shown without waiting for them.
      const forest = loadTrees(o.frame, { w, s, e, n }).catch(() => null);
      const [plots, town, fronts] = await Promise.all([loadPlots(o.frame, AROUND).catch((x) => { throw new Error(`parcelles : ${why(x)}`); }), loadTown(o.frame), loadDrawn(o.frame).then((d) => d.solid).catch(() => null)]);
      if (mine !== run) return;
      const ground = o.now().site?.ground ?? null;
      const lost = [...(ground ? [] : ['relief (IGN)']), ...(fronts ? [] : ['façades du cadastre : les largeurs viennent de BD TOPO, moins précises'])];
      const measure = (trees: Tree[]) => streetsOf({
        parcel: o.parcel, plots, buildings: town.buildings, streets: town.streets, fronts, level: levelOf(ground),
        trees: trees.map((t) => ({ at: t.at, height: t.known ? t.height : null, crown: t.crown ? t.crown.radius * 2 : null, doubtful: !!t.record?.doubtful })),
      }).filter((x) => x.profiles.length);
      const bare = measure([]);
      street = 0;
      picked = home(bare[0]);
      tellProof(bare, town.at);
      state = { is: 'on', streets: bare, trees: [], credit: [], lost, ground, at: town.at, waiting: true };
      draw();
      const got = await forest;
      if (mine !== run) return;
      const no = (x?: SourceState) => x?.state !== 'ok';
      const trees = got ? treesOf(got.trees, null, ground) : [];
      const streets = measure(trees);
      const at = picked ? bare[street].profiles.indexOf(picked) : -1;
      picked = streets[street]?.profiles[at] ?? home(streets[street]);
      state = { is: 'on', streets, trees, credit: sourcesOf(got?.trees ?? []), lost: [...(got?.missing ?? []), ...lost, ...(no(got?.register) && no(got?.osm) ? [NO_TREES] : [])], ground, at: town.at, waiting: false };
    } catch (x) {
      if (mine !== run) return;
      state = { is: 'failed', text: why(x) };
    }
    draw();
  }
  const home = (s?: Stretch): Profile | null => { const l = s ? chosen(s, 1) : []; return l[0] ?? s?.profiles[0] ?? null; };
  function stop(): void {
    run++;
    if (state.is === 'off') return;
    state = { is: 'off' };
    picked = null;
    layer.clear();
    draw();
  }
  const wide = (q: Summary): string => `environ ${fr(q.width!, 1)} m entre façades (± 1 à 2 m)`;
  const steep = (ratio: number, width: number): string => ratioRange(ratio, width).map((v) => fr(v, 1)).join(' à ');
  /** Fewer sure profiles than this do not describe a street. */
  const ENOUGH = 3;
  function tellProof(streets: Stretch[], at: Date): void {
    keepProof(place, 'profils', streets.flatMap((x, i) => {
      const q = summary(x);
      return q.width === null || q.sure < ENOUGH ? [] : [{
        id: `profils-${i + 1}`, title: 'Profils des rues', text: `${nameOf(x)} : ${wide(q)}, médiane de ${q.sure} profils${q.ratio === null ? '' : ` ; hauteur divisée par largeur : ${steep(q.ratio, q.width)}`}.`,
        kind: 'calcul' as const, source: 'Mesure de Polis d’après le cadastre et la BD TOPO de l’IGN', date: at.toLocaleDateString('fr-FR'),
      }];
    }));
  }
  function pick(p: Profile): void { picked = p; draw(); }

  function show(s: On): void {
    const accent = inkOf('--accent');
    const end = (p: Profile, way: 1 | -1): Pt => { const side = way > 0 ? p.rightSide : p.left; const d = side.wall ?? side.edge ?? 6; return [p.at[0] + p.right[0] * d * way, p.at[1] + p.right[1] * d * way]; };
    const cur = s.streets[street];
    layer.set(o.now().site, [
      ...s.streets.map((x) => ({ pts: x.line, color: x === cur ? accent : '#615c4d', width: x === cur ? 0.9 : 0.5 })),
      ...cur.profiles.filter((p) => p !== picked && p.width !== null).map((p) => ({ pts: [end(p, -1), end(p, 1)], color: accent, width: 0.35 })),
      ...(picked ? [{ pts: [end(picked, -1), end(picked, 1)], color: '#1c1b16', width: 1.7, over: true }, { pts: [end(picked, -1), end(picked, 1)], color: PICKED, width: 1, over: true }] : []),
    ]);
  }

  const nameOf = (s: Stretch): string => s.name ?? NAMELESS;
  const where = (p: Profile): string => (p.s === 0 ? 'devant la parcelle' : `à ${fr(Math.abs(p.s))} m ${p.s < 0 ? 'avant' : 'après'}`);
  const doubt = (p: Profile): string => p.doubts.map((d) => DOUBTS[d]).join(', ');
  function reading(p: Profile): [string, string][] {
    const mine = mineOf(p);
    const [own, other] = mine > 0 ? [p.rightSide, p.left] : [p.left, p.rightSide];
    const side = (s: typeof own) => (s.wall === null ? `pas de façade à moins de ${FAR} m` : s.height === null ? 'hauteur non renseignée' : `${fr(s.height, 1)} m`);
    const back = (s: typeof own) => (s.wall !== null && s.edge !== null && s.wall - s.edge > 1.5 ? `, à ${fr(s.wall - s.edge, 1)} m derrière sa limite` : '');
    return [
      ['Largeur entre façades', p.width === null ? 'non mesurée' : `${p.doubts.includes('oblique') ? 'au plus ' : ''}${fr(p.width, 1)} m`],
      ['Largeur entre parcelles', m1(p.ground)],
      ['Hauteur côté parcelle', side(own) + back(own)], ['Hauteur en face', side(other) + back(other)],
      ['Hauteur ÷ largeur', p.ratio === null ? '—' : steep(p.ratio, p.width!)],
      ['Pente le long de la rue', slopeText(p.slope)],
      ['Arbres sur ces 5 m', state.is === 'on' && state.waiting ? 'recherche…' : state.is === 'on' && state.lost.includes(NO_TREES) ? 'non récupérés' : String(p.trees.length)],
    ];
  }

  function draw(): void {
    const focus = root.contains(document.activeElement) ? document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent : null;
    const open = !!root.querySelector<HTMLDetailsElement>('.fx-notes')?.open;
    clear(root);
    root.append(el('p', { class: 'eyebrow' }, 'Profils des rues'));
    if (state.is === 'off') root.append(el('p', { class: 'srcline' }, 'Largeur, hauteurs des deux côtés, arbres et pente des rues qui bordent la parcelle, tous les 5 m.'), button('Mesurer les rues', () => void start()));
    if (state.is === 'busy') root.append(el('p', { class: 'srcline', role: 'status' }, 'Mesure des rues…'), button('Arrêter le calcul', stop));
    if (state.is === 'failed') root.append(el('div', { class: 'missing', role: 'status' }, `Rues : non récupérées (${state.text}). `, button('Réessayer', () => void start())));
    if (state.is === 'on') board(state, open);
    if (focus) [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === focus)?.focus();
  }

  function board(s: On, open: boolean): void {
    if (!s.streets.length) {
      root.append(el('p', { class: 'srcline' }, 'Aucune rue de l’IGN ne longe directement cette parcelle (passage privé, cœur d’îlot ou place).'), button('Retirer de la maquette', stop));
      return;
    }
    const cur = s.streets[street];
    const p = picked ?? cur.profiles[0];
    const sum = summary(cur);
    const some = chosen(cur, 6);
    const all = s.streets.flatMap((x) => chosen(x, 6));
    const win = windowFor(all.length ? [...all, p] : [p], 340, 230);
    const w = widths(cur, p, 340, 170, 1, SCREEN);
    const small = windowFor(all.length ? all : [p], 160, 104, 0.85);
    const small1 = (q: Profile) => {
      const b = el('button', { type: 'button', class: q === p ? 'on' : '', 'aria-pressed': String(q === p), 'aria-label': `Profil ${where(q)}, ${m1(q.width)}`, onclick: () => pick(q) });
      b.innerHTML = `<svg viewBox="0 0 160 104" width="100%" font-family="var(--font-ui)" aria-hidden="true">${section(q, across(q, s.ground), mineOf(q), small, 160, 104, 0.85, SCREEN)}</svg><span>${esc(where(q))}</span>`;
      return b;
    };
    root.append(...[
      s.streets.length > 1 ? el('div', { class: 'fx-chips', role: 'group', 'aria-label': 'Rue' }, ...s.streets.map((x, i) => el('button', { type: 'button', class: `chip${i === street ? ' on' : ''}`, 'aria-pressed': String(i === street), onclick: () => { street = i; pick(home(x)!); } }, nameOf(x)))) : null,
      el('p', { class: 'fx-lead' }, sum.width === null ? `${nameOf(cur)} : aucun endroit n’a des façades des deux côtés, bien en face. Pas de largeur donnée.`
        : `${nameOf(cur)} : ${wide(sum)}, médiane${sum.most! - sum.least! > 1 ? `, de ${fr(sum.least!, 1)} à ${fr(sum.most!, 1)} m` : ''}${sum.ratio === null ? '' : `, hauteur ÷ largeur : ${steep(sum.ratio, sum.width)}`}. ${sum.sure} profil${sum.sure > 1 ? 's' : ''} sûr${sum.sure > 1 ? 's' : ''} sur ${sum.all}.`),
      chart(`Profil ${where(p)} : ${reading(p).map((r) => r.join(' ')).join(', ')}`, 340, 230, section(p, across(p, s.ground), mineOf(p), win, 340, 230, 1, SCREEN)),
      p.doubts.length ? el('p', { class: 'fx-warn' }, `Mesure à prendre avec prudence : ${doubt(p)}.`) : null,
      stepper('Profil', where(p), (d) => { const i = cur.profiles.indexOf(p); pick(cur.profiles[(i + d + cur.profiles.length) % cur.profiles.length]); }),
      chart('Largeur de la rue tous les 5 m. Barre pleine : façades droites des deux côtés. Tirets : mesure incertaine. Croix : pas de largeur.', 340, 170, w.svg, (x) => pick(w.at(x))),
      el('p', { class: 'srcline' }, 'Barre pleine : façades bien en face. Tirets : mesure incertaine. Croix : pas de largeur (carrefour, vide). Touchez une barre.'),
      el('ul', { class: 'fx-list' }, ...reading(p).map(([a, b]) => el('li', {}, el('span', { class: 'muted' }, a), el('span', { class: 'mono' }, b)))),
      some.length > 1 ? el('div', { class: 'fx-small', role: 'group', 'aria-label': 'Profils à comparer, même échelle' }, ...some.map(small1)) : null,
      s.streets.length > 1 ? table(['', 'Largeur', 'H ÷ L', 'Arbres'], s.streets.map((x) => { const q = summary(x); return [nameOf(x), m1(q.width), q.ratio === null ? '—' : steep(q.ratio, q.width!), s.waiting || s.lost.includes(NO_TREES) ? '—' : String(q.trees)]; }), 'Les rues de la parcelle') : null,
      s.waiting ? el('p', { class: 'srcline', role: 'status' }, 'Arbres : recherche en cours…') : null,
      s.lost.length ? el('p', { class: 'missing' }, `Non récupéré : ${s.lost.join(', ')}.`) : null,
      notes('Comment c’est mesuré', words()),
      el('p', { class: 'srcline' }, source(s)),
      outputs(`profils-des-rues-${place}`, () => sheet(s), root),
      button('Retirer de la maquette', stop),
    ].filter((x): x is HTMLElement => !!x));
    root.querySelector<HTMLDetailsElement>('.fx-notes')!.open = open;
    show(s);
  }
  const words = (): string[] => [
    `Tous les ${EVERY} m, une ligne perpendiculaire à l’axe de la rue (IGN) va jusqu’au premier bâtiment de chaque côté, à ${FAR} m au plus. La largeur n’est donnée que si les deux façades existent. Les largeurs résumées ne comptent que les profils sûrs : façades à moins de 15° de l’axe, rue droite, pas de carrefour.`,
    'Place des façades : cadastre. Hauteurs : du sol à la gouttière, IGN (BD TOPO). La largeur est juste à 1 ou 2 m près (0,2 à 2 m d’écart avec le LiDAR sur quatre rues) : le rapport hauteur ÷ largeur est donné pour une rue plus étroite ou plus large de 2 m. Toits, étages en retrait et balcons ne sont pas vus. Auvents et kiosques sont laissés de côté.',
    'Largeur entre parcelles : le sol public d’après le cadastre. Plus petite que la largeur entre façades quand il y a un recul ou un jardin.',
    'Arbres : du registre de la ville et d’OpenStreetMap. Tirets : taille inconnue. Ceux des jardins privés manquent souvent.',
    'Le projet dessiné n’est pas compté : ce sont les rues d’aujourd’hui. Ces largeurs ne remplacent pas un relevé, et le PLU définit la largeur d’une voie à sa façon.',
  ];
  const source = (s: On): string => `Sources : IGN, BD TOPO, cadastre et relief (${s.ground?.source ?? 'relief non récupéré'}), Licence Ouverte 2.0 ; arbres : ${s.credit.length ? s.credit.join(' ; ') : s.waiting ? 'pas encore reçus' : 'aucun reçu'}. Reçu le ${s.at.toLocaleDateString('fr-FR')}. Mesures de Polis, à 1 ou 2 m près.`;

  /** A3: one full section at 1:200 (smaller for tall buildings) with what lies behind, then small ones at 1:500, all streets. */
  function sheet(s: On): string {
    const c = ONPAPER;
    const cur = s.streets[street];
    const p = picked ?? cur.profiles[0];
    const now = o.now();
    // The buildings in the window, not only the two fronts: those behind may be taller.
    const mm = sheetScale(Math.max(p.left.height ?? 0, p.rightSide.height ?? 0, ...(now.site?.neighbours ?? []).filter((x) => x.ring.some((q) => Math.hypot(q[0] - p.at[0], q[1] - p.at[1]) < 45)).map((x) => Math.max(x.height ?? 0, (x.roof?.ridge ?? 0) - (x.roof?.base ?? 0) - 5))));
    const far = 147.5 / mm;
    const [a, b] = [-1, 1].map((d): Pt => [p.at[0] + p.right[0] * far * d, p.at[1] + p.right[1] * far * d]);
    // The solids are BD TOPO's; the two fronts go where the cadastre puts them, so that the drawing measures what is written.
    const solids = fitFronts(solidsOf(now.site, true), (now.site?.neighbours ?? []).map((x) => x.id), p);
    const shows = p.width === null ? null : drawnWidth(solids, { a, b }, far);
    const big = sectionBody({ label: '', parcel: [o.parcel], project: { blocks: [], baseZ: across(p, s.ground)(0) ?? now.baseZ, testRule: false, testSides: [] }, solids, decor: null, trees: s.trees, ground: s.ground, sun: [0, 0, 1], hour: null },
      { a, b }, { x: 0, y: 0, w: 298, h: 140 }, mm, 1, 1);
    const names = [-1, 1].map((d) => `<text x="${d < 0 ? 10 : 308}" y="20" font-size="3.2" fill="${d === mineOf(p) ? c.accent : c.muted}"${d < 0 ? '' : ' text-anchor="end"'}>${d === mineOf(p) ? 'côté parcelle' : 'en face'}</text>`).join('');
    const head = (x: number, y: number, t: string, bold = false) => `<text x="${x}" y="${y}" font-size="3.6" fill="${c.ink}"${bold ? ' font-weight="600"' : ''}>${esc(t)}</text>`;
    /** 10 m at the scale of the drawing, ending at `x`: shows a sheet that was not printed at 100 %. */
    const bar = (x: number, y: number, perM: number) => `<path d="M${x - 10 * perM} ${y - 1.6}v1.6h${10 * perM}v-1.6" fill="none" stroke="${c.ink}" stroke-width="0.35"/><text x="${x - 10 * perM - 2}" y="${y}" font-size="3.2" text-anchor="end" fill="${c.ink}">10 m</text>`;
    // As many streets as rows fit, four sections in a row, true to 1:500.
    const rows = s.streets.slice(0, 2);
    const cell = { w: 72, h: rows.length > 1 ? 50 : 80 };
    const four = rows.map((x) => chosen(x, 4));
    // 1:500, or 1:1000 when a building or a street would not fit.
    const reach = Math.max(0, ...four.flat().flatMap((q) => [q.left.height ?? 0, q.rightSide.height ?? 0]));
    const reachAcross = Math.max(0, ...four.flat().map((q) => Math.max(q.left.wall ?? 0, q.rightSide.wall ?? 0)));
    const m = reach + 6 <= (cell.h - 5) / 2 && reachAcross + 3 <= cell.w / 4 ? 2 : 1;
    const small = rows.map((x, r) => {
      const y = 178 + r * (cell.h + 9);
      return head(10, y - 2, `${nameOf(x)}, 1:${m === 2 ? 500 : 1000}`, true) + bar(308, y - 2, m) + four[r].map((q, i) => {
        const f = { m, half: cell.w / 2 / m, up: reach + 2, down: 4 };
        return `<svg x="${10 + i * (cell.w + 2.5)}" y="${y}" width="${cell.w}" height="${cell.h}" viewBox="0 0 ${cell.w} ${cell.h}">${section(q, across(q, s.ground), mineOf(q), f, cell.w, cell.h, 0.25, c)}</svg>${head(10 + i * (cell.w + 2.5), y + cell.h + 3.6, where(q))}`;
      }).join('');
    }).join('');
    const body = `${head(10, 14, `${nameOf(cur)}, ${where(p)}, 1:${1000 / mm}`, true)}${bar(308, 14, mm)}${names}<svg x="10" y="23" width="298" height="140" viewBox="0 0 298 140">${big}</svg>${small}`;
    return sheetSvg({
      title: 'Profils des rues', sub: `Parcelle ${place}.`, body,
      column: [
        ...s.streets.map((x) => { const q = summary(x); return { text: `${nameOf(x)} : ${q.width === null ? 'pas de largeur sûre' : wide(q)}${q.ratio === null ? '' : `, hauteur ÷ largeur ${steep(q.ratio, q.width!)}`} (${q.sure} profils sûrs sur ${q.all}).`, bold: true }; }),
        { text: `Le grand profil : ${reading(p).map(([k, v]) => `${k.toLowerCase()} : ${v}`).join(' ; ')}.${p.doubts.length ? ` Prudence : ${doubt(p)}.` : ''}` },
        ...(p.width === null ? [] : [{ text: shows !== null && Math.abs(shows - p.width) < 0.15 ? 'Grande coupe : façades placées sur le cadastre, volumes de la BD TOPO.' : `Grande coupe : ${shows === null ? 'un volume de la BD TOPO couvre l’axe de la rue' : `largeur dessinée ${fr(shows, 1)} m (BD TOPO)`} ; largeur mesurée ${fr(p.width, 1)} m (cadastre).` }]),
        ...words().map((text) => ({ text })),
        ...(s.waiting ? [{ text: 'Arbres : pas encore reçus au moment de l’impression.', bold: true }] : []),
        ...(s.lost.length ? [{ text: `Non récupéré : ${s.lost.join(', ')}.`, bold: true }] : []),
        ...(s.streets.length > 2 ? [{ text: `Petits profils : les deux rues les plus longues sur ${s.streets.length}.` }] : []),
      ],
      foot: [source(s)],
    });
  }

  function withKey(blob: Blob | null): Promise<Blob | null> {
    if (state.is !== 'on' || !state.streets.length) return Promise.resolve(blob);
    const s = state;
    const cur = s.streets[street];
    const accent = inkOf('--accent');
    const p = picked;
    return withPictureKey(o.views, blob, {
      title: 'Profils des rues', sub: `Parcelle ${place} · ${nameOf(cur)}`,
      rows: [
        ...(p ? [{ color: PICKED, label: `Profil choisi, ${where(p)} : ${p.width === null ? 'largeur non mesurée' : `largeur ${p.doubts.includes('oblique') ? 'au plus ' : ''}${fr(p.width, 1)} m`}` }] : []),
        { color: accent, label: 'Axe de la rue et autres profils' }, ...(s.streets.length > 1 ? [{ color: '#615c4d', label: 'Autres rues de la parcelle' }] : []),
      ],
      foot: `${p?.doubts.length ? `Prudence : ${doubt(p)}. ` : ''}Ne remplace pas un relevé. ${source(s)}`,
    });
  }

  const quiet = onTap(o.stage, () => state.is === 'on' && !o.busy(), (x, y) => {
    if (state.is !== 'on') return;
    const q = layer.pick(x, y);
    if (!q) return;
    const hit = state.streets.flatMap((s, i) => s.profiles.map((p) => ({ i, p, d: Math.hypot(p.at[0] - q[0], p.at[1] - q[1]) }))).sort((u, v) => u.d - v.d)[0];
    if (hit && hit.d < 12) { street = hit.i; pick(hit.p); }
  });
  draw();
  return {
    id: 'profils', title: 'Profils des rues', root, stop, withKey,
    refresh() { if (state.is === 'on') draw(); },
    dispose() { stop(); quiet(); layer.dispose(); },
  };
};
