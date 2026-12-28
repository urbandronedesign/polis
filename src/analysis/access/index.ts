/** « Vivre ici à pied » (Volume step): what 5, 10 and 15 minutes on foot along the streets give access to. Counts and distances, no score. */

import { clear, el } from '../../ui/dom';
import { cityOf } from '../../data/cities';
import type { Pt } from '../../volume/frame';
import type { CreateAnalysis } from '../contract';
import { fr, ONPAPER, SCREEN } from '../form/draw';
import { createOverlay } from '../form/overlay';
import { button, chart, notes, onPaper, onTap, outputs, sheetSvg, withPictureKey } from '../form/parts';
import { HALF as BOARD } from '../../volume/site3d';
import { keepProof } from '../form/proof';
import { HALF, loadExtract, loadOsm, loadWays, placesOf, why } from './load';
import { BANDS, label, walkMap } from './map';
import { createNet, reach, type Net } from './network';
import { addresses, FAMILIES, LEVELS, lines, lostOf, metres, MINUTES, minutesFor, SPEEDS, walkTo, type Extract, type FamilyId, type Line, type Reached } from './places';

const PICKED = '#ffd23f';
/** Marks standing on the model at the same time. */
const MOST = 150;
const tens = (m: number): string => (m < 1000 ? `${fr(Math.max(10, Math.round(m / 10) * 10))} m` : `${fr(m / 1000, 1)} km`);

