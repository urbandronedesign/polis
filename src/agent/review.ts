/**
 * Local agent review (Milestone D) — reads the Brief against the assembled
 * dossier and returns a red-flag review + questions to put back to the client.
 *
 * The backbone is DETERMINISTIC (reviewBrief, pure + tested): GFA vs the PLU
 * envelope, height/storeys vs caps, allowed use, site risks, slope, RNU, blanks.
 * A local Ollama/Gemma pass then adds narrative — grounded on these facts only.
 * Advisory; it never overrides the PLU legal facts and uses only confirmed rules.
 */

import { RISKS_MISSING } from '../site/wording';
import { roomsTotal, type Brief, type BriefUse } from '../brief/brief';
import { roughCapacity, type RoughCapacity } from '../brief/capacity';
import { onlyWhere, type PluRule, type RuleKey } from '../plu/rules';
import { typedMark } from '../plu/typed';
import { planText } from '../plu/planText';
import type { FeasibilityPluRules } from '../plu/trust';
import type { TierAFacts } from '../plu/trust';
import type { SiteData } from '../site/site';
import { SHOW_CAPACITY } from '../config';
import { ollamaGenerate, type OllamaOptions } from '../llm/ollama';

export type Severity = 'high' | 'medium' | 'low';

export interface RedFlag {
  severity: Severity;
  title: string;
  detail: string;
}

export interface BriefReview {
  flags: RedFlag[];
  questions: string[];
  /** Absent while capacity is hidden (SHOW_CAPACITY). */
  capacity?: RoughCapacity;
  narrative?: string;
}

export interface ReviewContext {
  brief: Brief;
  rules: FeasibilityPluRules; // confirmed only
  /** The same rules with their proof: says which a person typed. */
  all?: PluRule[];
  tierA: TierAFacts;
  terrainAreaM2: number;
  site: SiteData | null;
}

const USE_TO_PRODUCT: Record<BriefUse, string> = {
  residential_sale: 'residential_sale',
  residential_rent: 'residential_rent',
  office: 'office',
  retail: 'retail',
  mixed: 'residential_sale',
};

