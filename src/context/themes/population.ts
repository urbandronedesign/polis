/** Who lives around the site: density, ages, households and standard of living, by INSEE squares of 200 m. */

import type { Pt } from '../../volume/frame';
import { ACCENT, INK, PALE, PAPER, type Klass } from '../classes';
import { areaIn, clipRing, hatch, type Poly } from '../geo';
import { theme, type ThemeDrawing, type ThemeMap, type ThemeTools } from '../theme';
import { HECTARES, loadPopulation, ratio, residents, shown, squareAt, sum, type Edition, type Field, type PopData, type Square } from './population/squares';

// The blue ramp of `classes.ts`, checked as an ordinal scale on white with the dataviz validator.
const RAMP = ['#84b9f3', '#519ced', '#257de0', '#1b64be', '#0f4a96', '#0a2a57'];
const UNKNOWN: Klass = { id: 'inconnu', label: 'Non renseigné', fill: PALE, unknown: true };

const n = (v: number): string => String(+v.toFixed(2));
const fr = (v: number, digits = 0): string => v.toLocaleString('fr-FR', { maximumFractionDigits: digits });
/** Two figures only: squares cut by the edge make any total approximate. */
const about = (v: number): string => fr(v >= 10 ? Number(v.toPrecision(2)) : Math.round(v));
const pct = (v: number | null): string => (v === null ? 'non renseigné' : v > 0 && v < 0.005 ? '< 1 %' : `${fr(v * 100)} %`);
const euros = (v: number): string => `${fr(Math.round(v / 100) * 100)} €`;

interface Spec {
  id: string;
  title: string;
  legend: string;
  /** Lower bounds of the classes after the first one. */
  limits: number[];
  labels: string[];
  value(s: Square): number | null;
  say(v: number): string;
  /** Short form, for the legend. */
  short(v: number): string;
  /** False for the number of residents, which INSEE never estimates. */
  estimates: boolean;
  total(d: PopData, t: ThemeTools): string | null;
  notes(d: PopData, t: ThemeTools): string[];
}

export function classOf(m: Pick<Spec, 'limits'>, v: number | null): string {
  // Rounded first, so that 0.1 + 0.2 does not fall under 0.3.
  return v === null ? UNKNOWN.id : `c${m.limits.filter((l) => +v.toFixed(9) >= l).length}`;
}
const share = (top: Field[], under: Field) => (s: Square): number | null => {
  const [a, b] = [sum(s, top), s[under]];
  return a === null || !b ? null : a / b;
};

const YOUNG: Field[] = ['ind_0_3', 'ind_4_5', 'ind_6_10', 'ind_11_17'];
const OLD: Field[] = ['ind_65_79', 'ind_80p'];
/** The same limits for both ages, so that the two maps compare. */
const AGE_LIMITS = [0.1, 0.15, 0.2, 0.25, 0.3];
const AGE_LABELS = ['Moins de 10 %', '10 à 15 %', '15 à 20 %', '20 à 25 %', '25 à 30 %', '30 % et plus'];

