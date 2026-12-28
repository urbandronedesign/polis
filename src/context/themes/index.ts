import type { ThemeMap } from '../theme';
import { maps as environnement } from './environnement';
import { maps as logement } from './logement';
import { maps as population } from './population';
import { maps as risques } from './risques';
import { maps as transports } from './transports';

export const GROUPS: { name: string; maps: ThemeMap[] }[] = [
  { name: 'Environnement', maps: environnement },
  { name: 'Transports', maps: transports },
  { name: 'Population', maps: population },
  { name: 'Logement', maps: logement },
  { name: 'Risques', maps: risques },
].filter((g) => g.maps.length);
