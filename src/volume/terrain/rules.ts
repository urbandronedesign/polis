/**
 * How far earthworks can go before they stop being believable (design/earthworks-rules-plan.md). Each limit names the text it rests
 * on; one that nobody here has read is a « hypothèse », whatever text it names. Never « conforme » : stability depends on the soil
 * and the water, which only a soil study knows. Pure.
 */

import type { Pt } from '../frame';
import { readGrid, WALL, type Finished } from './grade';
import type { Rules, Soil } from './part';

export type Kind = 'réglementation' | 'guide' | 'norme' | 'donnée' | 'usage' | 'hypothèse';
export interface Source {
  name: string;
  kind: Kind;
  url: string | null;
  /** Read here, in the text itself, on that day. */
  read: boolean;
  on: string;
}
const DAY = '2026-12-29';
export const SOURCES = {
  polis: { name: 'Valeur proposée par Polis, à faire vérifier par un enseignant ou un géotechnicien', kind: 'hypothèse', url: null, read: false, on: DAY },
  dig: { name: 'Code du travail, art. R. 4534-24', kind: 'réglementation', url: 'https://code.travail.gouv.fr/code-du-travail/r4534-24', read: true, on: DAY },
  walls: { name: 'AQC, « Murs de soutènement : bonnes pratiques » (2022), pour les murs de moins de 3 m', kind: 'guide', url: 'https://qualiteconstruction.com/wp-content/uploads/2024/05/Plaquette-Murs-Soutenement-Bonnes-Pratiques-Conception-Execution-AQC.pdf', read: true, on: DAY },
  clay: { name: 'Arrêté du 22 juillet 2020, maisons sur sol argileux', kind: 'réglementation', url: 'https://www.aube.gouv.fr/contenu/telechargement/25210/162950/file/200722_ARRETE_TECHNIQUES_CONSTRUCTION.pdf', read: true, on: DAY },
  basement: { name: 'NF DTU 20.1, norme payante, non lue', kind: 'norme', url: null, read: false, on: DAY },
  footing: { name: 'Usage de la construction, sans texte lu', kind: 'usage', url: null, read: false, on: DAY },
  risks: { name: 'Géorisques, Ville de Paris et Géoportail de l’Urbanisme', kind: 'donnée', url: 'https://www.georisques.gouv.fr/', read: true, on: DAY },
} satisfies Record<string, Source>;
export const kindOf = (s: Source): Kind => (s.read ? s.kind : 'hypothèse');

export interface Limit { value: number; unit: string; source: Source }
const limit = (value: number, unit: string, source: Source): Limit => ({ value, unit, source });
const bank = (v: number) => limit(v, 'm pour 1 m de haut', SOURCES.polis);

/** The steepest bank that stays, for good. Slopes of temporary digs are another matter, and never mixed with these. */
export const SOILS: Record<Soil, { name: string; bank: Limit; /** Never « plausible », whatever the slope. */ doubt?: string }> = {
  sable: { name: 'Sable', bank: bank(3) },
  gravier: { name: 'Gravier', bank: bank(2) },
  vegetale: { name: 'Terre végétale', bank: bank(2) },
  remblai: { name: 'Remblai', bank: bank(2) },
  argile: { name: 'Argile', bank: bank(3), doubt: 'Une argile perd sa tenue avec l’eau et le temps : étude de sol nécessaire.' },
  marne: { name: 'Marne', bank: bank(3), doubt: 'Une marne perd sa tenue avec l’eau et le temps : étude de sol nécessaire.' },
  rocher: { name: 'Rocher', bank: bank(1), doubt: 'La tenue d’un rocher dépend de ses fissures : à faire examiner.' },
};
export const LIMITS_OF = {
  /** Fill is loose earth, even above rock. */
  fill: bank(1.5),
  bankHigh: limit(3, 'm', SOURCES.polis),
  wallHigh: limit(3, 'm', SOURCES.walls),
  footingMedium: limit(0.8, 'm', SOURCES.clay),
  footingHigh: limit(1.2, 'm', SOURCES.clay),
};

