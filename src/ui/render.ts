/**
 * PLU sheet rendering — Tier-A cited facts + the Tier-B confirm gate.
 * Follows design/MASTER: one question at a time, provenance always visible,
 * every value sourced, mandatory "not legal advice" line.
 */

import { el, clear } from './dom';
import type { ParcelDossier } from '../plu/fetch';
import { DISCLAIMER, type PluRule } from '../plu/rules';
import { READER_VERSION, type Reading } from '../plu/readings';
import { pendingConfirmations, undeterminedRules } from '../plu/trust';
import type { SiteData } from '../site/site';
import { renderSite } from './site';
import { parisCalculations } from '../plu/parisRules';

export interface DossierHandlers {
  onFetchReglement(url?: string): void;
  onFetchFromGpu(): void;
  onRead(text: string): void;
  onRetain(key: string, index: number): void;
  onExtract(text: string): void;
  onConfirm(key: string): void;
  onUndetermined(key: string): void;
  onStreetWidth(m: number | null): void;
  onVolume(): void;
  onPrint(): void;
  onDownloadMd(): void;
  onSaveProject(): void;
  onOpenProject(): void;
}

function fmtRuleValue(rule: PluRule): string {
  if (rule.value === null) return '— non déterminé';
  if (Array.isArray(rule.value)) return rule.value.join(', ');
  if (rule.unit === '%') return `${(Number(rule.value) * 100).toFixed(0)} %`;
  if (rule.unit) return `${rule.value} ${rule.unit}`;
  return String(rule.value);
}

