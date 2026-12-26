/**
 * Milestone C — assemble A + B into a cited Site + PLU Dossier.
 *
 * One pure model → two renderers (Markdown for the citeable artifact, styled
 * HTML for print-to-PDF). No markdown parser needed, and the assembly is
 * deterministic given `now`, so it is unit-tested (dossier.test.ts).
 *
 * Trust is preserved end-to-end: confirmed rules carry their verbatim quote +
 * article + link; undetermined rules are listed honestly as "non déterminé";
 * the mandatory "not legal advice" line closes the document.
 */

import { CLAY_MISSING, RISKS_MISSING, RISKS_NONE, STOPS_MISSING } from '../site/wording';
import { WIND_LIMIT, windFacts } from '../ui/wind';
import { parisCalculations } from '../plu/parisRules';
import type { ParcelDossier } from '../plu/fetch';
import type { SiteData } from '../site/site';
import { DISCLAIMER, type PluRule } from '../plu/rules';
import type { BriefReview } from '../agent/review';

export type Block =
  | { kind: 'kv'; label: string; value: string; source?: string }
  | { kind: 'text'; text: string }
  | { kind: 'quote'; text: string; cite?: string }
  | { kind: 'list'; items: string[] };

export interface Section {
  heading: string;
  blocks: Block[];
}

export interface DossierModel {
  title: string;
  parcelId: string;
  commune: string;
  generatedAt: string;
  sections: Section[];
  disclaimer: string;
}

function fmtRuleValue(rule: PluRule): string {
  if (rule.value === null) return '— non déterminé';
  if (Array.isArray(rule.value)) return rule.value.join(', ');
  if (rule.unit === '%') return `${(Number(rule.value) * 100).toFixed(0)} %`;
  if (rule.unit) return `${rule.value} ${rule.unit}`;
  return String(rule.value);
}

function ruleCite(rule: PluRule): string | undefined {
  const c = rule.citation;
  if (!c) return undefined;
  const parts = [c.article ? `art. ${c.article}` : '', c.page ? `p. ${c.page}` : '']
    .filter(Boolean)
    .join(' · ');
  return parts || undefined;
}

/** Build the dossier model from the parcel dossier + (optional) site data. */
export function buildDossier(
  dossier: ParcelDossier,
  site: SiteData | null,
  now = new Date(),
  review: BriefReview | null = null,
): DossierModel {
  const { parcel, tierA, terrainAreaM2 } = dossier;
  const sections: Section[] = [];

  // 1. Parcelle
  sections.push({
    heading: 'Parcelle',
    blocks: [
      { kind: 'kv', label: 'Référence', value: parcel.id },
      { kind: 'kv', label: 'Surface (cadastre)', value: `${terrainAreaM2.toLocaleString('fr-FR')} m²` },
      { kind: 'kv', label: 'Commune (INSEE)', value: parcel.codeInsee },
    ],
  });

  // 2. Zonage (Tier A — cited)
  if (tierA.isRnu) {
    sections.push({
      heading: 'Zonage',
      blocks: [
        { kind: 'text', text: 'Commune au Règlement National d’Urbanisme (RNU) — aucun document local. Pas de règles PLU à extraire.' },
      ],
    });
  } else {
    const zoneBlocks: Block[] = [
      {
        kind: 'kv',
        label: 'Zone',
        value: tierA.zoneCode ?? '— non déterminé',
        source: `${tierA.documentType}${tierA.approvalDate ? ` · approuvé ${tierA.approvalDate}` : ''}${tierA.citation.url ? ` · ${tierA.citation.url}` : ''}`,
      },
    ];
    if (dossier.warnings?.length)
      zoneBlocks.push({ kind: 'list', items: dossier.warnings.map((w) => `À vérifier — ${w}`) });
    for (const p of dossier.planFacts ?? [])
      zoneBlocks.push({ kind: 'kv', label: p.label, value: p.value, source: `${p.source} · ${p.url} · à vérifier au plan` });
    if (dossier.paris) {
      for (const c of parisCalculations(tierA.zoneCode, dossier.terrainAreaM2, dossier.paris, dossier.streetWidthM ?? null))
        zoneBlocks.push({ kind: 'kv', label: `${c.label} (calcul indicatif)`, value: c.value ?? '— non calculé', source: `${c.detail} · art. ${c.article}` });
    }
    if (tierA.prescriptions.length)
      zoneBlocks.push({ kind: 'kv', label: 'Prescriptions', value: tierA.prescriptions.join(', ') });
    if (tierA.servitudes.length)
      zoneBlocks.push({ kind: 'kv', label: 'Servitudes (SUP)', value: tierA.servitudes.join(', ') });
    sections.push({ heading: 'Zonage (Tier A · cité)', blocks: zoneBlocks });

    // 3. Règlement (Tier B) — confirmed with citations, undetermined listed honestly
    const confirmed = dossier.rules.filter((r) => r.confirmed && r.provenance === 'confirmed');
    const undetermined = dossier.rules.filter((r) => r.provenance === 'undetermined');
    const ruleBlocks: Block[] = [];
    if (confirmed.length) {
      for (const r of confirmed) {
        ruleBlocks.push({ kind: 'kv', label: r.label, value: fmtRuleValue(r), source: ruleCite(r) });
        if (r.citation?.quote)
          ruleBlocks.push({ kind: 'quote', text: r.citation.quote, cite: ruleCite(r) });
      }
    } else {
      ruleBlocks.push({ kind: 'text', text: 'Aucune règle confirmée pour l’instant.' });
    }
    if (undetermined.length) {
      ruleBlocks.push({
        kind: 'list',
        items: undetermined.map((r) => {
          const nr = r.readings?.find((x) => x.kind === 'non_reglemente' && !x.otherSector);
          return nr
            ? `${r.label} — le règlement mentionne « non réglementé » (art. ${nr.article}${nr.page ? `, p. ${nr.page}` : ''}), à vérifier`
            : `${r.label} — non déterminé (non deviné)`;
        }),
      });
    }
    sections.push({ heading: 'Règlement (Tier B · confirmé)', blocks: ruleBlocks });
  }

  // 4–8. Site data
  if (site) sections.push(...siteSections(site));

  // 9. Brief review (Milestone D) — advisory, folds in when present.
  if (review) sections.push(reviewSection(review));

  return {
    title: 'Dossier Site + PLU',
    parcelId: parcel.id,
    commune: parcel.commune ?? parcel.codeInsee,
    generatedAt: now.toISOString().slice(0, 16).replace('T', ' '),
    sections,
    disclaimer: DISCLAIMER,
  };
}