/** The gentlest of what was typed and what the soil allows; an unknown soil limits nothing. */
export function held(rules: Rules, soil: Soil | undefined): Rules {
  if (!soil) return rules;
  const { value } = SOILS[soil].bank;
  const [fill, cut] = [Math.max(rules.fill, value, LIMITS_OF.fill.value), Math.max(rules.cut, value)];
  return fill === rules.fill && cut === rules.cut ? rules : { ...rules, fill, cut };
}

// --- what is measured on the finished ground -------------------------------
export interface Place { p: Pt; z: number }
interface High { high: number; at: Place | null }
const raise = (h: High, high: number, p: Pt, z: number): void => { if (high > h.high) Object.assign(h, { high, at: { p, z } }); };

/**
 * The highest bank dug and the highest one brought. Each bank is measured by itself, from its foot to its top: earth moved far from
 * the building does not start at the platform. Between several platforms, each bank belongs to the one it leaves from. Banks in steps count from the foot of the first to the top of the last. Where less than `WALL` is moved, the ground is only smoothed: that is no bank.
 */
export function bankHeights(g: Finished, { fill, cut, steps }: Rules): { cut: High; fill: High } {
  const { plot, f, of: from1, platforms } = g;
  const { n, nx, ny, step, where, x0, y1, limit: side } = plot;
  const level = (i: number): number => platforms[from1[i]].level;
  const w = nx + 1;
  const out = { cut: { high: 0, at: null } as High, fill: { high: 0, at: null } as High };
  // 0: not on a bank; else dug (-1) or brought (1).
  const kind = (i: number): number => (!where[i] || Math.abs(f[i] - level(i)) < 2e-3 || Math.abs(f[i] - n[i]) < WALL ? 0 : f[i] < n[i] ? -1 : 1);
  const of = new Int32Array(f.length);
  const all: { k: number; low: number; top: High }[] = [];
  for (let from = 0; from < of.length; from++) {
    const k = of[from] ? 0 : kind(from);
    if (!k) continue;
    const bank = { k, low: Infinity, top: { high: 0, at: null } as High };
    const id = all.push(bank);
    const slope = step / (k < 0 ? cut : fill);
    const todo = [from];
    of[from] = id;
    while (todo.length) {
      const i = todo.pop()!;
      const [c, r] = [i % w, Math.floor(i / w)];
      const h = Math.abs(f[i] - level(i));
      bank.low = Math.min(bank.low, h);
      // Beside its end, a bank goes on as far as the natural ground. Corners across the limit are read on it, below.
      if (where[i] === 1) raise(bank.top, Math.abs(f[i] - n[i]) <= WALL + slope ? Math.max(h, Math.abs(n[i] - level(i))) : h, [x0 + c * step, y1 - r * step], f[i]);
      for (const j of [c > 0 ? i - 1 : i, c < nx ? i + 1 : i, r > 0 ? i - w : i, r < ny ? i + w : i]) if (!of[j] && from1[j] === from1[i] && kind(j) === k) { of[j] = id; todo.push(j); }
    }
    // It leaves from the platform: its first corner is a cell away at most.
    if (bank.low <= 1.5 * slope) bank.low = 0;
  }
  // Cut short by the limit: as high as it stands there.
  for (const [p] of side) {
    const [c, r] = [Math.floor((p[0] - x0) / step), Math.floor((y1 - p[1]) / step)];
    const around = [r * w + c, r * w + c + 1, (r + 1) * w + c, (r + 1) * w + c + 1];
    const i = around.find((k) => of[k]);
    // Where a wall between platforms meets the limit, the grid mixes both sides of it: that is no bank.
    if (around.some((k) => f[k] !== n[k] && from1[k] !== from1[i!])) continue;
    const z = readGrid(plot, f, p);
    if (i !== undefined) raise(all[of[i] - 1].top, Math.abs(z - level(i)), p, z);
  }
  // Steps cut in a slope can leave natural ground between two of them: it is one stair all the same, whose earth weighs together.
  if (steps) {
    const near = beside(g, of, (steps.high * Math.max(fill, cut) + steps.flat) / step + 1);
    const foot = all.map((o) => o.low);
    const order = all.map((_, i) => i).sort((a, b) => foot[a] - foot[b]);
    order.forEach((i, rank) => {
      for (const j of order.slice(0, rank)) if (all[j].k === all[i].k && near.has(j * all.length + i) && foot[i] - all[j].top.high <= steps.high) all[i].low = Math.min(all[i].low, all[j].low);
    });
  }
  for (const { k, low, top } of all) if (top.at) raise(out[k < 0 ? 'cut' : 'fill'], top.high - low, top.at.p, top.at.z);
  return out;
}

