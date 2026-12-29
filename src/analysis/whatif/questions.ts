/**
 * The three assumptions that the engines really take as an input, and how each is put to them twice. Everything else than
 * the assumption stays the same in the two runs.
 */

import { aroundOf, drawnOf, treesFor, type Options, type SiteState, type Trees } from '../facades/site';
import { around } from '../windfield/around';
import { CHANGE, CHECKS, CLASSES } from '../windfield/map';
import { SHOWN, TERRAINS } from '../windfield/site';
import { LIMIT } from '../windfield/stream';
import { SECTORS } from '../../data/wind';
import { scaleOf, type Scale } from '../../simulation/classes';
import { READ_WITHIN, type Job, type Surroundings } from '../../simulation/engine';
import { groundReceivers } from '../../simulation/receivers';
import type { SimTree } from '../../simulation/shapes';
import type { Ground, Neighbour } from '../../volume/site3d';
import type { Answer, Surface } from './compare';
import { onGround, onWalls, stopped, windTwice, type GroundStep, type Share } from './run';

export type Question = 'feuilles' | 'vent' | 'toits';
export type Place = 'murs' | 'sol';
export type Measure = 'juin' | 'mars' | 'decembre' | 'annee' | 'ciel';
export interface Choice { question: Question; place: Place; measure: Measure; /** Sectors the wind comes from. */ winds: [number, number] }

/** `a`, `b`: short names on the buttons; `says`: the assumption in full, always written beside the map. */
export interface Asked { a: string; b: string; saysA: string; saysB: string; title: string; more: string; less: string; notes: string[]; warn: string }
export interface Outcome { asked: Asked; answer: Answer; hasProject: boolean; winds: [number, number] | null }
/** Nothing to compare here: said, not drawn. */
export class NothingToCompare extends Error {}

export const QUESTIONS: [Question, string][] = [['feuilles', 'Arbres avec ou sans feuilles'], ['vent', 'Vent d’une autre direction'], ['toits', 'Toits mesurés ou blocs plats']];
export const MEASURES: [Measure, string][] = [
  ['juin', 'Heures de soleil possibles, 21 juin'], ['mars', 'Heures de soleil possibles, 21 mars'], ['decembre', 'Heures de soleil possibles, 21 décembre'],
  ['annee', 'Heures de soleil possibles, moyenne de l’année'], ['ciel', 'Part de ciel visible'],
];
/**
 * On the ground the engine takes the leaves from the date. Two ways to change them and nothing else: on a day of bare trees,
 * every tree is declared evergreen; for the sky, which has no sun, the date itself changes. A summer day without leaves is out of its reach.
 */
export const measuresFor = (q: Question, p: Place): Measure[] => (q === 'feuilles' && p === 'sol' ? ['mars', 'decembre', 'ciel'] : MEASURES.map(([m]) => m));
export const NOT_COVERED = [
  'Les feuilles pour le vent : ce calcul ne compte aucun arbre.',
  'La forme des toits pour le vent : il ne prend que des blocs plats.',
  'Le sol en été sans feuilles : le calcul au sol suit la date. Choisissez « Façades », ou un jour où les arbres sont nus.',
  'La force du vent : la carte est un rapport entre deux vents, elle ne dépend pas de la force.',
  'L’année météo, les matériaux, la hauteur future des arbres : aucune comparaison ici.',
];

const HOURS: Scale = {
  title: 'Heures de soleil direct possibles (ciel sans nuage)', unit: 'h', digits: 1,
  from: [0, 0.05, 1, 2, 4, 6, 8], colours: ['#241505', '#4a2600', '#804d00', '#b07d2c', '#d8b374', '#ebcf9b', '#ffebc0'],
  labels: ['0 h', 'moins de 1 h', '1 à 2 h', '2 à 4 h', '4 à 6 h', '6 à 8 h', '8 h et plus'],
};
const WIND: Scale = {
  title: 'Vent à 1,50 m du sol, comparé à un terrain dégagé', unit: '', digits: 0,
  from: [0, 1 / 3, 2 / 3, 1], colours: CLASSES.map((c) => c.fill), labels: CLASSES.map((c) => c.label),
};
const scaleFor = (m: Measure): Scale => (m === 'ciel' ? { ...scaleOf('ciel', 'avec', 'annee', ''), title: 'Part de ciel visible' } : HOURS);
const leastFor = (m: Measure): number => (m === 'ciel' ? 2 : 0.25);

