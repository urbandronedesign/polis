/** Words for what the official plan writes about a rule, and for long lists of servitudes. */
import type { PlanRule } from './trust';
import type { RuleKey } from './rules';

/** Quoted as published: "Max-22" is not turned into 22 m, its meaning is in the plan's key. */
export function planText(rules: PlanRule[] | undefined, key: RuleKey): string | null {
  const mine = (rules ?? []).filter((r) => r.key === key);
  const texts = mine.filter((r) => !r.said).map((r) => `«\u00a0${r.text}\u00a0»`);
  return [
    ...mine.filter((r) => r.said).map((r) => `${r.text}. À vérifier au plan.`),
    ...(texts.length ? [`Inscrit au plan de zonage : ${texts.join(', ')}. À lire avec la légende du plan et le règlement.`] : []),
  ].join(' ') || null;
}

export interface ServitudeGroup { title: string; names: { full: string; short: string }[] }

/** "AC1 · Hôtel de Ville · Périmètre des abords — 3 % de la parcelle" goes under "AC1 · Périmètre des abords". */
export function groupServitudes(items: string[]): ServitudeGroup[] {
  const groups = new Map<string, ServitudeGroup>();
  for (const full of items) {
    const [text, ...rest] = full.split(' — ');
    const parts = text.split(' · ');
    const known = parts.length >= 3;
    const title = known ? `${parts[0]} · ${parts[parts.length - 1]}` : full;
    const short = known ? [parts.slice(1, -1).join(' · '), ...rest].join(' — ') : full;
    const g = groups.get(title) ?? { title, names: [] };
    g.names.push({ full, short });
    groups.set(title, g);
  }
  return [...groups.values()];
}