/**
 * Pairs of banks (`i * count + j`, both ways) nearer to each other than `reach` corners, going round the platform and not across it.
 * Each one grows by half of it, all at the same pace: those that meet are near.
 */
function beside({ plot: { nx, ny, where }, f, of: from, platforms }: Finished, of: Int32Array, reach: number): Set<number> {
  const w = nx + 1;
  const count = of.reduce((a, b) => Math.max(a, b), 0);
  const mine = of.slice();
  const out = new Set<number>();
  let edge = Array.from(mine.keys()).filter((i) => mine[i]);
  for (let d = 0; edge.length && d <= reach / 2; d++) {
    const next: number[] = [];
    for (const i of edge) {
      const [c, r] = [i % w, Math.floor(i / w)];
      for (const j of [c > 0 ? i - 1 : i, c < nx ? i + 1 : i, r > 0 ? i - w : i, r < ny ? i + w : i]) {
        if (mine[j] && mine[j] !== mine[i]) { out.add((mine[i] - 1) * count + mine[j] - 1); out.add((mine[j] - 1) * count + mine[i] - 1); }
        if (mine[j] || !where[j] || Math.abs(f[j] - platforms[from[j]].level) < 2e-3) continue;
        mine[j] = mine[i];
        next.push(j);
      }
    }
    edge = next;
  }
  return out;
}

/** Along the limit: earth dug beside the neighbour's, and earth brought above it. */
export function atLimit({ plot, f }: Finished): { dug: High & { length: number }; brought: High & { length: number } } {
  const out = { dug: { length: 0, high: 0, at: null as Place | null }, brought: { length: 0, high: 0, at: null as Place | null } };
  for (const [a, b] of plot.limit) {
    const [fa, fb, na, nb] = [readGrid(plot, f, a), readGrid(plot, f, b), readGrid(plot, plot.n, a), readGrid(plot, plot.n, b)];
    const [da, db] = [fa - na, fb - nb];
    const far = Math.abs(da) > Math.abs(db) ? { d: da, p: a, z: Math.max(fa, na) } : { d: db, p: b, z: Math.max(fb, nb) };
    if (Math.abs(far.d) <= WALL) continue;
    const side = out[far.d < 0 ? 'dug' : 'brought'];
    side.length += Math.hypot(b[0] - a[0], b[1] - a[1]);
    raise(side, Math.abs(far.d), far.p, far.z);
  }
  return out;
}

// --- the list --------------------------------------------------------------
export type Result = 'plausible' | 'à justifier' | 'non déterminé';
/** What the maps say at the parcel. `fail`: no answer, which is not « no risk ». */
export interface Known { is: 'zone' | 'hors' | 'non-couvert' | 'fail'; text: string; clay?: 'faible' | 'moyen' | 'fort'; paris?: boolean }
export type RiskId = 'clay' | 'caves' | 'flood' | 'water';
/** Null while it is asked. */
export type SiteRisks = Record<RiskId, Known>;

export interface Check {
  id: string;
  title: string;
  result: Result;
  measure: string;
  why: string;
  source: Source;
  at?: Place;
}
const RISKS: Record<RiskId, { title: string; name: string }> = {
  clay: { title: 'Argiles qui gonflent', name: 'argiles' },
  caves: { title: 'Carrières et cavités', name: 'carrières ou mouvements de terrain' },
  flood: { title: 'Inondation', name: 'inondation' },
  water: { title: 'Eau dans le sol', name: 'eau dans le sol' },
};
/** A low exposure is no alert: the decree speaks of the two others. */
const alarming = (id: RiskId, k: Known): boolean => k.is === 'zone' && !(id === 'clay' && k.clay === 'faible');

const m = (v: number, d = 1) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const ratio = (v: number) => `${v.toLocaleString('fr-FR')} m pour 1 m de haut (${Math.round((Math.atan(1 / v) * 180) / Math.PI)}°)`;