/** Deterministic red-flag review — the tested backbone (no LLM). */
export function reviewBrief(ctx: ReviewContext, showCapacity = SHOW_CAPACITY): BriefReview {
  const { brief, rules, tierA, terrainAreaM2, site } = ctx;
  const capacity = showCapacity
    ? roughCapacity({ rules, terrainAreaM2, targetGfaM2: brief.targetGfaM2 })
    : undefined;
  /** "confirmé", or who typed it and where it is written. */
  const origin = (key: RuleKey, plain: string) => {
    const r = ctx.all?.find((x) => x.key === key && x.typed);
    return r ? `${typedMark(r)}, art. ${r.citation?.article}, p. ${r.citation?.page} : « ${r.citation?.quote} »${r.citation?.url ? `, ${r.citation.url}` : ''}${r.note ? `. À vérifier : ${r.note}` : ''}` : plain;
  };
  const flags: RedFlag[] = [];
  const questions: string[] = [];

  // 1. Programme not quantified
  const rooms = roomsTotal(brief.rooms);
  if (rooms === null && !(brief.targetGfaM2 && brief.targetGfaM2 > 0)) {
    flags.push({ severity: 'medium', title: 'Surfaces à écrire', detail: 'Aucune surface dans le brief : écrivez les pièces ou les usages, même approximatifs.' });
  } else if (rooms !== null && brief.targetGfaM2 && rooms > brief.targetGfaM2) {
    flags.push({ severity: 'medium', title: 'Surfaces à revoir', detail: `Les pièces font ${rooms} m² utiles, plus que la surface de plancher visée (${brief.targetGfaM2} m²).` });
  }

  // 2. GFA vs PLU envelope (the killer red-flag)
  if (capacity?.verdict === 'infeasible') {
    flags.push({
      severity: 'high',
      title: 'Programme > enveloppe PLU',
      detail: `SdP cible ${brief.targetGfaM2} m² dépasse l’enveloppe (~${capacity.sdpMaxM2} m², fit ${capacity.programFit}). Infaisable en l’état.`,
    });
  } else if (capacity?.verdict === 'tight') {
    flags.push({
      severity: 'medium',
      title: 'Programme proche du plafond',
      detail: `SdP cible ${brief.targetGfaM2} m² ≈ enveloppe ${capacity.sdpMaxM2} m² (fit ${capacity.programFit}). Marge faible.`,
    });
  } else if (capacity?.verdict === 'indeterminate' && capacity.missing.length) {
    flags.push({
      severity: 'medium',
      title: 'Enveloppe non calculable',
      detail: `Règles PLU non confirmées : ${capacity.missing.join(', ')}. Confirmez-les pour vérifier la capacité.`,
    });
  }

  // 3. Height vs confirmed hauteur max. A plan with a height for the street and one for the block is said, never settled.
  const plan = planText(tierA.planRules, 'hauteur_max_m');
  const two = plan && /construction sur rue/.test(plan) && /reste de l’îlot/.test(plan) ? plan : null;
  if (two && (brief.targetHeightM != null || brief.targetStoreys != null)) {
    flags.push({ severity: 'medium', title: 'Deux hauteurs au plan', detail: `Comparez la cible avec les deux. ${two}` });
  }
  if (brief.targetHeightM != null && rules.hauteur_max_m != null && brief.targetHeightM > rules.hauteur_max_m) {
    const kept = ctx.all?.find((x) => x.key === 'hauteur_max_m' && x.confirmed);
    const where = kept ? `${onlyWhere(kept)}${kept.special ? ', cas particulier' : ''}` : '';
    // A height that holds on one part of the parcel is compared by the student, never declared exceeded.
    if (where) flags.push({
      severity: 'medium',
      title: 'Hauteur cible à comparer',
      detail: `Cible ${brief.targetHeightM} m. Vous avez retenu ${rules.hauteur_max_m} m${where}. Ailleurs sur la parcelle, une autre hauteur peut s’appliquer.`,
    });
    else flags.push({
      severity: 'high',
      title: 'Hauteur cible > hauteur max PLU',
      detail: `Cible ${brief.targetHeightM} m > plafond ${rules.hauteur_max_m} m (${origin('hauteur_max_m', 'confirmé')}).${two ? ' Le plan donne deux hauteurs : voir « Deux hauteurs au plan ».' : ''}`,
    });
  }

  // 4. Storeys vs computed levels
  if (brief.targetStoreys != null && capacity?.nLevels != null && brief.targetStoreys > capacity.nLevels) {
    flags.push({
      severity: 'medium',
      title: 'Niveaux cibles > enveloppe',
      detail: `Cible R+${brief.targetStoreys - 1} (${brief.targetStoreys} niv.) > ${capacity.nLevels} niveaux permis.`,
    });
  }

  // 5. Allowed use
  const product = brief.use && USE_TO_PRODUCT[brief.use];
  if (product && rules.destinations_autorisees && rules.destinations_autorisees.length && !rules.destinations_autorisees.includes(product)) {
    flags.push({ severity: 'high', title: 'Destination non autorisée', detail: `L’usage « ${brief.use} » n’est pas dans les destinations autorisées (${origin('destinations_autorisees', 'confirmées')}).` });
  }

  // 6. RNU
  if (tierA.isRnu) {
    flags.push({ severity: 'medium', title: 'Commune au RNU', detail: 'Pas de document local — capacité et règles incertaines.' });
  }

  // 7. Site risks
  if (site && !site.risks) {
    flags.push({ severity: 'medium', title: 'Risques non récupérés', detail: RISKS_MISSING });
  }
  for (const r of site?.risks?.risks ?? []) {
    const l = r.label.toLowerCase();
    const flood = l.includes('inond');
    if (flood || l.includes('mouvement') || l.includes('glissement') || l.includes('argile') || l.includes('sism') || l.includes('séisme')) {
      flags.push({ severity: flood ? 'high' : 'medium', title: `Risque : ${r.label}`, detail: 'Vérifier l’impact sur constructibilité, fondations et assurabilité.' });
    }
  }

  // 8. Slope
  if (site?.topography && site.topography.slope.slopePct > 15) {
    flags.push({ severity: 'medium', title: 'Terrain en pente', detail: `Pente ~${site.topography.slope.slopePct} % — accès, terrassement et coûts à anticiper.` });
  }

  // --- questions to the student (from gaps): the place, the people, the idea ---
  if (!brief.seen?.trim()) questions.push('Qu’avez-vous vu, entendu ou mesuré sur place, que les données ne disent pas ?');
  if (!brief.goal.trim()) questions.push('Que doit changer ce projet, ici, et pourquoi ?');
  if (!brief.users?.trim()) questions.push('Pour qui est ce projet, à quelles heures, avec quels besoins ?');
  if (!brief.use) questions.push('À quoi servira le bâtiment ?');
  if (brief.goal.trim() && brief.seen?.trim()) questions.push('Quel point de l’analyse du site votre intention utilise-t-elle, et lequel laisse-t-elle de côté ?');
  if (!brief.sustainabilityGoals.trim()) questions.push('Que gardez-vous du bâtiment, du sol et des arbres existants ?');
  if (showCapacity) {
    if (brief.landPriceEur == null) questions.push('Quelle est la charge foncière demandée ?');
    if (brief.budgetEur == null) questions.push('Quel budget d’opération cible ?');
    if (brief.timelineMonths == null) questions.push('Quel calendrier prévisionnel (durée de l’opération) ?');
  }
  if (capacity?.verdict === 'tight' || capacity?.verdict === 'infeasible')
    questions.push('Le programme est-il flexible si l’enveloppe PLU le contraint ?');
  if (capacity?.missing.length) questions.push(`Peut-on confirmer les règles manquantes : ${capacity.missing.join(', ')} ?`);

  // De-duplicate questions, keep order.
  const seen = new Set<string>();
  const uniqueQuestions = questions.filter((q) => (seen.has(q) ? false : (seen.add(q), true)));

  // Order flags by severity.
  const rank: Record<Severity, number> = { high: 0, medium: 1, low: 2 };
  flags.sort((a, b) => rank[a.severity] - rank[b.severity]);

  return { flags, questions: uniqueQuestions, capacity };
}

