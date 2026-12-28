/** Flooding: the regulatory plan, the hazard studies and the groundwater, on three separate sheets. */

import type { Pt } from '../../../volume/frame';
import { INK, PAPER, type Klass } from '../../classes';
import type { Box, Poly } from '../../geo';
import { theme, type ThemeTools } from '../../theme';
import { drawing, facts, features, plain, shapesOf, zones, type Drawn, type Zone } from './brgm';
import {
  blank, cut, frDay, GEORISQUES, GEORISQUES_UNREAD, GREEN, INDICATIVE, KINDS, kindOf, limit, nameOf, namesOf, paint, notCovered, NOT_COVERED, NOTHING, onParcel, ORANGE, OTHER_KIND, RAMP, row, say, veil, type Answer,
} from './common';
import { beyond, city, communes, envelopes, parisOf, type Commune, type Envelope } from './others';
import { gapTo, inAny, middle, place, share, within } from './shapes';

/** Is a place in a shape: a point, or the parcel it reaches into. */
export type Test = (polys: Poly[]) => boolean;
export const atPoint = (p: Pt): Test => (polys) => inAny(p, polys);
export const atPlace = (parcel: Poly[]): Test => within(place(parcel));
/** Metres from the place to a shape. */
export type Away = (polys: Poly[]) => number;
export const fromPoint = (p: Pt): Away => (polys) => gapTo([{ ring: [p], holes: [] }], polys);
export const fromPlace = (parcel: Poly[]): Away => { const here = place(parcel); return (polys) => gapTo(here, polys); };
/** Plans colour the blocks and leave the streets white: next to a zone, white is not "outside". */
const BESIDE = 60;

// ---- 1. Regulatory plan ----

interface CityFlood { code: string; polys: Poly[] }
export interface PlanData {
  view: Box; parcel: Poly[]; paris: Poly[]; outside: boolean;
  city: CityFlood[]; zones: Zone[]; limits: Envelope[];
  /** Communes with a flood plan, whether or not its zones are published. */
  subject: { commune: Commune; plan: string; state: 'approuvé' | 'prescrit' }[];
}

/** Zones of the Paris plan, named as in the City's data sheet. */
export const PPRI: Klass[] = [
  { id: 'V', label: 'Zone verte', fill: GREEN, hatch: { color: PAPER, kind: 'dots' } },
  { id: 'BC', label: 'Zone bleu clair', fill: RAMP[0] },
  { id: 'BCH', label: 'Zone bleu clair hachurée', fill: RAMP[0], hatch: { color: INK, kind: 'diagonal' } },
  { id: 'BS', label: 'Zone bleu sombre', fill: RAMP[2] },
  { id: 'BSH', label: 'Zone bleu sombre hachurée', fill: RAMP[2], hatch: { color: PAPER, kind: 'diagonal' } },
  { id: 'R', label: 'Zone rouge', fill: ORANGE, hatch: { color: INK, kind: 'cross' } },
];
/**
 * Règlement of the Paris plan, on its zoning maps: « La zone bleu clair comprend (outre les parcelles et îlots représentés en bleu clair
 * sur les cartes de zonage) l’ensemble des voiries bordant les zones bleues, verte et rouge, la limite étant prise à l’axe de la voirie »;
 * the red zone includes « les ponts enjambant la Seine et l’Allée des Cygnes, représentés pour des contraintes de lisibilité en blanc ».
 */
const WHITE_PARIS = 'les rues qui bordent une zone sont en zone bleu clair jusqu’à leur axe ; les ponts sur la Seine et l’allée des Cygnes sont en zone rouge';
const PLAN_PARIS = 'PPRI de Paris, révisé le 19/04/2007';

/** The same plan is written in two ways by two datasets: case, accents and dashes do not count. */
const sameName = (s: string): string => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

