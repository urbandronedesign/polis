/**
 * « Tableau » of « Études »: every proposal on its line, the same measures for all, in the order they were made. Beside them what was
 * asked (the brief) and the rules that were retained, each as it is written: nothing is ticked, sorted or added up.
 */

import { el } from '../ui/dom';
import { lowOf, outsideOf, ringsOf, uneven, type Block } from '../volume/blocks';
import { signedArea, type Pt } from '../volume/frame';
import { floorAreaOf, footprintOf, heightOf, type Project } from '../volume/model';
import { OUT_M2 } from '../volume/refs';
import { areaOutsideAll, unionArea } from '../volume/shape';
import { slabRings } from '../volume/shaped';
import { SAYS, type Studies } from './part';
import { called, originOf, withDrawn, type Card, type Drawn } from './shelf';
import type { Told } from './suns';

export interface Figures { height: number; footprint: number; free: number; floors: number; plants: number; out: number; dug: number | null; brought: number | null; steps: boolean }
export type Moved = (d: Drawn) => { dug: number; brought: number } | null;
/** Where it touches the ground: a free shape by its foot, not by what leans out above. */
const footOf = (b: Block): Pt[][] => (b.shape ? slabRings(b, b.from, b.from + 0.02) : ringsOf(b));
/** `land`: every ring of the parcel, openings too. */
export function figuresOf(base: Project, d: Drawn, land: Pt[][], moved: Moved): Figures {
  const p = withDrawn(base, d);
  // One that stands partly on a lower volume, partly on the ground, counts too: under it, the ground is taken either way.
  const low = d.blocks.filter((b) => b.ground || (!b.air && Math.abs(b.from) < 0.005)).flatMap(footOf);
  const plot = Math.abs(land.reduce((s, r) => s + signedArea(r), 0));
  const out = outsideOf(d.blocks, land);
  const earth = moved(d);
  const tens = (v: number) => Math.round(v / 10) * 10; // as in the panel: more would look measured
  return {
    height: heightOf(p), footprint: footprintOf(p), floors: floorAreaOf(p), plants: d.plants.length,
    // What the volumes touch, not what they cover: one passes under an overhang.
    free: Math.max(0, plot - (low.length ? unionArea(low) - areaOutsideAll(low, land) : 0)),
    out: out > OUT_M2 ? out : 0,
    dug: earth && tens(earth.dug), brought: earth && tens(earth.brought),
    steps: uneven(d.blocks) || lowOf(d.blocks) !== 0,
  };
}

/** A retained rule, copied from the règlement. */
export interface Beside { key: string; label: string; value: string; article: string; page?: number; quote: string; url?: string; mark?: string }
export interface Asked { floors: number | null; storeys: number | null; height: number | null }
type Col = 'height' | 'footprint' | 'free' | 'floors' | 'out' | 'plants' | 'dug' | 'brought' | 'parcel' | 'around';
/** Which measure a rule is read beside. */
export const RULE_OF: Record<string, Col> = { hauteur_max_m: 'height', niveaux_max: 'height', ces: 'footprint', emprise_max_m2: 'footprint', pleine_terre_pct: 'free', sdp_max_m2: 'floors' };
const n = (v: number, d = 0) => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
const COLS: [Col, string, string, number][] = [
  ['height', 'Hauteur', 'm', 1], ['footprint', 'Emprise', 'm²', 0], ['free', 'Sol laissé libre', 'm²', 0], ['floors', 'Planchers bruts dessinés', 'm²', 0],
  ['out', 'Hors de la parcelle', 'm²', 1], ['plants', 'Arbres plantés', '', 0], ['dug', 'Déblai', 'm³', 0], ['brought', 'Remblai', 'm³', 0],
  ['parcel', 'Soleil, parcelle', 'h', 1], ['around', 'Soleil, autour', 'h', 1],
];

