/** « Recul du PLU » (a trial): the person marks the limits on the plan; the rules they confirmed are drawn there, with their proof beside. */

import { keep } from '../data/keep';
import { keptRules } from '../document/facts';
import type { ParcelDossier } from '../plu/fetch';
import { planText } from '../plu/planText';
import { el } from '../ui/dom';
import { BAY_NAMES, BAYS, markRest, markWall, wallsOf, type Bay } from './bays';
import type { Pt } from './frame';
import { asksOf, baysAsked, cautions, KINDS, limitsPart, mark, type Kind, type Limits } from './limits';
import type { Model } from './model';
import { gapsOf, wordsOf, type Ask } from './recul';
import { edge } from './shape';
import { trialOn } from './trials';

export interface ReculHost {
  dossier: ParcelDossier;
  model: Model;
  parcel: Pt[];
  corners: string;
  /** Draws the views and the panel again. */
  changed(): void;
  /** The plan must be in sight to mark its limits. */
  showPlan(): void;
  /** And the 3D view to mark the walls. */
  showScene(): void;
  say(text: string): void;
}

export function createReculPlu(o: ReculHost) {
  const slot = limitsPart.slot(o.dossier.parcel.id);
  const none = (): Limits => ({ corners: o.corners, voie: [], voisin: [] });
  /** The cadastre has moved since: marks on other limits would be wrong. */
  let lost = false;
  let now = none();
  try {
    const kept = limitsPart.read(JSON.parse(localStorage.getItem(slot) ?? 'null'));
    if (kept?.corners === o.corners) now = kept;
    else if (kept && kept.voie.length + kept.voisin.length) lost = true;
  } catch { /* damaged: to be marked again */ }
  let brush: Kind | null = null;
  /** The windows a touch on a wall says. */
  let bay: Bay | null = null;
  let open = false;

  const rules = () => new Map(keptRules(o.dossier).map((k) => [k.rule.key, k]));
  const plan = (key: (typeof KINDS)[Kind]['key']) => planText(o.dossier.tierA.planRules, key);
  const marked = () => now.voie.length + now.voisin.length > 0;
  const shown = () => trialOn('recul') && !now.off && (marked() || !!brush);
  const asks = (): Ask[] => { const r = rules(); return asksOf(now, (k) => r.get(k), plan); };

  function set(next: Limits): void {
    now = next;
    lost = false;
    if (!keep(slot, JSON.stringify(now))) o.say('Limites non enregistrées : mémoire du navigateur pleine');
    o.changed();
  }
  const hide = (off: boolean) => { const { off: _, ...rest } = now; brush = bay = null; set(off ? { ...rest, off: true } : rest); };

  /** One kind of limit: what was confirmed, in full, then each limit that bears it. */
  function part(kind: Kind, all: Ask[]): HTMLElement[] {
    const { key, rule } = KINDS[kind];
    const k = rules().get(key);
    const firm = k && typeof k.rule.value === 'number';
    const out: HTMLElement[] = [el('div', { class: 'kv' }, el('span', { class: 'k' }, rule), el('span', { class: 'v' }, firm ? k.fact.value.split(', seulement')[0] : 'non déterminé'))];
    if (!firm) {
      const said = plan(key);
      out.push(el('p', { class: 'srcline' }, 'Aucune règle retenue : rien n’est dessiné. Lisez l’article et retenez une valeur dans l’étape « Règles ».'));
      if (said) out.push(el('p', { class: 'planref' }, said));
      return out;
    }
    const c = k.fact;
    out.push(
      el('blockquote', { class: 'quote' }, c.quote, el('span', { class: 'cite' }, `art. ${c.article}${c.page ? ` · p. ${c.page}` : ''}`, ...(c.url ? [' · ', el('a', { href: c.url, target: '_blank' }, 'document')] : []))),
      ...(c.mark ? [el('p', { class: 'srcline' }, c.mark)] : []),
      ...cautions(k, plan(key)).map((t) => el('p', { class: 'planref' }, t)));
    const on = baysAsked(k.rule);
    if (on) out.push(el('p', { class: 'planref' }, `Polis n’applique cette distance qu’aux murs marqués ${on.map((b) => `« ${BAY_NAMES[b].chip} »`).join(' ou ')}, sur toute leur longueur. Il ne dit rien des autres murs.`));
    const gaps = gapsOf(o.model.project.blocks, o.parcel, all.filter((a) => now[kind].includes(a.side)));
    for (const g of gaps) out.push(el('div', { class: 'kv' }, el('span', { class: 'k' }, `Limite de ${edge(o.parcel, g.side).len.toFixed(1).replace('.', ',')} m`), el('span', { class: 'v' }, `${wordsOf(g).short}${wordsOf(g).bad && g.unsaid ? `, ${g.unsaid} mur${g.unsaid > 1 ? 's' : ''} à préciser` : ''}`)));
    return out;
  }

  /** Which walls have windows: marked in the 3D view, kept on the volumes (« Annuler » takes a mark back). */
  function windows(): HTMLElement[] {
    const { blocks } = o.model.project;
    const walls = blocks.flatMap(wallsOf);
    if (!walls.length) return [];
    const left = walls.filter((w) => !w.kind).length;
    const edit = (next: typeof blocks) => { if (!o.model.edit({ blocks: next })) o.say(o.model.why()); };
    const chip = (k: Bay) => {
      const n = walls.filter((w) => w.kind === k).length;
      return el('button', { class: bay === k ? 'chip on' : 'chip', type: 'button', 'data-brush': k, 'aria-pressed': String(bay === k), onclick: () => {
        bay = bay === k ? null : k;
        brush = null;
        open = true;
        if (bay) o.showScene();
        o.changed();
      } }, `${BAY_NAMES[k].chip}${n ? ` (${n})` : ''}`);
    };
    return [
      el('div', { class: 'kv' }, el('span', { class: 'k' }, 'Baies des murs'), el('span', { class: 'v' }, left ? `${left} mur${left > 1 ? 's' : ''} à préciser` : 'tous précisés')),
      el('p', { class: 'srcline' }, bay ? `Touchez dans la vue 3D chaque mur ${BAY_NAMES[bay].said}. Une seconde touche l’enlève.` : 'Cette règle dépend des baies. Dites quels murs en ont : Polis ne le devine pas.'),
      el('div', { class: 'actions' }, ...BAYS.map(chip)),
      el('div', { class: 'actions' },
        ...(bay && left ? [el('button', { class: 'btn', type: 'button', onclick: () => edit(markRest(blocks, bay)) }, 'Marquer tous les murs restants')] : []),
        ...(left < walls.length ? [el('button', { class: 'btn', type: 'button', onclick: () => edit(markRest(blocks, null)) }, 'Effacer les baies')] : [])),
    ];
  }

  function section(): HTMLElement | null {
    if (!trialOn('recul')) return null;
    const on = shown();
    const box = el('details', { class: 'rule rc-plu', ontoggle: (e) => { if ((e.target as Node).isConnected) open = (e.target as HTMLDetailsElement).open; } },
      el('summary', {}, el('span', {}, 'Recul du PLU'), el('span', { class: 'rstatus' }, now.off && marked() ? 'masqué' : marked() ? 'affiché' : 'à marquer')));
    box.open = open || !!brush || !!bay;
    const tool = (kind: Kind) => el('button', { class: brush === kind ? 'chip on' : 'chip', type: 'button', 'data-brush': kind, 'aria-pressed': String(brush === kind), onclick: () => {
      brush = brush === kind ? null : kind;
      bay = null;
      open = true;
      if (brush) { o.showPlan(); if (now.off) return hideThenMark(kind); }
      o.changed();
    } }, `${KINDS[kind].many}${now[kind].length ? ` (${now[kind].length})` : ''}`);
    box.append(
      el('p', { class: 'srcline' }, brush ? `Cliquez sur le plan chaque limite ${brush === 'voie' ? 'qui donne sur une voie' : 'avec un voisin'}. Un second clic l’enlève.` : 'Dites quelles limites donnent sur une voie et lesquelles sur un voisin : Polis ne le devine pas.'),
      el('div', { class: 'actions' }, tool('voie'), tool('voisin')));
    if (lost) box.append(el('p', { class: 'planref' }, 'Le cadastre a changé depuis : marquez de nouveau les limites.'));
    if (on || marked()) {
      const all = asks();
      for (const kind of ['voie', 'voisin'] as const) if (now[kind].length) box.append(...part(kind, all));
      if (!now.off && all.some((a) => a.on)) box.append(...windows());
    }
    if (marked()) box.append(
      el('div', { class: 'actions' },
        el('button', { class: 'btn', type: 'button', onclick: () => hide(!now.off) }, now.off ? 'Afficher' : 'Masquer'),
        el('button', { class: 'btn', type: 'button', onclick: () => { brush = bay = null; set(none()); } }, 'Tout enlever')),
      el('p', { class: 'srcline' }, 'Aide à la décision, pas un avis juridique. Distances mesurées depuis le tracé du cadastre, précis à 1 à 3 m près : un petit écart ne prouve rien. Balcons, saillies, annexes et emplacements réservés ne sont pas comptés.'));
    return box;
  }
  function hideThenMark(kind: Kind): void { hide(false); brush = kind; o.changed(); }

  return {
    section,
    /** Null while the marks are not shown: the exercise may be drawn instead. */
    asks: (): Ask[] | null => (shown() ? asks() : null),
    /** For the plan: what each limit is, and whether a click marks it. */
    kindOf: (side: number): Kind | null => (!shown() ? null : now.voie.includes(side) ? 'voie' : now.voisin.includes(side) ? 'voisin' : null),
    marking: (): boolean => trialOn('recul') && brush !== null,
    tap(side: number): void { if (brush) set(mark(now, brush, side)); },
    /** The windows a touch on a wall says now; null: the walls are worked on as usual. */
    bay: (): Bay | null => (trialOn('recul') && !now.off && asks().some((a) => a.on) ? bay : null),
    touch(at: { block: number; face: number | null } | null): void {
      if (!bay || !at) return;
      if (at.face === null) return o.say('C’est un toit : touchez un mur.');
      if (!o.model.edit({ blocks: markWall(o.model.project.blocks, at.block, at.face, bay) })) o.say(o.model.why());
    },
    rest(): void { if (bay) { bay = null; o.changed(); } },
    /** One at a time: the exercise takes the place of the rules. */
    giveWay(): void { if (marked() && !now.off || brush) hide(true); },
  };
}
export type ReculPlu = ReturnType<typeof createReculPlu>;