export function planAnswer(d: PlanData, test: Test, away: Away): Answer {
  const own = d.zones.filter((z) => test(z.polys));
  const names = [
    ...PPRI.filter((c) => d.city.some((z) => z.code === c.id && test(z.polys))).map((c) => `« ${c.label} » du ${PLAN_PARIS}`),
    ...namesOf(own, own.length > 1 || d.city.some((z) => test(z.polys)) ? 70 : 130),
  ];
  if (names.length) return { is: 'zone', text: `${[...new Set(names)].join(' + ')}. Lire le règlement de cette zone` };
  const around = d.limits.filter((e) => test(e.polys));
  if (around.length) return { is: 'zone', text: `dans le périmètre d’un plan (${[...new Set(around.map((e) => e.name))].join(', ')}), zone précise non publiée ici. Lire le plan` };
  type Next = { name: string; m: number; paris?: boolean };
  const next = ([
    ...PPRI.map((c) => ({ name: `« ${c.label} » du ${PLAN_PARIS}`, m: Math.min(Infinity, ...d.city.filter((z) => z.code === c.id).map((z) => away(z.polys))), paris: true })),
    ...d.zones.map((z) => ({ name: nameOf(z, 90), m: away(z.polys) })),
  ] as Next[]).sort((a, b) => a.m - b.m)[0];
  if (next?.m <= BESIDE) return { is: 'non-couvert', text: `hors des zones colorées, mais à ${Math.max(1, Math.round(next.m))} m de : ${next.name}. ${next.paris ? `Dans ce plan, ${WHITE_PARIS}` : 'Les plans ne colorent pas toujours les rues'} : lire le plan` };
  if (test(d.paris)) return { is: 'hors', text: `secteur étudié, hors de toute zone du ${PLAN_PARIS}. Ce plan ne traite que le débordement de la Seine` };
  // Several plans may cover one commune: naming only the first sends to the wrong river.
  const plans = [...new Map(d.subject.filter((x) => test(x.commune.polys)).map((x) => [sameName(x.plan), x])).values()]
    .map((x) => ({ ...x, m: Math.min(Infinity, ...d.zones.filter((z) => sameName(z.plan) === sameName(x.plan)).map((z) => away(z.polys))) }))
    .sort((a, b) => (a.m === b.m ? 0 : a.m - b.m));
  if (plans.length === 1) return { is: 'non-couvert', text: `${NOTHING}. La commune a pourtant un plan inondation ${plans[0].state} (${plans[0].plan}) : le consulter` };
  if (plans.length) return { is: 'non-couvert', text: `${NOTHING}. La commune a pourtant ${plans.length} plans inondation : ${plans.map((x) => `${x.plan}, ${x.state}${Number.isFinite(x.m) ? ` (zone la plus proche à ${Math.round(x.m / 10) * 10} m)` : ''}`).join(' ; ')}. Les consulter` };
  return { is: 'non-couvert', text: NOTHING };
}

