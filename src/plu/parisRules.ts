/**
 * Paris PLU bioclimatique, zone UG: the formulas written in the règlement
 * (tome 1, décembre 2025), computed from inputs the user can see. A result is a
 * reading aid, not a confirmed rule: it never feeds capacity. When an exception
 * of the règlement may apply, the calculation is refused with the reason.
 */

import type { ParisPlan } from '../data/parisHeights';

export interface Filet {
  haut: string | null;
  cour: string | null;
}

/** UG.3.2.4 3°, p. 73. `null` height: the existing façade's own height. */
const COLOURS: Record<string, { name: string; H: number | null }> = {
  K: { name: 'kaki', H: 7 },
  V: { name: 'vert', H: 10 },
  O: { name: 'orange', H: 12 },
  P: { name: 'violet', H: 15 },
  B: { name: 'bleu clair', H: 18 },
  N: { name: 'noir', H: 20 },
  G: { name: 'gris', H: 23 },
  L: { name: 'bleu marine', H: 25 },
  M: { name: 'marron foncé', H: null },
};

/** UG.3.2.4 3°, p. 73-74. `X` depends on the street width. */
const CROWNS: Record<string, { name: string; h: number | null; slope: string }> = {
  P: { name: 'pointillé', h: 0, slope: 'horizontale' },
  H: { name: 'hachure', h: 2, slope: 'pente 1/3' },
  C: { name: 'tireté court', h: 3, slope: 'pente 1/2' },
  L: { name: 'tireté long', h: 4.5, slope: 'pente 1/1' },
  M: { name: 'tireté mixte', h: 4.5, slope: 'pente 2/1' },
  X: { name: 'trait continu', h: null, slope: 'quart de cercle' },
};

const num = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 2 });
/** "arrondie au décimètre supérieur" (tolerates floating-point dust). */
const upDm = (n: number) => Math.ceil(n * 10 - 1e-6) / 10;

export function filetText(f: Filet): string {
  const c = COLOURS[f.haut ?? ''];
  const k = CROWNS[f.cour ?? ''];
  if (!c || !k) return `code ${f.haut ?? '?'}/${f.cour ?? '?'} non reconnu, à lire au plan`;
  const wall = c.H === null ? 'verticale = façade existante' : `verticale ${c.H} m`;
  const crown = k.h === null ? 'couronnement selon la largeur de voie' : k.h === 0 ? 'sans couronnement' : `couronnement ${num(k.h)} m (${k.slope})`;
  return `${c.name}, ${k.name} : ${wall}, ${crown}`;
}

/** UG.3.2.4 2° b: r = 25 % of P, rounded up to the decimetre, 3 m to 7 m. */
export const crownRadius = (P: number) => Math.min(7, Math.max(3, upDm(P * 0.25)));
/** UG.3.2.4 2° a: H = P + 25 % × P, rounded up to the decimetre, 28 m at most. */
export const wallHeight = (P: number) => Math.min(28, upDm(P * 1.25));

/** UG.4.1.1 2°: minimum free space (m²). Null: the table sets none (under 150 m²). */
export function selcMin(ST: number, green: boolean): number | null {
  if (ST < 150) return null;
  const v = ST < 1000 ? (green ? ST * 0.32 - 20 : ST * 0.26 - 10)
    : ST < 3500 ? (green ? ST * 0.72 : ST * 0.67) - 420
      : ST * (green ? 0.6 : 0.55);
  return Math.ceil(v - 1e-6);
}

export interface Calculation {
  label: string;
  article: string;
  /** Null: not computed; `detail` says why. */
  value: string | null;
  detail: string;
}

const special = (plan: ParisPlan, article: string) => plan.sectors.find((s) => s.articles.includes(article));

