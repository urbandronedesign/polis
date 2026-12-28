/**
 * The A3 boards: « Ma synthèse » with its map, and « Prévoir, mesurer, comparer ». Real millimetres. Pure.
 * The student's words are never cut: when a page is full, the letters get smaller, the extracts of the sources shorter, and line breaks become spaces.
 */

import { ACCENT, HAIRLINE, INK, MUTED, PALE, PAPER } from '../context/classes';
import { scaleBar, type Poly } from '../context/geo';
import { esc, glue, text } from '../context/sheet';
import { OFFSET, type Ground } from '../survey/ground';
import { drawPlan, n, northArrow, putter, viewOf, type Tones, type Window } from '../survey/plan';
import type { Pt } from '../volume/frame';
import { COLUMNS, SUBJECTS, type Compared, type Link, type Synthesis } from './model';

export const BOARD = { w: 420, h: 297 } as const;
export const BOARD_SCALES = [500, 1000, 2000, 5000] as const;
export type BoardScale = (typeof BOARD_SCALES)[number];
export const MAP: Window = { x: 12, y: 34, w: 176, h: 218 };
const TONES: Tones = { building: PALE, edge: '#928b79', parcel: ACCENT, parcelWidth: 1.2, grid: null, names: MUTED, water: ACCENT };
const FONT = "'Segoe UI', Inter, Arial, sans-serif";
const HAND = "'Segoe Print', 'Ink Free', 'Bradley Hand', cursive";

export interface BoardOptions {
  synthesis: Synthesis;
  parcelId: string;
  place: string;
  /** Local metres around the centre of the map. */
  parcel: Poly[];
  scale: BoardScale;
  data: Ground | null;
  /** Where each observation was made, in the same metres; missing when it has no place. */
  where: Map<string, Pt>;
  /** What Polis says of each subject, for the second board. */
  facts: Record<string, { text: string; source: string }[]>;
  day: string;
}