const dayOf = (m: Measure): string => `${new Date().getFullYear()}-${m === 'mars' ? '03' : m === 'decembre' ? '12' : '06'}-21`;
const groundJob = (m: Measure): Omit<Job, 'id'> => ({
  map: m === 'ciel' ? 'ciel' : m === 'annee' ? 'saison' : 'jour', day: dayOf(m), period: 'annee', sky: null, hour: null, ground: 'pave', live: false,
});

/** Only the ground is read here: the buildings give their shade, not their walls. */
function groundStep(o: Options, n: SiteState, trees: SimTree[], job: Omit<Job, 'id'>): GroundStep {
  const a = aroundOf(o, n, trees);
  const d = drawnOf(o, n, trees);
  const bare = (list: { tri: Float32Array }[]) => list.map((s) => ({ tri: s.tri, read: false }));
  const site: Surroundings = { ...a, solids: bare(a.solids), existing: bare(a.existing), horizon: null };
  return { site, project: { solids: bare(d.solids), trees: d.trees, treesBefore: d.treesBefore, finished: d.finished }, job };
}
async function groundAnswer(steps: [GroundStep, GroundStep], m: Measure, project: boolean, signal: AbortSignal, share: Share): Promise<Answer> {
  const { cells, a, b } = await onGround(steps, signal, share);
  const sol: Surface = {
    id: 'sol', ground: cells, moved: a.moved,
    states: { avec: project ? { a: a.values, b: b.values } : null, actuel: a.current && b.current ? { a: a.current, b: b.current } : { a: a.values, b: b.values } },
  };
  return { surfaces: [sol], scale: scaleFor(m), least: leastFor(m) };
}

const measured = (b: Neighbour): boolean => !!b.roof && b.roof.method !== 'bloc' && b.roof.faces.length > 0;
const fr = (v: number) => v.toLocaleString('fr-FR');
const some = (v: number, one: string, many: string) => `${fr(v)} ${v > 1 ? many : one}`;
const THRESHOLD = (least: string) => `La réponse « bascule » quand la classe de la légende n’est plus la même et que l’écart atteint au moins ${least}. Un écart plus grand à l’intérieur d’une même classe n’est pas une bascule : comparez aussi A et B.`;
const SUN_NOTES = ['Valeurs calculées, non mesurées. Rien n’est compté au-delà de 200 m environ, ni bâtiment ni relief. Heures de soleil : seulement quand le soleil est à plus de 5° au-dessus de l’horizon.'];

async function loadTrees(o: Options, signal: AbortSignal): Promise<Trees | null> {
  const got = o.trees ? await o.trees().catch(() => null) : null;
  if (signal.aborted) throw stopped();
  return got;
}
const treeWords = (list: SimTree[], got: Trees | null): string => (!got ? 'Arbres non récupérés : ils ne sont comptés ni en A ni en B.'
  : `${some(list.length, 'arbre compté', 'arbres comptés')}, en houppiers simplifiés${got.missing.length ? ` (non récupéré : ${got.missing.join(', ')})` : ''}. Un arbre de taille inconnue n’est pas compté.`);

