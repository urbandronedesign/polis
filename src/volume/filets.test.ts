import { describe, expect, it } from 'vitest';
import { filetText } from '../plu/parisRules';
import { FILETS, filetKind, filetKindOf, filetLine, type FiletKind } from './filets';
import { FILET_PX } from './plan2d';

const kinds = Object.keys(FILETS) as FiletKind[];
describe('the Paris filets', () => {
  it('keeps the proportions of the City’s plan détaillé, in widths of the line', () => {
    const drawn = Object.fromEntries(kinds.map((k) => [k, filetLine(k, 10)]));
    expect(drawn.continu).toEqual({ width: 10, cap: 'butt', shown: true });
    expect(drawn.pointille).toEqual({ width: 11, dash: [0, 15], cap: 'round', shown: true });
    expect(drawn.hachure.dash!.map((v) => +v.toFixed(2))).toEqual([3.3, 3.3]);
    expect(drawn.court.dash!.map((v) => +v.toFixed(2))).toEqual([10, 3.3]);
    expect(drawn.long.dash!.map((v) => +v.toFixed(2))).toEqual([20, 6.7]);
    expect(drawn.mixte.dash).toEqual([16.5, 5, 5, 5]);
    // Flat ends: a round one would add half a width to each dash and close the gaps.
    for (const k of kinds) if (k !== 'pointille') expect(drawn[k].cap).toBe('butt');
  });
  it('tells the six kinds apart at the plan’s width, on a line long enough', () => {
    const l = kinds.map((k) => filetLine(k, FILET_PX, 200));
    expect(l.every((x) => x.shown)).toBe(true);
    expect(new Set(l.map((x) => `${x.cap} ${x.dash}`)).size).toBe(6);
  });
  it('draws a thin line, not half a pattern nor « continu », where the kind could not be read', () => {
    for (const k of kinds) if (k !== 'continu') {
      expect(filetLine(k, FILET_PX, 9)).toEqual({ width: FILET_PX * 0.4, cap: 'butt', shown: false });
    }
    // A gap never closes up.
    for (const k of kinds) for (const w of [1, 2, 3, 4, 5, 8]) { const l = filetLine(k, w); if (l.dash) expect(l.cap === 'round' ? l.dash[1] - l.width : l.dash[1]).toBeGreaterThanOrEqual(1.6); }
  });
  it('knows the kind from the code and from the words, and nothing else', () => {
    for (const [code, kind] of [['X', 'continu'], ['P', 'pointille'], ['H', 'hachure'], ['C', 'court'], ['L', 'long'], ['M', 'mixte']] as const) {
      expect(filetKind(code)).toBe(kind);
      expect(filetKindOf(filetText({ haut: 'N', cour: code }))).toBe(kind);
      expect(filetKindOf(filetText({ haut: 'G', cour: code }))).toBe(kind);
    }
    for (const t of [filetText({ haut: 'Z', cour: 'X' }), filetText({ haut: 'N', cour: '?' }), '']) expect(filetKindOf(t)).toBeNull();
    for (const c of ['?', '', 'toString', null, undefined]) expect(filetKind(c)).toBeNull();
  });
});