export function renderEmpty(dock: HTMLElement, onOpenProject: () => void): void {
  clear(dock);
  dock.append(
    el('div', { class: 'dock-empty' },
      el('p', { class: 'eyebrow' }, 'Parcelle'),
      el('p', { class: 'muted' },
        'Cliquez une parcelle sur la carte, ou cherchez une adresse pour lancer le dossier Site + PLU.'),
      el('div', { class: 'actions' }, el('button', { class: 'btn', title: 'Ctrl+O', onclick: () => onOpenProject() }, 'Ouvrir un projet…')),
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

  for (const w of dossier.warnings ?? []) {
    box.append(el('div', { class: 'banner-rnu', role: 'note' }, el('strong', {}, 'À vérifier — '), w));
  }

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

  for (const p of dossier.planFacts ?? []) {
    box.append(kv(p.label, p.value), el('div', { class: 'srcline' }, 'À vérifier au plan · ', el('a', { href: p.url, target: '_blank' }, p.source)));
  }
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
      el('p', { class: 'muted' }, dossier.rules.some((r) => r.readings?.length)
        ? 'Aucune règle retenue pour l’instant : choisissez ci-dessous.'
        : 'Aucune règle lue pour l’instant.'),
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
    box.append(el('p', { class: 'muted' }, '✓ Valeurs retenues. Vérifiez aussi les autres règles ci-dessous.'));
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

const KIND_FR: Record<Reading['kind'], string> = {
  value: 'Valeur',
  formula: 'Formule — à calculer selon le projet',
  non_reglemente: 'Non réglementé',
  plan: 'Voir document graphique',
  renvoi: 'Voir dispositions générales',
  a_lire: 'À lire',
};

function renderReading(rule: PluRule, r: Reading, index: number, handlers: DossierHandlers): HTMLElement {
  const shown = r.kind === 'value' ? fmtRuleValue({ ...rule, value: r.value ?? null }) : KIND_FR[r.kind];
  return el('div', { class: 'reading' },
    el('div', { class: 'rval' }, shown),
    r.scope ? el('div', { class: 'rscope' }, r.scope) : null,
    el('blockquote', { class: 'quote' }, r.quote,
      el('span', { class: 'cite' }, `art. ${r.article}${r.page ? ` · p. ${r.page} du PDF` : ''}`)),
    r.kind === 'value'
      ? el('button', {
          class: 'btn',
          'aria-label': `Retenir ${shown} pour ${rule.label}`,
          onclick: () => handlers.onRetain(rule.key, index),
        }, `Retenir ${shown}`)
      : null);
}

/** Said wherever the rule is shown: a value the user had retained is never withdrawn silently. */
export function reviewText(rule: PluRule): string {
  const { value, article, why } = rule.review!;
  return `${rule.label} : vous aviez retenu ${fmtRuleValue({ ...rule, value })}${article ? ` (art. ${article})` : ''}. Polis relit mieux le règlement et a retiré cette valeur : ${why}. Relisez l’extrait et choisissez de nouveau.`;
}

/** What the règlement says, rule by rule. The user retains what applies to the project. */
function renderReadings(dossier: ParcelDossier, handlers: DossierHandlers): HTMLElement | null {
  const rules = dossier.rules.filter((r) => r.readings?.length);
  if (!rules.length) return null;
  const box = el('section', { style: 'margin-top:18px' },
    el('p', { class: 'eyebrow' }, 'Lecture du règlement'),
    el('p', { class: 'srcline' },
      'Extraits exacts, sans IA. Ouvrez une règle et retenez la valeur qui s’applique à votre projet.'));
  for (const rule of rules) {
    const all = rule.readings!.map((r, i) => ({ r, i }));
    const own = all.filter((x) => !x.r.otherSector && !x.r.detail);
    const detail = all.filter((x) => !x.r.otherSector && x.r.detail);
    const other = all.filter((x) => x.r.otherSector);
    const kinds = [...new Set(own.map((x) => x.r.kind))];
    const values = own.filter((x) => x.r.kind === 'value').length;
    const status = rule.confirmed
      ? `✓ ${fmtRuleValue(rule)}`
      : [
          kinds.includes('non_reglemente') && 'non réglementé',
          kinds.includes('plan') && 'plan',
          kinds.includes('formula') && 'formule',
          kinds.includes('renvoi') && 'disp. générales',
          values && `${values} valeur${values > 1 ? 's' : ''}`,
          kinds.includes('a_lire') && 'à lire',
        ].filter(Boolean).join(' · ') || (detail.length ? 'à lire' : 'autres secteurs');
    const d = el('details', { class: 'rule' },
      el('summary', {}, el('span', {}, rule.label), el('span', { class: 'rstatus' }, rule.review ? 'à revoir' : status)));
    if (rule.review) {
      d.open = true;
      d.append(el('div', { class: 'banner-kb', role: 'status' }, el('strong', {}, 'À revoir — '), reviewText(rule)));
    }
    if (rule.confirmed) {
      d.append(el('div', { class: 'actions' },
        el('button', { class: 'btn', onclick: () => handlers.onUndetermined(rule.key) }, 'Annuler ce choix')));
    }
    for (const x of own) d.append(renderReading(rule, x.r, x.i, handlers));
    const group = (title: string, list: typeof all) => {
      if (!list.length) return;
      const o = el('details', { class: 'rule' }, el('summary', {}, el('span', {}, `${title} (${list.length})`)));
      for (const x of list) o.append(renderReading(rule, x.r, x.i, handlers));
      d.append(o);
    };
    group('Autres mesures citées, qui ne donnent pas la règle', detail);
    group('Autres secteurs et cas particuliers', other);
    box.append(d);
  }
  return box;
}

/** Paris UG formulas, with every input visible. Never a confirmed rule. */
function renderParis(dossier: ParcelDossier, handlers: DossierHandlers): HTMLElement | null {
  if (!dossier.paris) return null;
  const calcs = parisCalculations(dossier.tierA.zoneCode, dossier.terrainAreaM2, dossier.paris, dossier.streetWidthM ?? null);
  if (!calcs.length) return null;
  const input = el('input', {
    id: 'street-width', class: 'inp mono', type: 'number', min: 1, max: 200, step: 0.1,
    value: dossier.streetWidthM ?? '',
    onchange: (e) => {
      const v = Number((e.target as HTMLInputElement).value);
      handlers.onStreetWidth(v > 0 && v <= 200 ? v : null);
    },
  });
  const box = el('section', { style: 'margin-top:18px' },
    el('p', { class: 'eyebrow' }, 'Formules Paris (indicatif)'),
    el('label', { class: 'srcline', for: 'street-width' }, 'Largeur de voie face au terrain (prospect P), en mètres. À mesurer sur votre plan.'),
    input);
  for (const c of calcs) {
    box.append(kv(c.label, c.value ?? '— non calculé'), el('div', { class: 'srcline' }, `${c.detail} · art. ${c.article}`));
  }
  return box;
}

/** Definitions quoted from the general provisions: they say how each rule is measured. */
function renderDefinitions(dossier: ParcelDossier): HTMLElement | null {
  if (!dossier.definitions?.length) return null;
  const box = el('details', { class: 'rule' }, el('summary', {}, el('span', {}, `Définitions du règlement (${dossier.definitions.length})`)));
  for (const d of dossier.definitions) {
    box.append(el('details', { class: 'rule' },
      el('summary', {}, el('span', {}, d.term), el('span', { class: 'rstatus' }, `p. ${d.page}`)),
      el('div', { class: 'quote', style: 'white-space:pre-line' }, d.text)));
  }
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
        'Télécharge le règlement en vigueur (fichier officiel IGN). Ou par URL :'),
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
        class: 'btn',
        onclick: () => handlers.onRead(ta.value),
      }, 'Lire les règles'),
      el('button', { class: 'btn', onclick: () => handlers.onExtract(ta.value) }, 'Essayer avec l’IA locale (lent)')),
    el('p', { class: 'srcline', style: 'margin-top:6px' },
      '« Lire les règles » est immédiat et cite le texte exact. L’IA locale prend plusieurs minutes ' +
      'par zone sur un PC sans carte graphique et peut se tromper. ' +
      'Vous confirmez chaque règle.'),
  );
  return wrap;
}