export async function answer(o: Options, c: Choice, signal: AbortSignal, share: Share): Promise<Outcome> {
  const n = o.now();
  if (!n.site) throw new Error('les bâtiments voisins et le terrain ne sont pas encore là');
  const hasProject = n.blocks.length + n.models.length > 0;
  if (c.question === 'vent') return wind(n, c.winds, signal, share);

  const got = await loadTrees(o, signal);
  const trees = treesFor(o, got);
  const measure = MEASURES.find(([m]) => m === c.measure)![1];
  const what = c.measure === 'ciel' ? 'de ciel' : 'de soleil';
  const least = c.measure === 'ciel' ? '2 points' : '15 minutes';

  if (c.question === 'toits') {
    // A roof without a BD TOPO height has no flat block to stand for it: it stays as measured on both sides.
    const both = (b: Neighbour) => measured(b) && b.height !== null && Number.isFinite(b.groundZ);
    const swapped = n.site.neighbours.filter(both).length;
    const kept = n.site.neighbours.filter((b) => measured(b) && !both(b)).length;
    const flat = n.site.neighbours.filter((b) => !measured(b)).length;
    if (!swapped) throw new NothingToCompare('Aucun toit mesuré n’est disponible ici : les deux hypothèses donneraient la même carte. Les toits arrivent parfois après les bâtiments : réessayez dans un instant.');
    const blocks: SiteState = { ...n, site: { ...n.site, neighbours: n.site.neighbours.map((b) => (both(b) ? { ...b, roof: null } : b)) } };
    const job = groundJob(c.measure);
    const result = await groundAnswer([groundStep(o, n, trees, job), groundStep(o, blocks, trees, job)], c.measure, hasProject, signal, share);
    return {
      hasProject, winds: null, answer: result,
      asked: {
        a: 'A · Toits mesurés', b: 'B · Blocs plats', title: `${measure}, au sol`,
        saysA: 'les voisins ont le toit reconstitué d’après les hauteurs LiDAR de l’IGN.', saysB: 'les voisins sont des blocs à toit plat, à la hauteur donnée par la BD TOPO de l’IGN.',
        more: `Bascule : plus ${what} avec des blocs plats (B)`, less: `Bascule : moins ${what} avec des blocs plats (B)`, warn: '',
        notes: [
          `${some(swapped, 'bâtiment change', 'bâtiments changent')} de toit entre A et B. ${some(flat, 'bâtiment n’a', 'bâtiments n’ont')} pas de toit mesuré : ${flat > 1 ? 'ils sont pareils' : 'il est pareil'} en A et en B.${kept ? ` ${some(kept, 'toit mesuré n’a', 'toits mesurés n’ont')} pas de hauteur BD TOPO : gardé${kept > 1 ? 's' : ''} en A et en B.` : ''}`,
          'La maquette continue de montrer les toits mesurés : en B, seul le calcul change.',
          `Sol seulement, à moins de ${READ_WITHIN} m de la parcelle : les murs n’ont pas la même forme en A et en B et ne se comparent pas point par point.`,
          c.measure === 'ciel' ? 'Arbres en feuilles dans les deux cas.' : 'Feuilles des arbres selon la date, pareilles dans les deux cas.',
          treeWords(trees, got), THRESHOLD(least), ...SUN_NOTES],
      },
    };
  }

  if (!got) throw new Error('les arbres n’ont pas été récupérés');
  if (!trees.length) throw new NothingToCompare('Aucun arbre de taille connue ici : les feuilles ne changeraient rien au calcul. Cela ne veut pas dire qu’il n’y a pas d’arbre.');
  if (trees.every((t) => t.evergreen)) throw new NothingToCompare('Tous les arbres connus ici gardent leurs feuilles l’hiver : rien à comparer.');
  let result: Answer;
  if (c.place === 'murs') {
    const day = dayOf(c.measure);
    const job = { subject: 'murs', measure: c.measure === 'ciel' ? 'ciel' : c.measure === 'annee' ? 'saison' : 'jour', day, period: 'annee', sky: null } as const;
    const { cells, a, b } = await onWalls(aroundOf(o, n, trees), drawnOf(o, n, trees), [{ ...job, leaves: 'avec' }, { ...job, leaves: 'sans' }], signal, share);
    const surfaces = a.flatMap((l): Surface[] => {
      const [walls, other] = [cells.get(l.key), b.find((x) => x.key === l.key)];
      return walls && other ? [{ id: l.who, walls, states: { avec: hasProject ? { a: l.now, b: other.now } : null, actuel: l.who === 'projet' ? null : { a: l.before, b: other.before } } }] : [];
    });
    if (!surfaces.length) throw new Error('aucune façade à lire');
    result = { surfaces, scale: scaleFor(c.measure), least: leastFor(c.measure) };
  } else {
    const job = groundJob(c.measure);
    const nude = groundStep(o, n, trees, job);
    const steps: [GroundStep, GroundStep] = c.measure === 'ciel'
      ? [nude, { ...nude, job: { ...job, day: dayOf('decembre') } }]
      : [groundStep(o, n, trees.map((t) => ({ ...t, evergreen: true })), job), nude];
    result = await groundAnswer(steps, c.measure, hasProject, signal, share);
  }
  const green = trees.filter((t) => t.evergreen).length;
  return {
    hasProject, winds: null, answer: result,
    asked: {
      a: 'A · Avec feuilles', b: 'B · Sans feuilles', title: `${measure}, ${c.place === 'murs' ? 'sur les façades' : 'au sol'}`,
      saysA: 'tous les arbres ont leurs feuilles : un houppier laisse passer 3 % du soleil.', saysB: 'les arbres caducs sont nus : un houppier laisse passer la moitié du soleil.',
      more: `Bascule : plus ${what} sans feuilles (B)`, less: `Bascule : moins ${what} sans feuilles (B)`, warn: '',
      notes: [
        c.measure === 'ciel' ? 'Le soleil ne compte pas ici : seulement la part de ciel cachée.' : 'Le soleil est le même en A et en B : seules les feuilles changent. À certaines dates l’une des deux hypothèses n’existe pas dans la réalité ; elle sert à voir le rôle des feuilles.',
        `${treeWords(trees, got)}${green ? ` ${some(green, 'arbre persistant garde', 'arbres persistants gardent')} ses feuilles en B.`.replace('gardent ses', 'gardent leurs') : ''} Une espèce inconnue est comptée comme caduque.`,
        'Les 3 % et 50 % sont des valeurs usuelles (mesures de Konarska et al., 2014 : 1 à 5 % en feuilles, 40 à 52 % sans). Un vrai arbre peut s’en écarter.',
        c.place === 'sol' ? `Sol à moins de ${READ_WITHIN} m de la parcelle.` : 'Façades à moins de 50 m de la parcelle.', THRESHOLD(least), ...SUN_NOTES],
    },
  };
}