/** Prompt for the LLM narrative — grounded strictly on the review facts. */
export function buildReviewPrompt(ctx: ReviewContext, review: BriefReview): string {
  const { brief, tierA } = ctx;
  const facts = [
    `Zone PLU : ${tierA.isRnu ? 'RNU (aucun document local)' : tierA.zoneCode ?? 'non déterminée'}`,
    `SdP cible : ${brief.targetGfaM2 ?? 'non chiffrée'} m²`,
    review.capacity
      ? `Enveloppe PLU estimée : ${review.capacity.sdpMaxM2 ?? 'non calculable'} m² (fit ${review.capacity.programFit ?? '—'})`
      : 'Capacité constructible : non évaluée — ne donne aucun avis sur la faisabilité ni sur la surface constructible.',
    `Usage : ${brief.use || 'à choisir'}`,
    `Objectif : ${brief.goal || '(non précisé)'}`,
    ...(brief.users?.trim() ? [`Usagers : ${brief.users.trim().slice(0, 2000)}`] : []),
    ...(brief.seen?.trim() ? [`Observé sur place par l’étudiant : ${brief.seen.trim().slice(0, 2000)}`] : []),
    ...(brief.rooms?.length ? [`Surfaces utiles voulues (pas la surface de plancher) : ${brief.rooms.slice(0, 40).map((r) => `${r.name || 'sans nom'} ${r.areaM2 ?? '?'} m²`).join(' ; ')}`] : []),
    ...(ctx.all?.some((r) => r.typed) ? [`Règles saisies par une personne, pas lues par Polis : ${ctx.all.filter((r) => r.typed).map((r) => r.label).join(', ')}`] : []),
    `Signaux détectés : ${review.flags.map((f) => f.title).join(' ; ') || 'aucun'}`,
  ].join('\n');

  return [
    'Tu es un assistant qui aide un étudiant en design à examiner son brief face à un dossier de site + PLU.',
    'Utilise UNIQUEMENT les faits fournis ci-dessous. N’invente aucune règle ni aucun chiffre.',
    'Rédige une synthèse courte (5–8 phrases) : cohérence du brief, risques principaux, et 2–3 conseils.',
    'Rappelle que l’analyse est indicative et ne constitue pas un avis juridique.',
    '',
    '--- FAITS ---',
    facts,
    '--- FIN ---',
  ].join('\n');
}

/** Full review: deterministic backbone + best-effort LLM narrative. */
export async function reviewWithAgent(ctx: ReviewContext, opts: OllamaOptions = {}): Promise<BriefReview> {
  const review = reviewBrief(ctx);
  try {
    review.narrative = (await ollamaGenerate(buildReviewPrompt(ctx, review), opts)).trim();
  } catch {
    /* Ollama not running — the deterministic review stands on its own. */
  }
  return review;
}
