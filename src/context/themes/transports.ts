/** Public transport and cycling maps. Sources and their limits: src/context/themes/transports/. */

import type { Pt } from '../../volume/frame';
import { INK, MUTED, PALE, PAPER, type Klass } from '../classes';
import { lengthIn, type Box, type Poly } from '../geo';
import { wrap } from '../sheet';
import { NotCovered, theme, type ThemeMap, type ThemeRequest, type ThemeRow, type ThemeTools } from '../theme';
import { loadCycling, type Cycling, type Facility } from './transports/cycle';
import { drawTracks, f, HUE, marker, markerRadius, modeSwatch, pieces, Room, stopLabel } from './transports/draw';
import { inIdf, once } from './transports/http';
import { loadIdfm } from './transports/idfm';
import { byName, describeStop, grow, inside, lineNames, MODES, nearest, noun, type Mode, type Network, type Stop } from './transports/network';
import { loadOsm } from './transports/osm';
import { loadService, PASSAGES, passageClass, passages, WAIT_LABELS, waitClass, type Service } from './transports/service';
import { bandOf, holds, loadWalk, metres, MINUTES, reached } from './transports/walk';

const fr = (v: number, digits = 0): string => v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const own = (id: string, label: string, fill: string = INK): Klass => ({ id, label, fill });
const placeKey = (r: ThemeRequest, b: Box): string => `${r.lon},${r.lat} ${Object.values(b).map(Math.round).join()}`;

function network(r: ThemeRequest, b: Box): Promise<Network> {
  return once(`reseau ${placeKey(r, b)}`, async () => ((await inIdf(r.frame, b)) ? loadIdfm(r.frame, b) : loadOsm(r.frame, b)));
}
const around = (view: Box): Box => grow(view, 200);
const fromCentre = (s: Stop): number => Math.hypot(...s.at);

/** Stops from the least to the most structuring, so that stations are drawn last. */
const drawOrder = (stops: Stop[]): Stop[] => [...stops].sort((a, b) => MODES.indexOf(b.mode) - MODES.indexOf(a.mode));

/** Stations first, then bus stops from the site outwards. Returns the drawing and how many stops stay without a name. */
function labels(net: Network, stops: Stop[], t: ThemeTools, buses: boolean, radius: (s: Stop) => number, under?: (s: Stop) => string): { body: string; left: Stop[] } {
  const room = new Room(t);
  room.block(t.put([0, 0]), 3 * t.k);
  for (const s of stops) for (const p of s.mode === 'bus' ? s.points : [s.at]) room.block(t.put(p), radius(s) * t.k * (s.mode === 'bus' ? 0.8 : 1));
  const left: Stop[] = [];
  const body = [...stops].filter((s) => buses || s.mode !== 'bus')
    .sort((a, b) => Number(a.mode === 'bus') - Number(b.mode === 'bus') || fromCentre(a) - fromCentre(b))
    .map((s) => {
      const bus = s.mode === 'bus';
      const l = stopLabel(net, s, t, room, t.put(s.at), { size: bus ? 1.8 : 2.5, bold: !bus, radius: radius(s), under: under?.(s) });
      if (!l) left.push(s);
      return l;
    }).join('');
  return { body: `<g id="noms">${body}</g>`, left };
}
const unnamed = (left: Stop[]): string[] => (left.length ? [`${left.length} arrêt${left.length > 1 ? 's' : ''} sans nom sur la carte, faute de place : ${left.length > 1 ? 'leurs noms se lisent' : 'son nom se lit'} à l’écran.`] : []);
const HEAD: Record<Mode, string> = { fer: 'Gares, train et RER', metro: 'Métro', tram: 'Tramway', autre: 'Funiculaire, câble, navette ou bateau', bus: 'Bus' };
const SHORT: Record<Mode, string> = { fer: 'train ou RER', metro: 'métro', tram: 'tram', autre: 'câble, navette ou bateau', bus: 'bus' };
const NONE = 'La source n’indique aucun arrêt sur cette carte.';

const EITHER = 'Île-de-France Mobilités (Licence Ouverte 2.0, ODbL) en Île-de-France ; © contributeurs d’OpenStreetMap (ODbL) ailleurs.';

/** The first names, then how many are left: a sheet cannot hold the 60 bus lines of a big hub. */
const some = (all: string[], most: number): string => (all.length <= most + 1 ? all.join(', ') : `${all.slice(0, most).join(', ')} et ${all.length - most} autres`);
/** Longest texts that fit the A4 column; bigger sheets have more room. */
function fit(limit: number, texts: (most: number) => string[]): string[] {
  for (const most of [40, 20, 12, 8, 5, 3]) {
    const got = texts(most);
    if (got.reduce((n, l) => n + wrap(l, 2.45, 48).length, 0) <= limit) return got;
  }
  return texts(2);
}