export interface TableHost {
  figures(d: Drawn): Figures;
  sun(c: Card): Told | null;
  asked(): Asked;
  rules(): Beside[];
  /** The students' criteria, what they said, and their choice. */
  judged(): Studies | null;
  pick(id: number): void;
  work(): void;
}
export function createTable(o: TableHost) {
  const grid = el('div', { class: 'et-table', tabindex: 0, role: 'region', 'aria-label': 'Mesures de toutes les propositions' }); // focus: the arrows reach the columns out of sight
  const notes = el('div', { class: 'et-notes' });
  const judged = el('div', { class: 'et-table et-judged', tabindex: 0, role: 'region', 'aria-label': 'Critères des étudiants, par proposition', hidden: true });
  const heading = el('h3', { hidden: true }, 'Vos critères');
  const root = el('div', { class: 'et-board', hidden: true }, grid, heading, judged, notes);
  let told = '';
  /** In words, as they were said: no count, no colour, no order. */
  function drawJudged(list: Card[], open: number | null): void {
    const s = o.judged();
    const criteria = s?.criteria ?? [];
    judged.hidden = heading.hidden = !criteria.length;
    const next = JSON.stringify([criteria, list.map((c) => [c.id, c.name, s?.list.find((p) => p.id === c.id)?.marks]), open]);
    if (next === told || !criteria.length) return;
    told = next;
    judged.replaceChildren(el('table', {},
      el('thead', {}, el('tr', {}, el('th', { scope: 'col' }, 'Proposition'), ...criteria.map((c) => el('th', { scope: 'col' }, c.text)))),
      el('tbody', {}, ...list.map((c) => el('tr', { class: c.id === open ? 'on' : '' }, el('th', { scope: 'row' }, called(c)), ...criteria.map((k) => {
        const m = s?.list.find((p) => p.id === c.id)?.marks?.find((x) => x.c === k.id);
        return el('td', {}, m?.is ? el('b', {}, SAYS[m.is]) : null, m?.say ? el('span', {}, m.say) : null);
      }))))));
  }
  let made = '';
  let noted = '';
  const put = (at: Element, text: string) => { if (at.textContent !== text) at.textContent = text; };

  function draw(list: Card[], open: number | null, day: string): void {
    const rows = list.map((c) => ({ c, f: o.figures(c.drawn), s: o.sun(c) }));
    // A column that would say nothing for any of them is left out.
    const cols = COLS.filter(([k]) => (k === 'out' || k === 'plants' ? rows.some((r) => r.f[k]) : k === 'dug' || k === 'brought' ? rows.some((r) => r.f[k] !== null) : true));
    const [asked, rules] = [o.asked(), o.rules().filter((r) => RULE_OF[r.key])];
    const beside = (k: Col): string[] => [
      ...(k === 'floors' && asked.floors ? [`Brief : ${n(asked.floors)} m²`] : []),
      ...(k === 'height' ? [asked.height ? `Brief : ${n(asked.height, asked.height % 1 ? 1 : 0)} m` : '', asked.storeys ? `Brief : ${n(asked.storeys)} niveaux` : ''].filter(Boolean) : []),
      ...rules.filter((r) => RULE_OF[r.key] === k).map((r) => `Règle, ${r.label.charAt(0).toLowerCase()}${r.label.slice(1)}${k === 'free' ? ' (autre mesure)' : ''} : ${r.value}${r.mark ? ` (${r.mark})` : ''}`),
    ];
    const next = JSON.stringify([list.map((c) => [c.id, c.from]), o.judged()?.choice?.id, cols.map((c) => c[0]), cols.map((c) => beside(c[0]))]);
    // The lines stay the same ones while a calculation fills them: a press must end where it began.
    if (next !== made) {
      made = next;
      const any = cols.some((c) => beside(c[0]).length);
      grid.replaceChildren(el('table', {},
        el('thead', {},
          el('tr', {}, el('th', { scope: 'col' }, 'Proposition'), ...cols.map(([, label, unit]) => el('th', { scope: 'col' }, label, unit ? el('small', {}, ` ${unit}`) : null))),
          any ? el('tr', { class: 'et-beside' }, el('th', { scope: 'row' }, 'À lire à côté'), ...cols.map(([k]) => el('td', {}, ...beside(k).map((t) => el('span', {}, t))))) : null),
        el('tbody', {}, ...list.map((c) => el('tr', { 'data-id': String(c.id) },
          el('th', { scope: 'row' }, el('button', { class: 'et-line-pick', type: 'button', onclick: () => o.pick(c.id!), ondblclick: () => o.work() }, el('b', {}), el('small', { class: 'muted' }, [o.judged()?.choice?.id === c.id ? 'retenue' : '', originOf(c)].filter(Boolean).join(' · ')))),
          ...cols.map(([k]) => el('td', { 'data-col': k }, el('span', { class: 'mono' }), el('small', {}))))))));
    }
    for (const { c, f, s } of rows) {
      const tr = grid.querySelector(`tr[data-id="${c.id}"]`)!;
      tr.classList.toggle('on', c.id === open);
      const b = tr.querySelector('.et-line-pick')!;
      b.setAttribute('aria-pressed', String(c.id === open));
      put(b.querySelector('b')!, called(c));
      for (const [k, , , digits] of cols) {
        const td = tr.querySelector(`[data-col="${k}"]`)!;
        const v = k === 'parcel' || k === 'around' ? s?.[k] ?? null : f[k];
        const old = (k === 'parcel' || k === 'around') && !!s?.old;
        put(td.querySelector('span')!, v === null ? (s && !old && (k === 'parcel' || k === 'around') ? 'pas de sol' : k === 'parcel' || k === 'around' ? 'non calculé' : '') : n(v, digits));
        put(td.querySelector('small')!, old ? 'à recalculer' : (k === 'parcel' || k === 'around') && s?.gaps ? 'incomplet' : '');
        td.classList.toggle('muted', v === null || old);
      }
    }
    drawJudged(list, open);
    const short = (t: string) => t.replace(/^« Sans le projet » :[^.]*\.\s*/, '');
    const limits = [...new Set(rows.flatMap((r) => (r.s ? [short(r.s.limits)] : [])))];
    const whose = (t: string) => rows.filter((r) => r.s && short(r.s.limits) === t).map((r) => r.c.id).join(', ');
    const byFloor = asked.floors || rules.some((r) => r.key === 'sdp_max_m2');
    const words = [
      `Hauteur : ${rows.some((r) => r.f.steps) ? 'depuis la plateforme la plus basse de chacune' : 'depuis le sol fini du projet (±0,00)'}, et non depuis le terrain naturel, jusqu’au point le plus haut, faîtage compris. Un règlement peut compter autrement. Emprise : tout ce que les volumes couvrent, vu du ciel.`,
      'Sol laissé libre : la parcelle, moins ce que les volumes dessinés touchent au sol. Les bâtiments existants n’en sont pas déduits. Ce n’est pas de la pleine terre.',
      `Soleil : moyenne d’heures sur le sol resté libre, le ${new Date(`${day}T12:00`).toLocaleDateString('fr-FR')}, ciel sans nuage ; « autour » : à moins de 20 m de la parcelle. Ce sol change d’une proposition à l’autre : une moyenne plus haute peut venir d’un sol plus petit. À lire avec « Sol laissé libre ».${limits.length === 1 ? ` ${limits[0]}` : ''}`,
      ...(limits.length > 1 ? limits.map((t) => `Soleil de ${whose(t)} : ${t}`) : []),
      ...(byFloor ? ['Les planchers dessinés et la surface de plancher du brief ou du règlement ne se mesurent pas de la même façon : la seconde se compte à partir du nu intérieur des façades et déduit notamment les vides et le stationnement (code de l’urbanisme, art. R. 111-22).'] : []),
    ];
    const text = JSON.stringify([words, rules]);
    if (text === noted) return;
    noted = text;
    notes.replaceChildren(...words.map((w) => el('p', { class: 'srcline' }, w)),
      el('h3', {}, 'Règles retenues, à lire à côté'),
      ...(rules.length ? rules.map((r) => el('div', { class: 'et-rule' }, el('p', {}, el('b', {}, `${r.label} : ${r.value}`), r.mark ? ` (${r.mark})` : ''),
        el('blockquote', { class: 'quote' }, r.quote, el('span', { class: 'cite' }, `art. ${r.article}${r.page ? ` · p. ${r.page}` : ''}`, ...(r.url ? [' · ', el('a', { href: r.url, target: '_blank', rel: 'noopener' }, 'document')] : [])))))
        : [el('p', { class: 'srcline' }, 'Aucune règle de hauteur, d’emprise, de pleine terre ou de surface n’est retenue. Elles se retiennent dans l’étape « Règles », avec leur citation.')]),
      el('p', { class: 'srcline' }, 'Polis ne dit pas si une proposition respecte une règle, ni laquelle est la meilleure : une règle a ses exceptions et sa façon de mesurer. Aide à la décision, pas un avis juridique.'));
  }
  return { root, draw };
}
