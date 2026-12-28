/**
 * PLU sheet rendering — Tier-A cited facts + the Tier-B confirm gate.
 * Follows design/MASTER: one question at a time, provenance always visible,
 * every value sourced, mandatory "not legal advice" line.
 */

import { el, clear } from './dom';
import { deliberate } from './deliberate';
import type { ParcelDossier } from '../plu/fetch';
import { AT_TABLE, caseSaid, caseText, onlyWhere, type PluRule } from '../plu/rules';
import { READER_VERSION, type Reading } from '../plu/readings';
import { isUnreadPsmv, PSMV_MESSAGE, PSMV_WHY } from '../plu/psmv';
import { undeterminedRules } from '../plu/trust';
import { notReadYet } from '../plu/unread';
import { WAITS_WHY } from '../plu/reread';
import { rulesOf, type Passage } from '../plu/typed';
import { folded, renderTyped, typeFrom, type TypedHandlers } from './typed';
import { givesFigures, NO_FIGURES, NO_FIGURES_WHY } from '../plu/unchecked';
import { groupServitudes, planText } from '../plu/planText';
import type { SiteData } from '../site/site';
import { renderSite } from './site';
import { siteSynthesis } from '../site/synthesis';
import { planFactRef, planKey, ref } from '../map-layers/links';
import { linked } from '../map-layers/row';
import { parisCalculations } from '../plu/parisRules';

export interface DossierHandlers extends TypedHandlers {
  onFetchFromGpu(): void | Promise<void>;
  /** Where these words stand in the official document, or why Polis cannot say. */
  onFindPassage(words: string): Promise<Passage | string>;
  /** `applies`: the user ticked that the parcel is in the sector or case the passage names. */
  onRetain(key: string, index: number, applies?: boolean, atTable?: boolean): void;
  /** `atTable`: by a finger, after the slow gesture (deliberate.ts). */
  onConfirm(key: string, atTable?: boolean): void;
  onUndetermined(key: string): void;
  onStreetWidth(m: number | null): void;
  onStep(step: 'site' | 'rules' | 'brief' | 'volume'): void;
  onMaps(): void;
  /** The conclusion and the document of the analysis. */
  onDocument(): void;
  onPrint(): void;
  onDownloadMd(): void;
  onSaveProject(): void;
  onOpenProject(): void;
}

/** Always in sight at the foot of the dossier (MASTER §5). */
const LEGAL = 'Aide à la décision, pas un avis juridique. Vérifiez chaque règle dans le document officiel.';

/** French decimals: "0,4". */
const num = (v: unknown) => (typeof v === 'number' ? String(v).replace('.', ',') : String(v));

export function fmtRuleValue(rule: PluRule): string {
  if (rule.value === null) return '— non déterminé';
  if (Array.isArray(rule.value)) return rule.value.join(', ');
  if (rule.unit === '%') return `${(Number(rule.value) * 100).toFixed(0)} %`;
  if (rule.unit) return `${num(rule.value)} ${rule.unit}`;
  return num(rule.value);
}

export function renderEmpty(dock: HTMLElement, onOpenProject: () => void): void {
  clear(dock);
  dock.append(
    el('div', { class: 'dock-empty' },
      el('p', { class: 'eyebrow' }, 'Analyse du site'),
      el('p', {}, 'Cherchez une adresse, ou cliquez une parcelle sur la carte.'),
      el('p', { class: 'muted' }, 'Polis analyse d’abord le site : climat, soleil, relief, risques, transports, règles d’urbanisme. Le brief et le volume viennent ensuite, à partir de cette analyse.'),
      el('div', { class: 'actions' }, el('button', { class: 'btn', title: 'Ctrl+O', onclick: () => onOpenProject() }, 'Ouvrir un projet…')),
    ),
  );
}

export function renderLoading(dock: HTMLElement, msg: string): void {
  clear(dock);
  dock.append(el('p', { class: 'eyebrow' }, 'Chargement'), el('p', { class: 'muted', role: 'status' }, msg));
}