const stopsMap: ThemeMap<Network> = {
  id: 'transports-arrets',
  title: 'Stations, arrêts et lignes',
  legend: 'Stations et arrêts sur la carte',
  source: EITHER,
  scale: 5000,
  missing: 'Transports : non récupérés',
  load: (r) => network(r, around(r.view)),
  draw(net, t) {
    const stops = net.stops.filter((s) => inside(s.at, t.view));
    const { body, left } = labels(net, stops, t, true, (s) => markerRadius(s.mode));
    const met = new Set(stops.flatMap((s) => s.lines));
    const modes = MODES.filter((m) => stops.some((s) => s.mode === m));
    const night = lineNames(net, met, (l) => l.night);
    const texts = fit(18, (most) => [
      ...modes.map((m) => {
        const names = lineNames(net, met, (l) => l.mode === m && !l.night);
        return `${HEAD[m]}${names.length ? ` · ligne${names.length > 1 ? 's' : ''} ${some(names, most)}` : ''}`;
      }),
      ...(night.length ? [`Bus de nuit, tracés non dessinés · ${some(night, most)}`] : []),
    ]);
    const rows: ThemeRow[] = modes.map((m, i) => ({ c: own(m, texts[i], HUE[m]), value: fr(stops.filter((s) => s.mode === m).length), swatch: modeSwatch(m, t.k) }));
    if (night.length) rows.push({ c: own('nuit', texts[modes.length]), value: '', swatch: (x, y, w, h) => marker([x + w / 2, y + h / 2], 'bus', t.k * 0.9) });
    const stopping = new Set(lineNames(net, met));
    const passing = MODES.filter((m) => m !== 'bus').flatMap((m) => {
      const names = [...new Set(net.tracks.filter((r) => r.mode === m && pieces(r.line, t.view).length).flatMap((r) => r.name.split(', ')))].filter((n) => !stopping.has(n)).sort(byName);
      return names.length ? [`${SHORT[m]} ${some(names, 8)}`] : [];
    });
    return {
      body: drawTracks(net.tracks, t) + `<g id="arrets">${drawOrder(stops).map((s) => (s.mode === 'bus' ? s.points : [s.at]).map((p) => marker(t.put(p), s.mode, t.k)).join('')).join('')}</g>` + body,
      rows,
      notes: [
        ...(stops.length ? [] : [NONE]),
        ...net.notes,
        ...(passing.length ? [`Passe sans arrêt sur la carte : ${passing.join(', ')}.`] : []),
        ...unnamed(left),
        ...(stops.some((s) => s.mode === 'bus' && s.points.length > 1) ? ['Un arrêt de bus montre un point par quai, mais n’a qu’un nom et ne compte qu’une fois.'] : []),
        'Tracés souterrains approchés. Rien n’est dit ici de la fréquence.',
      ],
    };
  },
  read(net, p) {
    const s = nearest(net.stops, p, 60);
    return s ? describeStop(net, s) : '';
  },
};

interface Walk { net: Network; bands: Poly[][]; /** The stops did not come. */ lost?: string }
const NO_STOPS: Network = { from: 'osm', stops: [], lines: {}, tracks: [], notes: [] };
const BAND = ['#1b64be', '#519ced', '#b6d5f8'];
const BAND_INK = '#0e3d7e';
const BAND_VEIL = 0.55;
const span = (i: number): string => (i ? `${MINUTES[i - 1]} à ${MINUTES[i]} min` : `Moins de ${MINUTES[0]} min`);