function renderUndetermined(dossier: ParcelDossier): HTMLElement | false {
  const und = undeterminedRules(dossier.rules).filter((r) => r.tier === 'B' && !r.readings?.length);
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
    if (dossier.readerVersion !== READER_VERSION) {
      dock.append(el('div', { class: 'banner-kb', role: 'status' },
        el('strong', {}, 'Lecture ancienne — '),
        'ces extraits ont été lus par une version antérieure de Polis, qui pouvait proposer de mauvaises valeurs. Récupérez de nouveau le règlement, puis vérifiez vos choix.'));
    }
  }
  // A carte communale has no règlement to read (its file is a rapport de présentation).
  if (!dossier.tierA.isRnu && dossier.tierA.documentType !== 'CC') {
    dock.append(renderConfirmGate(dossier, handlers));
    const readings = renderReadings(dossier, handlers);
    if (readings) dock.append(readings);
    const defs = renderDefinitions(dossier);
    if (defs) dock.append(defs);
    const paris = renderParis(dossier, handlers);
    if (paris) dock.append(paris);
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
      el('button', { class: 'btn', onclick: () => handlers.onDownloadMd() }, 'Markdown'),
      el('button', { class: 'btn', onclick: () => handlers.onVolume() }, 'Atelier volume 2D + 3D')),
    el('div', { class: 'actions' },
      el('button', { class: 'btn', title: 'Ctrl+S', onclick: () => handlers.onSaveProject() }, 'Enregistrer le projet'),
      el('button', { class: 'btn', title: 'Ctrl+O', onclick: () => handlers.onOpenProject() }, 'Ouvrir un projet…')),
    el('p', { class: 'srcline' }, 'Le fichier .polis contient la parcelle, le dessin, le brief et la largeur de voie. Ni clés, ni conversations, ni règles PLU : chacun les confirme lui-même.'),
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