/** Width of a letter, in heights: Segoe UI and Inter, rounded up. An unknown one counts as a wide one. */
function wide(c: string): number {
  if (/[ .,;:!'’|ijlIftr()[\]\-·\u00a0\u202f]/.test(c)) return 0.4;
  if (/[mwMW@%&…—œŒæÆ]/.test(c)) return 1;
  if (/[A-ZÀ-ÖØ-Þ«»°©+=]/.test(c)) return 0.76;
  return /[\u0020-\u024f]/.test(c) ? 0.58 : 1.4;
}
const width = (s: string, size: number) => [...s].reduce((w, c) => w + wide(c), 0) * size;
/** Like `wrap`, and a word longer than the line is cut: an address of the web, or « WWWW ». Line breaks are kept. */
export function lines(str: string, size: number, w: number): string[] {
  return str.split('\n').flatMap((part) => {
    const out = [''];
    for (const word of glue(part.trim()).split(' ')) {
      const last = out[out.length - 1];
      if (width(last ? `${last} ${word}` : word, size) <= w) { out[out.length - 1] = last ? `${last} ${word}` : word; continue; }
      let bit = '';
      const bits: string[] = [];
      for (const c of word) { if (bit && width(bit + c, size) > w) { bits.push(bit); bit = ''; } bit += c; }
      bits.push(bit);
      if (!last) out.pop();
      out.push(...bits);
    }
    return out.filter((l, i) => l || !i);
  });
}
/** A rule is quoted whole or not at all: a sentence cut before « sauf en secteur… » would say another rule. */
const extract = (l: Link, max: number): string => (l.id.startsWith('regle-') ? (max > 60 ? l.text : l.text.replace(/ Citation : .*$/s, ' Citation à lire en entier dans le document officiel.')) : short(l.text, max));
const short = (s: string, max: number) => (s.length <= max ? s : `${s.slice(0, max - 1).replace(/\s+\S*$/, '')}…`);

/** `dots`: an empty line to write on, this wide, instead of words. */
type Line = { size: number; str: string; more: string; before: number; dots?: number };
interface Step { k: number; cut: number; join: boolean }
interface Cell { x: number; y: number; h: number; make: (s: Step) => Line[] }
const SIZES: [number, number][] = [[1.54, 400], [1.4, 400], [1.26, 400], [1.13, 400], [1, 400], [0.92, 300], [0.86, 220], [0.8, 150], [0.75, 100], [0.7, 60], [0.62, 40], [0.55, 24], [0.46, 24]];
/** The student's line breaks stay as long as the letters can be read; then they become spaces. */
const STEPS: Step[] = [...SIZES.filter(([k]) => k >= 0.75).map(([k, cut]) => ({ k, cut, join: false })), ...SIZES.map(([k, cut]) => ({ k, cut, join: true }))];
const high = (ls: Line[]) => ls.reduce((s, l) => s + l.before + l.size * 1.34, 0);

/** Each cell at the largest size that fits. Those with room to spare all take the same size, so that none shouts louder. */
function fitted(cells: Cell[]): string {
  const steps = cells.map((c) => STEPS.find((s) => high(c.make(s)) <= c.h) ?? STEPS[STEPS.length - 1]);
  const common = Math.min(...steps.filter((s) => s.k >= 1).map((s) => s.k));
  return cells.map((c, i) => {
    let at = c.y;
    return c.make(steps[i].k > common ? { ...steps[i], k: common } : steps[i]).map((l) => {
      at += l.before + l.size * 1.34;
      return l.dots ? `<path d="M${n(c.x)} ${n(at)}h${n(l.dots)}" stroke="${MUTED}" stroke-width="0.25" stroke-dasharray="0.4 1"/>` : text(c.x, at - l.size * 0.34, l.size, l.str, l.more);
    }).join('');
  }).join('');
}
const dotted = (x: number, y: number, w: number, count: number, step = 7): string =>
  Array.from({ length: count }, (_, i) => `<path d="M${n(x)} ${n(y + (i + 1) * step)}h${n(w)}" stroke="${HAIRLINE}" stroke-width="0.25" stroke-dasharray="0.4 1"/>`).join('');

const letterOf = (i: number): string => (i < 26 ? '' : String.fromCharCode(64 + Math.floor(i / 26))) + String.fromCharCode(65 + (i % 26));
/** Letters of the observations, in the order they are read: the sentences have numbers. */
export function lettered(s: Synthesis): Map<string, string> {
  const ids = COLUMNS.flatMap(({ id }) => s.entries[id].flatMap((e) => e.links)).filter((l) => l.kind === 'observation').map((l) => l.id);
  return new Map([...new Set(ids)].map((id, i) => [id, letterOf(i)]));
}
/** The student's words, on their own lines or, when the box is full, one after the other. */
const own = (str: string, size: number, w: number, join: boolean, more = ''): Line[] =>
  lines(join ? str.trim().replace(/\s*\n\s*/g, ' ') : str.trim(), size, w).map((l) => ({ size, str: l, more, before: 0 }));
const dots = (w: number): Line => ({ size: 5, str: '', more: '', before: 0, dots: w });
const small = (k: number) => 2.5 * Math.min(k, 1.3);
const proof = (l: Link, w: number, { k, cut }: Step, letter?: string): Line[] => {
  const size = small(k);
  const head = l.kind === 'observation' ? `Observation${letter ? ` ${letter}` : ''} : ` : '';
  // The extract gets shorter; who says it, and when, does not, unless a file has a name of several lines.
  return lines(`${head}${extract(l, cut)} (${[cut > 24 ? l.source : short(l.source, 80), l.date].filter(Boolean).join(', ')})`, size, w - 3).map((str, i) => ({ size, str, more: `dx="3" fill="${MUTED}"${l.kind === 'observation' ? ' font-style="italic"' : ''}`, before: i ? 0 : 1.2 * k }));
};

function frame(title: string, o: BoardOptions, body: string, foot: string): string {
  const who = o.synthesis.author ? `${o.synthesis.author} · ` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${BOARD.w}mm" height="${BOARD.h}mm" viewBox="0 0 ${BOARD.w} ${BOARD.h}" font-family="${FONT}" role="img" aria-label="${esc(`${title}, parcelle ${o.parcelId}`)}"><rect width="${BOARD.w}" height="${BOARD.h}" fill="${PAPER}"/>`
    + text(12, 19, 8, title, 'font-weight="600"') + text(12, 26, 3.6, lines(`${who}${short(o.place, 90)} · parcelle ${o.parcelId} · ${o.day}`, 3.6, BOARD.w - 24)[0], `fill="${MUTED}"`)
    + body + lines(foot, 2.5, BOARD.w - 24).map((l, i, all) => text(12, BOARD.h - 9 - (all.length - 1 - i) * 3.4, 2.5, l, `fill="${MUTED}"`)).join('') + '</svg>';
}

/** A circle drawn by hand: never the look of a measured point. */
function handMark([x, y]: Pt, letter: string, r = 4): string {
  const turn = letter.charCodeAt(letter.length - 1) * 1.7;
  const at = (a: number, q: number) => `${n(x + Math.cos(a) * q)} ${n(y + Math.sin(a) * q)}`;
  let d = '';
  for (let i = 0; i <= 40; i++) d += `${i ? 'L' : 'M'}${at((i / 36) * Math.PI * 2 - 1.2, r * (1 + Math.sin(i / 4 + turn) * 0.07 + i * 0.0035))}`;
  return `<path d="${d}" fill="${PAPER}" fill-opacity="0.85" stroke="${INK}" stroke-width="${n(r * 0.14)}" stroke-linecap="round" stroke-linejoin="round"/>`
    + text(x, y + r * 0.4, r * (letter.length > 1 ? 0.8 : 1.1), letter, `font-family="${HAND}" font-weight="700" text-anchor="middle"`);
}

export function synthesisBoard(o: BoardOptions): string {
  const s = o.synthesis;
  const letters = lettered(s);
  const view = viewOf(MAP, o.scale);
  const put = putter(MAP, view);
  const out: string[] = [drawPlan({ win: MAP, view, scale: o.scale, data: o.data, parcel: o.parcel, tones: TONES, id: 'plan-synthese', houses: o.data?.houses.ok ? o.data.houses.items : [] })];
  const away: string[] = [];
  const spots: Pt[] = [];
  for (const [id, letter] of letters) {
    const p = o.where.get(id);
    if (!p || p[0] < view.x0 || p[0] > view.x1 || p[1] < view.y0 || p[1] > view.y1) { away.push(letter); continue; }
    // Two at the same place stand side by side.
    const at = put(p);
    while (spots.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < 7)) at[0] += 8.4;
    at[0] = Math.min(at[0], MAP.x + MAP.w - 5);
    spots.push(at);
    out.push(handMark(at, letter));
  }
  out.push(northArrow(MAP.x + MAP.w - 6, MAP.y + 7, 1, INK));
  const bar = scaleBar(o.scale, 60);
  const by = MAP.y + MAP.h + 5;
  out.push(`<rect x="${MAP.x}" y="${by}" width="${n(bar.mm)}" height="1.6" fill="${PAPER}" stroke="${INK}" stroke-width="0.2"/><rect x="${MAP.x}" y="${by}" width="${n(bar.mm / 2)}" height="1.6" fill="${INK}"/>`,
    text(MAP.x, by + 5.4, 2.9, '0'), text(MAP.x + bar.mm, by + 5.4, 2.9, `${bar.metres.toLocaleString('fr-FR')} m`, 'text-anchor="middle"'),
    text(MAP.x + 78, by + 2, 3.2, `Échelle 1:${o.scale}, si la feuille A3 est imprimée à 100 %`, 'font-weight="600"'));
  const lost = [!o.data?.buildings.ok && 'bâtiments', !o.data?.streets.ok && 'rues', !o.data?.water.ok && 'eau'].filter(Boolean);
  const said = [letters.size && 'Lettres entourées à la main : observations de l’étudiant.', away.length && `Hors du plan ou sans lieu : ${away.join(', ')}.`, o.data?.from === 'topo' && OFFSET, lost.length && `Fond non récupéré : ${lost.join(', ')}.`].filter(Boolean).join(' ');
  if (said) out.push(...lines(said, 2.7, MAP.w - 78).slice(0, 5).map((l, i) => text(MAP.x + 78, by + 6 + i * 3.6, 2.7, l, lost.length ? 'font-weight="600"' : `fill="${MUTED}"`)));

  const left = MAP.x + MAP.w + 10;
  const gap = 6;
  const w = (BOARD.w - 12 - left - 2 * gap) / 3;
  const top = 34;
  const cardH = (BOARD.h - 20 - top - 9 - 2 * 4) / 3;
  const cells: Cell[] = [];
  COLUMNS.forEach(({ id, title }, c) => {
    const x = left + c * (w + gap);
    out.push(text(x, top + 4, 5.4, title, 'font-weight="600"'), `<path d="M${n(x)} ${top + 6.5}h${n(w)}" stroke="${INK}" stroke-width="0.5"/>`);
    s.entries[id].forEach((e, i) => {
      const y = top + 9 + i * (cardH + 4);
      if (i) out.push(`<path d="M${n(x)} ${n(y - 2)}h${n(w)}" stroke="${HAIRLINE}" stroke-width="0.25"/>`);
      out.push(text(x, y + 5.4, 5, String(i + 1), `fill="${MUTED}"`));
      if (!e.text.trim() && !e.links.length && !e.why?.trim()) return void out.push(dotted(x + 7, y - 1.4, w - 7, 6));
      // The letter of an observation stands beside the sentence it supports.
      e.links.filter((l) => l.kind === 'observation').forEach((l, k) => out.push(handMark([x + 2.6, y + 11 + k * 6.6], letters.get(l.id)!, 2.6)));
      const room = w - 7;
      cells.push({ x: x + 7, y, h: cardH - 3, make: (at) => {
        const { k, join } = at;
        const note = (str: string, before = 1.6 * k): Line[] => lines(str, small(k), room).map((l, m) => ({ size: small(k), str: l, more: `fill="${MUTED}"`, before: m ? 0 : before }));
        const why = e.why?.trim() ? own(e.why, small(k) * 1.12, room, join) : [];
        return [
          ...(e.text.trim() ? own(e.text, 3.9 * k, room, join) : note('(phrase à écrire)', 0)),
          ...e.links.flatMap((l) => proof(l, room, at, letters.get(l.id))),
          ...(id === 'questions' ? [...note('Comment le savoir ?'), ...(why.length ? why : [dots(room)])]
            : [...(e.links.length ? [] : [...note('À prouver : par un fait, ou en allant voir.'), dots(room)]), ...(why.length ? [...note('Ce que cela montre ici :'), ...why] : [])]),
        ];
      } });
    });
  });
  out.push(fitted(cells));
  return frame('Ma synthèse du site', o, out.join(''), 'Phrases écrites par l’étudiant ; les faits cités dessous viennent de Polis, avec leur source, ou de son relevé. Fond : IGN, BD TOPO et cadastre, Licence Ouverte 2.0. Règles d’urbanisme : aide à la décision, pas un avis juridique ; vérifiez dans le document officiel.');
}

export const hasCompared = (s: Synthesis): boolean => Object.values(s.compared).some((c) => c.before.trim() || c.after.trim() || c.links.length);
/** What is known of how the prediction was written, and no more. `answers`: Polis had figures that could give it away. */
export function written(c: Pick<Compared, 'shownAt' | 'before' | 'blind'>, answers: boolean): string {
  if (!c.before.trim()) return c.shownAt ? 'Pas de prévision.' : '';
  const seen = !answers || c.blind === undefined ? '' : c.blind ? 'Écrite avec les chiffres de Polis cachés.' : 'Écrite alors que les chiffres de Polis étaient visibles.';
  const kept = c.shownAt ? `Gardée le ${new Date(c.shownAt).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}.` : '';
  return [kept, seen].filter(Boolean).join(' ');
}

/** Three columns side by side. No mark, no score, no verdict: the student says what differs. */
export function comparedBoard(o: BoardOptions): string {
  const out: string[] = [];
  const [x0, top] = [12, 34];
  const head = 46;
  const gap = 8;
  const w = (BOARD.w - 2 * x0 - head - 3 * gap) / 3;
  const x = (i: number) => x0 + head + gap + i * (w + gap);
  ['Je prévois', 'Polis dit', 'J’ai vu ou mesuré sur place'].forEach((t, i) => out.push(text(x(i), top + 4, 5, t, 'font-weight="600"')));
  const h = (BOARD.h - 20 - top - 8) / SUBJECTS.length;
  const cells: Cell[] = [];
  SUBJECTS.forEach((sub, r) => {
    const c = o.synthesis.compared[sub.id];
    const y = top + 8 + r * h;
    out.push(`<path d="M${x0} ${n(y)}H${BOARD.w - x0}" stroke="${INK}" stroke-width="${r ? 0.2 : 0.5}"/>`, text(x0, y + 7, 5, sub.title, 'font-weight="600"'), ...lines(sub.ask, 2.9, head).map((l, i) => text(x0, y + 12.5 + i * 4, 2.9, l, `fill="${MUTED}"`)));
    const cell = (i: number, make: Cell['make']) => cells.push({ x: x(i), y: y + 2, h: h - 5, make });
    const facts = o.facts[sub.id] ?? [];
    const quiet = (str: string, k: number, italic = true): Line[] => lines(str, small(k), w).map((l, i) => ({ size: small(k), str: l, more: `fill="${MUTED}"${italic ? ' font-style="italic"' : ''}`, before: i ? 0 : 1.5 * k }));
    const known = written(c, sub.answers || facts.length > 0);
    if (c.before.trim()) cell(0, ({ k, join }) => [...own(c.before, 3.7 * k, w, join), ...(known ? quiet(known, k, false) : [])]);
    else if (c.shownAt) cell(0, ({ k }) => quiet(known, k));
    else out.push(dotted(x(0), y, w, 5));
    if (!sub.answers && !facts.length) cell(1, ({ k }) => quiet(sub.none, k));
    else if (!c.shownAt) cell(1, ({ k }) => quiet('Case pas encore ouverte.', k));
    else if (!facts.length) cell(1, ({ k }) => quiet(sub.none, k));
    else cell(1, ({ k, cut }) => facts.flatMap((f, j) => lines(`${short(f.text, cut)}${f.source === facts[j + 1]?.source ? '' : ` (${f.source})`}`, 2.9 * k, w).map((str, i) => ({ size: 2.9 * k, str, more: '', before: i || !j ? 0 : 1.2 * k }))));
    if (c.after.trim() || c.links.length) cell(2, (at) => [...(c.after.trim() ? own(c.after, 3.7 * at.k, w, at.join) : []), ...c.links.flatMap((l) => proof(l, w, at))]);
    else out.push(dotted(x(2), y, w, 5));
  });
  out.push(fitted(cells));
  return frame('Prévoir, mesurer, comparer', o, out.join(''), 'Une prévision fausse apprend autant qu’une juste : ce qui compte est de comprendre l’écart. Prévisions et observations : l’étudiant. Colonne du milieu : Polis, avec la source de chaque donnée.');
}