const SPECS: Spec[] = [
  {
    id: 'pop-densite', title: 'Densité de population', legend: 'Habitants par hectare · habitants de la carte',
    limits: [10, 50, 150, 300, 450], labels: ['Moins de 10', '10 à 50', '50 à 150', '150 à 300', '300 à 450', '450 et plus'],
    value: (s) => (s.ind === null ? null : s.ind / HECTARES),
    say: (v) => `${fr(v, v < 10 ? 1 : 0)} habitants par hectare`, short: (v) => `${fr(v, v < 10 ? 1 : 0)}/ha`,
    estimates: false,
    total: ({ squares }, { view }) => {
      const all = residents(squares, view);
      const hectares = ((view.x1 - view.x0) * (view.y1 - view.y0)) / 10_000;
      return `Sur la carte : environ ${about(all)} habitants, soit ${about(all / hectares)} par hectare`;
    },
    notes: () => [
      'Un hectare = 100 m × 100 m. Chaque carré compte ses rues, parcs et gares : ce n’est pas la densité d’un îlot.',
      'Le nombre d’habitants est réel dans tous les carrés. Dans un grand ensemble, il peut être placé dans le carré voisin.',
      'Ne pas comparer ce total avec le recensement d’une commune : l’INSEE le déconseille, les deux ne comptent pas les mêmes personnes.',
    ],
  },
  {
    id: 'pop-jeunes', title: 'Moins de 18 ans', legend: 'Part dans chaque carré · habitants de la carte',
    limits: AGE_LIMITS, labels: AGE_LABELS,
    value: share(YOUNG, 'ind'), say: (v) => `${pct(v)} de moins de 18 ans`, short: pct, estimates: true,
    total: ({ squares }, { view }) => line('de moins de 18 ans', ratio(squares, view, YOUNG, 'ind')),
    notes: ({ squares }, { view }) => {
      const p = (f: Field[]) => pct(ratio(squares, view, f, 'ind'));
      return [`Dont 0 à 3 ans : ${p(['ind_0_3'])} ; 4 à 10 ans : ${p(['ind_4_5', 'ind_6_10'])} ; 11 à 17 ans : ${p(['ind_11_17'])}.`];
    },
  },
  {
    id: 'pop-ages', title: '65 ans et plus', legend: 'Part dans chaque carré · habitants de la carte',
    limits: AGE_LIMITS, labels: AGE_LABELS,
    value: share(OLD, 'ind'), say: (v) => `${pct(v)} de 65 ans et plus`, short: pct, estimates: true,
    total: ({ squares }, { view }) => line('de 65 ans et plus', ratio(squares, view, OLD, 'ind')),
    notes: ({ squares }, { view }) => [`Dont 80 ans et plus : ${pct(ratio(squares, view, ['ind_80p'], 'ind'))}.`],
  },
  {
    id: 'pop-menages', title: 'Personnes vivant seules', legend: 'Ménages d’une personne · habitants de la carte',
    limits: [0.2, 0.3, 0.4, 0.5, 0.6], labels: ['Moins de 20 % des ménages', '20 à 30 %', '30 à 40 %', '40 à 50 %', '50 à 60 %', '60 % et plus'],
    value: share(['men_1ind'], 'men'), say: (v) => `${pct(v)} de ménages d’une personne`, short: pct, estimates: true,
    total: ({ squares }, { view }) => line('de ménages d’une personne', ratio(squares, view, ['men_1ind'], 'men')),
    notes: ({ squares }, { view }) => {
      const size = ratio(squares, view, ['ind'], 'men');
      return [`Un ménage = les occupants d’un logement. ${size === null ? '' : `Taille moyenne : ${fr(size, 1)} ; `}5 personnes ou plus : ${pct(ratio(squares, view, ['men_5ind'], 'men'))} des ménages.`];
    },
  },
  {
    id: 'pop-statut', title: 'Ménages propriétaires', legend: 'Part dans chaque carré · habitants de la carte',
    limits: [0.2, 0.4, 0.6, 0.8], labels: ['Moins de 20 % des ménages', '20 à 40 %', '40 à 60 %', '60 à 80 %', '80 % et plus'],
    value: share(['men_prop'], 'men'), say: (v) => `${pct(v)} de ménages propriétaires de leur logement`, short: pct, estimates: true,
    total: ({ squares }, { view }) => line('de ménages propriétaires', ratio(squares, view, ['men_prop'], 'men')),
    notes: ({ squares }, { view }) => {
      const p = (f: Field) => pct(ratio(squares, view, [f], 'men'));
      return [
        'Les autres ménages sont comptés comme locataires, logement social compris.',
        `Logements occupés, construits avant 1945 : ${p('log_av45')} ; de 1945 à 1969 : ${p('log_45_70')} ; de 1970 à 1989 : ${p('log_70_90')} ; depuis 1990 : ${p('log_ap90')}. Le reste : date inconnue. Logements vacants non comptés.`,
      ];
    },
  },
  {
    id: 'pop-niveau', title: 'Niveau de vie moyen', legend: 'Euros par an · habitants de la carte',
    limits: [15_000, 20_000, 25_000, 30_000, 35_000], labels: ['Moins de 15 000 €', '15 000 à 20 000 €', '20 000 à 25 000 €', '25 000 à 30 000 €', '30 000 à 35 000 €', '35 000 € et plus'],
    value: share(['ind_snv'], 'ind'), say: (v) => `niveau de vie moyen : ${euros(v)} par an`, short: euros, estimates: true,
    total: ({ squares }, { view }) => {
      const v = ratio(squares, view, ['ind_snv'], 'ind');
      return v === null ? null : `Sur la carte : environ ${euros(v)} par an`;
    },
    notes: () => [
      'Revenu du ménage après impôts directs, prestations sociales comprises, divisé par sa taille pondérée : 1 pour le premier adulte, 0,5 par autre personne dès 14 ans, 0,3 par enfant plus jeune.',
      'C’est une moyenne : elle ne dit pas les écarts entre habitants. Les valeurs extrêmes sont plafonnées par l’INSEE.',
    ],
  },
];

