/**
 * What can be done to the volumes picked, as a list: names, values to give, shortcuts and what each needs.
 * No button and no layout here, so that any toolbar, menu or keyboard can offer them. One command is one step to undo.
 */

import { MAX_LEVELS, bare, byId, remove, resize, ringsOf, settle } from './blocks';
import { align, array, copyOf, courtyard, dig, distribute, leftOf, mirror, moveBy, offset, reachAlong, setBack, setGroup, stick, unite, withCarried } from './edits';
import type { Pt } from './frame';
import { PITCH_LIMITS, type Pitch } from './pitch';
import { edge } from './shape';
import { limitsOf, nearest } from './refs';
import type { Model, Pick } from './model';
import { idsOf, pickOf } from './ops';
import { longestDir } from './snap';
import type { Block } from './blocks';

export type Values = Record<string, number | string | boolean>;
export interface Param {
  id: string;
  label: string;
  unit?: string;
  value: number | string | boolean;
  min?: number;
  max?: number;
  step?: number;
  /** A choice among a few. */
  options?: [string, string][];
}
export interface CommandContext {
  model: Model;
  parcel: Pt[];
  /** All of it, when it has several parts or other people's land inside. */
  land?: Pt[][];
  /** The gizmo's pivot and axes as shown, when there is one. */
  where: { pivot: Pt; u: Pt; v: Pt } | null;
}
export interface Command {
  id: string;
  label: string;
  group: 'Volume' | 'Placer' | 'Ensemble';
  /** What it does, in one sentence. */
  note: string;
  /** Shown to people, e.g. « Ctrl+D ». */
  key?: string;
  params?: Param[];
  /** Why it cannot be used now; null when it can. */
  off(model: Model): string | null;
  /** What went wrong, or null when done. */
  run(c: CommandContext, v: Values): string | null;
}

const some = (m: Model) => (m.selected ? null : 'Choisissez un volume.');
const several = (n: number) => (m: Model) => (idsOf(m.selected).length >= n ? null : `Choisissez au moins ${n} volumes (« Plusieurs », ou Maj + clic).`);
const AXES: [string, string][] = [['x', 'Rouge'], ['y', 'Vert']];

function put(model: Model, blocks: Block[], pick: Pick | null): string | null {
  // No empty step to undo.
  if (JSON.stringify(blocks) === JSON.stringify(model.project.blocks)) return 'C’est déjà le cas : rien n’a changé.';
  if (!model.edit({ blocks })) return model.why();
  model.select(pick);
  return null;
}
/** The axes, even without a gizmo. */
function frameOf({ model, where }: CommandContext): { pivot: Pt; u: Pt; v: Pt } {
  if (where) return where;
  const ids = idsOf(model.selected);
  const { blocks } = model.project;
  const d = longestDir(byId(blocks, ids[0])!.outline);
  const u: Pt = d[0] < 0 ? [-d[0], -d[1]] : d;
  const v = leftOf(u);
  const [s, t] = [reachAlong(blocks, ids, u), reachAlong(blocks, ids, v)].map(([a, b]) => (a + b) / 2);
  return { pivot: [s * u[0] + t * v[0], s * u[1] + t * v[1]], u, v };
}
const num = (v: Values, id: string) => Number(v[id]);
const floors = (way: 1 | -1) => (c: CommandContext): string | null => {
  const { model } = c;
  let done = false;
  const next = idsOf(model.selected).reduce((l, id) => {
    const got = resize(l, id, { levels: byId(l, id)!.levels + way });
    done ||= !!got;
    return got ?? l;
  }, model.project.blocks);
  return done ? put(model, next, model.selected) : way > 0 ? `${MAX_LEVELS} niveaux au plus.` : 'Il ne reste qu’un niveau.';
};