/** The site in a few lines, also recalled above the brief. */
export function renderSynthesis(dossier: ParcelDossier, site: SiteData | null | undefined): HTMLElement {
  return el('dl', { class: 'synth' }, ...siteSynthesis(dossier, site ?? null).flatMap((p) => [
    el('dt', {}, p.label), el('dd', { class: p.state ?? '' }, p.text)]));
}

/** Tier-A: machine-sourced cited facts (zoning, document, prescriptions, SUP). */
function renderTierA(dossier: ParcelDossier): HTMLElement {
  const { parcel, tierA } = dossier;
  const box = el('section', {});

  box.append(
    el('p', { class: 'eyebrow' }, 'Règles d’urbanisme'),
    el('h2', {}, parcel.id),
    ...warnings(dossier),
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
    el('h3', { class: 'eyebrow', style: 'margin-top:16px' }, 'Zonage · source officielle'),
    tierA.zoneCode ? linked(prov('confirmed', '✓ Zone', tierA.zoneCode), ref('plu-zones', tierA.zoneCode)) : prov('undetermined', 'Zone', '— non déterminé'),
  );
  const cite = el('div', { class: 'srcline' },
    `${tierA.documentType}${tierA.approvalDate ? ` · approuvé ${tierA.approvalDate}` : ''}`);
  if (tierA.citation.url) cite.append(' · ', el('a', { href: tierA.citation.url, target: '_blank' }, 'document'));
  box.append(cite);

  for (const p of dossier.planFacts ?? []) {
    box.append(linked(kv(p.label, p.value), planFactRef(p.label)), el('div', { class: 'srcline' }, 'À vérifier au plan · ', el('a', { href: p.url, target: '_blank' }, p.source)));
  }
  if (tierA.prescriptions.length) box.append(kvList('Prescriptions', tierA.prescriptions, 'plu-prescriptions'));
  if (tierA.servitudes.length) box.append(renderServitudes(tierA.servitudes));
  return box;
}

const warnings = (dossier: ParcelDossier) => (dossier.warnings ?? []).map((w) => el('div', { class: 'banner-rnu', role: 'note' }, el('strong', {}, 'À vérifier — '), w));

/** A city centre has dozens of listed buildings: those of one kind are folded together, none is dropped. */
function renderServitudes(items: string[]): HTMLElement {
  const box = kvList('Servitudes d’utilité publique (SUP)', []);
  const list = box.querySelector('ul')!;
  for (const g of groupServitudes(items)) {
    list.append(el('li', {}, g.names.length < 4 ? linkedText(g.names[0].full, g.names[0].full, 'plu-servitudes') : el('details', { class: 'rule' },
      el('summary', {}, el('span', {}, `${g.title} (${g.names.length})`)),
      el('ul', {}, ...g.names.map((n) => el('li', {}, linkedText(n.short, n.full, 'plu-servitudes')))))));
    if (g.names.length < 4) list.append(...g.names.slice(1).map((n) => el('li', {}, linkedText(n.full, n.full, 'plu-servitudes'))));
  }
  return box;
}