const VERDICT_FR: Record<string, string> = {
  fits: 'Tient', tight: 'Serré', infeasible: 'Infaisable', indeterminate: 'Indéterminé',
};

function reviewSection(review: BriefReview): Section {
  const cap = review.capacity;
  const blocks: Block[] = [
    cap ? {
      kind: 'kv',
      label: 'Capacité (indicative)',
      value: `${VERDICT_FR[cap.verdict] ?? cap.verdict}${cap.sdpMaxM2 != null ? ` — enveloppe ~${cap.sdpMaxM2} m²${cap.programFit != null ? ` (fit ${cap.programFit})` : ''}` : ''}`,
    } : { kind: 'text', text: 'Capacité constructible non évaluée : à étudier par l’architecte.' },
  ];
  if (review.flags.length) {
    blocks.push({
      kind: 'list',
      items: review.flags.map((f) => `[${f.severity.toUpperCase()}] ${f.title} — ${f.detail}`),
    });
  } else {
    blocks.push({ kind: 'text', text: 'Aucun signal d’alerte détecté.' });
  }
  if (review.questions.length) {
    blocks.push({ kind: 'text', text: 'Questions au client :' });
    blocks.push({ kind: 'list', items: review.questions });
  }
  if (review.narrative) blocks.push({ kind: 'text', text: review.narrative });
  return { heading: 'Revue du brief (advisory)', blocks };
}

function siteSections(site: SiteData): Section[] {
  const out: Section[] = [];
  const s = site.sun;
  out.push({
    heading: 'Ensoleillement (calculé)',
    blocks: [
      { kind: 'kv', label: 'Hauteur solaire midi — été', value: `${s.summerSolsticeNoonAltitudeDeg}°` },
      { kind: 'kv', label: 'Hauteur solaire midi — hiver', value: `${s.winterSolsticeNoonAltitudeDeg}°` },
      { kind: 'kv', label: 'Durée du jour été / hiver', value: `${s.summerDayLengthHours} h / ${s.winterDayLengthHours} h` },
    ],
  });

  if (site.topography) {
    const t = site.topography;
    out.push({
      heading: 'Topographie (RGE ALTI)',
      blocks: [
        { kind: 'kv', label: 'Altitude', value: `${t.elevationM} m` },
        { kind: 'kv', label: 'Pente', value: `${t.slope.slopePct} %` },
        { kind: 'kv', label: 'Exposition', value: `${t.slope.aspectDeg}°` },
      ],
    });
  }

  const risks = site.risks;
  out.push({
    heading: 'Risques (Géorisques)',
    blocks:
      risks
        ? [
            risks.risks.length ? { kind: 'list', items: risks.risks.map((r) => r.label) } : { kind: 'text', text: RISKS_NONE },
            ...(risks.clayHazard ? [{ kind: 'kv', label: 'Argiles (RGA)', value: risks.clayHazard } as Block] : []),
            ...(risks.clayUnavailable ? [{ kind: 'text', text: CLAY_MISSING } as Block] : []),
          ]
        : [{ kind: 'text', text: RISKS_MISSING }],
  });

  out.push({
    heading: 'Transport (OSM)',
    blocks: !site.transport
      ? [{ kind: 'text', text: STOPS_MISSING }]
      : site.transport.length
      ? [{ kind: 'list', items: site.transport.slice(0, 8).map((t) => `${t.name} — ${t.distanceM} m`) }]
      : [{ kind: 'text', text: 'Aucun arrêt à proximité (500 m).' }],
  });

  const e = site.environment;
  out.push({
    heading: 'Climat & air (Open-Meteo)',
    blocks: e
      ? [
          { kind: 'kv', label: 'Température moyenne (1 an)', value: e.climate.meanTempC === null ? '—' : `${e.climate.meanTempC} °C` },
          { kind: 'kv', label: 'Précipitations (1 an)', value: e.climate.annualPrecipMm === null ? '—' : `${e.climate.annualPrecipMm} mm` },
          { kind: 'kv', label: 'Indice qualité air (EU)', value: e.air.europeanAqi === null ? '—' : String(e.air.europeanAqi) },
        ]
      : [{ kind: 'text', text: 'Données climat non récupérées.' }],
  });

  out.push({
    heading: 'Vent',
    blocks: site.wind
      ? [
          ...windFacts(site.wind).map((x): Block => ({ kind: 'kv', ...x })),
          { kind: 'text', text: `Secteurs d’où vient le vent. ${site.wind.source}, ${site.wind.period}. ${WIND_LIMIT}` },
        ]
      : [{ kind: 'text', text: 'Données de vent non récupérées.' }],
  });

  return out;
}

