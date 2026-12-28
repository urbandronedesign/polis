/** « Sol et plantes » as a sheet, a legend and shapes laid on the model. Pure. */

import { INK, PAPER } from '../../context/classes';
import { theme } from '../../context/theme';
import type { Shown } from '../../document/facts';
import { COVERS, coverOf, ZONES, type CoverId, type Second, type Shares, type ZoneId } from './cover';
import type { Bore } from './load';
import type { Counted } from './worker';

export interface GroundData { when: string; now: boolean; one: Counted['dates'][number]; second: Record<ZoneId, Second> | null; bores: Bore[] }

export const fr = (v: number, d = 0): string => v.toLocaleString('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d });
/** Whole points: the map is not right to the tenth. */
export const pct = (part: number, all: number): string => { const v = all ? (100 * part) / all : 0; return v > 0 && v < 1 ? 'moins de 1 %' : `${fr(v)} %`; };
/** The covers of a zone, in the order of the legend, without those that are not there. */
export const wordsOf = (s: Shares): string => COVERS.filter((c) => s.m2[c.id] > 0.004 * s.area).map((c) => `${c.short} ${pct(s.m2[c.id], s.area)}`).join(' · ');

export const RIGHT = (s: Shares): string => `Sur 100 m² ainsi nommés, combien le sont vraiment, d’après l’IGN (France entière, vols de 2017 à 2023) : ${COVERS.filter((c) => s.right[c.id]).map((c) => `${{ bati: 'bâti', revetu: 'revêtu', mineral: 'nu ou minéral', plante: 'plantes au sol', arbres: 'arbres', eau: 'eau', autre: 'non classé' }[c.id]} ${s.right[c.id]}`).join(', ')}.`;
export function secondText(s: Shares, x: Second): string[] {
  const own = (id: CoverId) => fr((100 * s.m2[id]) / s.area);
  return [
    ...(x.bati === null ? [] : [`Bâti : ${own('bati')} % ici, ${fr(x.bati)} % d’après les contours de la BD TOPO.`]),
    ...(x.arbres === null ? [] : [`Arbres : ${own('arbres')} % ici, ${fr(x.arbres)} % de végétation de 3 m et plus au relevé laser LiDAR HD.`]),
  ];
}
/** For the synthesis and the document. A small parcel is left out: outlines right to about 1 m say too little of it. */
export const proofOf = (when: string, shares: Counted['dates'][number]['shares']): Shown[] => ZONES.flatMap((z): Shown[] => {
  const s = shares[z.id];
  return !s || (z.id === 'parcelle' && s.area < 1000) ? [] : [{
    id: `sol-${z.id}`, title: `Couverture du sol, ${z.name.charAt(0).toLowerCase()}${z.name.slice(1)}`, kind: 'modele', source: 'IGN, CoSIA (photos aériennes lues par un programme)', date: when,
    text: `${wordsOf(s).replace(/ · /g, ', ')}. Vu d’avion : le sol sous les arbres n’est pas connu.`,
  }];
});

export const NOTES = [
  'La carte est faite par un programme de l’IGN (CoSIA) qui lit les photos aériennes : elle se trompe parfois, surtout pour l’herbe et les arbustes. À vérifier sur place.',
  'Vu d’en haut : sous un arbre, le sol peut être de la terre ou du bitume. Il est compté à part, comme inconnu.',
  'Un toit planté peut être lu comme de l’herbe ; une cour couverte ou une dalle plantée ne se reconnaissent pas.',
  'Ces parts décrivent le site. Elles ne se comparent à aucune règle du PLU.',
];

export const soil = theme<GroundData>({
  id: 'sol-plantes',
  title: 'Sol et plantes',
  legend: 'Ce qui couvre le sol, vu d’avion · part du cercle de 200 m',
  source: 'IGN, CoSIA (couverture du sol par IA), Licence Ouverte 2.0.',
  scale: 1000,
  streetNames: true,
  missing: 'Couverture du sol : non récupérée',
  load: () => Promise.reject(new Error('la lecture se lance dans l’étape Volume')),
  draw(d, t) {
    const { shares, areas } = d.one;
    const all = shares.autour;
    return {
      body: COVERS.map((c) => (areas[c.id] ? t.areas(coverOf(c.id), [areas[c.id]!]) : '')).join('') + d.bores.map((b, i) => {
        // Numbered before the view cuts any: the same S1, S2… as in the panel.
        if (b.at[0] <= t.view.x0 || b.at[0] >= t.view.x1 || b.at[1] <= t.view.y0 || b.at[1] >= t.view.y1) return '';
        const [x, y] = t.put(b.at);
        return `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${1.1 * t.k}" fill="${PAPER}" stroke="${INK}" stroke-width="${0.5 * t.k}"/>${t.label([x, y - 2 * t.k], 2.4 * t.k, `S${i + 1}`, 'text-anchor="middle" font-weight="600"')}`;
      }).join(''),
      rows: [
        ...COVERS.filter((c) => areas[c.id]).map((c) => ({ c, value: all ? pct(all.m2[c.id], all.area) : '' })),
        ...(d.bores.length ? [{ c: { id: 'sondage', label: 'Sondage ou forage déclaré au BRGM', fill: PAPER }, value: '', mark: 'dot' as const, swatch: (x: number, y: number, w: number, h: number) => `<circle cx="${x + w / 2}" cy="${y + h / 2}" r="1.1" fill="${PAPER}" stroke="${INK}" stroke-width=".5"/>` }] : []),
      ],
      total: shares.parcelle ? `Parcelle : ${wordsOf(shares.parcelle)}` : undefined,
      facts: ZONES.slice(1).flatMap((z) => { const s = shares[z.id]; return s ? [`${z.name} : ${wordsOf(s)}`] : []; }),
      notes: [...(all ? [RIGHT(all)] : []), ...(all && d.second ? secondText(all, d.second.autour).map((s) => `Autre source, à 200 m autour. ${s}`) : []), ...NOTES],
      source: `IGN, CoSIA (couverture du sol par IA), photos de ${d.when}, Licence Ouverte 2.0.${d.bores.length ? ' BRGM, Banque du sous-sol, licence non précisée.' : ''}`,
    };
  },
});