async function wind(n: SiteState, winds: [number, number], signal: AbortSignal, share: Share): Promise<Outcome> {
  if (winds[0] === winds[1]) throw new NothingToCompare('Choisissez deux directions différentes.');
  const a = around(n);
  if (!a) throw new Error('les bâtiments voisins ne sont pas encore là');
  const [x, y] = await windTwice({ prisms: a.prisms, project: a.project, terrain: a.terrain, from: 0 }, [winds[0] * 22.5, winds[1] * 22.5], signal, share);
  const { n: side, step } = x.actuel;
  const h = step / 2;
  // The points of the wind's map, seen as squares: same order, south first.
  const over = (g: Ground | null) => groundReceivers({ x0: -SHOWN - h, y0: -SHOWN - h, x1: -SHOWN - h + side * step, y1: -SHOWN - h + side * step }, g, n.baseZ, step);
  const cells = over(n.site!.ground);
  const later = n.finished ? over(n.finished) : null;
  if (cells.w !== side || cells.h !== side || y.actuel.n !== side) throw new Error('les deux grilles ne se superposent pas');
  const names = winds.map((k) => SECTORS[k]);
  return {
    hasProject: !!x.projet, winds,
    answer: {
      scale: WIND, least: CHANGE,
      surfaces: [{
        id: 'sol', ground: cells, moved: later && { pos: later.pos, nrm: later.nrm, position: later.mesh.position },
        states: {
          actuel: { a: x.actuel.ratio, b: y.actuel.ratio, blindA: x.actuel.blind, blindB: y.actuel.blind },
          avec: x.projet && y.projet ? { a: x.projet.ratio, b: y.projet.ratio, blindA: x.projet.blind, blindB: y.projet.blind } : null,
        },
      }],
    },
    asked: {
      a: `A · Vent de ${names[0]}`, b: `B · Vent de ${names[1]}`, title: 'Vent entre les immeubles, à 1,50 m du sol',
      saysA: `le vent vient du secteur ${names[0]} (${fr(winds[0] * 22.5)}° depuis le nord).`, saysB: `le vent vient du secteur ${names[1]} (${fr(winds[1] * 22.5)}° depuis le nord).`,
      more: `Bascule : plus venté par vent de ${names[1]} (B)`, less: `Bascule : moins venté par vent de ${names[1]} (B)`, warn: LIMIT,
      notes: [
        'La comparaison entre deux directions n’a pas été vérifiée en soufflerie : seul le calcul de chaque direction l’a été. Lisez les grandes zones, pas un point.', ...CHECKS,
        `La réponse « bascule » quand la classe change et que l’écart dépasse ${fr(100 * CHANGE)} % du vent d’un terrain dégagé.`,
        'Non comptés : les arbres, la pente, la forme des toits, les balcons.',
        `Vent d’arrivée : ${TERRAINS[a.terrain].name}, le même en A et en B.${a.unknown ? ` ${some(a.unknown, 'bâtiment sans hauteur connue, non compté', 'bâtiments sans hauteur connue, non comptés')}.` : ''}`],
    },
  };
}