// --------------------------------------------------------------------------- //
// Renderers
// --------------------------------------------------------------------------- //

export function toMarkdown(model: DossierModel): string {
  const out: string[] = [];
  out.push(`# ${model.title} — ${model.parcelId}`);
  out.push('');
  out.push(`*${model.commune} · généré le ${model.generatedAt}*`);
  out.push('');

  for (const sec of model.sections) {
    out.push(`## ${sec.heading}`);
    out.push('');
    for (const b of sec.blocks) {
      if (b.kind === 'kv') {
        out.push(`- **${b.label}:** ${b.value}${b.source ? `  \n  _${b.source}_` : ''}`);
      } else if (b.kind === 'text') {
        out.push(b.text);
      } else if (b.kind === 'quote') {
        out.push(`> ${b.text}${b.cite ? `  \n> — ${b.cite}` : ''}`);
      } else if (b.kind === 'list') {
        for (const it of b.items) out.push(`- ${it}`);
      }
      out.push('');
    }
  }

  out.push('---');
  out.push(`_${model.disclaimer}_`);
  out.push('');
  return out.join('\n');
}

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

/** Standalone, print-friendly HTML (design tokens inlined) for Save-as-PDF. */
export function toPrintHtml(model: DossierModel): string {
  const body: string[] = [];
  body.push(`<header><h1>${esc(model.title)} — ${esc(model.parcelId)}</h1>`);
  body.push(`<p class="meta">${esc(model.commune)} · généré le ${esc(model.generatedAt)}</p></header>`);

  for (const sec of model.sections) {
    body.push(`<section><h2>${esc(sec.heading)}</h2>`);
    for (const b of sec.blocks) {
      if (b.kind === 'kv') {
        body.push(
          `<div class="kv"><span class="k">${esc(b.label)}</span><span class="v">${esc(b.value)}</span></div>` +
            (b.source ? `<div class="src">${esc(b.source)}</div>` : ''),
        );
      } else if (b.kind === 'text') {
        body.push(`<p>${esc(b.text)}</p>`);
      } else if (b.kind === 'quote') {
        body.push(`<blockquote>${esc(b.text)}${b.cite ? `<cite>— ${esc(b.cite)}</cite>` : ''}</blockquote>`);
      } else if (b.kind === 'list') {
        body.push('<ul>' + b.items.map((it) => `<li>${esc(it)}</li>`).join('') + '</ul>');
      }
    }
    body.push('</section>');
  }
  body.push(`<footer>${esc(model.disclaimer)}</footer>`);

  return `<!doctype html><html lang="fr"><head><meta charset="utf-8">
<title>${esc(model.title)} — ${esc(model.parcelId)}</title>
<style>
  @page { margin: 18mm; }
  body { font: 13px/1.55 system-ui, -apple-system, "Segoe UI", sans-serif; color: #1c1b16; max-width: 720px; margin: 0 auto; padding: 24px; }
  h1 { font-size: 22px; margin: 0 0 4px; }
  h2 { font-size: 15px; margin: 22px 0 8px; border-bottom: 1px solid #d9d3c4; padding-bottom: 4px; }
  .meta { color: #615c4d; font-family: ui-monospace, monospace; margin: 0 0 8px; }
  .kv { display: flex; justify-content: space-between; gap: 16px; padding: 4px 0; border-bottom: 1px dashed #e7e2d6; }
  .kv .k { color: #615c4d; }
  .kv .v { font-family: ui-monospace, monospace; font-variant-numeric: tabular-nums; text-align: right; }
  .src { font-size: 11px; color: #928b79; padding: 2px 0 6px; }
  blockquote { border-left: 3px solid #2f5170; background: #e3e8ee; margin: 8px 0; padding: 8px 12px; }
  blockquote cite { display: block; margin-top: 6px; font-size: 11px; color: #615c4d; font-style: normal; }
  ul { margin: 6px 0; padding-left: 20px; }
  footer { margin-top: 26px; border-top: 1px solid #d9d3c4; padding-top: 10px; font-size: 11px; color: #928b79; }
  @media print { body { padding: 0; } }
</style></head><body>${body.join('\n')}</body></html>`;
}