const line = (what: string, v: number | null): string | null => (v === null ? null : `Sur la carte : environ ${pct(v)} ${what}`);

/** White then dark strokes: they read on the palest and on the darkest class. */
function strokes(polys: Poly[], t: ThemeTools, turn: number, pitch: number, pens: [string, number][]): string {
  const d = polys.flatMap((p) => hatch([p.ring, ...p.holes].map((r) => clipRing(r, t.view).map(t.put)), pitch * t.k, turn))
    .map(([a, b]) => `M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}`).join('');
  return d && pens.map(([color, width]) => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width * t.k)}"/>`).join('');
}
const ESTIMATE: [string, number][] = [[PAPER, 0.42], [INK, 0.16]];

function draw(m: Spec, d: PopData, t: ThemeTools): ThemeDrawing {
  const seen = d.squares.filter((s) => shown(s, t.view) > 0);
  const all = residents(seen, t.view);
  const part = (own: Square[]) => (all > 0 ? pct(residents(own, t.view) / all) : '');
  const classes: Klass[] = [...m.labels.map((label, i) => ({ id: `c${i}`, label, fill: RAMP[m.labels.length === 5 && i === 4 ? 5 : i] })), UNKNOWN];
  const body: string[] = [];
  const rows: ThemeDrawing['rows'] = [];
  for (const c of classes) {
    const own = seen.filter((s) => classOf(m, m.value(s)) === c.id);
    if (own.length) body.push(t.areas(c, own.map((s) => s.poly)));
    if (own.length || !c.unknown) rows.push({ c, value: part(own) });
  }
  const box = (x: number, y: number, w: number, h: number, stroke: string, width: number, more = '') =>
    `<rect x="${n(x + width / 2)}" y="${n(y + width / 2)}" width="${n(w - width)}" height="${n(h - width)}" fill="${PAPER}" stroke="${stroke}" stroke-width="${n(width)}"/>${more}`;
  rows.push({ c: { id: 'absent', label: 'Aucun ménage compté par l’INSEE', fill: PAPER }, value: '', swatch: (x, y, w, h) => box(x, y, w, h, '#928b79', 0.2 * t.k) });

  // The squares cover the pale plan underneath: water and building outlines are drawn again.
  // White outlines: they read on every blue, and on a blank square the pale buildings show by themselves.
  const { water, buildings } = d.base;
  if (water.ok) {
    const wet = water.items.filter((p) => areaIn(p, t.view) > 0);
    if (wet.length) body.push(`<g id="eau-dessus"><path d="${t.path(wet)}" fill="${PAPER}" fill-rule="evenodd" stroke="${ACCENT}" stroke-width="${n(0.15 * t.k)}"/>${strokes(wet, t, 0, 1.3, [[ACCENT, 0.12]])}</g>`);
  }
  if (buildings.ok) {
    const plan = buildings.items.flatMap((b) => b.polys).filter((p) => areaIn(p, t.view) > 0);
    if (plan.length) body.push(`<path id="contours" d="${t.path(plan)}" fill="none" stroke="${PAPER}" stroke-width="${n(0.1 * t.k)}" stroke-opacity="0.6"/>`);
  }

  const guessed = m.estimates ? seen.filter((s) => s.estimated) : [];
  if (m.estimates) {
    body.push(`<g id="estime">${strokes(guessed.map((s) => s.poly), t, -Math.PI / 4, 2.2, ESTIMATE)}</g>`);
    rows.push({
      c: { id: 'estime', label: 'Hachures : valeur estimée par l’INSEE (secret statistique)', fill: PAPER }, value: guessed.length ? part(guessed) : 'aucune',
      swatch: (x, y, w, h) => box(x, y, w, h, '#928b79', 0.2 * t.k, hatch([[[x, y], [x + w, y], [x + w, y + h], [x, y + h]] as Pt[]], 1.6 * t.k, -Math.PI / 4)
        .map(([a, b]) => `<path d="M${n(a[0])} ${n(a[1])}L${n(b[0])} ${n(b[1])}" stroke="${INK}" stroke-width="${n(0.16 * t.k)}"/>`).join('')),
    });
  }

  const here = squareAt(d.squares, [0, 0]);
  const v = here && m.value(here);
  if (here) body.push(`<g id="carre-du-lieu" fill="none" stroke-linejoin="round"><path d="${t.path([here.poly])}" stroke="${PAPER}" stroke-width="${n(1.1 * t.k)}"/><path d="${t.path([here.poly])}" stroke="${INK}" stroke-width="${n(0.5 * t.k)}"/></g>`);
  rows.push({
    c: { id: 'carre-du-lieu', label: `Carré du lieu étudié${here ? '' : ' : aucun ménage compté'}`, fill: PAPER },
    value: here ? (v === null || v === undefined ? 'inconnu' : m.short(v)) : '',
    swatch: (x, y, w, h) => box(x, y, w, h, INK, 0.5 * t.k),
  });

  const guessedShare = all > 0 ? residents(guessed, t.view) / all : 0;
  const year = d.year ?? 2015;
  return {
    body: body.join(''), rows, period: `situation de ${year}`, source: SOURCE[year],
    total: seen.length ? m.total({ ...d, squares: seen }, t) ?? undefined : 'Aucun ménage compté sur la carte',
    notes: [
      ...(seen.length ? m.notes({ ...d, squares: seen }, t) : []),
      ...(guessed.length ? [`Carré hachuré : moins de 11 ménages le plus souvent. L’INSEE y met la moyenne d’un groupe de carrés.${guessedShare >= 0.2 ? ' Ici, lisez l’ensemble, pas carré par carré.' : ''}`] : []),
      `Situation de ${year} : ce qui a été construit depuis n’y est pas. Ne sont pas comptés les maisons de retraite, les foyers et les personnes sans abri ; des étudiants sont comptés chez leurs parents.`,
      'Carrés coupés par le bord : comptés selon la part visible.',
    ],
  };
}