export const COMMANDS: Command[] = [
  { id: 'etage-plus', label: '+ étage', group: 'Volume', key: 'Page ↑', note: 'Ajoute un étage à chaque volume choisi.', off: some, run: floors(1) },
  { id: 'etage-moins', label: '− étage', group: 'Volume', key: 'Page ↓', note: 'Enlève un étage à chaque volume choisi.', off: some, run: floors(-1) },
  {
    id: 'retrait', label: 'Retrait en haut', group: 'Volume', note: 'Les derniers étages reculent : sur toutes les façades extérieures, ou sur le seul mur choisi.',
    params: [{ id: 'n', label: 'Étages', value: 1, min: 1, max: MAX_LEVELS - 1, step: 1 }, { id: 'd', label: 'Recul', unit: 'm', value: 2, min: 0.1, max: 50, step: 0.1 }],
    off: (m) => some(m) ?? ((byId(m.project.blocks, m.selected!.block)?.levels ?? 0) > 1 ? null : 'Il faut au moins deux niveaux.'),
    run({ model }, v) {
      const s = model.selected!;
      const got = setBack(model.project.blocks, s.block, num(v, 'n'), num(v, 'd'), s.wall !== undefined && !s.ring ? s.wall : undefined);
      return got ? put(model, got.blocks, { block: got.id }) : 'Impossible : il doit rester un étage dessous, et de quoi bâtir dessus.';
    },
  },
  {
    id: 'toit', label: 'Toit en pente', group: 'Volume', note: 'Un ou deux pans au-dessus du dernier étage. La somme des planchers ne compte pas les combles ; le vent ne voit pas la pente. Un volume posé dessus remet le toit à plat.',
    params: [
      { id: 'n', label: 'Forme', value: '2', options: [['2', 'Deux pans'], ['1', 'Un pan'], ['0', 'Plat']] },
      { id: 'par', label: 'Donner', value: 'angle', options: [['angle', 'L’angle, en degrés'], ['hauteur', 'La hauteur, en mètres']] },
      { id: 'v', label: 'Valeur (° ou m)', value: 30, min: PITCH_LIMITS.hauteur[0], max: PITCH_LIMITS.angle[1], step: 0.1 },
      { id: 's', label: 'Pente vers', value: 'auto', options: [['auto', 'Le petit côté, ou le mur choisi'], ['x', 'La flèche rouge'], ['-x', 'L’opposé de la rouge'], ['y', 'La flèche verte'], ['-y', 'L’opposé de la verte']] },
    ],
    off: some,
    run(c, v) {
      const { model } = c;
      const { blocks } = model.project;
      const s = model.selected!;
      const ids = idsOf(s);
      if (v.n === '0') return put(model, blocks.map((b) => (b.roof && ids.includes(b.id) ? bare(b) : b)), s);
      const by: Pitch['by'] = v.par === 'hauteur' ? 'hauteur' : 'angle';
      const [lo, hi] = PITCH_LIMITS[by];
      const value = num(v, 'v');
      if (value < lo || value > hi) return by === 'angle' ? `Angle : de ${lo} à ${hi} degrés.` : 'Hauteur du toit : de 0,1 à 20 m.';
      const f = frameOf(c);
      const wayOf = (d: Pt) => (((Math.atan2(d[1], d[0]) * 180) / Math.PI) + 360) % 360;
      const next = blocks.map((b) => {
        if (!ids.includes(b.id)) return b;
        const u = longestDir(b.outline);
        const [along, across] = [u, leftOf(u)].map((d) => { const [p, q] = reachAlong([b], [b.id], d); return q - p; });
        const auto = s.wall !== undefined ? edge(ringsOf(b)[s.ring ?? 0], s.wall).out : along >= across ? leftOf(u) : u;
        const d: Pt = v.s === 'x' ? f.u : v.s === '-x' ? [-f.u[0], -f.u[1]] : v.s === 'y' ? f.v : v.s === '-y' ? [-f.v[0], -f.v[1]] : auto;
        return { ...b, roof: { slopes: v.n === '1' ? 1 : 2, way: wayOf(d), by, value } as Pitch };
      });
      const kept = settle(next);
      if (kept !== next && !kept.some((b) => b.roof && ids.includes(b.id))) return 'Un autre volume est posé dessus : choisissez celui du haut.';
      return put(model, kept, s);
    },
  },
  {
    id: 'cour', label: 'Cour', group: 'Volume', note: 'Creuse une cour au milieu, en laissant cette épaisseur bâtie tout autour.',
    params: [{ id: 'd', label: 'Épaisseur bâtie', unit: 'm', value: 6, min: 1, max: 50, step: 0.1 }], off: some,
    run({ model }, v) {
      const id = model.selected!.block;
      const got = courtyard(model.project.blocks, id, num(v, 'd'));
      return got ? put(model, got, { block: id }) : byId(model.project.blocks, id)!.holes.length ? 'Ce volume a déjà une cour.' : 'Pas la place d’une cour de 4 m² : réduisez l’épaisseur.';
    },
  },
  {
    id: 'decaler', label: 'Décaler le contour', group: 'Volume', note: 'Tout le contour s’écarte, ou se resserre avec une valeur négative.',
    params: [{ id: 'd', label: 'De', unit: 'm', value: 1, min: -50, max: 50, step: 0.1 }], off: some,
    run({ model }, v) {
      const id = model.selected!.block;
      const got = num(v, 'd') ? offset(model.project.blocks, id, num(v, 'd')) : null;
      return got ? put(model, got, { block: id }) : 'Impossible avec cette valeur : le volume disparaît, se coupe ou touche sa cour.';
    },
  },
  {
    id: 'dupliquer', label: 'Dupliquer', group: 'Placer', key: 'Ctrl+D', note: 'Pose une copie à côté, à 2 m, avec ce qui est dessus.', off: some,
    run(c) {
      const { model } = c;
      const { u } = frameOf(c);
      const got = copyOf(model.project.blocks, idsOf(model.selected));
      const [a, b] = reachAlong(got.blocks, got.ids, u);
      return put(model, moveBy(got.blocks, got.ids, (b - a + 2) * u[0], (b - a + 2) * u[1]), pickOf(got.ids));
    },
  },
  {
    id: 'reseau', label: 'Répéter', group: 'Placer', note: 'Des copies régulières, dans le sens des flèches du gizmo.',
    params: [{ id: 'n', label: 'Copies', value: 3, min: 1, max: 50, step: 1 }, { id: 'x', label: 'Pas, axe rouge', unit: 'm', value: 12, min: -200, max: 200, step: 0.1 }, { id: 'y', label: 'Pas, axe vert', unit: 'm', value: 0, min: -200, max: 200, step: 0.1 }], off: some,
    run(c, v) {
      const { model } = c;
      const { u, v: w } = frameOf(c);
      const [n, x, y] = [num(v, 'n'), num(v, 'x'), num(v, 'y')];
      if (!x && !y) return 'Donnez un pas : sinon les copies se superposent.';
      const ids = idsOf(model.selected);
      if (model.project.blocks.length + n * withCarried(model.project.blocks, ids).size > 500) return 'Trop de volumes : 500 au plus dans un dessin.';
      const got = array(model.project.blocks, ids, x * u[0] + y * w[0], x * u[1] + y * w[1], n);
      return put(model, got.blocks, pickOf(got.ids));
    },
  },
  {
    id: 'miroir', label: 'Miroir', group: 'Placer', note: 'Retourne de l’autre côté d’un axe : contre le volume, ou par le pivot du gizmo.',
    params: [{ id: 'p', label: 'Axe placé', value: 'bord', options: [['bord', 'Contre le volume'], ['pivot', 'Par le pivot']] }, { id: 'a', label: 'Le long de l’axe', value: 'y', options: AXES }, { id: 'c', label: 'Garder l’original', value: true }], off: some,
    run(c, v) {
      const { model } = c;
      const f = frameOf(c);
      const ids = idsOf(model.selected);
      const [along, n] = v.a === 'x' ? [f.u, f.v] : [f.v, f.u];
      const edge = reachAlong(model.project.blocks, ids, n)[1];
      const got = mirror(model.project.blocks, ids, v.p === 'pivot' ? f.pivot : [n[0] * edge, n[1] * edge], along, v.c === true);
      return put(model, got.blocks, pickOf(got.ids));
    },
  },
  {
    id: 'coller', label: 'Coller à la limite', group: 'Placer', note: 'Tourne et amène le volume contre le côté le plus proche de la parcelle, ou à cette distance.',
    params: [{ id: 'd', label: 'Distance', unit: 'm', value: 0, min: 0, max: 100, step: 0.1 }], off: some,
    run({ model, parcel, land }, v) {
      const ids = idsOf(model.selected);
      const mine = model.project.blocks.filter((b) => ids.includes(b.id)).map((b) => b.outline);
      const near = (land ? limitsOf(land) : [parcel]).map((r) => ({ r, d: nearest(mine, r) })).sort((a, b) => a.d - b.d)[0].r;
      const got = stick(model.project.blocks, ids, near, num(v, 'd'));
      return got ? put(model, got.blocks, pickOf(ids)) : 'Limite de parcelle non trouvée.';
    },
  },
  {
    id: 'unir', label: 'Unir', group: 'Ensemble', note: 'Un seul volume, là où ils se touchent, étage par étage.', off: several(2),
    run({ model }) {
      const got = unite(model.project.blocks, idsOf(model.selected));
      return typeof got === 'string' ? got : put(model, got.blocks, pickOf(got.ids));
    },
  },
  {
    id: 'creuser', label: 'Creuser les autres', group: 'Ensemble', note: 'Le volume choisi creuse ceux qu’il traverse, par étages entiers, puis disparaît.', off: some,
    run({ model }) {
      const got = dig(model.project.blocks, idsOf(model.selected));
      return typeof got === 'string' ? got : put(model, got, null);
    },
  },
  {
    id: 'aligner', label: 'Aligner', group: 'Ensemble', note: 'Les autres s’alignent sur le premier volume choisi.',
    params: [{ id: 'a', label: 'Dans le sens de l’axe', value: 'x', options: AXES }, { id: 's', label: 'Par leur', value: '-1', options: [['-1', 'Début'], ['0', 'Milieu'], ['1', 'Fin']] }], off: several(2),
    run(c, v) {
      const { model } = c;
      const f = frameOf(c);
      const got = align(model.project.blocks, idsOf(model.selected), v.a === 'x' ? f.u : f.v, Number(v.s) as -1 | 0 | 1);
      return got ? put(model, got, model.selected) : 'Ils sont groupés, ou posés l’un sur l’autre : rien à aligner.';
    },
  },
  {
    id: 'distribuer', label: 'Espacer', group: 'Ensemble', note: 'Le même vide entre tous ; les deux du bout ne bougent pas.',
    params: [{ id: 'a', label: 'Dans le sens de l’axe', value: 'x', options: AXES }], off: several(3),
    run(c, v) {
      const { model } = c;
      const f = frameOf(c);
      const got = distribute(model.project.blocks, idsOf(model.selected), v.a === 'x' ? f.u : f.v);
      return got ? put(model, got, model.selected) : 'Il en faut trois qui ne soient ni groupés, ni posés l’un sur l’autre.';
    },
  },
  {
    id: 'tout', label: 'Tout choisir', group: 'Ensemble', key: 'Ctrl+A', note: 'Choisit tous les volumes.', off: (m) => (m.project.blocks.length ? null : 'Aucun volume.'),
    run({ model }) { pickAll(model); return null; },
  },
  {
    id: 'grouper', label: 'Grouper', group: 'Ensemble', key: 'Ctrl+G', note: 'Choisir l’un choisira tous les autres.', off: several(2),
    run: ({ model }) => put(model, setGroup(model.project.blocks, idsOf(model.selected), true), model.selected),
  },
  {
    id: 'degrouper', label: 'Dégrouper', group: 'Ensemble', key: 'Ctrl+Maj+G', note: 'Chaque volume redevient libre.',
    off: (m) => some(m) ?? (idsOf(m.selected).some((i) => byId(m.project.blocks, i)?.group !== undefined) ? null : 'Ces volumes ne sont pas groupés.'),
    run({ model }) {
      const ids = idsOf(model.selected);
      return put(model, setGroup(model.project.blocks, ids, false), { block: ids[0] });
    },
  },
];