export const createAccess: CreateAnalysis = (o) => {
  const root = el('section', { class: 'fx' });
  const layer = createOverlay(o.stage);
  interface On { is: 'on'; net: Net; extract: Extract | null; bpe: Reached[]; osm: { places: Reached[]; day: string } | null; lost: string[]; gone: number; at: Date }
  let state: { is: 'off' } | { is: 'busy' } | { is: 'failed'; text: string } | On = { is: 'off' };
  let family: FamilyId = 'courses';
  let speed = 0;
  let picked: Reached | null = null;
  let run = 0;
  const place = o.dossier.parcel.id;
  const kmh = () => SPEEDS[speed].kmh;

  async function start(): Promise<void> {
    const mine = ++run;
    o.onStart();
    state = { is: 'busy' };
    draw();
    const code = o.dossier.parcel.codeInsee;
    const lost: string[] = [];
    const towns = cityOf(code)?.communes ?? [];
    const [ways, extract, osm] = await Promise.all([
      loadWays(o.frame).catch((e: unknown) => String(why(e))),
      loadExtract(code, towns).catch(() => { lost.push('équipements (Insee)'); return null; }),
      loadOsm(code, towns, o.frame).catch(() => { lost.push('parcs, arrêts et comparaison (OpenStreetMap)'); return null; }),
    ]);
    if (mine !== run) return;
    const net = typeof ways === 'string' ? null : createNet(ways, o.parcel);
    if (!net) state = { is: 'failed', text: typeof ways === 'string' ? `rues de l’IGN : ${ways}` : 'aucune rue de l’IGN à moins de 80 m de la parcelle' };
    else {
      const all = extract ? placesOf(extract, o.frame) : [];
      const bpe = all.flatMap((p) => walkTo(net, p) ?? []);
      if (!extract && !osm && !lost.length) lost.push('les lieux : Polis n’a préparé que Paris et Nantes Métropole');
      state = { is: 'on', net, extract, bpe, osm: osm && { day: osm.day, places: osm.places.flatMap((p) => walkTo(net, p) ?? []) }, lost, gone: all.length - bpe.length, at: new Date() };
      picked = null;
      tellProof(state);
    }
    draw();
  }
  function stop(): void {
    run++;
    if (state.is === 'off') return;
    state = { is: 'off' };
    picked = null;
    layer.clear();
    draw();
  }

  const bandsOf = (net: Net): Pt[][][] => reach(net, MINUTES.map((m) => metres(m, kmh())));
  const known = (s: On, l: Line): boolean => (l.family.source === 'osm' ? !!s.osm : !!s.extract);
  /** What stands on the model: it is far smaller than a walk of 15 minutes. */
  const onModel = (l: Line): Reached[] => inReach(l).filter((p) => Math.max(Math.abs(p.at[0]), Math.abs(p.at[1])) <= BOARD);
  /** Nearest school of each level, or none found. */
  const levels = (l: Line): [string, Reached | null][] => LEVELS.map(([name, kinds]) => [name, inReach(l).find((p) => kinds.includes(p.kind)) ?? null]);
  /** « 332 professionnels et lieux de soin, à 147 adresses ». */
  const howMany = (l: Line): string => {
    const all = inReach(l);
    const n = addresses(all);
    return `${fr(all.length)} ${l.family.unit}${n < all.length ? `, à ${fr(n)} adresse${n > 1 ? 's' : ''}` : ''}`;
  };
  /** Handed to the synthesis and the document, for an adult: one sentence a family, none where nothing was found. */
  function tellProof(s: On): void {
    const all = lines(s.bpe, s.osm?.places ?? null, SPEEDS[0].kmh);
    keepProof(place, 'a-pied', all.filter((l) => known(s, l) && l.nearest && l.counts[2]).map((l) => ({
      id: `a-pied-${l.family.id}`, title: 'Vivre ici à pied',
      text: `${l.family.title}, en suivant les rues à 4 km/h : ${fr(l.counts[1])} à moins de 10 minutes, ${fr(l.counts[2])} à moins de 15 minutes (${l.family.unit}). Le plus proche (${l.nearest!.kind.toLowerCase()}) : ${tens(l.nearest!.m)}.`,
      kind: l.family.source === 'osm' ? 'contribue' as const : 'calcul' as const,
      source: l.family.source === 'osm' ? 'Calcul de Polis d’après OpenStreetMap (ODbL) et les rues de l’IGN' : `Calcul de Polis d’après l’Insee, équipements ${s.extract!.year}, et les rues de l’IGN`,
      date: (l.family.source === 'osm' ? s.osm!.day : s.extract!.published).split('-').reverse().join('/'),
    })));
  }
  const inReach = (l: Line): Reached[] => l.places.slice(0, l.counts[l.counts.length - 1]);
  /** Some places are only put somewhere along their street: drawn hollow, and said in the key. */
  const rough = (l: Line): boolean => inReach(l).some((p) => p.vague);

  function show(bands: Pt[][][], l: Line): void {
    layer.set(o.now().site, bands.flatMap((b, i) => b.map((pts) => ({ pts, color: BANDS[i].color, width: 2.4 - i * 0.7 }))),
      onModel(l).filter((p) => p !== picked).slice(0, MOST).map((p) => ({ at: p.at, color: '#1c1b16', tall: 9 })).concat(picked ? [{ at: picked.at, color: PICKED, tall: 16 }] : []));
  }

  function draw(): void {
    const focus = root.contains(document.activeElement) ? document.activeElement!.getAttribute('aria-label') ?? document.activeElement!.textContent : null;
    const open = !!root.querySelector<HTMLDetailsElement>('.fx-notes')?.open;
    clear(root);
    root.append(el('p', { class: 'eyebrow' }, 'Vivre ici à pied'));
    if (state.is === 'off') root.append(el('p', { class: 'srcline' }, 'Écoles, soins, courses, parcs, sport, culture et arrêts à 5, 10 et 15 minutes à pied, en suivant les rues.'), button('Chercher autour', () => void start()));
    if (state.is === 'busy') root.append(el('p', { class: 'srcline', role: 'status' }, 'Recherche des rues et des lieux…'), button('Arrêter le calcul', stop));
    if (state.is === 'failed') root.append(el('div', { class: 'missing', role: 'status' }, `Temps à pied : non calculés (${state.text}). `, button('Réessayer', () => void start())));
    if (state.is === 'on') board(state, open);
    if (focus) [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent) === focus)?.focus();
  }

  function board(s: On, open: boolean): void {
    const all = lines(s.bpe, s.osm?.places ?? null, kmh());
    const cur = all.find((l) => l.family.id === family)!;
    const bands = bandsOf(s.net);
    const last = MINUTES[MINUTES.length - 1];
    const half = Math.min(HALF, metres(last, kmh()) + 40);
    const map = walkMap(s.net.ways.map((w) => w.line), bands, o.parcel, inReach(cur), picked, half, 340, 1, SCREEN, BANDS);
    const t = el('table', { class: 'fx-table' }, el('caption', {}, 'Nombre de lieux, en suivant les rues'),
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Famille'), ...MINUTES.map((m) => el('th', { scope: 'col' }, `${m} min`)), el('th', { scope: 'col' }, 'Le plus proche'))),
      el('tbody', {}, ...all.map((l) => el('tr', {},
        el('th', { scope: 'row' }, el('button', { type: 'button', class: 'fx-pick', 'aria-pressed': String(l === cur), onclick: () => { family = l.family.id; picked = null; draw(); } }, l.family.title)),
        ...(known(s, l) ? [...l.counts.map((v) => el('td', {}, String(v))), el('td', {}, l.nearest ? tens(l.nearest.m) : 'aucun trouvé', l.nearest && l.family.id === 'ecoles' ? el('small', {}, l.nearest.kind) : '')] : [el('td', { colspan: 4 }, 'non récupéré')])))));
    const kinds = [...inReach(cur).reduce((m, p) => m.set(p.kind, [...(m.get(p.kind) ?? []), p]), new Map<string, Reached[]>())].sort((a, b) => b[1].length - a[1].length);
    root.append(...[
      el('div', { class: 'fx-chips', role: 'group', 'aria-label': 'Allure' }, ...SPEEDS.map((v, i) => el('button', { type: 'button', class: `chip${i === speed ? ' on' : ''}`, 'aria-pressed': String(i === speed), onclick: () => { speed = i; picked = null; draw(); } }, v.label))),
      s.lost.length ? el('p', { class: 'missing' }, `Non récupéré : ${s.lost.join(' ; ')}. `, button('Réessayer', () => void start())) : null,
      el('div', { class: 'fx-scroll' }, t),
      onPaper(chart(`${cur.family.title} à moins de ${last} minutes à pied : ${cur.counts[2]} ${cur.family.unit}.`, 340, 340, map.svg, (x, y) => {
        const near = inReach(cur).map((p) => { const [a, b] = map.to(p.at); return { p, d: Math.hypot(a - x, b - y) }; }).sort((u, v) => u.d - v.d)[0];
        picked = near && near.d < 30 ? near.p : null;
        draw();
      })),
      el('ul', { class: 'fx-key fx-paper paper' }, ...MINUTES.map((m, i) => { const li = el('li', {}, `${i ? `${MINUTES[i - 1]} à ` : 'moins de '}${m} min (${fr(metres(m, kmh()))} m)`); li.insertAdjacentHTML('afterbegin', `<svg width="24" height="10" aria-hidden="true"><path d="M1 5h22" stroke="${BANDS[i].color}" stroke-width="${BANDS[i].width}"/></svg>`); return li; }),
        (() => { const li = el('li', {}, cur.family.title); li.insertAdjacentHTML('afterbegin', `<svg width="12" height="12" aria-hidden="true"><path d="M6 1l5 5l-5 5l-5 -5Z" fill="${SCREEN.ink}"/></svg>`); return li; })(),
        rough(cur) ? (() => { const li = el('li', {}, 'Losange vide : placé approximativement par la source'); li.insertAdjacentHTML('afterbegin', `<svg width="12" height="12" aria-hidden="true"><path d="M6 1l5 5l-5 5l-5 -5Z" fill="${SCREEN.ground}" stroke="${SCREEN.ink}"/></svg>`); return li; })() : ''),
      cur.counts[2] && known(s, cur) ? el('p', { class: 'srcline' }, `À ${last} minutes : ${howMany(cur)}.${addresses(inReach(cur)) < cur.counts[2] ? ' Un losange peut en cacher d’autres, à la même adresse.' : ''} ${standing(cur)}`) : null,
      cur.family.id === 'ecoles' && known(s, cur) ? el('ul', { class: 'fx-list', 'aria-label': 'Le plus proche, par niveau' }, ...levels(cur).map(([name, p]) => el('li', {}, el('span', {}, `${name} la plus proche`.replace(/^(Collège|Lycée) la plus/, '$1 le plus')), el('span', { class: 'mono' }, p ? tens(p.m) : 'aucun trouvé')))) : null,
      el('p', { class: 'fx-lead', role: 'status' }, picked ? tell(picked) : cur.nearest && known(s, cur) ? `Le plus proche : ${tell(cur.nearest)}` : known(s, cur) ? 'Touchez un lieu sur le plan.' : `${cur.family.title} : source non récupérée, rien n’est compté. Cela ne veut pas dire qu’il n’y en a pas.`),
      known(s, cur) && !cur.counts[2] ? el('p', { class: 'srcline' }, `Aucun lieu trouvé dans cette source à moins de ${last} minutes. Cela ne prouve pas qu’il n’y en a pas : à vérifier sur place.`) : null,
      kinds.length ? el('ul', { class: 'fx-list' }, ...kinds.map(([k, l]) => el('li', {}, el('span', {}, k), el('span', { class: 'mono' }, `${l.length}, dès ${tens(l[0].m)}`)))) : null,
      el('p', { class: 'fx-warn' }, cur.family.gap),
      cur.osm !== null && known(s, cur) ? el('p', { class: 'srcline' }, `Pour comparer, OpenStreetMap en montre ${fr(cur.osm)} à ${last} minutes, l’Insee ${fr(cur.counts[2])}. Les deux ne comptent pas de la même façon : un grand écart se vérifie sur place.`) : null,
      notes('Comment c’est calculé', words(s)),
      el('p', { class: 'srcline' }, source(s)),
      outputs(`vivre-ici-a-pied-${place}-${family}`, () => sheet(s), root),
      button('Retirer de la maquette', stop),
    ].filter((x): x is HTMLElement => !!x));
    root.querySelector<HTMLDetailsElement>('.fx-notes')!.open = open;
    show(bands, cur);
  }
  /** What the 3D view does not show. */
  const standing = (l: Line): string => {
    const here = onModel(l).length;
    return here > MOST ? `Sur la maquette : seulement les ${MOST} plus proches ; tous sont sur le plan.`
      : here < l.counts[2] ? `Sur la maquette, qui s’arrête à ${BOARD} m : ${here ? fr(here) : 'aucun'} ; tous sont sur le plan.` : '';
  };
  const tell = (p: Reached): string => `${p.kind}${p.name ? `, ${p.name}` : ''} : ${tens(p.m)}, environ ${minutesFor(p.m, kmh())} min${p.vague ? ' (placé approximativement par la source)' : ''}.`;
  const words = (s: On): string[] => {
    const fam = FAMILIES.find((f) => f.id === family)!;
    const lost = s.extract && fam.source === 'bpe' ? lostOf(s.extract, fam.id) : 0;
    return [
      `Polis suit les rues, chemins et escaliers de l’IGN depuis la rue la plus proche de la parcelle, et prend le trajet le plus court. Allures supposées : 4 km/h pour un adulte, la même que le service de l’IGN ; 3 km/h pour un enfant ou une personne âgée, un choix de Polis. Pentes, feux, traversées, escaliers impraticables et trottoirs étroits ne sont pas comptés : le vrai trajet peut être plus long.`,
      'Les équipements de l’Insee s’arrêtent aux limites de Paris ou de Nantes Métropole : près du bord, ceux de la ville voisine manquent.',
      'Les lieux sont comptés par tranche qui s’ajoute : 10 minutes comprend les 5 premières.',
      ...(s.gone ? [`${s.gone} lieu${s.gone > 1 ? 'x' : ''} de l’Insee à plus de 80 m d’une rue atteinte : non compté${s.gone > 1 ? 's' : ''}.`] : []),
      ...(lost ? [`Dans toute la ville, ${lost} lieu${lost > 1 ? 'x' : ''} de cette famille n’${lost > 1 ? 'ont' : 'a'} pas de position chez l’Insee : introuvable${lost > 1 ? 's' : ''} ici.`] : []),
      'Aucune note, aucun classement : le nombre ne dit ni la qualité, ni le prix, ni les horaires.',
    ];
  };
  const source = (s: On): string => [
    'Rues : IGN, BD TOPO, Licence Ouverte 2.0.',
    s.extract ? `Équipements : Insee, Base permanente des équipements ${s.extract.year}, publiée le ${s.extract.published.split('-').reverse().join('/')}, Licence Ouverte 2.0.` : '',
    s.osm ? `Parcs et arrêts : © contributeurs OpenStreetMap, ODbL, état du ${s.osm.day.split('-').reverse().join('/')}.` : '', 'Calcul de Polis.',
  ].filter(Boolean).join(' ');

  function sheet(s: On): string {
    const c = ONPAPER;
    const all = lines(s.bpe, s.osm?.places ?? null, kmh());
    const cur = all.find((l) => l.family.id === family)!;
    const half = Math.min(HALF, metres(15, kmh()) + 40);
    const map = walkMap(s.net.ways.map((w) => w.line), bandsOf(s.net), o.parcel, inReach(cur), null, half, 277, 0.45, c, BANDS);
    const key = MINUTES.map((m, i) => `<path d="M14 ${20 + i * 6}h10" stroke="${BANDS[i].color}" stroke-width="${BANDS[i].width * 0.45}"/>${label(27, 21.2 + i * 6, 3.6, `${i ? `${MINUTES[i - 1]} à ` : 'moins de '}${m} min (${fr(metres(m, kmh()))} m)`, c.ink)}`).join('');
    const body = `<svg x="10" y="10" width="277" height="277" viewBox="0 0 277 277">${map.svg}</svg><rect x="10" y="10" width="${rough(cur) ? 100 : 74}" height="${rough(cur) ? 36 : 30}" fill="#ffffff" fill-opacity="0.92"/>${key}<path d="M19 35.4l2 2l-2 2l-2 -2Z" fill="${c.ink}"/>${label(27, 38.6, 3.6, cur.family.title, c.ink)}${rough(cur) ? `<path d="M19 41.4l2 2l-2 2l-2 -2Z" fill="#fff" stroke="${c.ink}" stroke-width="0.4"/>${label(27, 44.6, 3.6, 'Vide : placé approximativement par la source', c.ink)}` : ''}`;
    return sheetSvg({
      title: 'Vivre ici à pied', sub: `Parcelle ${place}. ${SPEEDS[speed].label}.`, body,
      column: [
        { text: 'À 5, 10 et 15 minutes ; le plus proche :', bold: true },
        ...all.map((l) => ({ text: `${l.family.title} : ${known(s, l) ? `${l.counts.join(' / ')} ; ${l.nearest ? tens(l.nearest.m) : 'aucun trouvé dans cette source'}` : 'non récupéré'}`, bold: l === cur, gap: 0.8 })),
        ...(cur.family.id === 'ecoles' && known(s, cur) ? [{ text: `Le plus proche par niveau : ${levels(cur).map(([name, p]) => `${name.toLowerCase()} ${p ? tens(p.m) : 'aucun trouvé'}`).join(', ')}.` }] : []),
        { text: `Sur le plan : ${known(s, cur) ? howMany(cur) : cur.family.title.toLowerCase()}.${known(s, cur) && addresses(inReach(cur)) < cur.counts[2] ? ' Un losange peut en cacher d’autres, à la même adresse.' : ''} ${cur.family.gap}`, gap: 3 },
        ...words(s).map((text) => ({ text })),
        ...(s.lost.length ? [{ text: `Non récupéré : ${s.lost.join(' ; ')}.`, bold: true }] : []),
      ],
      foot: [source(s)],
    });
  }

  function withKey(blob: Blob | null): Promise<Blob | null> {
    if (state.is !== 'on') return Promise.resolve(blob);
    const s = state;
    const cur = lines(s.bpe, s.osm?.places ?? null, kmh()).find((l) => l.family.id === family)!;
    const has = known(s, cur);
    return withPictureKey(o.views, blob, {
      title: 'Vivre ici à pied', sub: `Parcelle ${place} · ${cur.family.title} · ${SPEEDS[speed].label}`,
      rows: [
        ...MINUTES.map((m, i) => ({ color: BANDS[i].color, label: `${i ? `${MINUTES[i - 1]} à ` : 'moins de '}${m} min (${fr(metres(m, kmh()))} m)` })),
        ...(has && onModel(cur).length ? [{ color: '#1c1b16', label: cur.family.title }] : []), ...(picked ? [{ color: PICKED, label: `Lieu choisi : ${picked.name ?? picked.kind}` }] : []),
      ],
      foot: [has ? standing(cur) : 'Lieux non récupérés : leur absence ne veut rien dire.', has ? cur.family.gap : '', 'Pentes, feux et traversées non comptés.', source(s), `Calcul du ${s.at.toLocaleDateString('fr-FR')}.`].filter(Boolean).join(' '),
    });
  }

  const quiet = onTap(o.stage, () => state.is === 'on' && !o.busy(), (x, y) => {
    if (state.is !== 'on') return;
    const q = layer.pick(x, y);
    const cur = lines(state.bpe, state.osm?.places ?? null, kmh()).find((l) => l.family.id === family)!;
    const hit = q && inReach(cur).map((p) => ({ p, d: Math.hypot(p.at[0] - q[0], p.at[1] - q[1]) })).sort((u, v) => u.d - v.d)[0];
    if (hit && hit.d < 12) { picked = hit.p; draw(); }
  });
  draw();
  return {
    id: 'a-pied', title: 'Vivre ici à pied', root, stop, withKey,
    refresh() { if (state.is === 'on') draw(); },
    dispose() { stop(); quiet(); layer.dispose(); },
  };
};
