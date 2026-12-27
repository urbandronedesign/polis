/** Flood and risk maps. A false "no risk" is the worst mistake here: see `risques/common.ts` for what each answer may say. */

import type { ThemeMap } from '../theme';
import { tidy } from './risques/common';
import { maps as eau } from './risques/eau';
import { maps as sites } from './risques/sites';
import { maps as sol } from './risques/sol';

export const maps: ThemeMap[] = [...eau, ...sol, ...sites].map((m) => ({
  ...m, source: tidy(m.source), draw: (data, t) => { const d = m.draw(data, t); return { ...d, notes: d.notes.map(tidy) }; },
}));