const walkMap: ThemeMap<Walk> = {
  id: 'transports-a-pied',
  title: 'Transports accessibles à pied',
  legend: 'Ce qui s’ajoute à chaque temps de marche',
  source: `IGN, service d’isochrones sur la BD TOPO (Licence Ouverte 2.0). Arrêts : ${EITHER}`,
  scale: 10000,
  missing: 'Temps à pied : non récupérés',
  async load(r) {
    const far = metres(MINUTES[MINUTES.length - 1]) + 300;
    const b = { x0: Math.min(r.view.x0, -far), y0: Math.min(r.view.y0, -far), x1: Math.max(r.view.x1, far), y1: Math.max(r.view.y1, far) };
    // The bands hold without the stops: one service that is down must not take the other away.
    const [net, bands] = await Promise.all([
      network(r, b).catch((e: unknown) => { if (e instanceof NotCovered) throw e; return null; }), once(`pied ${r.lon},${r.lat}`, () => loadWalk(r.frame, r.lon, r.lat)),
    ]);
    return net ? { net, bands } : { net: NO_STOPS, bands, lost: 'Arrêts : non récupérés, seuls les temps à pied sont dessinés' };
  },
  draw({ net, bands, lost }, t) {
    const got = reached(net, bands);
    const near = new Set(got.flatMap((g) => g.stops));
    const seen = net.stops.filter((s) => inside(s.at, t.view));
    // Each band is a ring, so that veils do not add up.
    const areas = bands.map((a, i) => `<path d="${t.path(a)}${i ? t.path(bands[i - 1]) : ''}" fill="${BAND[i]}" fill-opacity="${BAND_VEIL}" fill-rule="evenodd"/>`).reverse().join('');
    const { body, left } = labels(net, seen.filter((s) => near.has(s)), t, false, (s) => markerRadius(s.mode));
    const symbols = MODES.filter((m) => seen.some((s) => s.mode === m && near.has(s)));
    const texts = fit(19 - 1.7 * (symbols.length + 1), (most) => got.map((g, i) => {
      const parts = MODES.filter((m) => m !== 'bus').flatMap((m) => {
        const n = g.stops.filter((s) => s.mode === m).sort((a, b) => fromCentre(a) - fromCentre(b));
        return n.length ? [`${SHORT[m]} ${some(n.map((s) => s.name), most)}`] : [];
      });
      const bus = lineNames(net, g.lines, (l) => l.mode === 'bus' && !l.night);
      if (bus.length) parts.push(`bus ${some(bus, most)}`);
      return lost ? span(i) : `${span(i)} · ${parts.length ? parts.join(' ; ') : g.stops.length ? 'aucune ligne de plus' : 'aucun arrêt'}`;
    }));
    const edge = (i: number) => `fill="none" stroke="${BAND_INK}" stroke-width="${f([0.6, 0.45, 0.35][i] * t.k)}"${i === 2 ? ` stroke-dasharray="${f(1.6 * t.k)} ${f(0.8 * t.k)}"` : ''}`;
    const rows: ThemeRow[] = texts.map((text, i) => ({
      c: own(`t${i}`, text), value: '',
      swatch: (x, y, w, h) => { const box = `x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"`; return `<rect ${box} fill="${BAND[i]}" fill-opacity="${BAND_VEIL}"/><rect ${box} ${edge(i)}/>`; },
    }));
    const edges = bands.map((a, i) => `<path d="${t.path(a)}" ${edge(i)}/>`).join('');
    for (const m of symbols) rows.push({ c: own(m, noun(m)), value: '', swatch: (x, y, w, h) => marker([x + w / 2, y + h / 2], m, t.k * 0.9) });
    if (seen.some((s) => !near.has(s))) rows.push({ c: own('loin', 'Arrêt à plus de 15 min'), value: '', swatch: (x, y, w, h) => marker([x + w / 2, y + h / 2], 'bus', t.k * 1.2, true) });
    const over = bands[2].some((p) => p.ring.some((q) => !inside(q, t.view)));
    return {
      body: `<g id="temps">${areas}${edges}</g><g id="arrets">${drawOrder(seen).map((s) => marker(t.put(s.at), s.mode, t.k, !near.has(s))).join('')}</g>${body}`,
      rows,
      notes: [
        `Depuis le centre de la parcelle ou du lieu, par les rues, à 4 km/h : ${MINUTES.map((m) => fr(metres(m))).join(', ')} m. Sans la pente, les feux ni la descente aux quais.`,
        `Contour simplifié par l’IGN, parfois 80 m trop loin, soit environ une minute.${over ? ' La zone de 15 min dépasse la feuille ; la légende compte aussi ce qui est au-delà.' : ''}`,
        ...(lost ? [`${lost}.`] : []),
        ...net.notes,
        ...unnamed(left),
      ],
    };
  },
  read({ net, bands }, p) {
    const i = bands.findIndex((a) => holds(a, p));
    const s = nearest(net.stops, p, 60);
    const when = (b: number) => (b < 0 ? 'Plus de 15 min à pied' : `${span(b)} à pied`);
    return s ? `${when(bandOf(bands, s.doors))} · ${describeStop(net, s)}` : when(i);
  },
};