const plan = theme<PlanData>({
  id: 'inondation-plan',
  title: 'Inondation : plan réglementaire',
  legend: 'Zones du plan de prévention (PPRI) · part de la carte',
  source: `Ville de Paris, PLU (2024), ODbL ; ${GEORISQUES} : zonage des PPR ; Géoportail de l’Urbanisme : servitudes PM1.`,
  missing: 'Plan inondation : non récupéré. Cela ne veut pas dire « aucun risque »',
  async load({ frame, view, parcel }) {
    const all = await communes(frame, view);
    const paris = parisOf(all);
    const outside = beyond(paris, view);
    const [cityZones, limits, state, sea, approved, planned] = await Promise.all([
      paris.length ? city('plub_pprizone', frame, view) : [],
      envelopes(frame, view),
      outside ? zones('PPRN_ZONE_INOND', frame, view) : [],
      outside ? zones('PPRN_ZONE_SUBMAR', frame, view) : [],
      outside ? features('risques', 'PPRN_COMMUNE_RISQINOND_APPROUV', frame, view) : [],
      outside ? features('risques', 'PPRN_COMMUNE_RISQINOND_PRESCRIT', frame, view) : [],
    ]);
    const known = new Set(PPRI.map((c) => c.id));
    const cityFlood = cityZones.map(({ v, polys }) => ({ code: String(v.zonage), polys }));
    if (cityFlood.some((z) => !known.has(z.code))) throw new Error('zone inconnue dans les données de la Ville de Paris');
    const key = (z: Zone) => `${z.id}|${z.code}|${z.name}|${JSON.stringify(z.polys[0]?.ring.slice(0, 3))}`;
    const twice = new Set(state.map(key));
    const plans = (raw: typeof approved, s: 'approuvé' | 'prescrit') => raw.map((f) => ({
      commune: { code: String(f.properties.cod_commune), polys: shapesOf(f, frame) }, plan: String(f.properties.lib_pprn), state: s,
    }));
    return {
      view, parcel, paris, outside, city: cityFlood,
      // Inside Paris the City's copy is drawn: both were compared and agree.
      zones: [...state, ...sea.filter((z) => !twice.has(key(z)))].filter((z) => !z.id.startsWith('75DGPR')),
      limits: limits.filter((e) => e.topic === 'eau' || e.topic === 'inconnu'),
      subject: [...plans(approved, 'approuvé'), ...plans(planned, 'prescrit')].filter((s) => !s.commune.code.startsWith('75')),
    };
  },
  draw(d, t) {
    const body: string[] = [];
    const rows = [];
    for (const c of KINDS.concat(OTHER_KIND as (typeof KINDS)[number])) {
      const own = d.zones.filter((z) => kindOf(z).id === c.id).flatMap((z) => z.polys);
      if (!own.length) continue;
      // Beside the Paris zones, whose blues mean something else, the State's are dotted.
      const k: Klass = d.paris.length ? { ...c, hatch: { color: INK, kind: 'dots' }, label: `Hors Paris : type ${c.label}` } : { ...c, label: `Type ${c.label}` };
      body.push(paint(t, k, own));
      rows.push(row({ ...k, label: k.label.replace('ype Zone', 'ype : zone') }, share(own, d.view)));
    }
    const cityRows = PPRI.flatMap((c) => {
      const own = d.city.filter((z) => z.code === c.id).flatMap((z) => z.polys);
      body.push(paint(t, c, own));
      return own.length ? [row(c, share(own, d.view))] : [];
    });
    const marks = limit(t, d.limits.filter((e) => !/PPRi_Paris/i.test(e.file)).flatMap((e) => e.polys));
    const notes = [INDICATIVE];
    if (d.zones.length) {
      const plans = [...new Set(d.zones.map((z) => (z.plan ? `${z.plan} (${[z.state.toLowerCase(), z.date].filter(Boolean).join(' le ')})` : '')).filter(Boolean))];
      const about = 'Type : donné par la base nationale. Seul le règlement du plan dit ce qui est permis.';
      if (!d.paris.length && plans.length) notes.push(`Plans : ${plans.slice(0, 3).join(' ; ')}${plans.length > 3 ? ` ; et ${plans.length - 3} autres` : ''}.`);
      // The national base may lag behind the act in force.
      const last = d.zones.map((z) => z.date.split('/').reverse().join('-')).sort().pop() ?? '';
      const newer = d.limits.filter((e) => e.date && e.date > last && e.topic === 'eau').sort((a, b) => (a.date! < b.date! ? 1 : -1))[0];
      if (newer) notes.push(`Attention : acte plus récent au Géoportail de l’Urbanisme (${cut(newer.name, 60)}, ${frDay(newer.date!)}). Les zones dessinées${d.paris.length ? ' hors Paris' : ''} peuvent être périmées.`);
      notes.push(about);
    }
    if (d.paris.length) notes.push(`Paris : ${PLAN_PARIS}, copie de la Ville. Le règlement est annexé au PLU (servitude PM1).`,
      `Attention au blanc à Paris : selon le règlement, ${WHITE_PARIS}. La carte ne les colore pas et les pourcentages ne les comptent pas.`);
    return {
      body: veil(body.join('')) + codes(d.zones, d.view, t) + marks,
      rows: [
        ...cityRows, ...rows,
        ...(marks ? [row({ id: 'perimetre', label: 'Limite d’un plan (servitude PM1)', fill: INK, unknown: true }, '', 'line')] : []),
        blank(d.outside ? 'Aucune zone publiée ici (les rues ne sont pas toujours colorées). Ne veut pas dire « aucun risque »' : 'Hors des zones, ou rue et pont que le plan ne colore pas'),
      ],
      total: onParcel(planAnswer(d, atPlace(d.parcel), fromPlace(d.parcel)), d.parcel),
      notes,
    };
  },
  read(d, p) {
    const url = d.zones.find((z) => z.url && inAny(p, z.polys))?.url;
    return `${say(planAnswer(d, atPoint(p), fromPoint(p)))}${url ? ` Règlement : ${url}` : ''}`;
  },
});