/** The calculations for a parcel. `streetWidth` (prospect P) is always the user's own measurement. */
export function parisCalculations(zone: string | null, areaM2: number, plan: ParisPlan, streetWidth: number | null): Calculation[] {
  if (zone !== 'UG') return [];
  const out: Calculation[] = [];

  const G = 'UG.3.2.4, p. 72-74';
  const gLabel = 'Gabarit en bordure de voie';
  const sector = special(plan, 'UG.3.2.4');
  const refuse = plan.hmc ? 'Une HMC couvre la parcelle : elle remplace ce gabarit (UG.3.2.2).'
    : plan.ecm ? 'La parcelle porte une emprise constructible maximale : régime particulier, à lire au plan.'
      : sector ? `Le secteur ${sector.name} a ses propres règles dans cet article.`
        : null;
  if (refuse) {
    out.push({ label: gLabel, article: G, value: null, detail: refuse });
  } else {
    const P = streetWidth;
    const along = plan.plafonds.includes(25) && plan.filets.length ? ' Le plafond de 25 m ne s’applique pas en bordure des voies bordées de filets, dans la bande de constructibilité principale (UG.3.2.1 1°, p. 69).' : '';
    const plaf = plan.plafonds.length ? ` Plafond au plan : ${plan.plafonds.map((h) => `${h} m`).join(' / ')}.${along}` : '';
    const kinds = new Map(plan.filets.map((f) => [`${f.haut}/${f.cour}`, f as Filet]));
    for (const f of kinds.values()) {
      const c = COLOURS[f.haut ?? ''];
      const k = CROWNS[f.cour ?? ''];
      const label = c ? `Gabarit au droit du filet ${c.name} (${k?.name ?? '?'})` : gLabel;
      if (!c || !k) out.push({ label, article: G, value: null, detail: 'Code du filet non reconnu.' });
      else if (c.H === null) out.push({ label, article: G, value: null, detail: 'La verticale suit la façade existante : relevez sa hauteur.' });
      else if (k.h === null && !P) out.push({ label, article: G, value: null, detail: `Verticale ${c.H} m. Indiquez la largeur de voie pour le couronnement.` });
      else {
        const h = k.h ?? crownRadius(P!);
        out.push({ label, article: G, value: `verticale ${num(c.H)} m, sommet ${num(c.H + h)} m`, detail: `Couronnement ${num(h)} m, ${k.slope}. Vaut seulement au droit de ce filet.${plaf}` });
      }
    }
    if (!kinds.size) {
      if (plan.moderne) out.push({ label: gLabel, article: 'UG.3.2.4 5°, p. 74', value: null, detail: 'Bâtiments et ensembles modernes : H = P + 4 + R, avec R le retrait de votre façade.' });
      else if (!P) out.push({ label: gLabel, article: G, value: null, detail: 'Indiquez la largeur de voie (prospect P).' });
      else {
        const H = wallHeight(P);
        const r = crownRadius(P);
        out.push({
          label: gLabel, article: G, value: `verticale ${num(H)} m, sommet ${num(H + r)} m`,
          detail: `H = P + 25 % × P, max 28 m ; quart de cercle r = ${num(r)} m ; P = ${num(P)} m.${plaf}`,
        });
      }
    }
  }

  const S = 'UG.4.1.1, p. 93-94';
  const sLabel = 'Espaces libres de construction (minimum)';
  const sSector = special(plan, 'UG.4.1.1');
  const mixed = plan.greenShare >= 0.005 && plan.greenShare <= 0.995;
  if (sSector) out.push({ label: sLabel, article: S, value: null, detail: `Le secteur ${sSector.name} a ses propres règles dans cet article.` });
  else if (plan.ecm) out.push({ label: sLabel, article: S, value: null, detail: 'Emprise constructible maximale : la règle générale ne s’applique que si elle couvre tout le terrain (3°).' });
  else if (mixed) out.push({ label: sLabel, article: S, value: null, detail: 'Parcelle à cheval sur la limite du secteur végétal : à vérifier au plan.' });
  else {
    const green = plan.greenShare > 0.995;
    const v = selcMin(areaM2, green);
    out.push({
      label: sLabel, article: S,
      value: v === null ? 'aucun minimum au tableau (terrain < 150 m²)' : `${v.toLocaleString('fr-FR')} m², si la parcelle est bien ${green ? 'dans le' : 'hors du'} secteur végétal`,
      detail: `Secteur lu dans les données de la Ville, à vérifier au plan. Terrain = cette parcelle seule, ${num(areaM2)} m². Exceptions au 2° de l’article.`,
    });
  }
  return out;
}
