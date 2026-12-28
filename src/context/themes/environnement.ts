import type { ThemeMap } from '../theme';
import { no2 } from './environnement/air';
import { canopy } from './environnement/canopy';
import { form } from './environnement/form';
import { green } from './environnement/green';
import { lden, ln } from './environnement/noise';
import { trees } from './environnement/trees';

/** Most useful first. */
export const maps: ThemeMap[] = [lden, ln, trees, canopy, green, form, no2];