interface Frequency { net: Network; service: Service }
const STEPS = ['#84b9f3', '#519ced', '#2370cd', '#1757ac', '#0e3d7e'];
const SIZES = [0.9, 1.25, 1.65, 2.1, 2.6];
const dayOf = (s: Service, stop: Stop): number | null => passages(stop, s.day);
const about = (n: number): string => (n > 0 && n < 1 ? 'moins de 1' : fr(n));

const frequencyMap: ThemeMap<Frequency> = {
  id: 'transports-frequence',
  title: 'Fréquence des transports',
  legend: 'Passages par jour de semaine, tous sens et lignes · arrêts',
  source: 'Île-de-France Mobilités, offre hebdomadaire moyenne hors vacances (Licence Ouverte 2.0) ; arrêts, lignes et tracés (Licence Ouverte 2.0 et ODbL).',
  scale: 5000,
  missing: 'Fréquence des transports : non récupérée',
  async load(r) {
    const b = around(r.view);
    if (!(await inIdf(r.frame, b))) throw new NotCovered('Cette source n’est utilisable que si toute la carte est en Île-de-France.');
    const net = await network(r, b);
    return { net, service: await once(`frequence ${placeKey(r, b)}`, () => loadService(net)) };
  },
  draw({ net, service }, t) {
    const stops = net.stops.filter((s) => inside(s.at, t.view));
    const rank = new Map(stops.map((s) => [s, passageClass(dayOf(service, s))]));
    const size = (s: Stop) => SIZES[Math.max(0, rank.get(s)!)];
    const dot = ([x, y]: Pt, c: number) => (c < 0
      ? `<circle cx="${f(x)}" cy="${f(y)}" r="${f(1.1 * t.k)}" fill="${PALE}" stroke="${INK}" stroke-width="${f(0.2 * t.k)}" stroke-dasharray="${f(0.7 * t.k)} ${f(0.5 * t.k)}"/>`
      : `<circle cx="${f(x)}" cy="${f(y)}" r="${f(SIZES[c] * t.k)}" fill="${STEPS[c]}" stroke="${PAPER}" stroke-width="${f(0.3 * t.k)}"/>`);
    const base = [...new Set(net.tracks.flatMap((r) => pieces(r.line, t.view).map(t.line)))].join('');
    const { body, left } = labels(net, stops, t, true, size, (s) => { const n = dayOf(service, s); return n === null ? 'non renseigné' : `${about(n)} par jour`; });
    const rows: ThemeRow[] = PASSAGES.map((label, i) => ({ c: own(`p${i}`, label, STEPS[i]), value: fr(stops.filter((s) => rank.get(s) === i).length), swatch: (x: number, y: number, w: number, h: number) => dot([x + w / 2, y + h / 2], i) })).reverse();
    const missing = stops.filter((s) => rank.get(s)! < 0);
    if (missing.length) rows.push({ c: { ...own('inconnu', 'Non renseigné', PALE), unknown: true }, value: fr(missing.length), swatch: (x, y, w, h) => dot([x + w / 2, y + h / 2], -1) });
    const met = [...new Set(stops.flatMap((s) => s.lines))];
    const waits = WAIT_LABELS.map((_, i) => MODES.map((m) => lineNames(net, met, (l) => l.mode === m && l.id in service.wait && waitClass(service.wait[l.id]) === i)));
    const shown = WAIT_LABELS.map((_, i) => i).filter((i) => waits[i].some((n) => n.length));
    const texts = fit(14, (most) => shown.map((i) => `Intervalle · ${waits[i].flatMap((n, m) => (n.length ? [`${SHORT[MODES[m]]} ${some(n, most)}`] : [])).join(' ; ')}`));
    shown.forEach((i, at) => rows.push({ c: own(`w${i}`, texts[at]), value: '', swatch: (x, y, _w, h) => `<text x="${f(x)}" y="${f(y + h * 0.68)}" font-size="${f(1.95 * t.k)}" font-weight="600" fill="${INK}">${WAIT_LABELS[i]}</text>` }));
    return {
      body: `<g id="lignes" fill="none" stroke="${MUTED}" stroke-opacity="0.55" stroke-width="${f(0.3 * t.k)}"><path d="${base}"/></g><g id="arrets">${[...stops].sort((a, b) => rank.get(a)! - rank.get(b)!).map((s) => dot(t.put(s.at), rank.get(s)!)).join('')}</g>${body}`,
      rows,
      notes: [
        ...(stops.length ? [] : [NONE]),
        'Intervalle : temps moyen entre deux véhicules dans un même sens, de 7 h à 19 h en semaine, à l’arrêt le mieux servi du secteur. « ≤ 10 min » : entre 5 et 10 min, et ainsi de suite.',
        `Semaine moyenne hors vacances scolaires${service.year ? `, année ${service.year}` : ', année non précisée'}. Une ligne créée ou modifiée depuis n’y est pas à jour.`,
        ...unnamed(left),
      ],
    };
  },
  read({ net, service }, p) {
    const s = nearest(net.stops, p, 60);
    if (!s) return '';
    const n = dayOf(service, s);
    return `${describeStop(net, s)} · ${n === null ? 'passages non renseignés' : `${about(n)} passages par jour de semaine, ${about(passages(s, service.sunday) ?? 0)} le dimanche`}`;
  },
};

