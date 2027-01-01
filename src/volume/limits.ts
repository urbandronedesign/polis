/**
 * Which limits of the parcel give on a street and which on a neighbour: said by the person, never guessed. Kept with the
 * project, as a fact of the site. And what the rules they confirmed ask along each (`asksOf`): no confirmed rule, no distance. Pure.
 */

import type { FactRule } from '../document/facts';
import { onlyWhere, type PluRule, type RuleKey } from '../plu/rules';
import type { Bay } from './bays';
import type { Ask } from './recul';

export type Kind = 'voie' | 'voisin';
export const KINDS: Record<Kind, { key: RuleKey; one: string; many: string; rule: string }> = {
  voie: { key: 'recul_voie_m', one: 'Voie', many: 'Limites sur voie', rule: 'Recul par rapport à la voie' },
  voisin: { key: 'retrait_limites_m', one: 'Séparative', many: 'Limites séparatives', rule: 'Retrait par rapport aux limites séparatives' },
};
export interface Limits {
  /** The parcel's corners then: numbers of limits mean nothing once the cadastre has changed. */
  corners: string;
  voie: number[];
  voisin: number[];
  /** Put out of sight by the person. */
  off?: true;
}

const sides = (v: unknown): number[] | null => (Array.isArray(v) && v.length <= 1000 && v.every((i) => Number.isInteger(i) && i >= 0 && i < 1000) ? [...new Set(v as number[])].sort((a, b) => a - b) : null);
export const limitsPart = {
  name: 'limites', label: 'les limites sur voie et séparatives', version: 1, maxText: 40_000, slot: (id: string): string => `polis.volume-limites.${id}`,
  read(v: unknown): Limits | null {
    const { corners, voie, voisin, off } = (v ?? {}) as Record<string, unknown>;
    const [a, b] = [sides(voie), sides(voisin)];
    if (typeof corners !== 'string' || !a || !b || b.some((i) => a.includes(i))) return null;
    return { corners, voie: a, voisin: b, ...(off === true ? { off } : {}) };
  },
};

/** One limit has one kind: a second touch takes it back, the other kind replaces it. */
export function mark(l: Limits, kind: Kind, side: number): Limits {
  const other = kind === 'voie' ? 'voisin' : 'voie';
  const has = l[kind].includes(side);
  const { off: _, ...shown } = l;
  return { ...shown, [kind]: has ? l[kind].filter((i) => i !== side) : [...l[kind], side].sort((a, b) => a - b), [other]: l[other].filter((i) => i !== side) };
}

export interface KeptRule { rule: PluRule; fact: FactRule }
/** The passage ties the distance to a height: the figure kept is then only a part of the rule. */
const HEIGHT = /hauteur|moiti[ée]|\b[HL]\s*(?:\/|=|≥|>|\*|x\b)|prospect/i;

/** The passage also lets one build on the limit itself: a wall standing there is then not « too close ». */
const ON_LIMIT = /(?:\b(?:en|sur|jusqu['’]?\s?aux?|jusqu['’]?\s?[àa]\s+la|joignant)\s+(?:la\s+|les\s+|une\s+|l['’]une\s+des\s+)?limites?\b)|(?<!rapport\s)(?<!distance\s)[àa]\s+l['’]alignement|mitoyen/i;

/**
 * The walls a rule speaks of, when its own condition says it by their windows; null when it does not, or not clearly: the whole building
 * is then measured, as before, and the condition is shown.
 */
export function baysAsked(rule: PluRule): Bay[] | null {
  const said = onlyWhere(rule).replace(/[’]/g, "'").replace(/\s+/g, ' ');
  if (!/\b(?:baies?|ouvertures?|fen[êe]tres?)\b/i.test(said) || /sauf|except|hormis|à l'exclusion/i.test(said)) return null;
  const blind = /(?:sans|ne (?:comport|présent|poss[éè]d)\S*\s+(?:pas|aucune)(?:\s+d[e'])?)\s*(?:baies?|ouvertures?|fen[êe]tres?)|\baveugles?\b/i.test(said);
  const none = /dont aucune/i.test(said);
  const main = /pi[èe]ces? principales?/i.test(said);
  if (blind) return none || main ? null : ['blind'];
  if (!/(?:comport|présent|poss[éè]d|perc)\S*\s/i.test(said)) return null;
  return main ? (none ? ['other'] : ['main']) : none ? null : ['main', 'other'];
}

/** What must be read beside the figure, in words. Empty does not mean « everywhere »: the quote is always shown. */
export function cautions(k: KeptRule, plan: string | null): string[] {
  const where = onlyWhere(k.rule);
  const near = k.rule.readings?.find((r) => r.kind === 'formula' && !r.otherSector && !r.detail && r.quote !== k.rule.citation?.quote);
  return [
    ...(where ? [`Valeur sous condition${where.replace(/^, seulement/, '')}. Vérifiez que votre projet est dans ce cas.`] : []),
    ...(HEIGHT.test(k.fact.quote) ? ['La citation parle aussi de la hauteur : la distance exigée peut être plus grande. Polis ne dessine que la valeur retenue.'] : []),
    ...(ON_LIMIT.test(k.fact.quote) ? ['La citation parle aussi de construire en limite ou à l’alignement : un mur posé sur la limite peut être permis, même si Polis écrit « Manque ».'] : []),
    ...(near ? [`Le règlement donne aussi une règle calculée, non dessinée (art. ${near.article}) : « ${near.quote.replace(/\s+/g, ' ').trim()} »`] : []),
    ...(k.rule.special ? ['Secteur ou cas particulier, déclaré applicable par vous.'] : []),
    ...(plan ? [plan] : []),
  ];
}

/** An article can be a whole title: its number is enough on a label. */
const short = (article: string) => { const a = article.replace(/\s+/g, ' ').replace(/^art(?:icle|\.)?\s*/i, '').trim(); return a.length > 18 ? `${a.slice(0, 17).trim()}…` : a; };
/** What is asked along each marked limit. `need` is null when no rule was confirmed: nothing is drawn then. */
export function asksOf(l: Limits, kept: (key: RuleKey) => KeptRule | undefined, plan: (key: RuleKey) => string | null): Ask[] {
  return (['voie', 'voisin'] as const).flatMap((kind) => {
    const k = l[kind].length ? kept(KINDS[kind].key) : undefined;
    const v = k?.rule.value;
    const firm = k && typeof v === 'number' && Number.isFinite(v) && v >= 0;
    const mine = firm ? [`${KINDS[kind].one}, art. ${short(k.fact.article)}`, k.rule.typed && 'saisie', k.rule.atTable && 'à la table', cautions(k, plan(KINDS[kind].key)).length && 'à lire'].filter(Boolean).join(' · ') : KINDS[kind].one;
    const on = firm ? baysAsked(k.rule) : null;
    return l[kind].map((side): Ask => ({ side, need: firm ? () => v : null, who: mine, ...(on ? { on } : {}), ...(firm ? { title: `${k.fact.value}, art. ${k.fact.article} : « ${k.fact.quote} »` } : {}) }));
  });
}