/** Edges of the zones, which may share a colour, and their codes where there is room. */
export function codes(all: Zone[], view: Box, t: ThemeTools): string {
  const size = 2.4 * t.k;
  const edges = all.length ? `<path d="${all.map((z) => t.path(z.polys)).join('')}" fill="none" stroke="${PAPER}" stroke-width="${(0.25 * t.k).toFixed(2)}"/>` : '';
  return edges + all.map((z) => {
    if (!z.code || z.code.length > 8) return '';
    const m = middle(z.polys, view);
    if (!m || m.width * t.mm < z.code.length * size * 0.6 + 2) return '';
    const [x, y] = t.put(m.at);
    return t.label([x, y + size * 0.35], size, z.code, 'text-anchor="middle"');
  }).join('');
}

// ---- 2. Hazard studies ----

/** Scenarios of the European flood directive; the service draws each in its own colour. */
export const SCENARIOS: (Klass & { color: string; short: string })[] = [
  { id: 'rare', color: '130,240,160', short: 'crue rare ou millénale', label: 'Rare ou millénale', fill: RAMP[0] },
  { id: 'climat', color: '66,166,150', short: 'submersion centennale avec changement climatique', label: 'Centennale, avec changement climatique', fill: RAMP[1], hatch: { color: PAPER, kind: 'dots' } },
  { id: 'moyen', color: '80,190,155', short: 'crue moyenne ou centennale', label: 'Moyenne ou centennale', fill: RAMP[2] },
  { id: 'frequent', color: '35,95,35', short: 'crue fréquente ou décennale', label: 'Fréquente ou décennale', fill: RAMP[3] },
];
export const CAUSES = [
  { id: '01', name: 'débordement de cours d’eau', layers: ['01FOR', '02MOY', '04FAI'] },
  { id: '02', name: 'ruissellement', layers: ['01FOR', '02MOY', '04FAI'] },
  { id: '03', name: 'submersion par la mer', layers: ['01FOR', '02MOY', '03MCC', '04FAI'] },
];
export interface HazardData {
  view: Box; parcel: Poly[];
  floods: { scenario: string; cause: string; polys: Poly[] }[];
  studied: Poly[]; names: string[];
  /** National rough envelope of 2011, by cause. */
  rough: { cause: string; polys: Poly[] }[];
}
export function toFloods(drawn: Drawn[], cause: string): HazardData['floods'] {
  return drawn.map((d) => {
    const s = SCENARIOS.find((x) => x.color === d.color);
    if (!s) throw new Error('scénario de crue inconnu dans la réponse de Géorisques');
    return { scenario: s.id, cause, polys: d.polys };
  });
}

/** The State's service lost some accents for good ("Vall?es"). Only whole words that leave no doubt are written again. */
export const mended = (s: string): string => [['Vall?e', 'Vallée'], ['vall?e', 'vallée'], ['S?vre', 'Sèvre'], ['agglom?ration', 'agglomération'], ['Agglom?ration', 'Agglomération'], ['M?tropole', 'Métropole'], ['afluent', 'affluent']]
  .reduce((t, [from, to]) => t.replaceAll(from, to), s);

export function hazardAnswer(d: HazardData, test: Test, away: Away): Answer {
  const hit = d.floods.filter((f) => test(f.polys));
  const rough = d.rough.filter((r) => test(r.polys)).map((r) => r.cause);
  const also = rough.length ? `dans l’enveloppe approchée des inondations potentielles de 2011 (${rough.join(', ')})` : '';
  if (hit.length) {
    const text = CAUSES.flatMap(({ name }) => {
      const own = SCENARIOS.filter((s) => hit.some((h) => h.cause === name && h.scenario === s.id)).map((s) => s.label.toLowerCase()).reverse();
      return own.length ? [`${name}, inondable en crue ${own.join(' ; ')}`] : [];
    }).join(' + ');
    return { is: 'zone', text };
  }
  const m = Math.min(Infinity, ...d.floods.map((f) => away(f.polys)));
  const next = m <= BESIDE ? `. Mais une surface inondable est à ${Math.max(1, Math.round(m))} m` : '';
  if (test(d.studied)) return { is: 'hors', text: `dans le territoire étudié (TRI ${d.names.join(', ')}), hors des surfaces inondables dessinées. Tout n’y est pas étudié${also ? `. Mais ${also}` : ''}${next}` };
  if (also) return { is: 'zone', text: `hors étude détaillée, mais ${also}${next}` };
  return { is: 'non-couvert', text: `${NOTHING}${next}` };
}