export function checks(g: Finished, rules: Rules, soil: Soil | undefined, risks: SiteRisks | null): Check[] {
  const ids = Object.keys(RISKS) as RiskId[];
  const alerts = risks ? ids.filter((id) => alarming(id, risks[id])) : [];
  const silent = risks ? ids.filter((id) => risks[id].is === 'fail') : ids;
  /** What a bank within its limit is worth here: « plausible » only when nothing known or unknown stands against it. */
  const worth = (): [Result, string] => {
    if (!soil) return ['non déterminé', 'Sol inconnu : aucun talus ne peut être jugé. Choisissez un sol.'];
    const { doubt } = SOILS[soil];
    if (doubt) return ['à justifier', doubt];
    if (g.platforms.length > 1) return ['à justifier', 'Des plateformes à des niveaux différents pèsent les unes sur les autres : c’est l’ensemble qui doit tenir.'];
    if (alerts.length) return ['à justifier', `Site signalé : ${alerts.map((id) => RISKS[id].name).join(', ')}.`];
    if (silent.length) return ['non déterminé', risks ? `Sans réponse sur : ${silent.map((id) => RISKS[id].name).join(', ')}.` : 'Risques du site en cours de lecture.'];
    return ['plausible', 'Dans la limite, si le sol est bien celui-là.'];
  };
  const out: Check[] = [];
  const high = bankHeights(g, rules);
  for (const [k, title] of [['cut', 'Pente du talus de déblai'], ['fill', 'Pente du talus de remblai']] as const) {
    if (high[k].high < WALL) continue;
    const [result, why] = worth();
    const most = soil && Math.max(SOILS[soil].bank.value, k === 'fill' ? LIMITS_OF.fill.value : 0);
    out.push({ id: k, title, result, measure: ratio(rules[k]), why: soil ? `${SOILS[soil].name} : pas plus raide que ${ratio(most!)}. ${why}` : why, source: SOURCES.polis, at: high[k].at! });
  }
  const top = high.cut.high >= high.fill.high ? high.cut : high.fill;
  const { steps } = rules;
  const many = steps ? Math.ceil(top.high / steps.high - 0.1) : 1;
  if (steps && many > 1) {
    const { value, source } = LIMITS_OF.bankHigh;
    out.push({
      id: 'steps', title: 'Talus en paliers', result: 'à justifier', source, at: top.at!,
      measure: `${many} talus de ${m(steps.high)} m au plus, ${m(top.high)} m en tout`,
      why: `Des talus l’un au-dessus de l’autre pèsent les uns sur les autres : c’est l’ensemble qui doit tenir, et l’eau de chaque palier doit être évacuée.${top.high > value ? ` Plus de ${value} m en tout : étude de sol nécessaire.` : ''}`,
    });
  } else if (top.high >= WALL) {
    const { value, source } = LIMITS_OF.bankHigh;
    const [result, why] = top.high > value ? ['à justifier' as const, 'Au-delà, étude de sol nécessaire (des paliers peuvent être demandés).'] : worth();
    out.push({ id: 'high', title: 'Hauteur du talus', result, measure: `${m(top.high)} m`, why: `Limite : ${value} m. ${why}`, source, at: top.at! });
  }
  if (g.walls.length >= 0.5) {
    const { value, source } = LIMITS_OF.wallHigh;
    out.push({
      id: 'wall', title: g.walls.high >= value ? 'Mur de soutènement haut' : 'Mur de soutènement', result: 'à justifier', source, at: g.walls.at ?? undefined,
      measure: `${m(g.walls.length, 0)} m, jusqu’à ${m(g.walls.high)} m de haut`,
      why: (many > 1 ? 'Les paliers n’ont pas partout la place de finir avant la limite. ' : '') + (g.walls.high >= value ? `${value} m et plus : hors du guide. Ouvrage à étudier par un bureau d’études.` : 'Étude de sol et calcul nécessaires, avec une semelle et un drain derrière le mur.'),
    });
  }
  if (g.between.length >= 0.5) {
    const { value, source } = LIMITS_OF.wallHigh;
    out.push({
      id: 'between', title: 'Murs entre plateformes', result: 'à justifier', source, at: g.between.at ?? undefined,
      measure: `${m(g.between.length, 0)} m, jusqu’à ${m(g.between.high)} m de haut`,
      why: `La place manque pour un talus entre deux niveaux. ${g.between.high >= value ? `${value} m et plus : hors du guide. Ouvrage à étudier par un bureau d’études.` : 'Étude de sol et calcul nécessaires : la plateforme du dessus pèse sur le mur.'}`,
    });
  }
  if (g.buried.length >= 0.5) out.push({
    id: 'buried', title: 'Mur enterré entre deux volumes', result: 'à justifier', source: SOURCES.basement, at: g.buried.at ?? undefined,
    measure: `${m(g.buried.length, 0)} m, jusqu’à ${m(g.buried.high)} m`, why: 'À l’intérieur du bâtiment, ce mur tient la terre du volume le plus haut. Il se calcule comme un soutènement, et se protège de l’eau.',
  });
  if (g.against.length >= 0.5) out.push({
    id: 'against', title: 'Terre tenue par le bâtiment', result: 'à justifier', source: SOURCES.basement, at: g.against.at ?? undefined,
    measure: `${m(g.against.length, 0)} m en limite, jusqu’à ${m(g.against.high)} m`, why: 'Un mur du bâtiment qui tient la terre se calcule comme un soutènement, et se protège de l’eau.',
  });
  const side = atLimit(g);
  if (side.dug.length >= 0.5) out.push({
    id: 'dig', title: 'Creuser en limite', result: 'à justifier', source: SOURCES.dig, at: side.dug.at!,
    measure: `${m(side.dug.length, 0)} m de limite, jusqu’à ${m(side.dug.high)} m de profondeur`,
    why: 'Un mur en limite demande souvent de creuser au-delà : accord du voisin, ou blindage. Éloigner le bâtiment de la limite l’évite. Le Code du travail demande que les parois d’une fouille soient tenues.',
  });
  if (side.brought.length >= 0.5) out.push({
    id: 'raise', title: 'Remblayer en limite', result: 'à justifier', source: SOURCES.footing, at: side.brought.at!,
    measure: `${m(side.brought.length, 0)} m de limite, jusqu’à ${m(side.brought.high)} m au-dessus du voisin`,
    why: 'La semelle du mur doit rester sur la parcelle, et l’eau ne doit pas être renvoyée chez le voisin. Un mur en retrait est plus simple.',
  });
  for (const id of ids) {
    const k = risks?.[id];
    if (!k) { out.push({ id, title: RISKS[id].title, result: 'non déterminé', measure: 'en cours de lecture…', why: '', source: SOURCES.risks }); continue; }
    const bad = alarming(id, k);
    const footing = k.clay === 'fort' ? LIMITS_OF.footingHigh : LIMITS_OF.footingMedium;
    const why = !bad ? (k.is === 'fail' ? 'Pas de réponse ne veut pas dire « aucun risque ».' : 'Une carte ne remplace pas une étude de sol.')
      : id === 'clay' ? `Maison sans étude de sol complète : semelles à ${m(footing.value, 2)} m de profondeur au moins, sauf sol dur non argileux avant, ancrées de manière homogène sur tout le pourtour ; sans sous-sol, plancher sur vide sanitaire.`
        : id === 'caves' ? (k.paris ? 'Avis de l’Inspection générale des carrières à demander.' : 'Étude de sol et lecture du plan de prévention nécessaires.')
          : id === 'flood' ? 'Le plan de prévention (PPRi) peut interdire le remblai : lire son règlement.' : 'Une fouille peut se remplir d’eau, et un talus mouillé tient moins bien.';
    out.push({ id, title: RISKS[id].title, result: bad ? 'à justifier' : 'non déterminé', measure: k.text, why, source: bad && id === 'clay' ? SOURCES.clay : SOURCES.risks });
  }
  return out;
}

export const NOT_CHECKED = 'Non vérifié : la stabilité, l’eau dans le sol à l’endroit exact, les fondations des voisins, l’accès des engins, la place pour travailler derrière un mur, le PLU et les autorisations.';
/** Several levels raise one more question. */
export const notChecked = (g: Finished): string => (g.platforms.length > 1 ? `${NOT_CHECKED.slice(0, -1)}, les escaliers et l’accès en fauteuil entre les niveaux.` : NOT_CHECKED);
export const ADVICE = 'Aide à la conception, pas un avis géotechnique ni juridique.';