function read(m: Spec, d: PopData, p: Pt): string {
  const s = squareAt(d.squares, p);
  if (!s) return `Aucun ménage compté dans ce carré en ${d.year ?? 2015}, ou hors de France`;
  const v = m.value(s);
  return `Carré de 200 m · ${v === null ? 'non renseigné' : m.say(v)}${m.estimates && s.estimated ? ' (valeur estimée par l’INSEE)' : ''}`;
}

const SOURCE: Record<Edition, string> = {
  2015: 'INSEE, Filosofi 2015, carrés de 200 m (Géoplateforme IGN), Licence Ouverte 2.0.',
  2021: 'INSEE, Filosofi 2021, données au carreau de 200 m, publiées le 12/02/2026, Licence Ouverte 2.0.',
};

const toMap = (m: Spec): ThemeMap => theme<PopData>({
  id: m.id, title: m.title, legend: m.legend, scale: 10000,
  source: 'INSEE, Filosofi 2021 à Paris et Nantes Métropole, 2015 ailleurs, carrés de 200 m, Licence Ouverte 2.0.',
  missing: `${m.title} : données non récupérées`,
  load: loadPopulation,
  draw: (d, t) => draw(m, d, t),
  read: (d, p) => read(m, d, p),
});

export const maps: ThemeMap[] = SPECS.map(toMap);