const ROUGH: Klass = { id: 'enveloppe', label: 'Enveloppe approchée des inondations potentielles (2011, au 1:100 000)', fill: '#f8cfb8' };
const hazard = theme<HazardData>({
  id: 'inondation-alea',
  title: 'Inondation : études d’aléa',
  legend: 'Surface inondable · part de la carte',
  source: `${GEORISQUES_UNREAD} : directive inondation (territoires à risque important) ; enveloppes approchées EAIP (2011).`,
  scale: 5000,
  missing: 'Études d’inondation : non récupérées. Cela ne veut pas dire « aucun risque »',
  async load({ frame, view, parcel }) {
    const [limits, about, river, sea, ...drawn] = await Promise.all([
      drawing('LIMITETRI', frame, view, 'stroke'),
      facts('LIMITETRI', frame, view),
      // As a drawing: the objects themselves cover whole valleys (8 MB and one minute in Tours).
      drawing('EAIP_CE_GE', frame, view),
      drawing('EAIP_SM_GE', frame, view),
      ...CAUSES.map((c) => drawing(c.layers.map((l) => `ALEA_SYNT_${c.id}_${l}`).join(','), frame, view)),
    ]);
    // Perimeter and names come from two answers: one without the other is a wrong answer.
    if (!limits.length !== !about.length) throw new Error('périmètres d’étude incomplets');
    return {
      view, parcel, floods: drawn.flatMap((d, i) => toFloods(d, CAUSES[i].name)),
      studied: limits.flatMap((l) => l.polys), names: [...new Set(about.map((f) => mended(f.v.nom ?? '').replace(/_/g, ' ').replace(/^TRI\s+(d[eu’]\s*)?/i, '')).filter(Boolean))],
      rough: [{ cause: 'cours d’eau', polys: river.flatMap((f) => f.polys) }, { cause: 'mer', polys: sea.flatMap((f) => f.polys) }],
    };
  },
  draw(d, t) {
    const rough = d.rough.flatMap((r) => r.polys);
    const areas = SCENARIOS.map((s) => ({ s, own: d.floods.filter((f) => f.scenario === s.id).flatMap((f) => f.polys) }));
    const partial = share(notCovered(d.studied, d.view), d.view) !== 'absente';
    const notes = [INDICATIVE];
    if (d.studied.length) notes.push(`Territoire étudié : TRI ${d.names.join(', ')}. Seuls certains cours d’eau ou rivages y sont étudiés ; un scénario absent peut ne pas avoir été cartographié.`);
    else notes.push('Aucune étude détaillée (TRI) publiée ici. L’enveloppe approchée est trop grossière pour juger une parcelle.');
    const causes = CAUSES.filter((c) => d.floods.some((f) => f.cause === c.name)).map((c) => c.name);
    if (causes.length) notes.push(`Causes cartographiées ici : ${causes.join(', ')}. Pluies fortes et réseaux saturés ne sont pas montrés.`);
    notes.push('Étude, pas règlement : voir la carte du plan réglementaire.');
    return {
      body: (partial ? t.areas(NOT_COVERED, notCovered(d.studied, d.view)) : '')
        + veil(paint(t, ROUGH, rough) + areas.map(({ s, own }) => paint(t, s, own)).join('')) + limit(t, rough, ORANGE) + limit(t, d.studied),
      rows: [
        ...areas.filter(({ s, own }) => d.studied.length && (own.length || s.id !== 'climat')).reverse().map(({ s, own }) => row(s, share(own, d.view))),
        row(ROUGH, share(rough, d.view)),
        ...(partial ? [row({ ...NOT_COVERED, label: 'Pas d’étude détaillée ici' })] : []),
        blank(d.studied.length ? 'Étudié, hors des zones dessinées' : 'Aucune zone publiée ici. Ne veut pas dire « aucun risque »'),
      ],
      total: onParcel(hazardAnswer(d, atPlace(d.parcel), fromPlace(d.parcel)), d.parcel),
      notes,
    };
  },
  read: (d, p) => say(hazardAnswer(d, atPoint(p), fromPoint(p))),
});

// ---- 3. Groundwater ----

