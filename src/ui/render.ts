/**
 * PLU sheet rendering — Tier-A cited facts + the Tier-B confirm gate.
 * Follows design/MASTER: one question at a time, provenance always visible,
 * every value sourced, mandatory "not legal advice" line.
 */

import { el, clear } from './dom';
import type { ParcelDossier } from '../plu/fetch';
import { DISCLAIMER, type PluRule } from '../plu/rules';
import { pendingConfirmations, undeterminedRules } from '../plu/trust';
import type { SiteData } from '../site/site';
import { renderSite } from './site';

export interface DossierHandlers {
  onFetchReglement(url?: string): void;
  onFetchFromGpu(): void;
  onExtract(text: string): void;
  onConfirm(key: string): void;
  onUndetermined(key: string): void;
  onPrint(): void;
  onDownloadMd(): void;
}

function fmtRuleValue(rule: PluRule): string {
  if (rule.value === null) return '— non déterminé';
  if (Array.isArray(rule.value)) return rule.value.join(', ');
  if (rule.unit === '%') return `${(Number(rule.value) * 100).toFixed(0)} %`;
  if (rule.unit) return `${rule.value} ${rule.unit}`;
  return String(rule.value);
}

export function renderEmpty(dock: HTMLElement): void {
  clear(dock);
  dock.append(
    el('div', { class: 'dock-empty' },
      el('p', { class: 'eyebrow' }, 'Parcelle'),
      el('p', { class: 'muted' },
        'Cliquez une parcelle sur la carte, ou cherchez une adresse pour lancer le dossier Site + PLU.'),
    ),
  );
}

export function renderLoading(dock: HTMLElement, msg: string): void {
  clear(dock);
  dock.append(el('p', { class: 'eyebrow' }, 'Chargement'), el('p', { class: 'muted' }, msg));
}

/** Tier-A: machine-sourced cited facts (zoning, document, prescriptions, SUP). */
function renderTierA(dossier: ParcelDossier): HTMLElement {
  const { parcel, tierA, terrainAreaM2 } = dossier;
  const box = el('section', {});

  box.append(
    el('p', { class: 'eyebrow' }, 'Parcelle'),
    el('h2', {}, parcel.id),
    kv('Surface (cadastre)', `${terrainAreaM2.toLocaleString('fr-FR')} m²`),
    kv('Commune (INSEE)', parcel.codeInsee),
  );

  if (tierA.isRnu) {
    box.append(
      el('div', { class: 'banner-rnu' },
        el('strong', {}, 'RNU — '),
        'commune au Règlement National d’Urbanisme (aucun document local). Pas de règles PLU à extraire.'),
    );
    return box;
  }

  box.append(
    el('p', { class: 'eyebrow', style: 'margin-top:16px' }, 'Zonage (Tier A · cité)'),
    prov('confirmed', 'Zone', tierA.zoneCode ?? '— non déterminé'),
  );
  const cite = el('div', { class: 'srcline' },
    `${tierA.documentType}${tierA.approvalDate ? ` · approuvé ${tierA.approvalDate}` : ''}`);
  if (tierA.citation.url) cite.append(' · ', el('a', { href: tierA.citation.url, target: '_blank' }, 'document'));
  box.append(cite);

  if (tierA.prescriptions.length) box.append(kv('Prescriptions', tierA.prescriptions.join(', ')));
  if (tierA.servitudes.length) box.append(kv('Servitudes (SUP)', tierA.servitudes.join(', ')));
  return box;
}

/** The Tier-B confirm gate — one determined rule at a time. */
function renderConfirmGate(dossier: ParcelDossier, handlers: DossierHandlers): HTMLElement {
  const box = el('section', { style: 'margin-top:18px' });
  const determined = dossier.rules.filter((r) => r.tier === 'B' && r.provenance === 'confirmed');
  const pending = determined.filter((r) => !r.confirmed);

  box.append(el('p', { class: 'eyebrow' }, 'Règlement (Tier B · à confirmer)'));

  if (!determined.length) {
    box.append(
      el('p', { class: 'muted' }, 'Aucune règle extraite pour l’instant.'),
      renderReglementControls(dossier, handlers),
    );
    return box;
  }

  // Progress strip across the determined rules.
  const strip = el('div', { class: 'progress' });
  for (const r of determined) {
    strip.append(el('div', { class: `seg ${r.confirmed ? 'ok' : 'cur'}` }));
  }
  box.append(
    el('div', { class: 'counter' },
      `${determined.length - pending.length}/${determined.length} confirmées`),
    strip,
  );

  const current = pending[0];
  if (!current) {
    box.append(el('p', { class: 'muted' }, '✓ Toutes les règles extraites sont confirmées.'));
    return box;
  }

  box.append(
    el('div', { style: 'display:flex;justify-content:space-between;align-items:center' },
      el('strong', {}, current.label),
      el('span', { class: 'tier' }, 'Tier B · extrait')),
    el('div', { class: 'prov confirmed' },
      el('div', { class: 'plabel' }, 'Valeur extraite'),
      el('div', { class: 'pval' }, fmtRuleValue(current))),
    el('div', {},
      current.citation
        ? el('blockquote', { class: 'quote' },
            current.citation.quote,
            el('span', { class: 'cite' },
              `${current.citation.article ? `art. ${current.citation.article}` : ''}` +
              `${current.citation.page ? ` · p. ${current.citation.page}` : ''}`))
        : null),
    el('div', { class: 'actions' },
      el('button', { class: 'btn primary', onclick: () => handlers.onConfirm(current.key) }, 'Confirmer'),
      el('button', { class: 'btn', onclick: () => handlers.onUndetermined(current.key) }, 'Non déterminé')),
  );
  return box;
}