export const command = (id: string): Command => COMMANDS.find((c) => c.id === id)!;

/** Values as given by a form, held within their limits; words when one is no number. */
export function readValues(c: Command, given: Values): Values | string {
  const out: Values = {};
  for (const p of c.params ?? []) {
    const v = given[p.id] ?? p.value;
    if (typeof p.value !== 'number') { out[p.id] = v; continue; }
    const n = Number(String(v).replace(',', '.'));
    if (!Number.isFinite(n) || String(v).trim() === '') return `${p.label} : tapez un nombre.`;
    if ((p.min !== undefined && n < p.min) || (p.max !== undefined && n > p.max)) return `${p.label} : de ${p.min} à ${p.max}.`;
    out[p.id] = p.step === 1 ? Math.round(n) : n;
  }
  return out;
}

/** Adds a volume to those picked, or takes it out; a group goes as one. */
export function togglePick(model: Model, id: number): void {
  const s = model.selected;
  const now = s && s.wall === undefined && s.corner === undefined ? idsOf(s) : [];
  const { group } = byId(model.project.blocks, id)!;
  const all = model.project.blocks.filter((b) => b.id === id || (group !== undefined && b.group === group)).map((b) => b.id);
  const next = now.includes(id) ? now.filter((i) => !all.includes(i)) : [...now, ...all];
  model.select(next.length ? pickOf(next) : null);
}
export const removePicked = (model: Model): boolean =>
  !!model.selected && model.edit({ blocks: idsOf(model.selected).reduce(remove, model.project.blocks) });
export const pickAll = (model: Model): void => { const ids = model.project.blocks.map((b) => b.id); if (ids.length) model.select(pickOf(ids)); };

/** The shortcuts of the commands. True when the key was one of them. */
export function commandKey(e: KeyboardEvent, c: CommandContext, say: (text: string | null) => void): boolean {
  const k = e.key.toLowerCase();
  const id = e.ctrlKey || e.metaKey ? (k === 'd' ? 'dupliquer' : k === 'g' ? (e.shiftKey ? 'degrouper' : 'grouper') : null) : e.key === 'PageUp' ? 'etage-plus' : e.key === 'PageDown' ? 'etage-moins' : null;
  if ((e.ctrlKey || e.metaKey) && k === 'a') { pickAll(c.model); return true; }
  if (!id) return false;
  const it = command(id);
  say(it.off(c.model) ?? it.run(c, {}));
  return true;
}
