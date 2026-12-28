/**
 * Client brief — the studio's programme + goal for a parcel, entered before
 * design. Saved locally with the project (single-user). The agent review
 * (agent/review.ts) reads this against the assembled dossier.
 */

import { keep } from '../data/keep';

export type BriefUse = 'residential_sale' | 'residential_rent' | 'office' | 'retail' | 'mixed';

/** One room or use asked for: useful floor area, not surface de plancher. */
export interface Room {
  name: string;
  areaM2: number | null;
  note: string;
}

/** What a project file may hold, and what the form lets one type. */
export const BRIEF_MAX = { text: 20_000, rooms: 200, name: 200, note: 500, areaM2: 1e7 } as const;

/** Total of the areas written, or null when none is. */
export function roomsTotal(rooms: Room[] = []): number | null {
  const areas = rooms.map((r) => r.areaM2).filter((a): a is number => a !== null);
  return areas.length ? Math.round(areas.reduce((s, a) => s + a, 0) * 100) / 100 : null;
}

export interface Brief {
  parcelId: string;
  /** '' until the student chooses. */
  use: BriefUse | '';
  /** Target programme / SdP (surface de plancher), m² — the headline figure. */
  targetGfaM2: number | null;
  /** Average logement SHAB (m²) — used to estimate unit count. */
  avgUnitShabM2: number | null;
  targetStoreys: number | null;
  targetHeightM: number | null;
  budgetEur: number | null;
  timelineMonths: number | null;
  landPriceEur: number | null;
  sustainabilityGoals: string;
  /** Free-text goal / intent. */
  goal: string;
  /** Optional: absent from the briefs written before them. What was seen, heard, measured on site. */
  seen?: string;
  /** For whom, at what hours, with what needs. */
  users?: string;
  rooms?: Room[];
}

export function blankBrief(parcelId: string): Brief {
  return {
    parcelId,
    use: '',
    targetGfaM2: null,
    avgUnitShabM2: null,
    targetStoreys: null,
    targetHeightM: null,
    budgetEur: null,
    timelineMonths: null,
    landPriceEur: null,
    sustainabilityGoals: '',
    goal: '',
  };
}

export interface BriefIssue {
  field: keyof Brief;
  message: string;
}

/** Non-blocking validation — the form uses this to prompt for the essentials. */
export function validateBrief(brief: Brief): BriefIssue[] {
  const issues: BriefIssue[] = [];
  if (brief.targetGfaM2 === null || brief.targetGfaM2 <= 0)
    issues.push({ field: 'targetGfaM2', message: 'Programme non chiffré — indiquez la SdP cible.' });
  if (brief.targetHeightM === null && brief.targetStoreys === null)
    issues.push({ field: 'targetStoreys', message: 'Ni hauteur ni nombre de niveaux cibles.' });
  if (brief.use === 'residential_sale' && (brief.avgUnitShabM2 ?? 0) <= 0)
    issues.push({ field: 'avgUnitShabM2', message: 'Logement moyen non précisé (estimation du nombre de logements).' });
  return issues;
}

// --- persistence (localStorage, single-user) -------------------------------

const KEY = (parcelId: string) => `polis.brief.${parcelId}`;

export function saveBrief(brief: Brief): void {
  try {
    keep(KEY(brief.parcelId), JSON.stringify(brief));
  } catch {
    /* storage unavailable — brief simply isn't persisted */
  }
}

export function loadBrief(parcelId: string): Brief | null {
  try {
    const raw = localStorage.getItem(KEY(parcelId));
    return raw ? (JSON.parse(raw) as Brief) : null;
  } catch {
    return null;
  }
}
