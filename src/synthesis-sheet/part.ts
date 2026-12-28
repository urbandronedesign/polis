/** The synthesis as an optional part of the project (src/project/parts.ts). Nothing here needs a page. */

import type { Part } from '../project/parts';
import { readSynthesis, synthesisKey, type Synthesis } from './model';

export const synthesisPart: Part<Synthesis> = {
  name: 'synthese', label: 'la synthèse de l’étudiant', version: 1, maxText: 400_000, slot: synthesisKey,
  read: (v) => readSynthesis(v),
};
