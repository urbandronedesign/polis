/**
 * The lines of the Paris « filets de couleur ». The kind of line is the rule (UG.3.2.4 3°, p. 73-74: it gives the crown),
 * so it is drawn with the proportions of the City's own « plan détaillé » (service DU_PLUb_PlanDetaille, layers 84 to 135,
 * read on regles-urbanisme.paris.fr, 27/12/2026), or solid with its name when it could not be told apart. No DOM: for the plan, the map and the boards.
 */

export type FiletKind = 'continu' | 'pointille' | 'hachure' | 'court' | 'long' | 'mixte';

export interface FiletMotif {
  /** As in the règlement, and as `filetText` writes it. */
  name: string;
  /** Lengths drawn and left empty, in widths of the line. Empty: solid. */
  dash: number[];
  /** Round dots, `dot` widths across. Dashes always have flat ends: round ones would change the proportions. */
  dot?: number;
}

export const FILETS: Record<FiletKind, FiletMotif> = {
  continu: { name: 'trait continu', dash: [] },
  pointille: { name: 'pointillé', dash: [0, 1.5], dot: 1.1 },
  hachure: { name: 'hachure', dash: [0.33, 0.33] },
  court: { name: 'tireté court', dash: [1, 0.33] },
  long: { name: 'tireté long', dash: [2, 0.67] },
  mixte: { name: 'tireté mixte', dash: [1.65, 0.5, 0.5, 0.5] },
};
/** The `cour` code of the City's open data. */
const CODES: Record<string, FiletKind> = { X: 'continu', P: 'pointille', H: 'hachure', C: 'court', L: 'long', M: 'mixte' };
export const filetKind = (cour: string | null | undefined): FiletKind | null => (Object.hasOwn(CODES, cour ?? '') ? CODES[cour!] : null);
/** From words such as « noir, tireté court : verticale 20 m »; null for « code Z/? non reconnu ». */
export const filetKindOf = (text: string): FiletKind | null => {
  const said = /^code /.test(text) ? '' : text.split(' :')[0].split(',')[1]?.trim();
  return (Object.keys(FILETS) as FiletKind[]).find((k) => FILETS[k].name === said) ?? null;
};

/** The smallest gap an eye tells from a solid line, on a screen. */
const SEEN = 1.6;
export interface FiletLine {
  width: number;
  /** For `stroke-dasharray`, in the unit of `width`. Absent: solid. */
  dash?: number[];
  cap: 'butt' | 'round';
  /** False: the pattern is not shown, the name alone says it. */
  shown: boolean;
}
/**
 * The line to draw at this width (pixels) over this length on screen. A thin line, not to be taken for « continu », when a gap would close up, or when the line is too
 * short to show its pattern three times: half a pattern reads as another one. `null`: unknown, to be drawn unlike all of these.
 */
export function filetLine(kind: FiletKind, width: number, length = Infinity): FiletLine {
  const { dash, dot } = FILETS[kind];
  if (!dash.length) return { width, cap: 'butt', shown: true };
  const gaps = dot ? [dash[1] - dot] : dash.filter((_, i) => i % 2);
  const round = dash.reduce((s, v) => s + v, 0) * width;
  if (Math.min(...gaps) * width < SEEN || round * 3 > length) return { width: width * 0.4, cap: 'butt', shown: false };
  // A round end adds half a width on each side of nothing.
  return dot ? { width: width * dot, dash: dash.map((v) => v * width), cap: 'round', shown: true } : { width, dash: dash.map((v) => v * width), cap: 'butt', shown: true };
}