function renderReglementControls(dossier: ParcelDossier, handlers: DossierHandlers): HTMLElement {
  const wrap = el('div', { style: 'margin-top:10px' });
  // URL of the règlement document. Prefilled from the GPU link when present
  // (often empty), otherwise paste one — geoportail-urbanisme, commune site, etc.
  const urlInput = el('input', {
    class: 'inp',
    type: 'text',
    value: dossier.tierA.citation.url ?? '',
    placeholder: 'URL du règlement (PDF/HTML)…',
    style: 'font-size:12px;margin-bottom:8px',
  }) as HTMLInputElement;
  const ta = el('textarea', {
    id: 'reglement-text',
    class: 'inp',
    rows: 6,
    placeholder: '…ou collez ici le texte de l’article de règlement à analyser',
    style: 'font-size:12px;resize:vertical;min-height:110px',
  }) as HTMLTextAreaElement;
  // Preferred systematic path: pull the current règlement straight from the GPU
  // by document id (always in-force, works for any commune, no URL to find).
  if (dossier.tierA.gpuDocId) {
    wrap.append(
      el('div', { class: 'actions' },
        el('button', { class: 'btn primary', onclick: () => handlers.onFetchFromGpu() },
          'Récupérer via le GPU (auto)')),
      el('p', { class: 'srcline', style: 'margin:4px 0 8px' },
        'Extrait le règlement en vigueur depuis l’archive officielle (≈10–30 s la 1ʳᵉ fois). Ou par URL :'),
    );
  }
  wrap.append(
    urlInput,
    el('div', { class: 'actions' },
      el('button', { class: 'btn', onclick: () => handlers.onFetchReglement(urlInput.value.trim() || undefined) },
        'Récupérer par URL'),
      dossier.tierA.citation.url &&
        el('a', { class: 'btn', href: dossier.tierA.citation.url, target: '_blank' }, 'Ouvrir le doc')),
    ta,
    el('div', { class: 'actions' },
      el('button', {
        class: 'btn primary',
        onclick: () => handlers.onExtract(ta.value),
      }, 'Extraire les règles (Ollama)')),
    el('p', { class: 'srcline', style: 'margin-top:6px' },
      'Extraction locale (Ollama), une seule fois par zone (mise en cache). ' +
      'Sur GPU (ex. RTX 6000) : modèle plus grand (gemma3:12b/27b) + contexte 32768 dans ⚙ Réglages ' +
      '→ le chapitre entier traité en un passage. Sur CPU/faible RAM, l’extraction est lente et partielle. ' +
      'Vous confirmez chaque règle ; l’IA n’est qu’une aide.'),
  );
  return wrap;
}

function renderUndetermined(dossier: ParcelDossier): HTMLElement | false {
  const und = undeterminedRules(dossier.rules).filter((r) => r.tier === 'B');
  if (!und.length) return false;
  const box = el('section', { style: 'margin-top:18px' });
  box.append(el('p', { class: 'eyebrow' }, `Non déterminé (${und.length}) — non deviné`));
  for (const r of und) {
    box.append(
      el('div', { class: 'prov undetermined' },
        el('div', { class: 'plabel' }, r.label),
        el('div', { class: 'pval' }, '— non déterminé')),
    );
  }
  return box;
}

export function renderDossier(
  dock: HTMLElement,
  dossier: ParcelDossier,
  handlers: DossierHandlers,
  site?: SiteData | null,
): void {
  clear(dock);
  dock.append(renderTierA(dossier));
  if (dossier.kbReused) {
    dock.append(
      el('div', { class: 'banner-kb' },
        el('strong', {}, '↺ Base studio — '),
        'règles réutilisées de la base de connaissance (PLU déjà traité pour cette zone). ' +
        'Citations et confirmations conservées ; revérifiez en cas de doute.'),
    );
  }
  if (!dossier.tierA.isRnu) {
    dock.append(renderConfirmGate(dossier, handlers));
    const und = renderUndetermined(dossier);
    if (und) dock.append(und);
    // Once at least one rule is extracted, keep the règlement controls handy.
    if (dossier.rules.some((r) => r.provenance === 'confirmed')) {
      dock.append(renderReglementControls(dossier, handlers));
    }
  }
  if (site) dock.append(renderSite(site));
  else dock.append(el('p', { class: 'srcline', style: 'margin-top:16px' }, 'Chargement des données du site…'));

  // Export bar (Milestone C) — cited dossier → PDF / Markdown.
  dock.append(
    el('div', { class: 'actions', style: 'margin-top:18px;border-top:1px solid var(--hairline);padding-top:14px' },
      el('button', { class: 'btn primary', onclick: () => handlers.onPrint() }, 'Exporter en PDF'),
      el('button', { class: 'btn', onclick: () => handlers.onDownloadMd() }, 'Markdown')),
  );
  dock.append(el('p', { class: 'disclaimer' }, DISCLAIMER));

  const _pending = pendingConfirmations(dossier.rules); // surfaced via progress strip
  void _pending;
}

// --- small builders ---
function kv(k: string, v: string): HTMLElement {
  return el('div', { class: 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));
}
function prov(kind: 'confirmed' | 'undetermined' | 'assumption', label: string, value: string): HTMLElement {
  return el('div', { class: `prov ${kind}` },
    el('div', { class: 'plabel' }, label),
    el('div', { class: 'pval' }, value));
}