/** The Tier-B confirm gate — one determined rule at a time. */
function renderConfirmGate(dossier: ParcelDossier, handlers: DossierHandlers): HTMLElement {
  const box = el('section', { style: 'margin-top:26px', tabindex: -1, 'data-gate': '' });
  const determined = dossier.rules.filter((r) => r.tier === 'B' && r.provenance === 'confirmed');
  const pending = determined.filter((r) => !r.confirmed);

  box.append(el('h2', {}, 'Règlement'));

  if (!determined.length) {
    const read = dossier.rules.some((r) => r.readings?.length);
    box.append(
      el('p', { class: 'muted' }, read ? (givesFigures(dossier) ? 'Aucune règle retenue pour l’instant : choisissez ci-dessous.' : NO_FIGURES) : 'Aucune règle lue pour l’instant.'),
      read ? foldedControls(dossier, handlers) : renderReglementControls(dossier, handlers),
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
      `${determined.length - pending.length} sur ${determined.length} confirmées`),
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
      el('span', { class: 'tier' }, 'à confirmer')),
    el('div', { class: 'prov pending' },
      el('div', { class: 'plabel' }, '? Valeur extraite'),
      el('div', { class: 'pval' }, fmtRuleValue(current))),
    el('div', {},
      current.citation
        ? el('blockquote', { class: 'quote' },
            current.citation.quote,
            el('span', { class: 'cite' },
              `${current.citation.article ? `art. ${current.citation.article}` : ''}` +
              `${current.citation.page ? ` · p. ${current.citation.page}` : ''}`,
              ...docLink(current.citation.url ?? dossier.tierA.citation.url)))
        : null),
    el('div', { class: 'actions' },
      deliberate(el('button', { class: 'btn primary' }, 'Confirmer'), `${current.label} : ${fmtRuleValue(current)}${onlyWhere({ ...current, confirmed: true })}`, (finger) => handlers.onConfirm(current.key, finger)),
      el('button', { class: 'btn', onclick: () => handlers.onUndetermined(current.key) }, 'Non déterminé')),
  );
  return box;
}

/** Every quote leads to the official document (MASTER §5). */
const docLink = (url?: string): (Node | string)[] => (url ? [' · ', el('a', { href: url, target: '_blank' }, 'document')] : []);

const KIND_FR: Record<Reading['kind'], string> = {
  value: 'Valeur',
  formula: 'Formule — à calculer selon le projet',
  non_reglemente: 'Non réglementé',
  plan: 'Voir document graphique',
  renvoi: 'Voir dispositions générales',
  a_lire: 'À lire',
};

function renderReading(rule: PluRule, r: Reading, index: number, url: string | undefined, handlers: DossierHandlers): HTMLElement {
  const shown = r.kind === 'value' ? fmtRuleValue({ ...rule, value: r.value ?? null }) : KIND_FR[r.kind];
  const kept = rule.confirmed && rule.value === r.value && rule.citation?.quote === r.quote;
  const where = r.kind === 'value' ? caseText(caseSaid(r.quote, r.value ?? null, r.scope)) : '';
  // Another value of the same subject was kept: taking this one leaves the other, and the button says so.
  const instead = rule.confirmed && !kept && rule.value !== null ? ` à la place de ${fmtRuleValue(rule)}` : '';
  // A sector or special case: the button waits until the reader has said the parcel is in it.
  const box = r.kind === 'value' && r.otherSector && !kept ? el('input', { type: 'checkbox', onchange: () => { button!.disabled = !box!.checked; } }) as HTMLInputElement : null;
  const button = r.kind === 'value'
    ? deliberate(el('button', {
        class: 'btn',
        disabled: box ? true : undefined,
        'data-id': `${rule.key} ${index}`,
        'aria-label': `${kept ? 'Valeur retenue : ' : 'Retenir '}${shown}${instead} pour ${rule.label}${where}`,
      }, kept ? `✓ ${shown} retenu${where ? ', dans ce cas seulement' : ''}` : `Retenir ${shown}${instead}${where ? ', dans ce cas seulement' : ''}`), `${rule.label} : ${shown}${instead}${where}`, (finger) => { if (!box || box.checked) handlers.onRetain(rule.key, index, box?.checked, finger); })
    : null;
  return el('div', { class: 'reading' },
    el('div', { class: 'rval' }, shown + where),
    r.scope ? el('div', { class: 'rscope' }, r.scope) : null,
    el('blockquote', { class: 'quote' }, ...(r.kind === 'value' ? [r.quote] : folded(r.quote, `${rule.key} ${index}`)),
      el('span', { class: 'cite' }, `art. ${r.article}${r.page ? ` · p. ${r.page} du PDF` : ''}`, ...docLink(url))),
    box ? el('label', { class: 'rcase' }, box, 'Cet extrait vise un secteur ou un cas particulier. J’ai vérifié que ma parcelle y est.') : null,
    button);
}