const RIDES: { id: Facility; label: string; color: string; width: number; dash?: number[] }[] = [
  { id: 'piste', label: 'Piste cyclable, séparée des voitures', color: '#0e3d7e', width: 1.1 },
  { id: 'partagee', label: 'Voie verte ou allée partagée avec les piétons', color: '#00b894', width: 1.1, dash: [2.6, 0.7] },
  { id: 'velorue', label: 'Vélorue, où le vélo est prioritaire', color: '#00b894', width: 0.7, dash: [3, 0.5, 0.5, 0.5] },
  { id: 'bande', label: 'Bande peinte sur la chaussée', color: '#519ced', width: 0.7 },
  { id: 'bus', label: 'Couloir de bus ouvert aux vélos', color: '#f47230', width: 0.8, dash: [1.4, 0.7] },
  { id: 'contresens', label: 'Double sens cyclable, sans bande peinte', color: MUTED, width: 0.4, dash: [0.5, 0.6] },
];

const cycleMap: ThemeMap<Cycling> = {
  id: 'transports-velo',
  title: 'Aménagements cyclables',
  legend: 'Longueur des tracés sur la carte',
  source: '© les contributeurs d’OpenStreetMap (ODbL).',
  scale: 5000,
  missing: 'Aménagements cyclables : non récupérés',
  load: (r) => once(`velo ${placeKey(r, r.view)}`, () => loadCycling(r.frame, r.view)),
  draw(data, t) {
    const style = (r: (typeof RIDES)[number]) => `fill="none" stroke="${r.color}" stroke-width="${f(r.width * t.k)}" stroke-linejoin="round"${r.dash ? ` stroke-dasharray="${r.dash.map((d) => f(d * t.k)).join(' ')}"` : ''}`;
    const body = [...RIDES].reverse().map((r) => {
      const d = data.rides.filter((x) => x.kind === r.id).flatMap((x) => pieces(x.line, t.view).map(t.line)).join('');
      return d && `<g id="${r.id}"><path d="${d}" ${style(r)}/></g>`;
    }).join('');
    const rows = RIDES.map((r): ThemeRow => {
      const m = data.rides.filter((x) => x.kind === r.id).reduce((s, x) => s + lengthIn(x.line, t.view), 0);
      return { c: own(r.id, r.label, r.color), value: m < 1000 ? `${fr(m)} m` : `${fr(m / 1000, 1)} km`, swatch: (x, y, w, h) => `<path d="M${f(x)} ${f(y + h / 2)}h${f(w)}" ${style(r)}/>` };
    });
    return {
      body, rows,
      notes: [
        ...(body ? [] : ['La source n’indique aucun aménagement cyclable sur cette carte.']),
        `Relevé par des bénévoles, état du ${data.day}. Un aménagement récent ou peu connu peut manquer : vérifiez sur place.`,
        'Une piste dessinée de chaque côté d’une rue compte deux fois ; une rue avec deux bandes compte une fois. Si les deux côtés diffèrent, seul l’aménagement le plus protecteur est montré.',
        'Une rue sans trait n’est pas interdite aux vélos : elle n’a pas d’aménagement connu. Les rues piétonnes ouvertes aux vélos ne sont pas montrées.',
      ],
    };
  },
  read(data, p) {
    let best: Cycling['rides'][number] | null = null;
    let d = 8;
    for (const r of data.rides) {
      for (let i = 1; i < r.line.length; i++) {
        const [a, b] = [r.line[i - 1], r.line[i]];
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const u = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
        const e = Math.hypot(p[0] - a[0] - u * dx, p[1] - a[1] - u * dy);
        if (e < d) { d = e; best = r; }
      }
    }
    return best ? `${RIDES.find((r) => r.id === best!.kind)!.label}${best.name ? ` · ${best.name}` : ''}` : '';
  },
};

export const maps: ThemeMap[] = [theme(stopsMap), theme(walkMap), theme(frequencyMap), theme(cycleMap)];
