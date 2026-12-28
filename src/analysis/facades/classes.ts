/** Classes and colours: those of « Soleil et climat », fewer for the hours, so that the same colour says the same thing on the ground and on a wall. Pure. */

import { classIn, scaleOf, type Scale } from '../../simulation/classes';
import type { Job, Layer } from './engine';

export { classIn, type Scale };
export type View = 'avec' | 'actuel' | 'ecart';

const share = (from: number[]) => from.map((a, i) => (i + 1 < from.length ? `${a} à ${from[i + 1]} %` : `${a} % et plus`));

export function scaleFor(job: Pick<Job, 'subject' | 'measure' | 'period' | 'day'>, view: View): Scale {
  const gap = view === 'ecart';
  if (job.subject === 'toits') {
    if (gap) return { title: 'Lumière reçue par les toits : ce que le projet change, en points', unit: 'points', digits: 0, from: [-Infinity, -2, 2, 5, 10, 20, 40], colours: ['#e8935a', '#dbdad6', '#d9c8fd', '#ab79f5', '#8451c9', '#5f279e', '#340060'], labels: ['gain : 2 points et plus', 'sans changement (moins de 2)', 'perte : 2 à 5', 'perte : 5 à 10', 'perte : 10 à 20', 'perte : 20 à 40', 'perte : 40 et plus'] };
    const from = [0, 40, 60, 75, 90];
    return { title: 'Lumière reçue par les toits, comparée au meilleur plan possible ici', unit: '%', digits: 0, from, colours: ['#4f2f0c', '#86531a', '#bb8033', '#dfae5d', '#f7dc9c'], labels: share(from) };
  }
  if (gap || job.measure === 'rayonnement' || job.measure === 'ciel') {
    const s = scaleOf(job.measure, gap ? 'ecart-actuel' : 'avec', job.period, job.day);
    if (gap) return { ...s, title: `${s.title.replace(/, par rapport à l’état actuel$/, '')}, par rapport à aujourd’hui` };
    // A wall never sees more than half of the sky: the classes of the ground, up to there.
    if (job.measure === 'ciel') return { ...s, title: 'Lumière du ciel en façade : part de ciel vue (mur dégagé : 50 %)', from: s.from.slice(0, 4), colours: s.colours.slice(0, 4), labels: s.labels.slice(0, 4) };
    return s;
  }
  return {
    title: `Heures de soleil possibles sur les façades${job.measure === 'saison' ? ', par jour, moyenne de la période' : ''}`, unit: 'h', digits: 1,
    from: [0, 0.05, 1, 2, 4, 6, 8], colours: ['#241505', '#4a2600', '#804d00', '#b07d2c', '#d8b374', '#ebcf9b', '#ffebc0'],
    labels: ['0 h', 'moins de 1 h', '1 à 2 h', '2 à 4 h', '4 à 6 h', '6 à 8 h', '8 h et plus'],
  };
}

/** Value of a cell; a gap is what the project takes away, negative when it adds. `k`: 1, or what turns kWh into a share of the best plane. */
export function valueOf(l: Pick<Layer, 'now' | 'before'>, view: View, i: number, k = 1): number {
  return (view === 'avec' ? l.now[i] : view === 'actuel' ? l.before[i] : l.before[i] - l.now[i]) * k;
}