/** Said wherever the rule is shown: a value the user had retained is never withdrawn silently. */
export function reviewText(rule: PluRule): string {
  const { value, article, why } = rule.review!;
  const kept = `${rule.label} : vous aviez retenu ${fmtRuleValue({ ...rule, value })}${article ? ` (art. ${article})` : ''}.`;
  if (why === WAITS_WHY) return `${kept} Polis n’en tient pas compte pour l’instant. Cliquez « Récupérer via le GPU » : Polis vérifiera vos règles retenues.`;
  if (why === PSMV_WHY || why === NO_FIGURES_WHY) return `${kept} Polis ne tient plus compte de cette valeur : ${why}.`;
  return `${kept} Polis a comparé avec le règlement officiel et a retiré cette valeur : ${why}. Relisez l’article et choisissez de nouveau.`;
}

/** What the règlement says, rule by rule. The user retains what applies to the project. */
function renderReadings(dossier: ParcelDossier, handlers: DossierHandlers): HTMLElement | null {
  const rules = dossier.rules.filter((r) => r.readings?.length);
  if (!rules.length) return null;
  const box = el('section', { style: 'margin-top:18px' },
    el('h3', { class: 'eyebrow' }, 'Lecture du règlement'),
    el('p', { class: 'srcline' },
      givesFigures(dossier) ? 'Extraits exacts, sans IA. Ouvrez une règle et retenez la valeur qui s’applique à votre projet.' : 'Articles exacts, sans IA. Ouvrez un sujet et lisez l’article.'));
  for (const rule of rules) {
    const all = rule.readings!.map((r, i) => ({ r, i }));
    const own = all.filter((x) => !x.r.otherSector && !x.r.detail);
    const detail = all.filter((x) => !x.r.otherSector && x.r.detail);
    const other = all.filter((x) => x.r.otherSector);
    const kinds = [...new Set(own.map((x) => x.r.kind))];
    const values = own.filter((x) => x.r.kind === 'value').length;
    const typed = rulesOf(dossier).find((r) => r.key === rule.key && r.typed);
    const status = typed ? `✎ ${fmtRuleValue(typed)} · saisie par une personne` : rule.confirmed
      ? `✓ ${fmtRuleValue(rule)}${onlyWhere(rule) ? ', sous condition' : ''}${rule.special ? ' (cas particulier)' : ''}${rule.atTable ? ' · à la table' : ''}`
      : [
          kinds.includes('non_reglemente') && 'non réglementé',
          kinds.includes('plan') && 'plan',
          kinds.includes('formula') && 'formule',
          kinds.includes('renvoi') && 'disp. générales',
          values && `${values} valeur${values > 1 ? 's' : ''}`,
          kinds.includes('a_lire') && 'à lire',
        ].filter(Boolean).join(' · ') || (detail.length ? 'à lire' : 'autres secteurs');
    const d = el('details', { class: 'rule', 'data-key': rule.key },
      el('summary', {}, el('span', {}, rule.label), el('span', { class: 'rstatus' }, rule.review && !typed ? 'à revoir' : status)));
    if (rule.review) {
      d.open = true;
      d.append(el('div', { class: 'banner-kb', role: 'status' }, el('strong', {}, 'À revoir — '), reviewText(rule)));
    }
    if (rule.confirmed) {
      if (onlyWhere(rule)) d.append(el('p', { class: 'planref' }, `${fmtRuleValue(rule)}${onlyWhere(rule)}. Vérifiez que votre projet est dans ce cas.`));
      if (rule.atTable) d.append(el('p', { class: 'srcline' }, `Valeur ${AT_TABLE}. À relire avec l’enseignant.`));
      d.append(el('div', { class: 'actions' },
        deliberate(el('button', { class: 'btn' }, 'Annuler ce choix'), `Ne plus retenir ${rule.label} : ${fmtRuleValue(rule)}`, () => handlers.onUndetermined(rule.key))));
    }
    const plan = planText(dossier.tierA.planRules, rule.key);
    if (plan) d.append(el('p', { class: 'planref' }, plan));
    for (const x of own) {
      const extract = renderReading(rule, x.r, x.i, dossier.tierA.citation.url, handlers);
      extract.append(typeFrom(dossier, rule.key, rule.label, x.r) ?? '');
      d.append(extract);
    }
    const group = (title: string, list: typeof all) => {
      if (!list.length) return;
      const o = el('details', { class: 'rule' }, el('summary', {}, el('span', {}, `${title} (${list.length})`)));
      for (const x of list) o.append(renderReading(rule, x.r, x.i, dossier.tierA.citation.url, handlers));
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
  if (!dossier.paris || notReadYet(dossier)) return null; // the articles first, then their formulas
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
    el('h3', { class: 'eyebrow' }, 'Formules Paris (indicatif)'),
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

/** Once the règlement is read, the way to read it again must not push the rules off the screen. */
function foldedControls(dossier: ParcelDossier, handlers: DossierHandlers): HTMLElement {
  return el('details', { class: 'rule' },
    el('summary', {}, el('span', {}, 'Règlement : récupérer, ouvrir, chercher')), renderReglementControls(dossier, handlers));
}

/** The button says it is working until the document is there. */
async function whileBusy(button: HTMLButtonElement, action: () => void | Promise<void>): Promise<void> {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = 'Récupération…';
  try {
    await action();
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

/** Words to look for: kept while the reader looks at another step. */
let draft: { parcel: string; text: string } | null = null;

function renderReglementControls(dossier: ParcelDossier, handlers: DossierHandlers): HTMLElement {
  const wrap = el('div', { style: 'margin-top:10px' });
  if (isUnreadPsmv(dossier)) {
    wrap.append(el('p', { role: 'status' }, PSMV_MESSAGE));
    if (dossier.tierA.citation.url) wrap.append(el('div', { class: 'actions' }, el('a', { class: 'btn', href: dossier.tierA.citation.url, target: '_blank' }, 'Ouvrir le doc')));
    return wrap;
  }
  const url = dossier.tierA.citation.url;
  const ta = el('textarea', {
    id: 'reglement-text',
    class: 'inp',
    rows: 3,
    style: 'font-size:12px;resize:vertical',
    oninput: () => { draft = { parcel: dossier.parcel.id, text: ta.value }; },
  }) as HTMLTextAreaElement;
  if (draft?.parcel === dossier.parcel.id) ta.value = draft.text;
  // Preferred systematic path: pull the current règlement straight from the GPU
  // by document id (always in-force, works for any commune, no URL to find).
  if (dossier.tierA.gpuDocId) {
    wrap.append(
      el('div', { class: 'actions' },
        el('button', { class: 'btn primary', onclick: (e) => void whileBusy(e.currentTarget as HTMLButtonElement, () => handlers.onFetchFromGpu()) },
          'Récupérer via le GPU')),
      el('p', { class: 'srcline', style: 'margin:4px 0 8px' },
        givesFigures(dossier) ? 'Télécharge le règlement en vigueur depuis le Géoportail de l’urbanisme (GPU) et lit le chapitre de votre zone, sans IA. Vous confirmez chaque règle.'
          : 'Télécharge le règlement en vigueur depuis le Géoportail de l’urbanisme (GPU) et montre les articles de votre zone, mot pour mot.'),
    );
  } else {
    wrap.append(el('p', { class: 'srcline' }, 'Le Géoportail de l’urbanisme (GPU) n’a pas de document ici : Polis ne lit aucune règle.'));
  }
  if (url) wrap.append(el('div', { class: 'actions' }, el('a', { class: 'btn', href: url, target: '_blank' }, 'Ouvrir le doc')));
  if (dossier.tierA.gpuDocId) {
    const found = el('p', { class: 'srcline', role: 'status' });
    const show = async () => {
      const got = await handlers.onFindPassage(ta.value);
      if (typeof got === 'string') return found.replaceChildren(got);
      found.replaceChildren(got.message, ...(url ? [' ', el('a', { href: /\.pdf$/i.test(url) ? `${url}#page=${got.page}` : url, target: '_blank' }, 'Ouvrir le document')] : []));
    };
    ta.setAttribute('aria-describedby', 'reglement-text-help');
    wrap.append(
      el('div', { class: 'field' },
        el('label', { for: 'reglement-text' }, 'Retrouver un passage'),
        el('p', { class: 'field-help', id: 'reglement-text-help' }, 'Collez une phrase : Polis donne sa page et sa zone dans le document officiel. Il n’en lit aucun chiffre.'),
        ta),
      el('div', { class: 'actions' }, el('button', { class: 'btn', type: 'button', onclick: () => void show() }, 'Chercher ce passage')),
      found);
  }
  return wrap;
}

function renderUndetermined(dossier: ParcelDossier): HTMLElement | false {
  const und = undeterminedRules(rulesOf(dossier)).filter((r) => r.tier === 'B' && !r.readings?.length);
  if (!und.length) return false;
  const box = el('section', { style: 'margin-top:18px', 'data-undetermined': '' });
  const unread = notReadYet(dossier);
  box.append(el('h3', { class: 'eyebrow' }, unread ? `Pas encore lu (${und.length})` : `Non déterminé (${und.length}) — non deviné`));
  box.append(el('ul', { class: 'undet' }, ...und.map((r) => {
    const plan = planText(dossier.tierA.planRules, r.key);
    return el('li', {}, el('span', {}, r.label), el('span', { class: 'mono' }, plan ? 'au plan, à vérifier' : unread ? 'pas encore lu' : '— non déterminé'), r.review ? el('p', { class: 'planref' }, reviewText(r)) : null, plan ? el('p', { class: 'planref' }, plan) : null);
  })));
  return box;
}

/** The first step: what the place is, before any rule, brief or drawing. */
export function renderSitePanel(dock: HTMLElement, dossier: ParcelDossier, handlers: DossierHandlers, site: SiteData | null, /** What the student sees and writes. */ fieldwork?: HTMLElement, /** « Prévoir d’abord », before any figure. */ first?: HTMLElement, address = ''): void {
  const back = remember(dock, `site ${dossier.parcel.id}`);
  clear(dock);
  const top = el('section', {},
    el('p', { class: 'eyebrow' }, 'Analyse du site'),
    el('h2', {}, address || dossier.parcel.id),
    el('p', { class: 'srcline' }, `${dossier.parcel.commune ?? 'Commune'} · parcelle ${dossier.parcel.id} · INSEE ${dossier.parcel.codeInsee}`),
    ...warnings(dossier),
    first ?? null,
    el('div', { 'data-figures': '' },
      el('h3', { class: 'eyebrow', style: 'margin-top:16px' }, 'À retenir'),
      renderSynthesis(dossier, site)));
  const place = site ? renderSite(site) : el('section', {}, el('p', { class: 'srcline', style: 'margin-top:16px' }, 'Chargement des données du site…'));
  place.setAttribute('data-figures', '');
  const next = el('section', { class: 'dock-next' },
    el('button', { class: 'btn primary', onclick: () => handlers.onStep('rules') }, 'Étape suivante : les règles'));
  const out = renderExport(handlers);
  const part = (name: string) => place.querySelector<HTMLElement>(`[data-part="${name}"]`);
  dock.append(jumpBar([['À retenir', top], ['Climat', part('climat')], ['Risques', part('risques')], ['Terrain', fieldwork ?? null], ['Export', out]]), top, place, ...(fieldwork ? [fieldwork] : []), next, out, el('p', { class: 'dock-legal' }, LEGAL));
  back();
}

/** The second step: zoning and règlement, with the confirm gate. */
export function renderRulesPanel(dock: HTMLElement, dossier: ParcelDossier, handlers: DossierHandlers): void {
  const back = remember(dock, `rules ${dossier.parcel.id}`);
  clear(dock);
  const zoning = renderTierA(dossier);
  dock.append(zoning);
  let rules: HTMLElement | null = null;
  if (dossier.kbReused) {
    dock.append(
      el('div', { class: 'banner-kb' },
        el('strong', {}, 'Règles déjà lues — '),
        'ce PLU a déjà été lu sur cet ordinateur pour cette zone. ' +
        'Les extraits sont repris. Une valeur retenue sur une autre parcelle revient « à confirmer » ici : vérifiez qu’elle s’applique.'),
    );
    if (dossier.readerVersion !== READER_VERSION) {
      dock.append(el('div', { class: 'banner-kb', role: 'status' },
        el('strong', {}, 'Lecture ancienne — '),
        'ces extraits ont été lus par une version antérieure de Polis, qui pouvait proposer de mauvaises valeurs. Récupérez de nouveau le règlement, puis vérifiez vos choix.'));
    }
  }
  // A carte communale has no règlement to read (its file is a rapport de présentation).
  if (!dossier.tierA.isRnu && dossier.tierA.documentType !== 'CC') {
    rules = renderConfirmGate(dossier, handlers);
    dock.append(rules);
    for (const part of [renderTyped(dossier, handlers), renderReadings(dossier, handlers), renderDefinitions(dossier), renderParis(dossier, handlers), renderUndetermined(dossier)]) {
      if (part) dock.append(part);
    }
    // Once at least one rule is extracted, keep the règlement controls handy.
    if (dossier.rules.some((r) => r.provenance === 'confirmed')) dock.append(foldedControls(dossier, handlers));
  }
  const out = renderExport(handlers);
  dock.append(
    el('section', { class: 'dock-next' },
      el('button', { class: 'btn primary', onclick: () => handlers.onStep('brief') }, 'Passer au projet : le brief'),
      el('button', { class: 'btn', onclick: () => handlers.onStep('site') }, 'Revenir au site')),
    out, el('p', { class: 'dock-legal' }, LEGAL));
  dock.prepend(jumpBar([['Zonage', zoning], ['Règlement', rules], ['Export', out]]));
  back();
}

/** Cited analysis → PDF / Markdown, maps, project file. */
function renderExport(handlers: DossierHandlers): HTMLElement {
  return el('section', { style: 'margin-top:26px;border-top:1px solid var(--hairline);padding-top:16px' },
    el('h2', {}, 'Export'),
    el('div', { class: 'actions' },
      el('button', { class: 'btn primary', onclick: () => handlers.onDocument() }, 'Dossier d’analyse : conclusion et mise en page…'),
      el('button', { class: 'btn', onclick: () => handlers.onPrint() }, 'Exporter l’analyse en PDF'),
      el('button', { class: 'btn', onclick: () => handlers.onDownloadMd() }, 'Markdown'),
      el('button', { class: 'btn', title: 'Pleins et vides, usages, hauteurs, densité, époques, rues : à l’échelle, en SVG ou PDF', onclick: () => handlers.onMaps() }, 'Cartes pour planches')),
    el('div', { class: 'actions' },
      el('button', { class: 'btn', onclick: () => handlers.onSaveProject() }, 'Enregistrer un fichier .polis'),
      el('button', { class: 'btn', title: 'Ctrl+O', onclick: () => handlers.onOpenProject() }, 'Ouvrir un projet…')),
    el('p', { class: 'srcline' }, 'Le fichier .polis contient la parcelle, le dessin, le brief, la largeur de voie, votre relevé, votre synthèse et les modèles importés. Il contient aussi les règles saisies par une personne : à l’ouverture, elles sont contrôlées de nouveau, et à confirmer. Si vous avez placé un scan 3D, il contient aussi le nom de ce fichier, son placement et ses découpes, mais pas le scan. Ni clés, ni conversations, ni règles lues par Polis.'),
  );
}

function jumpBar(parts: [string, HTMLElement | null][]): HTMLElement {
  const jump = el('nav', { class: 'dock-jump', 'aria-label': 'Aller à' });
  for (const [label, target] of parts) {
    if (target) jump.append(el('button', { class: 'chip', type: 'button', onclick: () => {
      target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true }); // the keyboard goes on from there
      target.scrollIntoView();
    } }, label));
  }
  return jump;
}

/**
 * A panel is rebuilt when a rule is retained and when site data arrives. For the same
 * parcel, what the reader had opened, typed, focused and scrolled to is put back.
 */
function remember(dock: HTMLElement, panel: string): () => void {
  const same = dock.dataset.panel === panel && !!dock.querySelector('.dock-jump');
  dock.dataset.panel = panel;
  if (!same) return () => { dock.scrollTop = 0; };

  const name = (d: Element) => (d as HTMLElement).dataset.fold ?? d.querySelector(':scope > summary > span')?.textContent ?? '';
  const path = (d: Element): string => {
    const up = d.parentElement?.closest('details');
    return `${up ? `${path(up)} > ` : ''}${name(d)}`;
  };
  const state = new Map([...dock.querySelectorAll('details')].map((d) => [path(d), d.open]));
  const pasted = dock.querySelector<HTMLTextAreaElement>('#reglement-text')?.value ?? '';

  const controls = () => [...dock.querySelectorAll<HTMLElement>('button, input, textarea, summary, a, [data-map]')];
  const id = (e: HTMLElement) => e.dataset.id ?? `${e.tagName} ${e.id} ${e.getAttribute('aria-label') ?? e.textContent}`;
  const at = document.activeElement as HTMLElement | null;
  const inside = at && dock.contains(at) ? at : null;
  // After a rule is confirmed the next one takes its place: a second Enter must not confirm it unread.
  const gate = !!inside?.closest('[data-gate] > .actions');
  const rank = inside ? controls().filter((e) => id(e) === id(inside)).indexOf(inside) : -1;
  const wanted = inside && id(inside);
  const group = inside?.closest('details');
  const groupPath = group ? path(group) : null;
  const top = inside?.getBoundingClientRect().top ?? 0;
  const scroll = dock.scrollTop;

  return () => {
    for (const d of dock.querySelectorAll('details')) d.open ||= state.get(path(d)) ?? false;
    const text = dock.querySelector<HTMLTextAreaElement>('#reglement-text');
    if (text && pasted) text.value = pasted;
    dock.scrollTop = scroll;
    if (!wanted) return;
    const next = gate ? dock.querySelector<HTMLElement>('[data-gate]')
      : controls().filter((e) => id(e) === wanted)[rank]
        ?? [...dock.querySelectorAll('details')].find((d) => path(d) === groupPath)?.querySelector('summary');
    if (!next) return;
    next.focus({ preventScroll: true });
    if (!gate) dock.scrollTop += next.getBoundingClientRect().top - top;
  };
}

// --- small builders ---
const linkedText = (text: string, full: string, layer: string) => linked(el('span', {}, text), ref(layer, planKey(full)));
function kvList(k: string, items: string[], layer?: string): HTMLElement {
  return el('div', { class: 'kv long' }, el('span', { class: 'k' }, k), el('ul', {}, ...items.map((t) => el('li', {}, layer ? linkedText(t, t, layer) : t))));
}
function kv(k: string, v: string): HTMLElement {
  return el('div', { class: v.length > 30 ? 'kv long' : 'kv' }, el('span', { class: 'k' }, k), el('span', { class: 'v' }, v));
}
function prov(kind: 'confirmed' | 'undetermined' | 'assumption', label: string, value: string): HTMLElement {
  return el('div', { class: `prov ${kind}` },
    el('div', { class: 'plabel' }, label),
    el('div', { class: 'pval' }, value));
}
