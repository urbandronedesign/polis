/** The survey as an optional part of the project (src/project/parts.ts). Nothing here needs a page. */

import type { Part } from '../project/parts';
import { filesOf, MAX, readField, type FieldData } from './model';

export const fieldPart: Part<FieldData> = {
  name: 'observations', label: 'les observations du relevé', version: 1, maxText: MAX.all,
  slot: (id) => `polis.observations.${id}`,
  read: (v) => readField(v),
  files: filesOf,
};