export const WATER_TABLE: Klass[] = [
  { id: '1', label: 'Débordement de nappe possible', fill: RAMP[2] },
  { id: '2', label: 'Inondation de cave possible', fill: RAMP[0] },
  { id: '0', label: 'Ni l’un ni l’autre selon cette carte', fill: PAPER },
  { id: 'autre', label: 'Autre classe', fill: '#928b79', hatch: { color: PAPER, kind: 'dots' } },
];
export interface GroundwaterData {
  view: Box; parcel: Poly[];
  cells: { code: string; name: string; trust: string; polys: Poly[] }[];
  /** Null when the sheet is outside Paris and its three neighbouring departments. */
  cellars: Poly[] | null;
}
const CELLARS: Klass = { id: 'caves', label: 'Caves inondées par une crue type 1910 (Paris et petite couronne)', fill: 'none', hatch: { color: INK, kind: 'dots' } };

export function groundwaterAnswer(d: GroundwaterData, test: Test): Answer {
  const hit = d.cells.filter((c) => test(c.polys));
  const cellar = d.cellars && test(d.cellars) ? 'dans une zone de caves inondées en cas de crue type 1910' : '';
  if (!hit.length) return cellar ? { is: 'zone', text: cellar } : { is: 'non-couvert', text: NOTHING };
  const text = [...new Set(hit.map((c) => `${c.name.charAt(0).toLowerCase()}${c.name.slice(1)} (fiabilité ${c.trust || 'non précisée'})`))].join(' + ');
  const wet = cellar || hit.some((c) => c.code !== '0');
  return { is: wet ? 'zone' : 'hors', text: `${wet ? '' : 'secteur étudié : '}${text}${cellar ? ` + ${cellar}` : ''}` };
}

const groundwater = theme<GroundwaterData>({
  id: 'inondation-nappe',
  title: 'Remontée de nappe et caves',
  legend: 'Eau venant du sous-sol · part de la carte',
  source: `${GEORISQUES} : zones sensibles aux remontées de nappes ; Ville de Paris : zones des caves inondées, 1910 (données de 2017), ODbL.`,
  scale: 5000,
  missing: 'Remontée de nappe : non récupérée. Cela ne veut pas dire « aucun risque »',
  async load({ frame, view, parcel }) {
    const near = (await communes(frame, view)).some((c) => /^(75|92|93|94)/.test(c.code));
    const [raw, cellars] = await Promise.all([features('risques', 'REMNAPPE', frame, view), near ? city('zones-de-caves-inondees-1910', frame, view) : null]);
    return {
      view, parcel, cellars: cellars && cellars.flatMap((z) => z.polys),
      cells: raw.map((f) => {
        const code = String(f.properties.gridcode);
        return { code: ['0', '1', '2'].includes(code) ? code : 'autre', name: plain(String(f.properties.classe || 'classe non précisée')), trust: String(f.properties.fiab_tot ?? '').toLowerCase(), polys: shapesOf(f, frame) };
      }),
    };
  },
  draw(d, t) {
    const by = (id: string) => d.cells.filter((c) => c.code === id).flatMap((c) => c.polys);
    const gap = notCovered(d.cells.flatMap((c) => c.polys), d.view);
    const partial = !['absente', '< 1 %'].includes(share(gap, d.view)) || !d.cells.length;
    return {
      body: (partial ? t.areas(NOT_COVERED, gap) : '') + veil(WATER_TABLE.filter((c) => c.id !== '0').map((c) => paint(t, c, by(c.id))).join(''))
        + (d.cellars?.length ? paint(t, CELLARS, d.cellars) : ''),
      rows: [
        ...WATER_TABLE.filter((c) => c.id !== '0' && (c.id !== 'autre' || by(c.id).length)).map((c) => row(c, share(by(c.id), d.view))),
        ...(d.cellars ? [row(CELLARS, share(d.cellars, d.view))] : []),
        ...(partial ? [row(NOT_COVERED)] : []),
        blank(WATER_TABLE[2].label),
      ],
      total: onParcel(groundwaterAnswer(d, atPlace(d.parcel)), d.parcel),
      ...(d.cellars ? {} : { source: `${GEORISQUES} : zones sensibles aux remontées de nappes.` }), // outside Paris the city's cellar map is not asked for
      notes: [
        INDICATIVE,
        'Carte nationale par carrés de 250 m environ : elle ne permet pas de juger une parcelle. Seule une étude de sol avec suivi de la nappe le peut.',
        ...(d.cellars ? ['Caves : hypothèse d’une crue comme celle de 1910, distincte du plan réglementaire.'] : []),
      ],
    };
  },
  read: (d, p) => say(groundwaterAnswer(d, atPoint(p))),
});

export const maps = [plan, hazard, groundwater];
export const ofFlood = { plan, hazard, groundwater };
